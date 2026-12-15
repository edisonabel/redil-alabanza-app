import { parseChordProToBlocks } from './parseChordProToBlocks';

type Word = { w: string; s: number; e: number };
type Line = { key: string; text: string; start: number; end: number; words?: Word[]; spread?: boolean };
type Saved = { songId: string; mp3: string; review: string; lead?: number; lines: Line[]; approvedAt?: string };
type Song = { id: string; chordpro: string; mp3: string };
export type Sync = {
  version: 1; source: 'stable-ts'; review: 'approved'; mp3Url: string;
  chordproHash: string; approvedAt: string; lines: Line[];
};
export type Cue = {
  text: string; label?: string; startSec: number; endSec: number; sectionIndex: number;
  instrumental?: boolean; exact?: boolean; words?: Word[]; key?: string; blockIndex?: number;
};
const clean = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim();
const token = (s: string) => clean(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const validTime = (s: number, e: number) => Number.isFinite(s) && Number.isFinite(e) && s >= 0 && e > s;

export function lyricBlocks(chordpro: string) {
  return parseChordProToBlocks(chordpro).map((block, i) => ({
    name: block.fullTitle || block.typeMarker || `Sección ${i + 1}`,
    lines: block.lines.map((line, j) => ({ key: `${i}:${j}`, text: clean(line.lyrics || '') }))
      .filter(line => /[a-záéíóúñü]/i.test(line.text) &&
        !/^(?:\(x\d+\)|\(solo voces\)|CORTE)$/i.test(line.text)),
  }));
}

export async function chordHash(sheet: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sheet));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
}

// Render words only when their positions agree with the original visible text.
function checkWords(line: Line, lead = 0) {
  const parts = line.text.split(/\s+/);
  if (!Array.isArray(line.words) || parts.length !== line.words.length) return;
  let last = -1;
  const words: Word[] = [];
  for (const [i, word] of line.words.entries()) {
    if (typeof word?.w !== 'string' || !validTime(word.s, word.e) || word.s < line.start ||
        word.e > line.end || word.s < last || token(word.w) !== token(parts[i])) return;
    last = word.e;
    words.push({ w: parts[i], s: Math.max(0, word.s - lead), e: word.e - lead });
  }
  return words;
}

export async function prepareSync(song: Song, saved: Saved): Promise<Sync> {
  if (saved?.review !== 'approved' || saved.songId !== song.id) throw Error('Falta aprobación local');
  if (!song.mp3 || saved.mp3 !== song.mp3) throw Error('Cambió el MP3');
  const plan = lyricBlocks(song.chordpro).flatMap(block => block.lines);
  if (!plan.length || !Array.isArray(saved.lines) || saved.lines.length !== plan.length)
    throw Error('Faltan líneas o cambió la letra');
  const lead = saved.lead ?? 0;
  if (!Number.isFinite(lead) || Math.abs(lead) > 0.5) throw Error('Revisar adelanto');
  let last = -1;
  // A parser upgrade can move keys. Only re-key if the complete ordered text
  // agrees, including the count and order of every repeated line.
  const lines = plan.map(({key, text}, i) => {
    const line = saved.lines[i];
    if (!line || clean(line.text) !== text) throw Error(`Cambió la letra en ${key}`);
    const start = Math.max(0, line.start - lead), end = line.end - lead;
    if (line.spread || !validTime(line.start, line.end) || end <= start || start <= last)
      throw Error(`Revisar tiempo en ${key}`);
    last = start;
    return { key, text, start, end, words: checkWords(line, lead) };
  });
  return { version: 1, source: 'stable-ts', review: 'approved', mp3Url: song.mp3,
    chordproHash: await chordHash(song.chordpro), approvedAt: saved.approvedAt || new Date().toISOString(), lines };
}

