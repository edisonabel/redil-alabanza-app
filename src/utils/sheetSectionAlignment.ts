import { getSectionKind } from './sectionVisuals.ts';

// Lines up a sequence's section markers (usually REAPER's) with the sections of
// the song sheet (ChordPro). REAPER numbers its markers on its own: it may split
// a chorus in two halves ("Coro 1", "Coro 2") or count verses that the sheet
// numbers differently, so the marker's number is not trusted. What is trusted is
// the kind of section and the order:
// - the sheet never goes back unless the section is a real repeat;
// - a marker of the same kind as the current section continues it, unless the
//   next sheet section is of that kind too (then it is the next one);
// - a new kind moves to the next sheet section of that kind ("Verso 2" after
//   the chorus becomes the sheet's next verse, e.g. "Verso 3");
// - a kind that only exists earlier is a repeat (a chorus after the bridge);
// - a kind the sheet does not have (Tag, Instrumental…) stays on the current section.
// Markers that already carry their sheet index (or name occurrence) keep it.

/**
 * A marker time in seconds, or null when it was never set. `Number(null)` is 0, so reading
 * it directly piled every untimed section at 0:00 and the last one looked active.
 */
export const readMarkerSeconds = (value: unknown): number | null => {
  if (value == null || (typeof value === 'string' && !value.trim())) return null;
  const seconds = Number(value);
  return Number.isFinite(seconds) ? seconds : null;
};

export type SheetAlignmentMarker = {
  name?: string;
  sectionName?: string;
  sectionIndex?: number | null;
  sectionOccurrence?: number | null;
};

const normalizeName = (value: unknown) => String(value || '')
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

/** "Verso 2" → verse, "Coro 1b" → chorus; unknown names lose their trailing number. */
export const sheetSectionKind = (name: unknown) => {
  const kind = getSectionKind(String(name || ''));
  if (kind !== 'default') return kind;
  return normalizeName(name)
    .split(' ')
    .filter((token, index, tokens) => !(index > 0 && index === tokens.length - 1 && /^(\d+[a-z]?|[a-z]|x\d+)$/.test(token)))
    .join(' ');
};

const isRepeatMarker = (name: string) => /^repetir( \d+)?$/.test(normalizeName(name));

/**
 * Returns, for each marker (in timeline order), the index of the sheet section it
 * shows, or -1 when nothing in the sheet fits.
 */
export const alignMarkersToSheetSections = (
  markers: SheetAlignmentMarker[] = [],
  sheetSectionNames: unknown[] = [],
): number[] => {
  const sheetNames = (Array.isArray(sheetSectionNames) ? sheetSectionNames : []).map(normalizeName);
  const sheetKinds = (Array.isArray(sheetSectionNames) ? sheetSectionNames : []).map(sheetSectionKind);
  const total = sheetNames.length;
  let current = -1;

  return (Array.isArray(markers) ? markers : []).map((marker) => {
    const rawName = String(marker?.sectionName ?? marker?.name ?? '');
    const name = normalizeName(rawName);
    const explicitIndex = Number(marker?.sectionIndex);
    let index = -1;

    if (marker?.sectionIndex != null && Number.isInteger(explicitIndex) && explicitIndex >= 0 && explicitIndex < total) {
      index = explicitIndex;
    } else if (marker?.sectionOccurrence != null && Number.isInteger(Number(marker.sectionOccurrence))) {
      let seen = 0;
      index = sheetNames.findIndex((sheetName) => sheetName === name && (seen += 1) === Number(marker.sectionOccurrence));
    }

    if (index === -1 && current >= 0 && isRepeatMarker(rawName)) {
      index = current;
    }

    if (index === -1 && total > 0) {
      const kind = sheetSectionKind(rawName);
      if (current >= 0 && sheetKinds[current] === kind) {
        index = current + 1 < total && sheetKinds[current + 1] === kind ? current + 1 : current;
      } else {
        index = sheetKinds.findIndex((sheetKind, candidate) => candidate > current && sheetKind === kind);
        if (index === -1) {
          // Only earlier: a repeat. Prefer the same name, then the latest of that kind.
          let sameName = -1;
          let sameKind = -1;
          for (let candidate = Math.min(current, total - 1); candidate >= 0; candidate -= 1) {
            if (sameName === -1 && sheetNames[candidate] === name) sameName = candidate;
            if (sameKind === -1 && sheetKinds[candidate] === kind) sameKind = candidate;
          }
          index = sameName !== -1 ? sameName : sameKind;
        }
        if (index === -1) index = current;
      }
    }

    if (index >= 0) current = index;
    return index;
  });
};

/** True when no marker says which sheet section it belongs to (e.g. REAPER markers). */
export const markersLackSheetIdentity = (markers: Array<SheetAlignmentMarker & { sectionKey?: string }> = []) => (
  (Array.isArray(markers) ? markers : []).every((marker) => (
    !Number.isInteger(Number(marker?.sectionIndex ?? NaN))
    && !Number.isInteger(Number(marker?.sectionOccurrence ?? NaN))
    && !String(marker?.sectionKey || '').trim()
  ))
);

/**
 * The sheet section playing at `time` (seconds on the markers' own timeline), with
 * the same kind + order rule as the rehearsal view. -1 when nothing fits.
 * Used to announce the section over LIVE: a REAPER marker index is not a sheet index.
 */
export const sheetSectionIndexAtTime = (
  markers: Array<SheetAlignmentMarker & { startSec?: number | string | null }> = [],
  sheetSectionNames: unknown[] = [],
  time: number,
): number => {
  const timed = (Array.isArray(markers) ? markers : [])
    .filter((marker) => readMarkerSeconds(marker?.startSec) !== null)
    .sort((left, right) => Number(left.startSec) - Number(right.startSec));
  if (!timed.length || !Number.isFinite(time)) return -1;
  const aligned = alignMarkersToSheetSections(timed, sheetSectionNames);
  let index = 0;
  for (let candidate = 0; candidate < timed.length; candidate += 1) {
    if (Number(timed[candidate].startSec) <= time + 0.001) index = candidate;
    else break;
  }
  for (let candidate = index; candidate >= 0; candidate -= 1) {
    if (aligned[candidate] >= 0) return aligned[candidate];
  }
  return aligned.find((value) => value >= 0) ?? -1;
};
