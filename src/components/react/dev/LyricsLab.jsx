// Local review and alignment. Only LyricsPublish can publish approved timings.
import LyricsPublish from './LyricsPublish.jsx';
import { lyricBlocks } from '../../../utils/mp3Lyrics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { isR2AudioUrl, normalizeExternalAudioUrl, resolvePreferredAudioUrl } from '../../../lib/audio-playback.js';
import { buildLiveDirectorSectionsFromMarkers } from '../../../utils/liveDirectorSongSession';
import { mapTimelineToSheetSections } from '../../../utils/rehearsalSequenceMix.js';

const ALIGNER_URL = 'http://127.0.0.1:8765';
const ALIGNABLE_HOSTS = ['stems.alabanzaredilestadio.com', 'alabanzaredilestadio.com', 'www.alabanzaredilestadio.com'];

const formatTime = (seconds) => {
  if (!Number.isFinite(seconds)) return '--:--';
  const whole = Math.max(0, seconds);
  return `${Math.floor(whole / 60)}:${(whole % 60).toFixed(1).padStart(4, '0')}`;
};

const isAlignableUrl = (url) => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && ALIGNABLE_HOSTS.includes(parsed.hostname);
  } catch {
    return false;
  }
};

/** ChordPro -> sections with lyric lines (chords removed) + section windows from markers. */
const buildSongPlan = (song) => {
  const blocks = lyricBlocks(String(song?.chordpro || ''));
  const sheet = blocks.map((block, blockIndex) => ({
    blockIndex, title: block.name, lines: block.lines,
  })).filter((section) => section.lines.length > 0);

  // Section windows (mp3 time) from the song's markers, read only: each line
  // can only be aligned inside its own section.
  // Markers without a time (e.g. created when a section was added in the admin)
  // would make every window [0, 1]: only timed markers count.
  const markers = (Array.isArray(song?.section_markers) ? song.section_markers : [])
    .filter((marker) => Number.isFinite(Number(marker?.startSec)) && marker?.startSec !== null);
  const timeline = markers.length >= 2 ? (buildLiveDirectorSectionsFromMarkers(markers) || []) : [];
  let windows = [];
  if (timeline.length > 0) {
    const names = blocks.map(block => ({ name: block.name }));
    const mapped = mapTimelineToSheetSections(timeline, names, markers);
    windows = sheet.map((section) => {
      const index = mapped.findIndex((entry) => entry.sheetIndex === section.blockIndex);
      if (index === -1) return null;
      const next = mapped[index + 1];
      return {
        keys: section.lines.map((line) => line.key),
        start: Math.max(0, mapped[index].startTime - 1),
        end: next ? next.startTime + 1 : mapped[index].startTime + 90,
      };
    }).filter((window) => window && window.end > window.start + 2);
  }
  return { sheet, lines: sheet.flatMap((section) => section.lines), windows };
};

const foldText = (text = '') => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * Saved lines are keyed by "block:line". If the sheet parser changed (e.g. a
 * chord "[C]" used to open a fake section), the keys shift: match the saved
 * lines to the current ones by text, in order, so nothing is lost.
 */
const rekeySavedLines = (saved, planLines) => {
  const lines = Array.isArray(saved?.lines) ? saved.lines : [];
  const textByKey = new Map(planLines.map((line) => [line.key, foldText(line.text)]));
  if (lines.every((line) => textByKey.get(line.key) === foldText(line.text))) return saved;
  let cursor = 0;
  const rekeyed = [];
  for (const line of lines) {
    const wanted = foldText(line.text);
    let found = -1;
    for (let i = cursor; i < planLines.length; i += 1) {
      if (foldText(planLines[i].text) === wanted) { found = i; break; }
    }
    if (found === -1) continue;
    rekeyed.push({ ...line, key: planLines[found].key, text: planLines[found].text });
    cursor = found + 1;
  }
  return { ...saved, lines: rekeyed };
};

/**
 * Re-sync result + what was saved before. Saved lines that were good (same
 * text, a real time, not yellow) are kept as they were; the aligner only fills
 * new or bad lines. A new line that lands out of order between the kept ones
 * goes yellow, so the repair step places it in its gap.
 */
const mergeResync = (planLines, resultLines, savedLines) => {
  const resultByKey = new Map(resultLines.map((line) => [line.key, line]));
  const savedByKey = new Map(savedLines.map((line) => [line.key, line]));
  const isGood = (line, text) => line && Number.isFinite(line.start) && !line.spread
    && (line.manual || foldText(line.text) === foldText(text));
  const merged = planLines.map((plan) => {
    const saved = savedByKey.get(plan.key);
    if (isGood(saved, plan.text)) return { ...saved, text: plan.text, kept: true };
    const fresh = resultByKey.get(plan.key);
    return fresh ? { ...fresh, text: plan.text } : null;
  }).filter(Boolean);
  // Order check against the kept neighbours.
  for (let i = 0; i < merged.length; i += 1) {
    const line = merged[i];
    if (line.kept || !Number.isFinite(line.start)) continue;
    const before = merged.slice(0, i).reverse().find((other) => other.kept);
    const after = merged.slice(i + 1).find((other) => other.kept);
    if ((before && line.start <= before.start) || (after && line.start >= after.start)) {
      merged[i] = { ...line, spread: true };
    }
  }
  return merged;
};

const buildJob = (song) => {
  const plan = buildSongPlan(song);
  return {
    songId: song.id,
    title: song.titulo,
    mp3Url: song.mp3,
    language: 'es',
    separateVocals: true,
    windows: plan.windows,
    lines: plan.lines.map(({ key, text }) => ({ key, text })),
  };
};

/** 16-bit PCM WAV of a decoded buffer: browsers seek WAV exactly. */
function encodeWav(buffer) {
  const channels = Math.min(2, buffer.numberOfChannels);
  const frames = buffer.length;
  const bytes = frames * channels * 2;
  const view = new DataView(new ArrayBuffer(44 + bytes));
  const text = (offset, value) => { for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + bytes, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true); view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, bytes, true);
  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      const v = Math.max(-1, Math.min(1, data[c][i]));
      view.setInt16(offset, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([view], { type: 'audio/wav' });
}

