import { createLiveDirectorSaveQueue } from '../../utils/liveDirectorSaveQueue';
import { getLiveDirectorSongArtworkUrl } from '../../utils/songArtwork.js';
import { applyBetaSongCalibration, applyBetaSessionCalibration, betaClickGrid } from '../../utils/liveDirectorBetaCalibration';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { screenWakeLockService } from '../../services/ScreenWakeLockService';
import { LiveDirectorView } from './LiveDirectorView';
import { useLiveDirectorSyncTransmitter } from '../../hooks/useLiveDirectorSyncTransmitter';
import { resolveFetchableAudioUrl } from '../../lib/audio-playback';
import {
  buildLiveDirectorSectionsFromMarkers,
  normalizePersistedLiveDirectorSession,
  resolveLiveDirectorSessionSections,
  shouldRefreshLiveDirectorSession,
} from '../../utils/liveDirectorSongSession';
import {
  readEventArrangementForRehearsal,
  readEventMixForRehearsal,
  readSongSessionForRehearsal,
} from '../../utils/rehearsalDeviceData';
import {
  applyLiveDirectorEventMix,
  buildLiveDirectorEventMix,
  clearPendingLiveDirectorEventMixIfMatching,
  fetchLiveDirectorEventMixPermission,
  liveDirectorEventMixSignature,
  normalizeLiveDirectorEventMix,
  readPendingLiveDirectorEventMix,
  saveLiveDirectorEventMix,
  stagePendingLiveDirectorEventMix,
} from '../../utils/liveDirectorEventMix';
import { getPadUrlForSongKey } from '../../utils/padAudio';
import { applyEventKey, clearEventKey, discardUnfinishedEventKey, EVENT_KEY_MP3_ID, isEventKeyFresh, isTransposableTrack, parseSongKey, readEventKey, requestEventKeyUpload, saveEventKey } from '../../utils/liveDirectorEventKey';
import {
  isNativeLiveDirectorEngineAvailable,
  NativeLiveDirectorEngine,
} from '../../services/NativeLiveDirectorEnginePlugin';
import { shouldRunLiveDirectorFullFileWebPrewarm } from '../../utils/liveDirectorPreloadPolicy';
import { parseChordProMetadata } from '../../utils/chordProAuthoring.js';
import { sheetSectionIndexAtTime } from '../../utils/sheetSectionAlignment';
import { nextAnnouncedSection } from '../../utils/liveSectionLead.js';
import {
  buildLiveDirectorFallbackTempoConfig,
  createLiveDirectorManualSong,
  getManualMeterLabel,
  getRemainingManualSongSlots,
  hasPlayableLiveDirectorSession,
  isManualTempoSong,
  readLiveDirectorManualSongs,
  writeLiveDirectorManualSongs,
} from '../../utils/liveDirectorManualSongs';

const CACHE_NAME = 'repertorio-offline-cache-v1';
const NEXT_SONG_WEB_PRELOAD_TRACK_LIMIT = 9;
const NEXT_SONG_IOS_PRELOAD_TRACK_LIMIT = 13;
const NEXT_SONG_WEB_PRELOAD_START_DELAY_MS = 2500;
const NEXT_SONG_WEB_PRELOAD_GAP_MS = 900;
const NEXT_SONG_IOS_PRELOAD_START_DELAY_MS = 3500;
const NEXT_SONG_IOS_PRELOAD_GAP_SECONDS = 2;
const ENABLE_AUTO_OFFLINE_CACHE = false;
const AUDIO_SOURCE_URL_RE = /^(https?:\/\/|\/).+\.(mp3|wav|m4a|aac|ogg|flac)(\?.*)?$/i;
const PRELOAD_PAD_TRACK_ID = '__preload-pad__';
const PRELOAD_STEM_PRIORITY_RULES = [
  { rank: 0, pattern: /\b(click|metronom[oe]?)\b/i },
  { rank: 1, pattern: /\b(gu[ií]a|guide|cue|count[- ]?in|count)\b/i },
  { rank: 2, pattern: /\b(bater[ií]a|drum|kick|snare|toms?|overhead|cymbal|hi-?hat|hat|percu)/i },
  { rank: 3, pattern: /\b(bajo|bass)\b/i },
  { rank: 4, pattern: /\b(voz|lead|vocal|voice|singer)\b/i },
  { rank: 5, pattern: /\b(coros?|backing|bv|harmon[ií]a|harmony)\b/i },
  { rank: 6, pattern: /\b(piano|keys?|rhodes|organ[oa]?|synth|wurl)\b/i },
  { rank: 7, pattern: /\b(guit(arra)?|gtr|ac[uú]stica|el[eé]ctrica)\b/i },
  { rank: 8, pattern: /\b(pad|strings?|cuerda|orchestr|viol)/i },
  { rank: 9, pattern: /\b(fx|sfx|efecto|effect)/i },
];

const resolveSongId = (song) => String(song?.id || '').trim();
const isAudioSourceUrl = (value = '') => AUDIO_SOURCE_URL_RE.test(String(value || '').trim());
const isSafariWebBrowser = () => {
  if (typeof navigator === 'undefined') return false;
  const userAgent = navigator.userAgent || '';
  return /Safari/i.test(userAgent) && !/Chrome|Chromium|CriOS|Edg/i.test(userAgent);
};
const wait = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) {
    reject(new DOMException('Preload cancelled', 'AbortError'));
    return;
  }

  const timeoutId = window.setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => {
    window.clearTimeout(timeoutId);
    reject(new DOMException('Preload cancelled', 'AbortError'));
  }, { once: true });
});

const preloadStemPriorityRank = (track) => {
  const haystack = `${track?.name || ''} ${track?.id || ''}`.toLowerCase();
  for (const rule of PRELOAD_STEM_PRIORITY_RULES) {
    if (rule.pattern.test(haystack)) return rule.rank;
  }
  return 10;
};

const selectPreloadTracks = (tracks, limit) => {
  const safeLimit = Math.max(1, Math.floor(Number(limit) || tracks.length || 1));
  if (!Array.isArray(tracks) || tracks.length <= safeLimit) {
    return tracks || [];
  }

  const ranked = tracks
    .map((track, index) => ({ track, index, rank: preloadStemPriorityRank(track) }))
    .sort((a, b) => (a.rank - b.rank) || (a.index - b.index));
  const kept = ranked.slice(0, safeLimit);
  kept.sort((a, b) => a.index - b.index);
  return kept.map((entry) => entry.track);
};

const normalizePreloadTrack = (track, index) => {
  const url = String(track?.url || '').trim();
  if (!url) return null;

  return {
    id: String(track?.id || `preload-${index}-${url}`).trim(),
    name: String(track?.name || track?.sourceFileName || `Stem ${index + 1}`).trim(),
    url,
    iosUrl: String(track?.iosUrl || '').trim() || undefined,
    nativeUrl: String(track?.nativeUrl || '').trim() || undefined,
    optimizedUrl: String(track?.optimizedUrl || '').trim() || undefined,
    cafUrl: String(track?.cafUrl || '').trim() || undefined,
    pcmUrl: String(track?.pcmUrl || '').trim() || undefined,
    volume: Number.isFinite(Number(track?.volume)) ? Number(track.volume) : 1,
    isMuted: Boolean(track?.isMuted),
    enabled: track?.enabled !== false,
    sourceFileName: String(track?.sourceFileName || '').trim() || undefined,
    outputRoute: String(track?.outputRoute || '').trim() || undefined,
  };
};

