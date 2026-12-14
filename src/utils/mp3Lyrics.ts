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
  instrumental?: boolean; exact?: boolean; words?: Word[];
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
export function applyTimings(fallback: Cue[], match: Match, sections: {lyricIndex: number}[], duration: number): Cue[] {
  if (!match) return fallback;
  const {blocks, exact} = match;
  const all = blocks.flatMap(block => block.lines);
  const used = new Set<string>();
  const offsets = new Map<number, number>();
  const result = fallback.map((cue): Cue => {
    if (cue.instrumental) return cue;
    const index = cue.sectionIndex;
    const lines = index < 0 ? all : blocks[sections[index]?.lyricIndex]?.lines;
    const position = offsets.get(index) || 0;
    offsets.set(index, position + 1);
    const key = lines?.[position]?.key;
    const line = key && exact.get(key);
    if (!line || used.has(key) || clean(line.text) !== clean(cue.text) ||
        (duration > 0 && line.end > duration + 0.5)) return cue;
    used.add(key);
    return { ...cue, exact: true, startSec: line.start, endSec: line.end, words: checkWords(line) };
  });
  // A final sung block can lack a corresponding section marker.
  for (const [key,line] of exact) {
    if (used.has(key) || (duration > 0 && line.end > duration + 0.5)) continue;
    result.push({text: line.text, sectionIndex: -1, exact: true, startSec: line.start,
      endSec: line.end, words: checkWords(line)});
  }
  return result.sort((a,b) => a.startSec - b.startSec);
}

export function activeCueAt(cues: Cue[], seconds: number) {
  // A pickup may precede a section change. A vocal wins over an overlapping
  // instrumental. A real rest must not light up the last line of the song.
  let fallback = -1;
  for (let i = cues.length - 1; i >= 0; i--) {
    const cue = cues[i];
    if (seconds < cue.startSec || seconds >= cue.endSec) continue;
    if (cue.exact) return i;
    fallback = i;
  }
  return fallback;
}