// Preserve the player's original estimate for a changed block, including repeats.
// Never match on text alone: two choruses may have exactly the same lyrics.
export async function matchSync(sync: Sync | null, url: string, chordpro: string) {
  if (sync?.version !== 1 || sync.source !== 'stable-ts' || sync.review !== 'approved' ||
      !sync.mp3Url || sync.mp3Url.trim().replaceAll(' ', '%20') !== url.trim().replaceAll(' ', '%20') ||
      !sync.chordproHash || !Array.isArray(sync.lines) || !sync.lines.length) return null;
  const sameSheet = sync.chordproHash === await chordHash(chordpro);
  if (!sameSheet && !/^[a-f0-9]{64}$/.test(sync.chordproHash)) return null;
  const saved = new Map<string, Line>();
  const counts = new Map<string, number>();
  let last = -1;
  for (const line of sync.lines) {
    if (!line || typeof line.text !== 'string' || !/^\d+:\d+$/.test(line.key) ||
        !validTime(line.start, line.end) || saved.has(line.key) || line.start <= last) return null;
    const block = line.key.split(':')[0];
    counts.set(block, (counts.get(block) || 0) + 1);
    saved.set(line.key, line);
    last = line.start;
  }
  const blocks = lyricBlocks(chordpro);
  const exact = new Map<string, Line>();
  for (const [i, block] of blocks.entries()) {
    if (counts.get(String(i)) !== block.lines.length) continue;
    if (!block.lines.every(({ key, text }) => {
      const line = saved.get(key);
      return line && !line.spread && clean(line.text) === text;
    })) continue;
    for (const {key} of block.lines) exact.set(key, saved.get(key)!);
  }
  return exact.size ? {blocks, exact} : null;
}

export type Match = Awaited<ReturnType<typeof matchSync>>;
export type CueSection = { label: string; startSec: number; endSec: number; lyricIndex: number; instrumental?: boolean };

const REST_MIN = 1.5;
const LINE_MIN = 1.8;
// An estimated line never stretches past this, so a long rest after it (an
// interlude) stays a rest instead of being lit by a guessed line.
const LINE_MAX = 5;
const sectionEnd = (section: CueSection) => (section.endSec > section.startSec ? section.endSec : Infinity);
const titleCase = (name: string) => clean(name).toLowerCase().replace(/^\p{L}/u, c => c.toUpperCase());

/**
 * Lyric cues from a validated sync. Every sung line appears once, by its key and in
 * time order, whatever the section marks say. Blocks the sync does not cover (a
 * partially edited sheet) are estimated inside the silence their timed neighbours
 * leave, so an estimate never sits on top of a sung line. Rests show the
 * instrumental only where one is identified: a marked section, or an instrumental
 * block of the sheet in a rest that no mark names.
 */
