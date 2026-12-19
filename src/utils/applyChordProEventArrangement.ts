import { parseChordProSemantic } from './parseChordProSemantic';
import { resolveSongSheetSemanticBlocks } from './resolveSongSheetSemanticBlocks';
import type { ArrangementEntry } from './liveDirectorArrangement';
import { alignMarkersToSheetSections } from './sheetSectionAlignment';
import { buildSongMapChordPro, resolveSongMap } from './rehearsalSongMap.js';

type SectionMarker = {
  id?: string;
  sectionName?: string;
  name?: string;
  sectionIndex?: number;
  sectionOccurrence?: number;
};

const normalizeLabel = (value: unknown) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

function serializeLine(line: { lyrics?: string; chords?: Array<{ position?: number; chord?: string }> }) {
  const lyrics = String(line?.lyrics || '');
  const chords = (Array.isArray(line?.chords) ? line.chords : [])
    .map((item) => ({
      position: Math.max(0, Math.min(lyrics.length, Math.trunc(Number(item?.position) || 0))),
      chord: String(item?.chord || '').trim(),
    }))
    .filter((item) => item.chord)
    .sort((left, right) => left.position - right.position);
  if (!chords.length) return lyrics;

  const chordsAtPosition = new Map<number, string[]>();
  chords.forEach(({ position, chord }) => {
    const group = chordsAtPosition.get(position) || [];
    group.push(chord);
    chordsAtPosition.set(position, group);
  });

  let output = '';
  for (let position = 0; position <= lyrics.length; position += 1) {
    for (const chord of chordsAtPosition.get(position) || []) output += `[${chord}]`;
    if (position < lyrics.length) output += lyrics[position];
  }
  return output;
}

/** Reorders and repeats the event's sections in an export without changing the song record. */
export function applyChordProEventArrangement(
  chordProText: string,
  rawMarkers: SectionMarker[] = [],
  entries: ArrangementEntry[] | null | undefined,
) {
  const source = String(chordProText || '');
  if (!source.trim() || !Array.isArray(entries) || entries.length === 0) return source;

  const nodes = parseChordProSemantic(source);
  const blocks = resolveSongSheetSemanticBlocks(nodes, { mode: 'complete' });
  const markers = Array.isArray(rawMarkers) ? rawMarkers : [];
  if (blocks.length === 0 || markers.length === 0) return source;

  const markerById = new Map<string, SectionMarker>();
  markers.forEach((marker, index) => {
    const name = String(marker?.sectionName || marker?.name || `Section ${index + 1}`);
    const fallbackId = `${normalizeLabel(name).replace(/\s+/g, '-') || 'song'}-${index + 1}`;
    markerById.set(String(marker?.id || fallbackId), marker);
  });
  const sectionBlocks = blocks.filter((block) => block.semanticNodeType === 'section' || block.semanticNodeType === 'reference');
  // Each marker's sheet section by kind and order: REAPER's own numbering
  // ("Verso 2" = second half of the first verse) is not the sheet's.
  const alignedByMarker = new Map<SectionMarker, number>();
  alignMarkersToSheetSections(markers, sectionBlocks.map((block) => block.fullTitle))
    .forEach((blockIndex, index) => alignedByMarker.set(markers[index], blockIndex));

  const arrangedBlocks = entries.map((entry) => {
    const marker = markerById.get(String(entry?.sectionId || ''));
    if (!marker) return null;
    const blockIndex = alignedByMarker.get(marker) ?? -1;

    const block = sectionBlocks[blockIndex];
    if (!block) return null;
    return { entry, block, blockIndex, markerIndex: markers.indexOf(marker) };
  });

  // If a marker cannot be mapped confidently, keep the source order to avoid a misleading chart.
  if (arrangedBlocks.some((item) => item == null)) return source;

  // Two halves of one sheet section (consecutive markers in the sequence) print once.
  const validArrangedBlocks = arrangedBlocks
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .filter((item, index, list) => !(index > 0
      && list[index - 1].blockIndex === item.blockIndex
      && list[index - 1].markerIndex === item.markerIndex - 1));
  return validArrangedBlocks.map(({ block }) => {
    const title = String(block.fullTitle || 'Sección').trim();
    const lines = (block.lines || []).map(serializeLine);
    return [`[${title}]`, ...lines].join('\n');
  }).join('\n\n');
}

/** The setlist's song map (sections, key of each one and passing chords) on a raw ChordPro text. */
export function applyChordProSongMap(chordProText: string, entries: unknown[] | null | undefined, songKey = '') {
  const source = String(chordProText || '');
  if (!source.trim() || !entries?.length) return source;
  const sections = resolveSongSheetSemanticBlocks(parseChordProSemantic(source), { mode: 'complete' })
    .filter((block) => block.semanticNodeType === 'section' || block.semanticNodeType === 'reference')
    .map((block) => ({ name: String(block.fullTitle || 'Sección').trim(), lines: (block.lines || []).map(serializeLine) }));
  const resolved = resolveSongMap(entries as never[], sections as never[]);
  return resolved ? buildSongMapChordPro(sections as never[], resolved as never[], songKey) : source;
}