const normalizePlaybackSourceEntry = (entry, index, fallbackKind = 'sequence') => {
  if (!entry) return null;

  if (typeof entry === 'string') {
    const trimmedValue = entry.trim();
    if (!isAudioSourceUrl(trimmedValue)) return null;

    return {
      id: `${fallbackKind}-${index}-${trimmedValue}`,
      label: fallbackKind === 'original' ? 'Musica original' : `Secuencia ${index + 1}`,
      url: trimmedValue,
      kind: fallbackKind,
    };
  }

  if (typeof entry === 'object') {
    const rawUrl = String(entry.url || entry.src || entry.href || entry.link || '').trim();
    if (!isAudioSourceUrl(rawUrl)) return null;

    const kind = String(entry.kind || entry.type || fallbackKind || 'sequence').trim().toLowerCase() === 'original'
      ? 'original'
      : 'sequence';
    const label = String(
      entry.label || entry.name || entry.title || (kind === 'original' ? 'Musica original' : `Secuencia ${index + 1}`),
    ).trim();

    return {
      id: String(entry.id || `${kind}-${index}-${rawUrl}`),
      label,
      url: rawUrl,
      kind,
    };
  }

  return null;
};

const parseSequenceSourceEntries = (rawValue = '') => {
  const source = String(rawValue || '').trim();
  if (!source) return [];

  if (source.startsWith('[') || source.startsWith('{')) {
    try {
      const parsedValue = JSON.parse(source);
      return Array.isArray(parsedValue) ? parsedValue : parsedValue && typeof parsedValue === 'object' ? [parsedValue] : [];
    } catch {
      return [];
    }
  }

  if (isAudioSourceUrl(source)) {
    return [source];
  }

  return source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [maybeLabel, ...rest] = line.split('|');
      return rest.length === 0 ? line : { label: maybeLabel.trim(), url: rest.join('|').trim() };
    });
};

const buildLegacySequenceSession = (song) => {
  const rawSequenceSources = song?.linkSecuencias || song?.link_secuencias || '';
  const normalizedEntries = parseSequenceSourceEntries(rawSequenceSources)
    .map((entry, index) => normalizePlaybackSourceEntry(entry, index, 'sequence'))
    .filter(Boolean);

  const firstSequence = normalizedEntries[0];
  if (!firstSequence) {
    return null;
  }

  return {
    version: 1,
    songId: resolveSongId(song),
    songTitle: String(song?.title || song?.titulo || '').trim(),
    mode: 'sequence',
    sectionOffsetSeconds: 0,
    folder: '',
    manifestUrl: '',
    updatedAt: '',
    tracks: [
      {
        id: 'sequence-main',
        name: firstSequence.label || 'Secuencia',
        url: firstSequence.url,
        volume: 1,
        isMuted: false,
      },
    ],
    unmatchedFiles: [],
  };
};

const resolveSongSession = (song, sessionOverride = null) => {
  const songId = resolveSongId(song);
  const songTitle = String(song?.title || song?.titulo || '').trim();

  return applyBetaSessionCalibration(songId, normalizePersistedLiveDirectorSession(sessionOverride || song?.multitrackSession || null, {
    songId,
    songTitle,
  }) || buildLegacySequenceSession(song));
};

const buildSongCacheUrls = (song, sessionOverride = null) => {
  if (!song) return [];

  const audioUrl = typeof song?.mp3 === 'string' ? song.mp3.trim() : '';
  const padUrl = getPadUrlForSongKey(song?.originalKey || song?.key);
  const session = resolveSongSession(song, sessionOverride);
  const sessionUrls = Array.isArray(session?.tracks)
    ? session.tracks.map((track) => String(track?.url || '').trim()).filter(Boolean)
    : [];

  return Array.from(new Set([audioUrl, padUrl, ...sessionUrls].filter(Boolean)));
};

const buildSongPreloadTracks = (song, sessionOverride = null, { limit = 11, includePad = true } = {}) => {
  if (!song) return [];

  const session = resolveSongSession(song, sessionOverride);
  const sessionTracks = Array.isArray(session?.tracks)
    ? session.tracks
      .filter((track) => track?.enabled !== false)
      .map(normalizePreloadTrack)
      .filter(Boolean)
    : [];
  const fallbackAudioUrl = typeof song?.mp3 === 'string' ? song.mp3.trim() : '';
  const sourceTracks = sessionTracks.length > 0 || !fallbackAudioUrl
    ? sessionTracks
    : [{
      id: 'preload-main-audio',
      name: 'Audio principal',
      url: fallbackAudioUrl,
      nativeUrl: fallbackAudioUrl,
      volume: 1,
      isMuted: false,
      enabled: true,
    }];
  const selectedTracks = selectPreloadTracks(sourceTracks, limit);
  const padUrl = includePad ? getPadUrlForSongKey(song?.originalKey || song?.key) : '';

  if (!padUrl) {
    return selectedTracks;
  }

  return [
    ...selectedTracks,
    {
      id: PRELOAD_PAD_TRACK_ID,
      name: 'Pad siguiente',
      url: padUrl,
      nativeUrl: padUrl,
      volume: 0,
      isMuted: false,
      enabled: true,
    },
  ];
};

const hasPreloadableMultitrackSession = (song, sessionOverride = null) => {
  const session = resolveSongSession(song, sessionOverride);
  return Array.isArray(session?.tracks) && session.tracks.some((track) => (
    track?.enabled !== false && String(track?.url || '').trim()
  ));
};

const findNextPreloadableSong = (songs, startIndex, sessionOverrides) => {
  for (let index = startIndex + 1; index < songs.length; index += 1) {
    const song = songs[index];
    const songId = resolveSongId(song);
    if (!song || !songId) continue;
    if (hasPreloadableMultitrackSession(song, sessionOverrides[songId])) {
      return { song, songId };
    }
  }

  return { song: null, songId: '' };
};

const cacheUrlIfNeeded = async (cache, url, signal) => {
  const cached = await cache.match(url);
  if (cached) {
    return 'hit';
  }

  const response = await fetch(url, { cache: 'force-cache', signal });
  if (response.ok || response.type === 'opaque') {
    await cache.put(url, response.clone());
    return 'stored';
  }

  return 'skipped';
};

const buildQueueSongs = (songs, listedEventKeys = {}) =>
  songs
    .map((song) => ({
      id: resolveSongId(song),
      title: String(song?.title || song?.titulo || 'Cancion').trim() || 'Cancion',
      subtitle: isManualTempoSong(song)
        ? [
          `${Math.round(Number(song?.bpm) || 0)} BPM`,
          getManualMeterLabel(song.manualTempo),
          String(listedEventKeys[resolveSongId(song)]?.targetKey || song?.originalKey || song?.key || '').trim(),
        ].filter(Boolean).join(' · ')
        : [String(song?.artist || '').trim(), String(listedEventKeys[resolveSongId(song)]?.targetKey || song?.originalKey || song?.key || '').trim()].filter(Boolean).join(' · '),
      mp3: String(song?.mp3 || '').trim(),
      artworkUrl: getLiveDirectorSongArtworkUrl(song),
      kind: String(song?.kind || '').trim() || undefined,
      manualTempo: isManualTempoSong(song) ? song.manualTempo : undefined,
    }));