export function buildSyncedCues(match: NonNullable<Match>, sections: CueSection[], duration: number): Cue[] {
  const { blocks, exact } = match;
  const fits = (line: Line) => !(duration > 0 && line.end > duration + 0.5);
  const sung: Cue[] = [];
  const spans = new Map<number, { start: number; end: number }>();
  const widen = (block: number, start: number, end: number) => {
    const current = spans.get(block);
    spans.set(block, current ? { start: Math.min(current.start, start), end: Math.max(current.end, end) } : { start, end });
  };

  for (const [blockIndex, block] of blocks.entries()) {
    const lines = block.lines.map(({ key }) => exact.get(key));
    if (!lines.length || lines.some(line => !line || !fits(line))) continue;
    block.lines.forEach(({ key }, i) => {
      const line = lines[i]!;
      sung.push({ text: line.text, key, blockIndex, sectionIndex: -1, exact: true,
        startSec: line.start, endSec: line.end, words: checkWords(line) });
      widen(blockIndex, line.start, line.end);
    });
  }
  const timed = new Set(spans.keys());
  const lastSung = Math.max(0, ...sung.map(cue => cue.endSec));
  const songEnd = duration > 0 ? duration : lastSung;

  for (let i = 0; i < blocks.length;) {
    if (timed.has(i) || !blocks[i].lines.length) { i++; continue; }
    let j = i;
    while (j < blocks.length && !timed.has(j)) j++;
    const run = blocks.slice(i, j).map((block, k) => ({ block, index: i + k })).filter(({ block }) => block.lines.length);
    const before = [...timed].filter(index => index < i).map(index => spans.get(index)!.end);
    const after = [...timed].filter(index => index >= j).map(index => spans.get(index)!.start);
    const gapStart = before.length ? Math.max(...before) : 0;
    const total = run.reduce((sum, { block }) => sum + block.lines.length, 0);
    const gapEnd = after.length ? Math.min(...after)
      : (songEnd > gapStart ? songEnd : gapStart + total * 4);
    let cursor = gapStart;
    for (const { block, index } of run) {
      const shareStart = cursor;
      const shareEnd = cursor + ((gapEnd - gapStart) * block.lines.length) / total;
      cursor = shareEnd;
      const longest = block.lines.length * LINE_MAX;
      // Before the first sung line the voice is nearer the block that follows.
      let start = before.length ? shareStart : Math.max(shareStart, shareEnd - longest);
      let end = Math.min(shareEnd, start + longest);
      // A manual mark for this block, if it falls inside the silence, places it better.
      const mark = sections.find(section => section.lyricIndex === index &&
        section.startSec >= gapStart - 0.5 && section.startSec < gapEnd);
      if (mark) { start = mark.startSec; end = Math.min(sectionEnd(mark), gapEnd, start + longest); }
      const span = Math.max(block.lines.length * LINE_MIN, end - start);
      block.lines.forEach(({ key, text }, k) => {
        const cueStart = start + (span * k) / block.lines.length;
        const cueEnd = start + (span * (k + 1)) / block.lines.length;
        sung.push({ text, key, blockIndex: index, sectionIndex: -1, startSec: cueStart, endSec: cueEnd });
        widen(index, cueStart, cueEnd);
      });
    }
    i = j;
  }
  sung.sort((a, b) => a.startSec - b.startSec);
  // A line saved with a long tail must not light up again after the next one ends.
  sung.forEach((cue, i) => {
    const next = sung[i + 1];
    if (next && next.startSec > cue.startSec && cue.endSec > next.startSec) cue.endSec = next.startSec;
  });
  spans.clear();
  for (const cue of sung) widen(cue.blockIndex!, cue.startSec, cue.endSec);

  // Optional link to the real mark: the block's own mark around the line, else the
  // mark that holds most of it. A line with no mark keeps -1 and still shows.
  for (const cue of sung) {
    const own = sections.findIndex(section => section.lyricIndex === cue.blockIndex &&
      cue.startSec >= section.startSec - 2 && cue.startSec < sectionEnd(section));
    const middle = (cue.startSec + cue.endSec) / 2;
    cue.sectionIndex = own >= 0 ? own
      : sections.findIndex(section => middle >= section.startSec && middle < sectionEnd(section));
  }

  const rest = (from: number, to: number) => {
    let start = from;
    for (const cue of sung) if (cue.startSec <= start && cue.endSec > start) start = cue.endSec;
    const next = sung.find(cue => cue.startSec >= start && cue.startSec < to);
    const end = next ? next.startSec : to;
    return end - start >= REST_MIN ? { start, end } : null;
  };
  const instrumentals: Cue[] = [];
  if (sections.length) {
    sections.forEach((section, sectionIndex) => {
      const end = Math.min(sectionEnd(section), songEnd > 0 ? songEnd : Infinity);
      const hasVoice = sung.some(cue => cue.startSec >= section.startSec && cue.startSec < end);
      if (!section.instrumental && hasVoice) return;
      const gap = Number.isFinite(end) ? rest(section.startSec, end) : null;
      if (gap) instrumentals.push({ text: '•••', label: section.label || 'Interludio', instrumental: true,
        sectionIndex, startSec: gap.start, endSec: gap.end });
    });
  }
  // Instrumental blocks of the sheet fill the rests no mark already names.
  blocks.forEach((block, index) => {
    if (block.lines.length) return;
    const before = [...spans].filter(([i]) => i < index).map(([, w]) => w.end);
    const after = [...spans].filter(([i]) => i > index).map(([, w]) => w.start);
    const from = before.length ? Math.max(...before) : 0;
    const to = after.length ? Math.min(...after) : (duration > 0 ? duration : NaN);
    const gap = Number.isFinite(to) ? rest(from, to) : null;
    const named = gap && instrumentals.some(cue => cue.startSec < gap.end && cue.endSec > gap.start);
    if (gap && !named) instrumentals.push({ text: '•••', label: titleCase(block.name), instrumental: true,
      sectionIndex: -1, blockIndex: index, startSec: gap.start, endSec: gap.end });
  });
  return [...sung, ...instrumentals].sort((a, b) => a.startSec - b.startSec || Number(!a.instrumental) - Number(!b.instrumental));
}

export function activeCueAt(cues: Cue[], seconds: number) {
  // A sung line wins over an estimate, and both over an instrumental. A real rest
  // must not light up the last line of the song.
  let estimated = -1, instrumental = -1;
  for (let i = cues.length - 1; i >= 0; i--) {
    const cue = cues[i];
    if (seconds < cue.startSec || seconds >= cue.endSec) continue;
    if (cue.exact) return i;
    if (cue.instrumental) instrumental = i; else estimated = i;
  }
  return estimated >= 0 ? estimated : instrumental;
}