export default function LyricsLab() {
  const [songs, setSongs] = useState([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('synced'); // all | pending | synced | approved | rejected
  const [song, setSong] = useState(null);
  const [aligner, setAligner] = useState({ state: 'checking' });
  const [index, setIndex] = useState(new Map()); // songId -> { lines, spread, review, savedAt }
  const [batch, setBatch] = useState(null);
  const [repairAll, setRepairAll] = useState(null);
  // Hand marking of one line: { key, text, words, taps, from, busy }
  const [marking, setMarking] = useState(null);
  const [rate, setRate] = useState(1);
  const [timing, setTiming] = useState(null); // { lines: Map key -> line, info, review, raw }
  const [fitting, setFitting] = useState(0);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [mode, setMode] = useState('word');
  const [lead, setLead] = useState(0);
  const [time, setTime] = useState(0);
  const audioRef = useRef(null);
  const lineRefs = useRef(new Map());

  const refreshIndex = useCallback(async () => {
    try {
      const data = await fetch(`${ALIGNER_URL}/lab-index`).then((response) => response.json());
      setIndex(new Map((data.items || []).map((item) => [item.songId, item])));
    } catch {
      // Aligner closed.
    }
  }, []);

  // Songs are read with the browser's own session. The desktop shortcut opens
  // the default browser, which may not be signed in on localhost: then show a
  // sign-in button and load by itself as soon as the session appears.
  const [needsLogin, setNeedsLogin] = useState(false);
  const loadSongs = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { setNeedsLogin(true); return; }
    setNeedsLogin(false);
    const { data, error } = await supabase
      .from('canciones')
      .select('id,titulo,cantante,mp3,chordpro,bpm,section_markers')
      .order('titulo', { ascending: true });
    if (error) setMessage(`No se pudieron leer las canciones: ${error.message}`);
    else { setMessage(''); setSongs((data || []).filter((row) => String(row.chordpro || '').trim() && row.mp3)); }
  }, []);
  useEffect(() => {
    if (!needsLogin) return undefined;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => { if (session) loadSongs(); });
    const onFocus = () => loadSongs();
    window.addEventListener('focus', onFocus);
    const timer = window.setInterval(loadSongs, 3000);
    return () => { subscription.unsubscribe(); window.removeEventListener('focus', onFocus); window.clearInterval(timer); };
  }, [needsLogin, loadSongs]);

  useEffect(() => {
    let cancelled = false;
    loadSongs();
    fetch(`${ALIGNER_URL}/health`)
      .then((response) => response.json())
      .then((health) => { if (!cancelled) setAligner({ state: 'ok', model: health.model }); })
      .catch(() => { if (!cancelled) setAligner({ state: 'off' }); });
    refreshIndex();
    return () => { cancelled = true; };
  }, [refreshIndex, loadSongs]);

  // Batch progress polling.
  useEffect(() => {
    if (aligner.state !== 'ok') return undefined;
    let cancelled = false;
    const poll = async () => {
      try {
        const status = await fetch(`${ALIGNER_URL}/batch`).then((response) => response.json());
        if (cancelled) return;
        setBatch(status);
        const repairStatus = await fetch(`${ALIGNER_URL}/repair-all`).then((response) => response.json());
        if (cancelled) return;
        setRepairAll(repairStatus);
        if (status.running || repairStatus.running) refreshIndex();
      } catch {
        // ignore
      }
    };
    poll();
    const timer = window.setInterval(poll, 4000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [aligner.state, refreshIndex]);

  const plan = useMemo(() => (song ? buildSongPlan(song) : { sheet: [], lines: [], windows: [] }), [song]);
  // The lab plays R2 audio directly: R2 allows localhost and this page is not
  // cross-origin isolated. The app's /api/mp3-proxy needs a server session
  // cookie that this dev page never sets, so it answered 401 here.
  const audioUrl = useMemo(() => {
    if (!song?.mp3) return '';
    const origin = window.location.origin;
    if (isR2AudioUrl(song.mp3, { origin })) return normalizeExternalAudioUrl(song.mp3, { origin });
    return resolvePreferredAudioUrl(song.mp3, { origin });
  }, [song?.mp3]);

  // Many song MP3s are VBR without a seek table: Chrome then guesses where a
  // second falls when seeking, and after every jump the clock runs up to
  // ~0.4 s off the audio (lyrics early or late until a reload). The lab plays
  // a WAV decoded in the browser instead, where every jump lands exactly.
  const [playUrl, setPlayUrl] = useState('');
  const [audioReady, setAudioReady] = useState(false);
  useEffect(() => {
    setPlayUrl('');
    setAudioReady(false);
    if (!audioUrl) return undefined;
    let cancelled = false;
    let objectUrl = '';
    (async () => {
      try {
        const response = await fetch(audioUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.arrayBuffer();
        if (cancelled) return;
        const buffer = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(data);
        if (cancelled) return;
        objectUrl = URL.createObjectURL(encodeWav(buffer));
        setPlayUrl(objectUrl);
      } catch {
        if (!cancelled) setPlayUrl(audioUrl); // plays, but jumps may be inexact
      } finally {
        if (!cancelled) setAudioReady(true);
      }
    })();
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [audioUrl]);

  const loadSaved = useCallback(async (row) => {
    try {
      const response = await fetch(`${ALIGNER_URL}/lab/${row.id}`);
      if (!response.ok) return false;
      const saved = rekeySavedLines(await response.json(), buildSongPlan(row).lines);
      setTiming({
        lines: new Map((saved.lines || []).map((line) => [line.key, line])),
        info: `${saved.audio || ''}${saved.windowed ? ` · ${saved.windowed} secciones` : ''} · guardado ${saved.savedAt}`,
        review: saved.review || (saved.reviewed ? 'approved' : null),
        raw: saved,
      });
      if (Number.isFinite(saved.lead)) setLead(saved.lead);
      return true;
    } catch {
      return false;
    }
  }, []);

  const selectSong = useCallback(async (row, { autoplay = false } = {}) => {
    audioRef.current?.pause();
    setSong(row);
    setTiming(null);
    setMessage('');
    setTime(0);
    setLead(0);
    const loaded = await loadSaved(row);
    if (autoplay && loaded) setPendingAutoplay(true);
  }, [loadSaved]);
  // After approving/rejecting, start the next song right at its first sung line.
  const [pendingAutoplay, setPendingAutoplay] = useState(false);

  const syncSong = useCallback(async ({ fromScratch = false } = {}) => {
    if (!song) return;
    if (!isAlignableUrl(song.mp3)) {
      setMessage('El mp3 de esta canción no está en el servidor de stems; por ahora el alineador solo descarga de ahí.');
      return;
    }
    setBusy('Sincronizando… (la primera vez separa la voz, ~1 min)');
    setMessage('');
    try {
      const job = buildJob(song);
      const response = await fetch(`${ALIGNER_URL}/align`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(job),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.detail || `HTTP ${response.status}`);
      const lines = mergeResync(job.lines, result.lines || [], fromScratch ? (timing?.raw?.lines || []).filter((line) => line.manual || line.marked) : (timing?.raw?.lines || []));
      const kept = lines.filter((line) => line.kept).length;
      lines.forEach((line) => { if (line.kept) line.keep = true; delete line.kept; });
      await fetch(`${ALIGNER_URL}/lab/${song.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          songId: song.id, title: song.titulo, mp3: song.mp3, auto: true,
          audio: result.audio, windowed: result.windowed, elapsedSec: result.elapsedSec, lines,
        }),
      });
      const yellow = lines.filter((line) => line.spread).length;
      if (yellow > 0 && kept > 0) {
        setBusy(`Acomodando ${yellow} línea(s) nueva(s) entre las que ya estaban bien…`);
        await fetch(`${ALIGNER_URL}/repair/${song.id}`, { method: 'POST' }).catch(() => null);
      }
      await loadSaved(song);
      refreshIndex();
      if (kept > 0) setMessage(`Se conservaron ${kept} línea(s) que ya estaban bien; solo se sincronizó lo nuevo.`);
    } catch (error) {
      setMessage(`No se pudo sincronizar: ${error.message}`);
    } finally {
      setBusy('');
    }
  }, [loadSaved, refreshIndex, song, timing]);

  /** Re-places the yellow lines of this song (no manual work). */
  const repairSong = useCallback(async () => {
    if (!song) return;
    setBusy('Reparando líneas amarillas…');
    setMessage('');
    try {
      const response = await fetch(`${ALIGNER_URL}/repair/${song.id}`, { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.detail || `HTTP ${response.status}`);
      await loadSaved(song);
      refreshIndex();
      const fixed = (result.before || 0) - (result.left || 0);
      setMessage(result.left
        ? `Se arreglaron ${fixed} de ${result.before}. ${result.left} siguen amarillas (puede que esa letra no se cante igual en este audio).`
        : `Listo: se arreglaron las ${result.before} líneas amarillas. Escúchala y aprueba.`);
    } catch (error) {
      setMessage(`No se pudo reparar: ${error.message}`);
    } finally {
      setBusy('');
    }
  }, [loadSaved, refreshIndex, song]);

  const startRepairAll = useCallback(async () => {
    const response = await fetch(`${ALIGNER_URL}/repair-all`, { method: 'POST' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) setMessage(result?.detail || 'No se pudo iniciar la reparación.');
    else setRepairAll({ running: true, total: result.total, done: 0, fixed: 0, left: 0 });
  }, []);

  const statusOf = (row) => {
    const item = index.get(row.id);
    if (!item) return 'pending';
    if (item.review === 'approved') return 'approved';
    if (item.review === 'rejected') return 'rejected';
    return 'synced';
  };

  /** Approve / reject this song and jump to the next one waiting for review. */
  const setReview = useCallback(async (review) => {
    if (!song || timing?.raw?.songId !== song.id || fitting || marking) return;
    if (review === 'approved' && song.mp3 !== timing.raw.mp3) {
      setMessage('Cambió el MP3. Vuelve a sincronizar esta canción antes de aprobarla.');
      return;
    }
    const response = await fetch(`${ALIGNER_URL}/lab/${song.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...timing.raw, review, reviewed: review === 'approved', approvedAt: review === 'approved' ? new Date().toISOString() : null, lead }),
    });
    if (!response.ok) return;
    const nextIndex = new Map(index);
    nextIndex.set(song.id, { ...(index.get(song.id) || {}), review });
    setIndex(nextIndex);
    const position = songs.findIndex((row) => row.id === song.id);
    const ordered = [...songs.slice(position + 1), ...songs.slice(0, position)];
    const next = ordered.find((row) => {
      const item = nextIndex.get(row.id);
      return item && !item.review;
    });
    if (next) await selectSong(next, { autoplay: true });
    else {
      audioRef.current?.pause();
      setMessage('¡No quedan canciones por revisar!');
    }
  }, [index, lead, selectSong, song, songs, timing, fitting, marking]);

  const startBatch = useCallback(async () => {
    const jobs = songs.filter((row) => isAlignableUrl(row.mp3)).map(buildJob).filter((job) => job.lines.length > 0);
    const response = await fetch(`${ALIGNER_URL}/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobs, skipExisting: true }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) setMessage(result?.detail || 'No se pudo iniciar el lote.');
  }, [songs]);

  const cancelBatch = useCallback(() => fetch(`${ALIGNER_URL}/batch/cancel`, { method: 'POST' }), []);

  // Clock.
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const audio = audioRef.current;
      if (audio) setTime(audio.currentTime);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const clock = time + lead;
  const activeKey = useMemo(() => {
    if (!timing) return null;
    let active = null;
    plan.lines.forEach((line) => {
      const t = timing.lines.get(line.key);
      if (t && Number.isFinite(t.start) && t.start <= clock) active = line.key;
    });
    return active;
  }, [clock, plan.lines, timing]);

  useEffect(() => {
    const node = activeKey ? lineRefs.current.get(activeKey) : null;
    node?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeKey]);

  useEffect(() => {
    if (!pendingAutoplay || !timing || !audioReady) return;
    setPendingAutoplay(false);
    const first = plan.lines.map((line) => timing.lines.get(line.key)?.start).find(Number.isFinite);
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = Math.max(0, (first ?? 0) - 2);
    audio.play().catch(() => {});
  }, [pendingAutoplay, plan.lines, timing, audioReady]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, playUrl]);

  /** Start of the next line with a trustworthy time after `after`. */
  const nextGoodStart = (key, after) => {
    const position = plan.lines.findIndex((line) => line.key === key);
    for (let i = position + 1; i < plan.lines.length; i += 1) {
      const t = timing?.lines.get(plan.lines[i].key);
      if (t && !t.spread && Number.isFinite(t.start) && t.start > after + 0.3) return t.start;
    }
    return null;
  };

  // Latest saved data of the open song. Marked lines are fitted and saved one
  // after another while the user keeps marking, so each save must build on
  // the previous one, not on the state captured when the tap happened.
  const rawRef = useRef(null);
  useEffect(() => { rawRef.current = timing?.raw ?? null; }, [timing]);
  const fitQueueRef = useRef(Promise.resolve());


  const saveLine = useCallback(async (key, text, data, songId = song?.id) => {
    const base = rawRef.current;
    if (!songId || !base || (base.songId && base.songId !== songId)) return false;
    const order = new Map(plan.lines.map((line, i) => [line.key, i]));
    const others = (base.lines || []).filter((line) => line.key !== key);
    const previous = (base.lines || []).find((line) => line.key === key) || {};
    const { spread, approx, ...kept } = previous;
    const lines = [...others, { ...kept, key, text: previous.text || text, ...data, manual: true }]
      .sort((a, b) => (order.get(a.key) ?? 1e9) - (order.get(b.key) ?? 1e9));
    const raw = { ...base, lines, reviewed: false, review: null, approvedAt: null };
    const response = await fetch(`${ALIGNER_URL}/lab/${songId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(raw),
    });
    if (!response.ok) { setMessage('No se pudo guardar la línea.'); return false; }
    rawRef.current = raw;
    // Another song may be open by now: then only the file changes, not the view.
    setTiming((prev) => (!prev || prev.raw?.songId !== songId
      ? prev
      : { ...prev, raw, review: null, lines: new Map(lines.map((line) => [line.key, line])) }));
    refreshIndex();
    return true;
  }, [plan.lines, refreshIndex, song]);

  // Lines marked by hand before the exact-audio fix may be shifted (each jump
  // of the old MP3 playback landed off). A local check against the voice
  // stored `offBy` = seconds to add so the line sits on the voice.
  const fixShift = useCallback(async (key, text) => {
    const t = timing?.lines.get(key);
    if (!t || !Number.isFinite(t.offBy)) return;
    const by = t.offBy;
    const move = (v) => Number((v + by).toFixed(3));
    const words = (t.words || []).map((w) => ({ ...w, s: move(w.s), e: move(w.e) }));
    await saveLine(key, text, { start: move(t.start), end: move(t.end), words, offBy: undefined });
  }, [saveLine, timing]);

  const dismissShift = useCallback((key, text) => saveLine(key, text, { offBy: undefined }), [saveLine]);

  const fixAllShifts = useCallback(async () => {
    const keys = plan.lines.filter((line) => Number.isFinite(timing?.lines.get(line.key)?.offBy) && Math.abs(timing.lines.get(line.key).offBy) <= 1.5);
    for (const line of keys) {
      const t = rawRef.current?.lines?.find((item) => item.key === line.key);
      if (!t || !Number.isFinite(t.offBy)) continue;
      const by = t.offBy;
      const move = (v) => Number((v + by).toFixed(3));
      // eslint-disable-next-line no-await-in-loop
      await saveLine(line.key, line.text, { start: move(t.start), end: move(t.end), words: (t.words || []).map((w) => ({ ...w, s: move(w.s), e: move(w.e) })), offBy: undefined });
    }
    setMessage(`Corregí ${keys.length} línea(s) corrida(s).`);
  }, [plan.lines, saveLine, timing]);

  const lineWords = (text) => text.split(/\s+/).filter((word) => /[\p{L}\d]/u.test(word));

  /** Automatic end for a line that starts at `start` (no tap for the next line). */
  const guessEnd = (key, text, start) => {
    const syllables = (text.toLowerCase().match(/[aeiouáéíóúü]+/g) || []).length || lineWords(text).length;
    const guess = Math.min(15, Math.max(2, 0.45 * syllables));
    const next = nextGoodStart(key, start);
    return next && next - start < guess * 2.5 ? next - 0.05 : start + guess;
  };

  /** Fits one line inside [start, end] in the background and saves it. */
  const queueFit = (line, start, end, endMarked) => {
    if (!song) return;
    const songId = song.id;
    setFitting((n) => n + 1);
    fitQueueRef.current = fitQueueRef.current.then(async () => {
      try {
        const response = await fetch(`${ALIGNER_URL}/fit-line/${songId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: line.text, start, end, endMarked }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result?.detail || `HTTP ${response.status}`);
        await saveLine(line.key, line.text, { start: result.start, end: result.end, words: result.words, marked: endMarked ? 'span' : 'line' }, songId);
      } catch (error) {
        setMessage(`No se pudo colocar «${line.text}»: ${error.message}`);
      } finally {
        setFitting((n) => n - 1);
      }
    });
  };

  const openMarking = (line) => {
    const position = plan.lines.findIndex((item) => item.key === line.key);
    let from = null;
    for (let i = position - 1; i >= 0 && from === null; i -= 1) {
      const t = timing?.lines.get(plan.lines[i].key);
      if (t && !t.spread && Number.isFinite(t.start)) from = t.start - 0.5;
    }
    if (from === null) from = (timing?.lines.get(line.key)?.start ?? 4) - 4;
    from = Math.max(0, from);
    setMessage('');
    setMarking({ key: line.key, text: line.text, words: lineWords(line.text), taps: [], from, lineStart: null, busy: false });
    const audio = audioRef.current;
    if (audio) { audio.currentTime = from; audio.play().catch(() => {}); }
  };

  const tapTime = () => Math.max(0, (audioRef.current?.currentTime ?? 0) - 0.12 * rate); // human reaction

  /**
   * L: "a line starts here". The first tap opens the line; every next tap
   * closes it at that point (the next line starts there) and opens the next
   * line. Each closed line is fitted by the aligner inside its own span.
   */
  const markLineStart = useCallback(() => {
    if (!marking || marking.busy || !song || marking.taps.length) return;
    const t = tapTime();
    if (marking.lineStart == null) { setMarking({ ...marking, lineStart: t }); return; }
    if (t - marking.lineStart < 0.3) return; // double tap
    queueFit(marking, marking.lineStart, t, true);
    const position = plan.lines.findIndex((line) => line.key === marking.key);
    const next = plan.lines[position + 1];
    if (!next) { setMarking(null); setMessage('Era la última línea: la estoy ajustando.'); return; }
    setMarking({ key: next.key, text: next.text, words: lineWords(next.text), taps: [], from: Math.max(0, t - 1.5), lineStart: t, busy: false, done: (marking.done || 0) + 1 });
  }, [marking, plan.lines, rate, saveLine, song, timing]);

  /** Enter: stop here; the open line ends where the program calculates. */
  const finishMarking = useCallback(() => {
    if (!marking) return;
    if (marking.lineStart != null) queueFit(marking, marking.lineStart, guessEnd(marking.key, marking.text, marking.lineStart), false);
    setMarking(null);
  }, [marking, saveLine, song, timing]);

  /** Saves in the same queue as the fitted lines, so saves never overwrite each other. */
  const queueSave = (key, text, data) => {
    const songId = song?.id;
    if (!songId) return;
    fitQueueRef.current = fitQueueRef.current.then(() => saveLine(key, text, data, songId)).catch(() => {});
  };

  /**
   * M: marks the start of the next word. After the last word the line is
   * saved and marking jumps to the next line, so M keeps going without
   * stopping. The first M of the next line also closes the last word of the
   * previous one, if it was still sounding.
   */
  const markWord = useCallback(() => {
    if (!marking || marking.busy || marking.lineStart != null) return;
    const tap = tapTime();
    const prev = marking.prevWords;
    if (!marking.taps.length && prev) {
      const last = prev.words[prev.words.length - 1];
      if (last.e > tap - 0.02 && tap - 0.02 > last.s + 0.1) {
        const words = prev.words.map((w, i) => (i === prev.words.length - 1 ? { ...w, e: Number((tap - 0.02).toFixed(3)) } : w));
        queueSave(prev.key, prev.text, { start: words[0].s, end: words[words.length - 1].e, words, marked: 'words' });
      }
    }
    const taps = [...marking.taps, tap];
    if (taps.length < marking.words.length) { setMarking({ ...marking, taps, prevWords: null }); return; }
    const gaps = taps.slice(1).map((t, i) => t - taps[i]);
    const avg = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0.6;
    const next = nextGoodStart(marking.key, taps[taps.length - 1]);
    let lastEnd = taps[taps.length - 1] + Math.min(1.5, Math.max(0.3, avg));
    if (next) lastEnd = Math.min(lastEnd, next - 0.05);
    const words = marking.words.map((w, i) => ({
      w, s: Number(taps[i].toFixed(3)), e: Number((i + 1 < taps.length ? taps[i + 1] - 0.02 : lastEnd).toFixed(3)),
    }));
    queueSave(marking.key, marking.text, { start: words[0].s, end: words[words.length - 1].e, words, marked: 'words' });
    const position = plan.lines.findIndex((line) => line.key === marking.key);
    const following = plan.lines[position + 1];
    const done = (marking.done || 0) + 1;
    if (!following) { setMarking(null); setMessage(`Listo: ${done} línea${done === 1 ? '' : 's'} marcada${done === 1 ? '' : 's'} palabra por palabra.`); return; }
    setMarking({
      key: following.key, text: following.text, words: lineWords(following.text), taps: [],
      from: Math.max(0, taps[taps.length - 1] - 1), lineStart: null, busy: false, done,
      prevWords: { key: marking.key, text: marking.text, words },
    });
  }, [marking, plan.lines, rate, saveLine, song, timing]);

  /**
   * Backspace: undoes the last tap. Right after jumping to a new line it goes
   * back to the previous one with its last word open again.
   */
  const undoMarkingTap = (prev) => {
    if (!prev) return prev;
    if (prev.taps.length) return { ...prev, taps: prev.taps.slice(0, -1) };
    if (prev.lineStart != null) return { ...prev, lineStart: null };
    if (!prev.prevWords) return prev;
    const back = prev.prevWords;
    return {
      key: back.key, text: back.text, words: lineWords(back.text), taps: back.words.slice(0, -1).map((w) => w.s),
      from: Math.max(0, back.words[0].s - 1.5), lineStart: null, busy: false, done: Math.max(0, (prev.done || 1) - 1), prevWords: null,
    };
  };

  const replayMarking = () => {
    const audio = audioRef.current;
    if (!audio || !marking) return;
    setMarking({ ...marking, taps: [], lineStart: null });
    audio.currentTime = marking.from;
    audio.play().catch(() => {});
  };

  // A = aprobar, N = no aprobar, Espacio = play/pausa.
  useEffect(() => {
    const onKey = (event) => {
      if (document.querySelector('dialog[open], #mp3PlayerModal:not(.hidden)')) return;
      if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey) return;
      const key = event.key.toLowerCase();
      if (marking) {
        if (key === 'l') { event.preventDefault(); markLineStart(); return; }
        if (event.key === 'Enter') { event.preventDefault(); finishMarking(); return; }
        if (key === 'm') { event.preventDefault(); markWord(); return; }
        if (event.key === 'Backspace') {
          event.preventDefault();
          setMarking((prev) => undoMarkingTap(prev));
          return;
        }
        if (event.key === 'Escape') { event.preventDefault(); setMarking(null); return; }
        if (key === 'a' || key === 'n') return;
      }
      if (key === 'a' && timing) { event.preventDefault(); setReview('approved'); }
      else if (key === 'n' && timing) { event.preventDefault(); setReview('rejected'); }
      else if (event.key === ' ' && audioRef.current) {
        event.preventDefault();
        const audio = audioRef.current;
        if (audio.paused) audio.play().catch(() => {}); else audio.pause();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finishMarking, markLineStart, markWord, marking, setReview, timing]);

  const seekTo = (seconds) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(seconds)) return;
    audio.currentTime = Math.max(0, seconds - 0.3);
    audio.play().catch(() => {});
  };

  const counts = songs.reduce((acc, row) => { acc[statusOf(row)] += 1; return acc; }, { pending: 0, synced: 0, approved: 0, rejected: 0 });
  const filteredSongs = songs.filter((row) => (
    (filter === 'all' || statusOf(row) === filter)
    && `${row.titulo} ${row.cantante || ''}`.toLowerCase().includes(query.trim().toLowerCase())
  ));
  const spreadCount = timing ? plan.lines.filter((line) => timing.lines.get(line.key)?.spread).length : 0;
  const shiftedLines = timing ? plan.lines.filter((line) => Number.isFinite(timing.lines.get(line.key)?.offBy)) : [];
  const sureShifts = shiftedLines.filter((line) => Math.abs(timing.lines.get(line.key).offBy) <= 1.5).length;
  const alignedCount = timing ? plan.lines.filter((line) => timing.lines.get(line.key)?.start != null).length : 0;

  return (
    <div className="flex h-screen bg-zinc-950 text-zinc-100">
      <aside className="flex w-80 shrink-0 flex-col border-r border-white/10">
        <div className="space-y-2 border-b border-white/10 p-3">
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">Laboratorio de letras · local</p>
          <p className="text-[11px] text-zinc-400">Aprobar guarda en esta Mac. Publicar requiere confirmación.</p>
          <p className={`text-[11px] ${aligner.state === 'ok' ? 'text-emerald-300' : aligner.state === 'off' ? 'text-red-300' : 'text-zinc-400'}`}>
            {aligner.state === 'ok' ? `Alineador listo (${aligner.model})` : aligner.state === 'off' ? 'Alineador cerrado: corre npm run align:server' : 'Revisando alineador…'}
          </p>

          <LyricsPublish approved={songs.filter(row => statusOf(row) === 'approved')}
            selected={song && statusOf(song) === 'approved' ? song : null}
            disabled={Boolean(busy || fitting || marking || batch?.running || repairAll?.running || needsLogin)}
            pause={() => audioRef.current?.pause()} />
          {needsLogin && (
            <div className="rounded-lg border border-amber-300/50 bg-amber-400/10 p-2 text-[11px] text-amber-100">
              <p className="font-semibold">Falta iniciar sesión en este navegador.</p>
              <p className="mt-0.5 text-amber-100/80">Las canciones se leen con tu cuenta. Inicia sesión en la pestaña que se abre y vuelve aquí: se cargan solas.</p>
              <a href="/login" target="_blank" rel="noopener" className="mt-2 inline-block rounded-lg bg-amber-300 px-3 py-1 text-xs font-bold text-zinc-950">Iniciar sesión</a>
            </div>
          )}
          <div className="rounded-lg border border-white/10 p-2 text-[11px] text-zinc-300">
            {batch?.running ? (
              <>
                <p>Sincronizando todas: <b className="text-white">{batch.done}/{batch.total}</b></p>
                <p className="truncate text-zinc-400">Ahora: {batch.current || '…'} (~1 min por canción)</p>
                <div className="mt-1 h-1.5 rounded-full bg-zinc-800">
                  <div className="h-full rounded-full bg-emerald-400" style={{ width: `${batch.total ? (batch.done / batch.total) * 100 : 0}%` }} />
                </div>
                <button type="button" onClick={cancelBatch} className="mt-2 text-red-300 underline">Detener después de la actual</button>
              </>
            ) : (
              <>
                <button type="button" onClick={startBatch} disabled={aligner.state !== 'ok'}
                  className="w-full rounded-lg bg-emerald-500 px-3 py-1.5 text-sm font-semibold text-zinc-950 disabled:opacity-40">
                  Sincronizar todas ({counts.pending} pendientes)
                </button>
                <p className="mt-1 text-zinc-500">Corre en este Mac; puedes seguir revisando mientras tanto.</p>
                {batch?.results?.length > 0 && (
                  <p className="mt-1 text-zinc-400">
                    Último lote: {batch.results.filter((r) => r.status === 'ok').length} sincronizadas
                    {batch.results.some((r) => r.status === 'error') ? `, ${batch.results.filter((r) => r.status === 'error').length} con error` : ''}
                  </p>
                )}
              </>
            )}
          </div>

          <div className="rounded-lg border border-amber-400/20 p-2 text-[11px] text-zinc-300">
            {repairAll?.running ? (
              <>
                <p>Reparando amarillas: <b className="text-white">{repairAll.done}/{repairAll.total}</b> canciones · {repairAll.fixed} líneas arregladas</p>
                <div className="mt-1 h-1.5 rounded-full bg-zinc-800">
                  <div className="h-full rounded-full bg-amber-300" style={{ width: `${repairAll.total ? (repairAll.done / repairAll.total) * 100 : 0}%` }} />
                </div>
              </>
            ) : (
              <>
                <button type="button" onClick={startRepairAll} disabled={aligner.state !== 'ok'}
                  className="w-full rounded-lg border border-amber-300/60 px-3 py-1.5 text-sm font-semibold text-amber-200 disabled:opacity-40">
                  ⚠ Reparar amarillas de todas
                </button>
                {repairAll?.total > 0 && (
                  <p className="mt-1 text-zinc-400">Última reparación: {repairAll.fixed} líneas arregladas, {repairAll.left} siguen amarillas.</p>
                )}
              </>
            )}
          </div>

          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar canción"
            className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white outline-none focus:border-emerald-400"
          />
          <div className="flex flex-wrap gap-1 text-[11px]">
            {[['synced', `Por revisar ${counts.synced}`], ['approved', `✓ ${counts.approved}`], ['rejected', `✗ ${counts.rejected}`], ['pending', `Sin sincronizar ${counts.pending}`], ['all', `Todas ${songs.length}`]].map(([value, label]) => (
              <button key={value} type="button" onClick={() => setFilter(value)}
                className={`rounded-md px-2 py-1 ${filter === value ? 'bg-zinc-700 text-white' : 'text-zinc-400'}`}>{label}</button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {filteredSongs.map((row) => {
            const status = statusOf(row);
            const item = index.get(row.id);
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => selectSong(row)}
                className={`flex w-full items-center gap-2 border-b border-white/5 px-3 py-2 text-left text-sm hover:bg-white/5 ${song?.id === row.id ? 'bg-emerald-500/10' : ''}`}
              >
                <span className={`h-2 w-2 shrink-0 rounded-full ${status === 'approved' ? 'bg-emerald-400' : status === 'rejected' ? 'bg-red-400' : status === 'synced' ? 'bg-amber-400' : 'bg-zinc-700'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-white">{row.titulo}</span>
                  <span className="block truncate text-[11px] text-zinc-500">
                    {row.cantante}{isAlignableUrl(row.mp3) ? '' : ' · mp3 externo'}{item?.spread ? ` · ${item.spread} por revisar` : ''}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        {!song ? (
          <div className="m-auto max-w-md text-center text-sm text-zinc-500">
            Presiona «Sincronizar todas». Luego abre una canción «Por revisar»: escúchala y toca A (aprobar) o N (no aprobar); pasa sola a la siguiente.
          </div>
        ) : (
          <>
            <header className="space-y-2 border-b border-white/10 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="mr-auto truncate text-lg font-bold text-white">{song.titulo}</h1>
                <button type="button" onClick={() => syncSong()} disabled={Boolean(busy) || aligner.state !== 'ok' || batch?.running}
                  title={timing ? 'Conserva las líneas que ya están bien y sincroniza solo lo nuevo o lo amarillo' : undefined}
                  className="rounded-lg border border-white/15 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
                  {timing ? 'Sincronizar lo nuevo' : 'Sincronizar esta'}
                </button>
                {timing && (
                  <button type="button" disabled={Boolean(busy) || aligner.state !== 'ok' || batch?.running}
                    onClick={() => { if (window.confirm('¿Rehacer toda la canción desde cero? Se pierde lo que estaba bien (las líneas marcadas a mano se conservan).')) syncSong({ fromScratch: true }); }}
                    className="rounded-lg px-2 py-1.5 text-xs font-semibold text-zinc-400 hover:text-white disabled:opacity-40">
                    Desde cero
                  </button>
                )}
                {timing && sureShifts > 0 && (
                  <button type="button" onClick={fixAllShifts} disabled={Boolean(busy)}
                    title="Líneas marcadas a mano que quedaron corridas respecto a la voz"
                    className="rounded-lg border border-orange-400/70 px-3 py-1.5 text-sm font-semibold text-orange-200 disabled:opacity-40">
                    ⇄ Corregir {sureShifts} corrida{sureShifts === 1 ? '' : 's'}
                  </button>
                )}
                {timing && spreadCount > 0 && (
                  <button type="button" onClick={repairSong} disabled={Boolean(busy) || aligner.state !== 'ok'}
                    className="rounded-lg border border-amber-300/60 px-3 py-1.5 text-sm font-semibold text-amber-200 disabled:opacity-40">
                    ⚠ Reparar {spreadCount} amarilla{spreadCount === 1 ? '' : 's'}
                  </button>
                )}
                {timing && (
                  <>
                    <button type="button" onClick={() => setReview('rejected')} title="Tecla N"
                      className={`rounded-lg px-4 py-1.5 text-sm font-bold ${timing.review === 'rejected' ? 'bg-red-500 text-white' : 'border border-red-400/50 text-red-300'}`}>
                      ✗ No aprobar <span className="opacity-60">(N)</span>
                    </button>
                    <button type="button" onClick={() => setReview('approved')} title="Tecla A"
                      className={`rounded-lg px-4 py-1.5 text-sm font-bold ${timing.review === 'approved' ? 'bg-emerald-400 text-zinc-950' : 'bg-emerald-500 text-zinc-950'}`}>
                      ✓ Aprobar <span className="opacity-60">(A)</span>
                    </button>
                  </>
                )}
              </div>
              <audio ref={audioRef} src={playUrl || undefined} controls preload="auto" className="w-full" />
              {!audioReady && audioUrl && <p className="mt-1 text-xs text-zinc-500">Preparando audio exacto…</p>}
              <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                <span className="font-mono text-zinc-200">{formatTime(time)}</span>
                <div className="flex rounded-lg bg-zinc-900 p-0.5">
                  {[['word', 'Por palabra'], ['line', 'Por línea']].map(([value, label]) => (
                    <button key={value} type="button" onClick={() => setMode(value)}
                      className={`rounded-md px-2.5 py-1 ${mode === value ? 'bg-zinc-700 text-white' : ''}`}>{label}</button>
                  ))}
                </div>
                <label className="flex items-center gap-2">
                  Adelantar resaltado
                  <input type="range" min="-0.5" max="0.5" step="0.05" value={lead} onChange={(event) => setLead(Number(event.target.value))} />
                  <span className="w-12 font-mono text-zinc-200">{lead > 0 ? '+' : ''}{lead.toFixed(2)} s</span>
                </label>
                {timing ? (
                  <span>
                    {alignedCount}/{plan.lines.length} líneas · {timing.info}
                    {spreadCount ? ` · ${spreadCount} línea(s) repartidas: revísalas` : ''}
                  </span>
                ) : (
                  <span>Sin sincronizar · {plan.windows.length ? `${plan.windows.length} secciones con tiempo` : 'sin marcadores de sección'}</span>
                )}
                {busy && <span className="text-emerald-300">{busy}</span>}
              </div>
              {fitting > 0 && <p className="text-xs text-amber-200">Ajustando {fitting} línea{fitting === 1 ? '' : 's'} marcada{fitting === 1 ? '' : 's'}…</p>}
              {message && <p className="text-xs text-amber-300">{message}</p>}
            </header>

            <div className="flex-1 overflow-y-auto px-6 py-8">
              {plan.sheet.map((section) => (
                <section key={section.title + section.lines[0].key} className="mb-8">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.25em] text-zinc-500">{section.title}</p>
                  {section.lines.map((line) => {
                    const t = timing?.lines.get(line.key);
                    const isActive = line.key === activeKey;
                    const isPast = t && Number.isFinite(t.end) && t.end < clock && !isActive;
                    const words = Array.isArray(t?.words) && t.words.length > 0 ? t.words : null;
                    return (
                      <p
                        key={line.key}
                        ref={(node) => { if (node) lineRefs.current.set(line.key, node); }}
                        onClick={() => seekTo(t?.start)}
                        className={`group cursor-pointer rounded-lg px-2 py-1.5 text-2xl font-semibold leading-snug transition-colors ${
                          marking?.key === line.key ? 'bg-amber-400/10 text-white ring-1 ring-amber-300/40' : isActive ? 'bg-white/5 text-white' : isPast ? 'text-zinc-500' : 'text-zinc-600'
                        }`}
                        title={t ? `${formatTime(t.start)} – ${formatTime(t.end)}` : 'Sin tiempo'}
                      >
                        <span className={`mr-3 inline-block w-14 text-right font-mono text-xs font-normal ${t?.spread ? 'text-amber-300' : 'text-zinc-500'}`}
                          title={t?.spread ? 'Palabras repartidas automáticamente: revisa esta línea' : t?.approx ? 'Colocada siguiendo la voz: escúchala' : undefined}>
                          {t ? formatTime(t.start) : '—'}{t?.spread ? ' ⚠' : t?.approx ? ' ≈' : t?.manual ? ' ✎' : ''}
                        </span>
                        {mode === 'word' && words && isActive
                          ? words.map((word, wordIndex) => {
                            // Karaoke: sung words turn green; the word being sung is
                            // green and underlined (also the last word of the line).
                            const nextStart = words[wordIndex + 1]?.s ?? Infinity;
                            const state = word.s > clock ? 'future' : clock < nextStart ? 'current' : 'past';
                            return (
                              <span key={wordIndex} className={
                                state === 'future'
                                  ? 'text-zinc-500'
                                  : state === 'current'
                                    ? 'text-emerald-300 underline decoration-emerald-400 decoration-4 underline-offset-8'
                                    : 'text-emerald-300'
                              }>
                                {word.w}{' '}
                              </span>
                            );
                          })
                          : line.text}
                        {timing && (
                          <button type="button"
                            onClick={(event) => { event.stopPropagation(); openMarking(line); }}
                            className={`ml-3 rounded-md border px-2 py-0.5 align-middle text-xs font-normal ${
                              t?.spread || t?.approx
                                ? 'border-amber-300/60 text-amber-200'
                                : 'border-white/10 text-zinc-500 opacity-0 hover:opacity-100 group-hover:opacity-100'
                            } ${marking?.key === line.key ? 'opacity-100' : ''}`}>
                            ✎ Marcar
                          </button>
                        )}
                        {Number.isFinite(t?.offBy) && (
                          <span className="ml-2 inline-flex items-center gap-1 align-middle text-xs font-normal" onClick={(event) => event.stopPropagation()}>
                            <span className="rounded-md bg-orange-500/15 px-2 py-0.5 text-orange-200"
                              title="Comparada con la voz, esta línea marcada a mano parece corrida">
                              {Math.abs(t.offBy) <= 1.5
                                ? `corrida ${t.offBy > 0 ? 'temprano' : 'tarde'} ${Math.abs(t.offBy).toFixed(2)} s`
                                : '¿corrida? márcala de nuevo'}
                            </span>
                            {Math.abs(t.offBy) <= 1.5 && (
                              <button type="button" onClick={() => fixShift(line.key, line.text)}
                                className="rounded-md border border-orange-400/60 px-2 py-0.5 text-orange-200">Corregir</button>
                            )}
                            <button type="button" onClick={() => dismissShift(line.key, line.text)}
                              className="rounded-md border border-white/10 px-2 py-0.5 text-zinc-400">Está bien</button>
                          </span>
                        )}
                      </p>
                    );
                  })}
                </section>
              ))}
            </div>
            {marking && (
              <div className="border-t border-amber-300/30 bg-zinc-900 px-6 py-4">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  <span className="font-bold uppercase tracking-widest text-amber-200">
                    {marking.lineStart == null ? 'Marcando línea' : `Línea abierta en ${formatTime(marking.lineStart)}`}
                  </span>
                  {marking.lineStart == null ? (
                    <span>Pulsa <b className="text-white">L</b> cuando empiece esta línea, o <b className="text-white">M</b> en cada palabra para dejarla exacta: al terminar la línea pasa sola a la siguiente y sigues con <b className="text-white">M</b>. <b className="text-white">Esc</b> = parar.</span>
                  ) : (
                    <span>
                      Pulsa <b className="text-white">L</b> cuando empiece la siguiente línea
                      {(() => { const i = plan.lines.findIndex((l) => l.key === marking.key); const n = plan.lines[i + 1]; return n ? <> («<span className="text-zinc-200">{n.text}</span>»)</> : null; })()}
                      : el programa ajusta las palabras entre tus dos toques y sigues con la próxima. <b className="text-white">Enter</b> = terminar aquí, <b className="text-white">Esc</b> = parar sin marcar esta.
                    </span>
                  )}
                </div>
                <p className="mb-3 text-2xl font-semibold">
                  {marking.words.map((word, i) => (
                    <span key={i} className={
                      i < marking.taps.length ? 'text-emerald-300'
                        : i === marking.taps.length ? 'text-white underline decoration-amber-300 decoration-4 underline-offset-8'
                          : 'text-zinc-500'
                    }>{word}{' '}</span>
                  ))}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={markLineStart} disabled={marking.busy || marking.taps.length > 0}
                    className="rounded-lg bg-amber-300 px-4 py-2 text-sm font-bold text-zinc-950 disabled:opacity-40">
                    {marking.lineStart == null ? 'Aquí empieza la línea (L)' : 'Empieza la siguiente (L)'}
                  </button>
                  {marking.lineStart != null && (
                    <button type="button" onClick={finishMarking}
                      className="rounded-lg border border-amber-300/60 px-3 py-2 text-sm font-bold text-amber-200">Terminar aquí (Enter)</button>
                  )}
                  <button type="button" onClick={markWord} disabled={marking.busy || marking.lineStart != null}
                    className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-bold text-zinc-950 disabled:opacity-40">
                    Palabra {Math.min(marking.taps.length + 1, marking.words.length)}/{marking.words.length} (M)
                  </button>
                  <button type="button" onClick={() => setMarking(undoMarkingTap(marking))} disabled={!marking.taps.length && marking.lineStart == null && !marking.prevWords}
                    className="rounded-lg border border-white/15 px-3 py-2 text-sm text-white disabled:opacity-40">Deshacer (⌫)</button>
                  <button type="button" onClick={replayMarking}
                    className="rounded-lg border border-white/15 px-3 py-2 text-sm text-white">↺ Volver a escuchar</button>
                  <div className="flex rounded-lg bg-zinc-800 p-0.5 text-xs">
                    {[1, 0.75, 0.5].map((value) => (
                      <button key={value} type="button" onClick={() => setRate(value)}
                        className={`rounded-md px-2.5 py-1.5 ${rate === value ? 'bg-zinc-600 text-white' : 'text-zinc-400'}`}>{value === 1 ? 'Normal' : `${value}×`}</button>
                    ))}
                  </div>
                  <button type="button" onClick={() => setMarking(null)}
                    className="ml-auto rounded-lg px-3 py-2 text-sm text-zinc-400">Cancelar (Esc)</button>
                  {marking.busy && <span className="text-xs text-amber-200">Colocando palabras…</span>}
                  {marking.done > 0 && <span className="text-xs text-emerald-300">{marking.done} marcada{marking.done === 1 ? '' : 's'}</span>}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