export default function ModoEnsayoDirector({
  playlist = [],
  contextTitle = 'Modo Ensayo',
  eventId = '',
  playlistId = '',
  onExit,
  listedEventKeys = {},
  onEventKeyChange,
}) {
  const realEnsayoSongs = useMemo(
    () =>
      (Array.isArray(playlist) ? playlist : []).filter((song) => {
        const hasMp3 = typeof song?.mp3 === 'string' && song.mp3.trim() !== '';
        const hasSession = Boolean(song?.multitrackSession?.tracks?.length);
        const hasLegacySequence = Boolean(buildLegacySequenceSession(song)?.tracks?.length);
        return hasMp3 || hasSession || hasLegacySequence;
      }).map(applyBetaSongCalibration),
    [playlist],
  );
  const manualSongStorageScope = useMemo(
    () => String(eventId || playlistId || 'local'),
    [eventId, playlistId],
  );
  const [manualSongs, setManualSongs] = useState([]);
  const [manualSongsStorageReady, setManualSongsStorageReady] = useState(false);
  const visibleManualSongs = useMemo(
    () => manualSongs.slice(
      0,
      getRemainingManualSongSlots(realEnsayoSongs.length, 0),
    ),
    [manualSongs, realEnsayoSongs.length],
  );
  const ensayoSongs = useMemo(
    () => [...realEnsayoSongs, ...visibleManualSongs],
    [realEnsayoSongs, visibleManualSongs],
  );
  const [activeSongIndex, setActiveSongIndex] = useState(0);
  const [autoPlayRequest, setAutoPlayRequest] = useState(null);
  const [downloadStatus, setDownloadStatus] = useState({ active: false, progress: 0, total: 0, done: false });
  const [sessionOverrides, setSessionOverrides] = useState({});
  const [mixPermission, setMixPermission] = useState({ eventId: '', allowed: false });
  const canSaveEventMix = mixPermission.eventId === eventId && mixPermission.allowed;
  useEffect(() => {
    let cancelled = false;
    setMixPermission({ eventId: '', allowed: false });
    if (eventId) void fetchLiveDirectorEventMixPermission(eventId).then(allowed => { if (!cancelled) setMixPermission({ eventId, allowed }); }).catch(() => {});
    return () => { cancelled = true; };
  }, [eventId]);
  const [eventMixOverrides, setEventMixOverrides] = useState({});
  const [eventMixLoadedSongIds, setEventMixLoadedSongIds] = useState(() => new Set());
  const [eventMixSaveStates, setEventMixSaveStates] = useState({});
  const playbackSnapshotRef = useRef({
    songId: '',
    sectionIndex: 0,
    currentTime: 0,
    currentTimeRaw: 0,
    sectionOffsetSeconds: 0,
    isPlaying: false,
  });
  const autoCacheStartedRef = useRef(false);
  const prewarmedSongIdsRef = useRef(new Set());
  const prewarmInFlightUrlsRef = useRef(new Set());
  const eventMixSaveQueueRef = useRef(null);
  const eventMixSaveVersionsRef = useRef({});
  const eventMixStatusTimersRef = useRef(new Map());
  const eventMixRetryTimerRef = useRef(null);
  const queueSelectionTokenRef = useRef(0);
  useEffect(() => { queueSelectionTokenRef.current += 1; setAutoPlayRequest(null); }, [eventId]);
  const takeoverCancelButtonRef = useRef(null);
  const {
    broadcastState,
    cancelTakeover,
    confirmTakeover,
    isBroadcasting,
    sendSectionChange,
    statusNotice: syncStatusNotice,
    takeoverPromptOpen,
    toggleBroadcasting,
  } = useLiveDirectorSyncTransmitter({ eventId, playlistId });

  useEffect(() => {
    setManualSongsStorageReady(false);
    const storedSongs = readLiveDirectorManualSongs(
      manualSongStorageScope,
      realEnsayoSongs.length,
    );
    setManualSongs(storedSongs);
    setManualSongsStorageReady(true);
  }, [manualSongStorageScope, realEnsayoSongs.length]);

  useEffect(() => {
    if (!manualSongsStorageReady) return;
    writeLiveDirectorManualSongs(manualSongStorageScope, manualSongs);
  }, [manualSongsStorageReady, manualSongStorageScope, manualSongs]);

  const safeActiveSongIndex = Math.max(0, Math.min(activeSongIndex, Math.max(ensayoSongs.length - 1, 0)));
  const activeSong = ensayoSongs[safeActiveSongIndex] || null;
  const activeSongId = resolveSongId(activeSong);
  const activeSongIsManual = isManualTempoSong(activeSong);
  const activePersistedSongId = activeSongIsManual ? '' : activeSongId;
  const activeSongSessionSource = activePersistedSongId
    ? sessionOverrides[activePersistedSongId] || activeSong?.multitrackSession || null
    : null;
  const activeEventMix = activePersistedSongId
    ? eventMixOverrides[activePersistedSongId] || null
    : null;
  // Tono de esta canción en este evento (copia transportada; la original no se toca).
  const [eventKeys, setEventKeys] = useState({});
  const eventKeyState = activePersistedSongId ? eventKeys[activePersistedSongId] : null;
  const activeEventKey = eventKeyState?.key || null;
  const activeSourceSession = useMemo(() => resolveSongSession(activeSong, activeSongSessionSource), [activeSong, activeSongSessionSource]);
  const activeSongSession = useMemo(
    () => applyEventKey(applyLiveDirectorEventMix(activeSourceSession, activeEventMix), activeEventKey),
    [activeEventMix, activeSourceSession, activeEventKey],
  );
  const activeKeyApplied = isEventKeyFresh(activeSourceSession, activeEventKey);
  // Se anuncia en la transmisión solo cuando ya se sabe el tono de la canción activa.
  const announcedEventKey = eventKeyState ? (activeKeyApplied ? activeEventKey.targetKey : '') : undefined;
  const activeSongHasSequence = hasPlayableLiveDirectorSession(activeSongSession);
  const activeSongMeter = useMemo(() => (
    String(activeSong?.meter || activeSong?.metrica || '').trim()
      || parseChordProMetadata(activeSong?.chordpro || '').meter
      || ''
  ), [activeSong?.chordpro, activeSong?.meter, activeSong?.metrica]);
  const fallbackTempoConfig = useMemo(() => (
    !activeSongIsManual && activePersistedSongId && !activeSongHasSequence
      ? buildLiveDirectorFallbackTempoConfig({
        songId: activePersistedSongId,
        bpm: activeSong?.bpm,
        meter: activeSongMeter,
      })
      : null
  ), [
    activePersistedSongId,
    activeSong?.bpm,
    activeSongHasSequence,
    activeSongIsManual,
    activeSongMeter,
  ]);
  const activeSongUsesTempoFallback = Boolean(fallbackTempoConfig);
  const activeSongSections = useMemo(
    // Sin tiempos marcados va una lista vacía: con undefined, la vista dibuja sus secciones de ejemplo.
    () => activeSongIsManual
      ? []
      : resolveLiveDirectorSessionSections(activeSongSession, buildLiveDirectorSectionsFromMarkers(activeSong?.sectionMarkers || [])) || [],
    [activeSong?.sectionMarkers, activeSongSession, activeSongIsManual],
  );
  const queueSongs = useMemo(
    () => buildQueueSongs(ensayoSongs, listedEventKeys),
    [ensayoSongs, listedEventKeys],
  );
  const remainingManualSongSlots = getRemainingManualSongSlots(
    realEnsayoSongs.length,
    manualSongs.length,
  );
  const operationalChips = useMemo(() => {
    const liveStatus = broadcastState === 'active'
      ? { value: 'Enviando', tone: 'success', active: true }
      : broadcastState === 'occupied'
        ? { value: 'Ocupado', tone: 'info', active: false }
        : broadcastState === 'checking'
          ? { value: 'Espera', tone: 'info', active: false }
          : broadcastState === 'unavailable'
            ? { value: 'Sin red', tone: 'neutral', active: false }
            : { value: 'Local', tone: 'neutral', active: false };
    const chips = [
      {
        id: 'sync',
        label: 'LIVE',
        ...liveStatus,
      },
    ];

    if (ENABLE_AUTO_OFFLINE_CACHE && downloadStatus.active) {
      chips.unshift({
        id: 'offline',
        label: 'Cache',
        value: `${downloadStatus.progress}/${downloadStatus.total}`,
        tone: 'neutral',
        active: false,
      });
    }

    return chips;
  }, [broadcastState, downloadStatus.active, downloadStatus.done, downloadStatus.progress, downloadStatus.total]);

  const hasEventMixContext = Boolean(String(eventId || '').trim() && String(playlistId || '').trim());
  useEffect(() => {
    if (!hasEventMixContext || !activePersistedSongId) return undefined;
    let cancelled = false;
    void readEventKey(eventId, activePersistedSongId).then(state => { if (!cancelled) setEventKeys(previous => ({ ...previous, [activePersistedSongId]: state })); });
    return () => { cancelled = true; };
  }, [hasEventMixContext, eventId, activePersistedSongId]);
  const songOriginalKey = String(activeSong?.originalKey || activeSong?.key || '').trim();
  const eventKeyControl = useMemo(() => {
    const tracks = activeSourceSession?.tracks || [];
    // El permiso lo decide el servidor; quien no lo tiene no ve el control.
    if (!hasEventMixContext || !eventKeyState?.canEdit || !parseSongKey(songOriginalKey) || !tracks.length) return null;
    const moved = tracks.filter(isTransposableTrack), songId = activePersistedSongId;
    if (!moved.length) return null;
    const songMp3 = String(activeSong?.mp3 || '').trim();
    return {
      originalKey: songOriginalKey, eventKey: activeKeyApplied ? activeEventKey : null,
      moved: [...moved.map(track => track.name || track.id), ...(songMp3 ? ['MP3 de ensayo'] : [])], kept: tracks.filter(track => !isTransposableTrack(track)).map(track => track.name || track.id),
      onRestore: async () => { await clearEventKey(eventId, songId); setEventKeys(previous => ({ ...previous, [songId]: { ...previous[songId], key: null } })); onEventKeyChange?.(); },
      onPrepare: async (semitones, targetKey, onProgress, signal) => {
        const { transposeTracks } = await import('../../utils/eventKeyProcessor');
        const uploaded = [], total = moved.length + (songMp3 ? 1 : 0);
        const upload = async (track, m4a) => {
          const { uploadUrl, key } = await requestEventKeyUpload(eventId, songId, semitones, track.id);
          const response = await fetch(uploadUrl, { method: 'PUT', body: m4a, headers: { 'Content-Type': 'audio/mp4' }, signal });
          if (!response.ok) throw new Error(`No se pudo subir la pista «${track.name || track.id}».`);
          return key;
        };
        let mp3 = null;
        try {
          await transposeTracks(moved, semitones, { signal, onProgress: progress => onProgress({ ...progress, total }), deliver: async (track, m4a) => {
            uploaded.push({ id: track.id, key: await upload(track, m4a), sourceUrl: track.url });
          } });
          // El MP3 va de último y no detiene el cambio: si falla, la secuencia cambia igual y el MP3 suena original.
          if (songMp3) {
            const url = resolveFetchableAudioUrl(songMp3, { origin: window.location.origin, preferSameOrigin: true });
            await transposeTracks([{ id: EVENT_KEY_MP3_ID, name: 'MP3 de ensayo', url }], semitones, {
              signal, onProgress: progress => onProgress({ ...progress, index: moved.length, total }),
              deliver: async (track, m4a) => { mp3 = { key: await upload(track, m4a), sourceUrl: songMp3 }; },
            }).catch((error) => {
              if (signal?.aborted) throw error;
              console.warn('[ModoEnsayoDirector] No se pudo transportar el MP3.', error);
            });
          }
          const key = await saveEventKey(eventId, songId, { semitones, targetKey, originalKey: songOriginalKey, tracks: uploaded, mp3 });
          setEventKeys(previous => ({ ...previous, [songId]: { ...previous[songId], key } }));
          onEventKeyChange?.();
        } catch (error) {
          // Nada a medias en R2: el tono que ya estaba sigue sonando.
          if (uploaded.length || mp3) await discardUnfinishedEventKey(eventId, songId);
          throw error;
        }
      },
    };
  }, [activeSourceSession, activeEventKey, activeKeyApplied, activeSong?.mp3, eventKeyState?.canEdit, hasEventMixContext, songOriginalKey, eventId, activePersistedSongId]);
  const activeEventMixSaveStatus = eventMixSaveStates[activePersistedSongId] || 'idle';
  const isActiveEventMixLoading = Boolean(
    hasEventMixContext
      && activePersistedSongId
      && activeSongHasSequence
      && !eventMixLoadedSongIds.has(activePersistedSongId),
  );

  useEffect(() => () => {
    eventMixStatusTimersRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
    eventMixStatusTimersRef.current.clear();
    if (eventMixRetryTimerRef.current !== null) {
      window.clearTimeout(eventMixRetryTimerRef.current);
      eventMixRetryTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!takeoverPromptOpen) return undefined;
    const focusFrame = window.requestAnimationFrame(() => {
      takeoverCancelButtonRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(focusFrame);
  }, [takeoverPromptOpen]);

  useEffect(() => {
    if (!activePersistedSongId) {
      return;
    }

    let cancelled = false;

    const refreshPersistedSession = async () => {
      try {
        const fetchedSession = (await readSongSessionForRehearsal(activePersistedSongId)).value;
        if (cancelled || !fetchedSession?.tracks?.length) {
          return;
        }

        setSessionOverrides((previous) => {
          const currentSession = previous[activePersistedSongId] || activeSong?.multitrackSession || null;
          if (!shouldRefreshLiveDirectorSession(currentSession, fetchedSession)) {
            return previous;
          }

          return {
            ...previous,
            [activePersistedSongId]: fetchedSession,
          };
        });
      } catch (error) {
        if (!cancelled) {
          console.warn('[ModoEnsayoDirector] No se pudo refrescar la sesion multitrack guardada.', error);
        }
      }
    };

    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshPersistedSession();
    };
    void refreshPersistedSession();
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [activePersistedSongId, activeSong?.multitrackSession]);

  useEffect(() => {
    if (
      !hasEventMixContext
      || !activePersistedSongId
      || !activeSongHasSequence
      || eventMixLoadedSongIds.has(activePersistedSongId)
    ) return;

    const pending = canSaveEventMix ? readPendingLiveDirectorEventMix({
      eventId,
      songId: activePersistedSongId,
    }) : null;
    if (pending?.mix) {
      setEventMixOverrides((previous) => ({
        ...previous,
        [activePersistedSongId]: pending.mix,
      }));
      setEventMixLoadedSongIds((previous) => {
        if (previous.has(activePersistedSongId)) return previous;
        const next = new Set(previous);
        next.add(activePersistedSongId);
        return next;
      });
      setEventMixSaveStates((previous) => ({ ...previous, [activePersistedSongId]: 'saving' }));
      return;
    }

    let cancelled = false;
    void readEventMixForRehearsal(eventId, activePersistedSongId)
      .then(({ value: fetchedMix }) => {
        if (cancelled || !fetchedMix) return;
        setEventMixOverrides((previous) => {
          const currentMix = previous[activePersistedSongId] || null;
          if (liveDirectorEventMixSignature(currentMix) === liveDirectorEventMixSignature(fetchedMix)) {
            return previous;
          }
          return { ...previous, [activePersistedSongId]: fetchedMix };
        });
      })
      .catch((error) => {
        if (!cancelled) {
          console.warn('[ModoEnsayoDirector] No se pudo refrescar la mezcla del evento.', error);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setEventMixLoadedSongIds((previous) => {
            if (previous.has(activePersistedSongId)) return previous;
            const next = new Set(previous);
            next.add(activePersistedSongId);
            return next;
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activePersistedSongId, activeSongHasSequence, eventId, eventMixLoadedSongIds, hasEventMixContext, canSaveEventMix]);

  useEffect(() => {
    screenWakeLockService.setRequested('modo-ensayo-director', true);
    return () => {
      screenWakeLockService.setRequested('modo-ensayo-director', false);
    };
  }, []);

  useEffect(() => {
    if (ensayoSongs.length === 0) {
      return;
    }

    setActiveSongIndex((previous) => Math.max(0, Math.min(previous, ensayoSongs.length - 1)));
  }, [ensayoSongs.length]);

  useEffect(() => {
    if (!ENABLE_AUTO_OFFLINE_CACHE) {
      return;
    }

    if (ensayoSongs.length === 0 || autoCacheStartedRef.current || typeof window === 'undefined' || !('caches' in window)) {
      return;
    }

    autoCacheStartedRef.current = true;
    let cancelled = false;

    const cacheSetlist = async () => {
      const audiosToCache = Array.from(
        new Set(
          ensayoSongs.flatMap((song) => buildSongCacheUrls(song)),
        ),
      );

      if (audiosToCache.length === 0) {
        setDownloadStatus({ active: false, progress: 0, total: 0, done: false });
        return;
      }

      setDownloadStatus({ active: true, progress: 0, total: audiosToCache.length, done: false });

      try {
        const cache = await window.caches.open(CACHE_NAME);
        let progress = 0;

        for (const url of audiosToCache) {
          if (cancelled) {
            return;
          }

          try {
            await cacheUrlIfNeeded(cache, url);
          } catch (error) {
            console.warn('[ModoEnsayoDirector] No se pudo cachear recurso.', url, error);
          }

          progress += 1;
          setDownloadStatus((previous) => ({ ...previous, progress }));
        }

        if (!cancelled) {
          setDownloadStatus((previous) => ({ ...previous, active: false, done: true }));
        }
      } catch (error) {
        console.warn('[ModoEnsayoDirector] Fallo el cache offline.', error);
        if (!cancelled) {
          setDownloadStatus({ active: false, progress: 0, total: 0, done: false });
        }
      }
    };

    void cacheSetlist();

    return () => {
      cancelled = true;
    };
  }, [ensayoSongs]);

  useEffect(() => {
    if (
      ensayoSongs.length === 0 ||
      typeof window === 'undefined' ||
      !isNativeLiveDirectorEngineAvailable()
    ) {
      return;
    }

    const { song: nextSong, songId: nextSongId } = findNextPreloadableSong(
      ensayoSongs,
      safeActiveSongIndex,
      sessionOverrides,
    );

    if (!nextSong || !nextSongId || prewarmedSongIdsRef.current.has(nextSongId)) {
      return;
    }

    const abortController = new AbortController();
    let cancelled = false;

    const preloadNextSongNative = async () => {
      try {
        await wait(NEXT_SONG_IOS_PRELOAD_START_DELAY_MS, abortController.signal);

        const preloadTracks = buildSongPreloadTracks(nextSong, sessionOverrides[nextSongId], {
          limit: NEXT_SONG_IOS_PRELOAD_TRACK_LIMIT,
          includePad: true,
        });

        if (preloadTracks.length === 0) {
          prewarmedSongIdsRef.current.add(nextSongId);
          return;
        }

        const result = await NativeLiveDirectorEngine.preloadTracks({
          tracks: preloadTracks,
          gapSeconds: NEXT_SONG_IOS_PRELOAD_GAP_SECONDS,
        });

        if (!cancelled && !result.cancelled) {
          prewarmedSongIdsRef.current.add(nextSongId);
        }
      } catch (error) {
        if (!abortController.signal.aborted) {
          console.warn('[ModoEnsayoDirector] Fallo la precarga nativa de la siguiente cancion.', error);
        }
      }
    };

    void preloadNextSongNative();

    return () => {
      cancelled = true;
      abortController.abort();
      void NativeLiveDirectorEngine.cancelPreload().catch(() => undefined);
    };
  }, [ensayoSongs, safeActiveSongIndex, sessionOverrides]);

  useEffect(() => {
    const shouldRunFullFileWebPrewarm = (
      typeof window !== 'undefined' &&
      shouldRunLiveDirectorFullFileWebPrewarm({
        hasNativePreloadEngine: isNativeLiveDirectorEngineAvailable(),
        isNativeRuntime: Capacitor.isNativePlatform(),
        maxTouchPoints: window.navigator.maxTouchPoints,
        userAgent: window.navigator.userAgent,
        userAgentDataMobile: window.navigator.userAgentData?.mobile,
      })
    );

    if (
      ensayoSongs.length === 0 ||
      typeof window === 'undefined' ||
      !('caches' in window) ||
      !shouldRunFullFileWebPrewarm ||
      isSafariWebBrowser()
    ) {
      return;
    }

    const { song: nextSong, songId: nextSongId } = findNextPreloadableSong(
      ensayoSongs,
      safeActiveSongIndex,
      sessionOverrides,
    );

    if (!nextSong || !nextSongId || prewarmedSongIdsRef.current.has(nextSongId)) {
      return;
    }

    const abortController = new AbortController();
    let cancelled = false;

    const prewarmNextSong = async () => {
      const ownedUrls = [];
      try {
        await wait(NEXT_SONG_WEB_PRELOAD_START_DELAY_MS, abortController.signal);
        const preloadTracks = buildSongPreloadTracks(nextSong, sessionOverrides[nextSongId], {
          limit: NEXT_SONG_WEB_PRELOAD_TRACK_LIMIT,
          includePad: true,
        });
        const urls = Array.from(new Set(preloadTracks.map((track) => track.url).filter(Boolean)));
        if (urls.length === 0) return;

        const cache = await window.caches.open(CACHE_NAME);
        const urlsToWarm = urls.filter((url) => !prewarmInFlightUrlsRef.current.has(url));
        if (urlsToWarm.length === 0) return;
        ownedUrls.push(...urlsToWarm);
        ownedUrls.forEach((url) => prewarmInFlightUrlsRef.current.add(url));

        let allSucceeded = urlsToWarm.length === urls.length;
        for (const url of urlsToWarm) {
          if (cancelled || abortController.signal.aborted) return;
          try {
            const result = await cacheUrlIfNeeded(cache, url, abortController.signal);
            if (result !== 'hit' && result !== 'stored') allSucceeded = false;
          } catch (error) {
            allSucceeded = false;
            if (!abortController.signal.aborted) {
              console.warn('[ModoEnsayoDirector] No se pudo precalentar la siguiente cancion.', url, error);
            }
          }
          await wait(NEXT_SONG_WEB_PRELOAD_GAP_MS, abortController.signal);
        }
        if (!cancelled && !abortController.signal.aborted && allSucceeded) {
          prewarmedSongIdsRef.current.add(nextSongId);
        }
      } catch (error) {
        if (!abortController.signal.aborted) {
          console.warn('[ModoEnsayoDirector] Fallo el prewarm de la siguiente cancion.', error);
        }
      } finally {
        ownedUrls.forEach((url) => prewarmInFlightUrlsRef.current.delete(url));
      }
    };

    void prewarmNextSong();

    return () => {
      cancelled = true;
      abortController.abort();
    };
  }, [ensayoSongs, safeActiveSongIndex, sessionOverrides]);

  const liveSheetSectionAtRef = useRef(() => -1);
  liveSheetSectionAtRef.current = (songId, time) => {
    const song = ensayoSongs.find(item => String(resolveSongId(item)) === String(songId));
    const sheetNames = (Array.isArray(song?.sections) ? song.sections : []).map(section => section?.name || '');
    if (!song || !sheetNames.length) return -1;
    const session = resolveSongSession(song, sessionOverrides[songId] || null);
    const markers = Array.isArray(session?.sectionMarkers) && session.sectionMarkers.length
      ? session.sectionMarkers
      : song.sectionMarkers;
    return sheetSectionIndexAtTime(Array.isArray(markers) ? markers : [], sheetNames, Number(time) || 0);
  };
  const pushLiveSnapshotRef = useRef(null);
  const lastImmediateLivePushRef = useRef(0);
  useEffect(() => {
    if (!isBroadcasting || !activePersistedSongId) {
      pushLiveSnapshotRef.current = null;
      return;
    }

    const pushSnapshot = () => {
      const snapshot = playbackSnapshotRef.current;
      if (!snapshot.songId) {
        return;
      }

      // Musicians read the lyric sheet: announce its section (same kind + order rule as
      // Ensayo), never the REAPER marker number, which counts halves and extra verses.
      const sheetSectionIndex = liveSheetSectionAtRef.current(snapshot.songId, snapshot.currentTime);
      // Receivers count down to the next lyric section on their own clock and switch a
      // little before it, so the change never arrives late (see liveSectionLead).
      const staleSec = Number.isFinite(snapshot.capturedAt) ? Math.max(0, (performance.now() - snapshot.capturedAt) / 1000) : 0;
      const next = snapshot.isPlaying && sheetSectionIndex >= 0
        ? nextAnnouncedSection(
          (snapshot.upcoming || []).map(entry => ({ ...entry, inSec: entry.inSec - staleSec })),
          sheetSectionIndex,
          time => liveSheetSectionAtRef.current(snapshot.songId, time),
        )
        : null;
      sendSectionChange({
        songId: snapshot.songId,
        sectionIndex: sheetSectionIndex >= 0 ? sheetSectionIndex : snapshot.sectionIndex,
        sheetAligned: sheetSectionIndex >= 0,
        ...(next ? { nextSectionIndex: next.sectionIndex, nextSectionInSec: Math.round(next.inSec * 1000) / 1000 } : {}),
        currentTime: snapshot.currentTime,
        currentTimeRaw: snapshot.currentTimeRaw,
        sectionOffsetSeconds: snapshot.sectionOffsetSeconds || 0,
        isPlaying: snapshot.isPlaying,
        ...(String(snapshot.songId) === activePersistedSongId ? { eventKeyTarget: announcedEventKey } : {}),
      }).catch((error) => {
        console.warn('[ModoEnsayoDirector] Sync broadcast failed.', error);
      });
    };

    pushLiveSnapshotRef.current = pushSnapshot;
    pushSnapshot();
    const heartbeat = window.setInterval(pushSnapshot, 1500);
    return () => {
      pushLiveSnapshotRef.current = null;
      window.clearInterval(heartbeat);
    };
  }, [activePersistedSongId, announcedEventKey, isBroadcasting, sendSectionChange]);

  const handlePlaybackSnapshot = useCallback((snapshot) => {
    const previous = playbackSnapshotRef.current;
    playbackSnapshotRef.current = snapshot;
    // A section change, play/pause or a seek goes out at once, not at the next heartbeat.
    const expectedTime = previous.isPlaying && Number.isFinite(previous.capturedAt) && Number.isFinite(snapshot.capturedAt)
      ? previous.currentTime + (snapshot.capturedAt - previous.capturedAt) / 1000
      : previous.currentTime;
    const changed = previous.songId === snapshot.songId && (
      previous.sectionIndex !== snapshot.sectionIndex
      || previous.isPlaying !== snapshot.isPlaying
      || Math.abs(snapshot.currentTime - expectedTime) > 0.75
    );
    const now = performance.now();
    if (changed && now - lastImmediateLivePushRef.current > 200) {
      lastImmediateLivePushRef.current = now;
      pushLiveSnapshotRef.current?.();
    }
  }, []);

  const handleCancelAutoPlay = useCallback(() => {
    queueSelectionTokenRef.current += 1;
    setAutoPlayRequest(null);
  }, []);
  const handleAutoPlayHandled = useCallback((token) => {
    setAutoPlayRequest(previous => previous?.token === token ? null : previous);
  }, []);
  const prepareQueueSong = useCallback(async (songId) => {
    const sourceSelection=queueSelectionTokenRef.current;
    const song = ensayoSongs.find(item => resolveSongId(item) === songId);
    if (!song || isManualTempoSong(song)) throw new Error('Elige una canción con stems para el cambio al compás.');
    const [{value: fetchedSession}, {value: fetchedMix}] = await Promise.all([
      readSongSessionForRehearsal(songId),
      hasEventMixContext ? readEventMixForRehearsal(eventId,songId) : Promise.resolve({value:null}),
    ]);
    if(queueSelectionTokenRef.current!==sourceSelection)throw new DOMException('Cambió la selección.','AbortError');
    const session = resolveSongSession(song,fetchedSession || sessionOverrides[songId]);
    const mix = readPendingLiveDirectorEventMix({eventId,songId})?.mix || (eventMixSaveQueueRef.current?.isPending(songId) ? eventMixOverrides[songId] : fetchedMix || eventMixOverrides[songId]);
    if (!hasPlayableLiveDirectorSession(session)) throw new Error('Esta canción todavía no tiene stems preparados.');
    setSessionOverrides(previous => ({...previous,[songId]:session}));
    if (mix) setEventMixOverrides(previous => ({...previous,[songId]:mix}));
    setEventMixLoadedSongIds(previous => new Set([...previous,songId]));
    const keyState = hasEventMixContext ? await readEventKey(eventId,songId) : null;
    if (keyState) setEventKeys(previous => ({...previous,[songId]:keyState}));
    return applyEventKey(applyLiveDirectorEventMix(session,mix),keyState?.key);
  },[ensayoSongs,sessionOverrides,eventMixOverrides,hasEventMixContext,eventId]);

  // Saving the rehearsal on the device reads each song's enabled stems with its
  // event mix, without selecting it or touching the saved mixes.
  const resolveQueueSongTracks = useCallback(async (songId) => {
    const song = ensayoSongs.find(item => resolveSongId(item) === songId);
    if (!song || isManualTempoSong(song)) return [];
    // These reads also refresh the device copy of session, mix and arrangement.
    const [{value: fetchedSession}, {value: fetchedMix}] = await Promise.all([
      readSongSessionForRehearsal(songId),
      hasEventMixContext ? readEventMixForRehearsal(eventId,songId) : Promise.resolve({value:null}),
      eventId ? readEventArrangementForRehearsal(eventId,songId).catch(() => null) : Promise.resolve(null),
    ]);
    const session = resolveSongSession(song,fetchedSession || sessionOverrides[songId]);
    if (!hasPlayableLiveDirectorSession(session)) return [];
    const mix = readPendingLiveDirectorEventMix({eventId,songId})?.mix || eventMixOverrides[songId] || fetchedMix;
    const keyState = hasEventMixContext ? await readEventKey(eventId,songId) : null;
    return applyEventKey(applyLiveDirectorEventMix(session,mix),keyState?.key).tracks.filter(track => track.enabled !== false);
  },[ensayoSongs,sessionOverrides,eventMixOverrides,hasEventMixContext,eventId]);

  const handleQueueSongSelect = useCallback((songId, options) => {
    setAutoPlayRequest(null);
    const nextSongId = String(songId || '').trim();
    const nextIndex = ensayoSongs.findIndex((song) => resolveSongId(song) === nextSongId);
    if (nextIndex === -1) {
      return;
    }
    const nextSong = ensayoSongs[nextIndex];
    if (isManualTempoSong(nextSong)) {
      queueSelectionTokenRef.current += 1;
      setActiveSongIndex(nextIndex);
      return;
    }

    const nextSongSession = resolveSongSession(
      nextSong,
      sessionOverrides[nextSongId] || nextSong?.multitrackSession || null,
    );
    if (!hasPlayableLiveDirectorSession(nextSongSession)) {
      queueSelectionTokenRef.current += 1;
      setActiveSongIndex(nextIndex);
      return;
    }

    const selectionToken = queueSelectionTokenRef.current + 1;
    queueSelectionTokenRef.current = selectionToken;

    // Select immediately. The session preparation gate waits for its mix while
    // the selected card and loading state already acknowledge the tap.
    setAutoPlayRequest(options?.autoPlay && hasEventMixContext ? { songId: nextSongId, token: selectionToken } : null);
    setActiveSongIndex(nextIndex);
  }, [ensayoSongs, hasEventMixContext, sessionOverrides]);

  const handleAddManualSong = useCallback((input) => {
    if (getRemainingManualSongSlots(realEnsayoSongs.length, manualSongs.length) <= 0) {
      return;
    }

    const nextSong = createLiveDirectorManualSong(input);
    setManualSongs((previous) => {
      if (getRemainingManualSongSlots(realEnsayoSongs.length, previous.length) <= 0) {
        return previous;
      }
      setActiveSongIndex(realEnsayoSongs.length + previous.length);
      return [...previous, nextSong];
    });
  }, [manualSongs.length, realEnsayoSongs.length]);

  const handleRemoveManualSong = useCallback((songId) => {
    const normalizedSongId = String(songId || '').trim();
    if (!normalizedSongId) return;

    queueSelectionTokenRef.current += 1;
    setManualSongs((previous) => {
      const removedManualIndex = previous.findIndex(
        (song) => resolveSongId(song) === normalizedSongId,
      );
      if (removedManualIndex === -1) return previous;

      const nextSongs = previous.filter(
        (song) => resolveSongId(song) !== normalizedSongId,
      );
      const removedQueueIndex = realEnsayoSongs.length + removedManualIndex;
      const visibleManualCapacity = getRemainingManualSongSlots(realEnsayoSongs.length, 0);
      const nextQueueLength =
        realEnsayoSongs.length
        + Math.min(nextSongs.length, visibleManualCapacity);

      if (removedQueueIndex <= safeActiveSongIndex) {
        const nextIndex = removedQueueIndex < safeActiveSongIndex
          ? safeActiveSongIndex - 1
          : Math.min(safeActiveSongIndex, nextQueueLength - 1);
        setActiveSongIndex(Math.max(0, nextIndex));
      }

      return nextSongs;
    });
  }, [realEnsayoSongs.length, safeActiveSongIndex]);

  const handleSessionPersisted = useCallback((session) => {
    const songId = String(session?.songId || '').trim();
    if (!songId) {
      return;
    }

    setSessionOverrides((previous) => ({
      ...previous,
      [songId]: session,
    }));
  }, []);

  const eventMixSaveQueue = useMemo(() => createLiveDirectorSaveQueue({
    save: (songId, mix) => saveLiveDirectorEventMix({ eventId, songId, mix }),
    signature: liveDirectorEventMixSignature,
  }), [eventId]);
  eventMixSaveQueueRef.current = eventMixSaveQueue;
  useEffect(() => () => eventMixSaveQueue.flush(activePersistedSongId), [eventMixSaveQueue, activePersistedSongId]);
  useEffect(() => () => eventMixSaveQueue.flush(), [eventMixSaveQueue]);
  useEffect(() => {
    const flush = () => eventMixSaveQueue.flush();
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [eventMixSaveQueue]);
  const enqueueEventMixSave = useCallback((songId, mix, immediate = false) => (
    eventMixSaveQueue.enqueue(songId, mix, immediate)
  ), [eventMixSaveQueue]);

  const markEventMixSaveSucceeded = useCallback((songId, version, savedMix) => {
    if (Number(eventMixSaveVersionsRef.current[songId] || 0) !== version) return;

    // A coalesced snapshot may already be confirmed without another request.
    // Clear its local recovery record only if it is still the latest edit.
    if (savedMix) clearPendingLiveDirectorEventMixIfMatching({
      eventId, songId, signature: liveDirectorEventMixSignature(savedMix),
    });
    // Confirm persistence without reapplying faders during the next gesture.
    setEventMixSaveStates((previous) => ({ ...previous, [songId]: 'saved' }));

    const existingTimer = eventMixStatusTimersRef.current.get(songId);
    if (existingTimer) window.clearTimeout(existingTimer);
    const timeoutId = window.setTimeout(() => {
      eventMixStatusTimersRef.current.delete(songId);
      if (Number(eventMixSaveVersionsRef.current[songId] || 0) !== version) return;
      setEventMixSaveStates((previous) => ({ ...previous, [songId]: 'idle' }));
    }, 2400);
    eventMixStatusTimersRef.current.set(songId, timeoutId);
  }, [eventId]);

  const markEventMixSaveFailed = useCallback((songId, version) => {
    if (Number(eventMixSaveVersionsRef.current[songId] || 0) === version) {
      setEventMixSaveStates((previous) => ({ ...previous, [songId]: 'error' }));
    }
  }, []);

  const handleEventMixChange = useCallback((rawMix) => {
    const songId = activePersistedSongId;
    const mix = normalizeLiveDirectorEventMix(rawMix);
    if (!hasEventMixContext || !songId || !mix) {
      return Promise.resolve();
    }

    if (liveDirectorEventMixSignature(eventMixOverrides[songId] || buildLiveDirectorEventMix(activeSongSession?.tracks || [])) === liveDirectorEventMixSignature(mix)) {
      eventMixSaveQueue.flush(songId);
      return Promise.resolve();
    }
    setEventMixOverrides((previous) => ({ ...previous, [songId]: mix }));
    setEventMixLoadedSongIds((previous) => {
      if (previous.has(songId)) return previous;
      const next = new Set(previous);
      next.add(songId);
      return next;
    });
    if (!canSaveEventMix) return Promise.resolve();
    stagePendingLiveDirectorEventMix({ eventId, songId, mix });

    const nextVersion = Number(eventMixSaveVersionsRef.current[songId] || 0) + 1;
    eventMixSaveVersionsRef.current[songId] = nextVersion;
    setEventMixSaveStates((previous) => ({ ...previous, [songId]: 'saving' }));

    const existingTimer = eventMixStatusTimersRef.current.get(songId);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
      eventMixStatusTimersRef.current.delete(songId);
    }

    return enqueueEventMixSave(songId, mix)
      .then((savedMix) => {
        markEventMixSaveSucceeded(songId, nextVersion, savedMix);
      })
      .catch((error) => {
        markEventMixSaveFailed(songId, nextVersion);
        throw error;
      });
  }, [activePersistedSongId, activeSongSession, enqueueEventMixSave, eventMixOverrides, eventMixSaveQueue, eventId, hasEventMixContext, markEventMixSaveFailed, markEventMixSaveSucceeded, canSaveEventMix]);

  const retryPendingActiveEventMix = useCallback(async () => {
    const songId = activePersistedSongId;
    if (!hasEventMixContext || !songId || !canSaveEventMix) return null;

    const pending = readPendingLiveDirectorEventMix({ eventId, songId });
    if (!pending?.mix || eventMixSaveQueueRef.current?.isPending(songId)) return null;

    const version = Number(eventMixSaveVersionsRef.current[songId] || 0);
    setEventMixSaveStates((previous) => ({ ...previous, [songId]: 'saving' }));

    try {
      const savedMix = await enqueueEventMixSave(songId, pending.mix, true);
      markEventMixSaveSucceeded(songId, version, savedMix);
      return savedMix;
    } catch (error) {
      markEventMixSaveFailed(songId, version);
      throw error;
    }
  }, [activePersistedSongId, enqueueEventMixSave, eventId, hasEventMixContext, markEventMixSaveFailed, markEventMixSaveSucceeded, canSaveEventMix]);

  const schedulePendingEventMixRetry = useCallback((delayMs = 250) => {
    if (!hasEventMixContext || !activePersistedSongId) return;
    if (eventMixRetryTimerRef.current !== null) {
      window.clearTimeout(eventMixRetryTimerRef.current);
    }
    eventMixRetryTimerRef.current = window.setTimeout(() => {
      eventMixRetryTimerRef.current = null;
      void retryPendingActiveEventMix().catch((error) => {
        console.warn('[ModoEnsayoDirector] No se pudo recuperar la mezcla pendiente.', error);
      });
    }, delayMs);
  }, [activePersistedSongId, hasEventMixContext, retryPendingActiveEventMix]);

  useEffect(() => {
    if (!hasEventMixContext || !activePersistedSongId) return undefined;

    const scheduleRecovery = () => schedulePendingEventMixRetry(200);
    const scheduleWhenVisible = () => {
      if (document.visibilityState === 'visible') scheduleRecovery();
    };

    window.addEventListener('focus', scheduleRecovery);
    window.addEventListener('online', scheduleRecovery);
    document.addEventListener('visibilitychange', scheduleWhenVisible);
    schedulePendingEventMixRetry(0);

    return () => {
      window.removeEventListener('focus', scheduleRecovery);
      window.removeEventListener('online', scheduleRecovery);
      document.removeEventListener('visibilitychange', scheduleWhenVisible);
      if (eventMixRetryTimerRef.current !== null) {
        window.clearTimeout(eventMixRetryTimerRef.current);
        eventMixRetryTimerRef.current = null;
      }
    };
  }, [activePersistedSongId, hasEventMixContext, schedulePendingEventMixRetry]);

  return (
    <>
      <LiveDirectorView
        experimentalTools
        eventId={hasEventMixContext ? eventId : ''}
        eventTitle={contextTitle}
        mode="ensayo"
        songId={activePersistedSongId}
        songTitle={String(activeSong?.title || '').trim()}
        subtitle={String(activeSong?.artist || activeSong?.cantante || '').trim()}
        songMp3={String(activeSong?.mp3 || '').trim()}
        songArtworkUrl={getLiveDirectorSongArtworkUrl(activeSong)}
        songKey={activeKeyApplied ? activeEventKey.targetKey : songOriginalKey}
        eventKeyControl={eventKeyControl}
        sections={activeSongSections}
        initialSession={activeSongSession}
        queueSongs={queueSongs}
        activeQueueSongId={activeSongId}
        onSelectQueueSong={handleQueueSongSelect}
        onPrepareQueueSong={prepareQueueSong}
        onResolveQueueSongTracks={resolveQueueSongTracks}
        autoPlayRequest={autoPlayRequest}
        onCancelAutoPlay={handleCancelAutoPlay}
        onAutoPlayHandled={handleAutoPlayHandled}
        canAddQueueSong={remainingManualSongSlots > 0}
        onAddQueueSong={handleAddManualSong}
        onRemoveQueueSong={handleRemoveManualSong}
        manualTempoConfig={activeSongIsManual ? {
          songId: activeSongId,
          bpm: Number(activeSong?.bpm || 120),
          manualTempo: activeSong.manualTempo,
        } : fallbackTempoConfig}
        autoStartPadWithTransport={activeSongUsesTempoFallback}
        operationalChips={operationalChips}
        liveBroadcastState={broadcastState}
        onToggleLiveBroadcast={toggleBroadcasting}
        sessionPreparationPending={isActiveEventMixLoading}
        onPlaybackSnapshot={handlePlaybackSnapshot}
        onSessionPersisted={handleSessionPersisted}
        onEventMixChange={hasEventMixContext && !activeSongIsManual && activeSongHasSequence ? handleEventMixChange : undefined}
        eventMixSaveStatus={activeEventMixSaveStatus}
        onBack={onExit}
        backLabel="Volver al modo ensayo"
        title={`Modo Ensayo - ${contextTitle}`}
        bpm={betaClickGrid(activeSongId)?.bpm ?? Number(activeSong?.bpm || 0)}
        generatedClickGrid={betaClickGrid(activeSongId)}
        timeSignature={activeSong?.timeSignature}
      />

      {takeoverPromptOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/72 px-5 backdrop-blur-sm" role="presentation">
          <div
            className="w-full max-w-md rounded-[1.8rem] border border-amber-300/24 bg-[linear-gradient(180deg,rgba(31,27,19,0.98),rgba(18,17,15,0.98))] p-6 text-white shadow-[0_28px_80px_rgba(0,0,0,0.48)]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="live-takeover-title"
            aria-describedby="live-takeover-description"
            onKeyDown={(event) => {
              if (event.key === 'Escape') cancelTakeover();
            }}
          >
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amber-300/25 bg-amber-300/10 text-sm font-black tracking-[0.08em] text-amber-100">
                LIVE
              </span>
              <div>
                <p className="text-[0.66rem] font-black uppercase tracking-[0.24em] text-amber-200/62">Control ocupado</p>
                <h2 id="live-takeover-title" className="mt-1 text-xl font-black tracking-tight">Otro dispositivo está enviando</h2>
              </div>
            </div>
            <p id="live-takeover-description" className="mt-4 text-sm leading-relaxed text-white/66">
              Puedes seguir usando Live Director localmente o tomar el control de la señal para este ensayo.
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                ref={takeoverCancelButtonRef}
                type="button"
                onClick={cancelTakeover}
                className="ui-pressable-soft h-12 rounded-2xl border border-white/10 bg-white/5 px-4 text-sm font-black text-white/78 hover:bg-white/9 hover:text-white"
              >
                Seguir local
              </button>
              <button
                type="button"
                onClick={confirmTakeover}
                className="ui-pressable-soft h-12 rounded-2xl border border-rose-300/28 bg-rose-500/16 px-4 text-sm font-black text-rose-50 shadow-[0_0_20px_rgba(244,63,94,0.12)] hover:bg-rose-500/24"
              >
                Tomar LIVE
              </button>
            </div>
          </div>
        </div>
      )}

      {syncStatusNotice && (
        <div className="pointer-events-none fixed inset-x-0 top-4 z-[121] flex justify-center px-4" role="status" aria-live="polite">
          <div className="rounded-full border border-white/12 bg-zinc-950/92 px-4 py-2.5 text-xs font-black tracking-[0.04em] text-white shadow-[0_16px_42px_rgba(0,0,0,0.42)] backdrop-blur-xl">
            {syncStatusNotice}
          </div>
        </div>
      )}
    </>
  );
}
