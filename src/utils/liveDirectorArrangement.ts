import type { LiveDirectorSectionVisual } from './liveDirectorSongSession';
export type ArrangementEntry = { id: string; sectionId: string };
export const MAX_ARRANGEMENT_SECTIONS = 80;
export function originalArrangement(sections: LiveDirectorSectionVisual[]): ArrangementEntry[] {
  return sections.map(section => ({ id: section.id, sectionId: section.id }));
}
export function resolveArrangement(sections: LiveDirectorSectionVisual[], entries: ArrangementEntry[]): LiveDirectorSectionVisual[] {
  const byId = new Map(sections.map(section => [section.id, section]));
  const seen = new Set<string>();
  if (!entries.length || entries.length > MAX_ARRANGEMENT_SECTIONS) throw new Error('El arreglo debe tener entre 1 y 80 secciones.');
  return entries.map(entry => {
    const source = byId.get(entry.sectionId);
    if (!source || seen.has(entry.id)) throw new Error('El arreglo contiene una sección no disponible.');
    seen.add(entry.id);
    return { ...source, id: entry.id };
  });
}
export function arrangementDuration(sections: LiveDirectorSectionVisual[]) {
  return sections.reduce((total, section) => total + section.endTime - section.startTime, 0);
}

export function arrangementTimeline(sections: LiveDirectorSectionVisual[]) {
  let cursor = 0;
  return sections.map(section => {
    const entry = { ...section, startTime: cursor, endTime: cursor + section.endTime - section.startTime };
    cursor = entry.endTime; return entry;
  });
}
export function arrangementElapsed(sections: LiveDirectorSectionVisual[], index: number, sourceTime: number) {
  let elapsed = 0;
  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    if (i === index) return elapsed + Math.max(0, Math.min(section.endTime - section.startTime, sourceTime - section.startTime));
    elapsed += section.endTime - section.startTime;
  }
  return elapsed;
}
export function arrangementSourceAt(sections: LiveDirectorSectionVisual[], time: number) {
  let elapsed = 0;
  for (let i = 0; i < sections.length; i++) {
    const section = sections[i], duration = section.endTime - section.startTime;
    if (time < elapsed + duration || i === sections.length - 1) return { id: section.id, time: Math.min(section.endTime - .001, section.startTime + Math.max(0, time - elapsed)) };
    elapsed += duration;
  }
  return null;
}

/**
 * An event arrangement saved while an instruction (Baja intensidad, Hits…) still counted as a
 * section keeps working: that entry is dropped when the section right before it in the
 * arrangement now covers it (the instruction's time was absorbed by it). Any other missing
 * section returns null: the arrangement really needs to be rebuilt.
 */
export function repairArrangementWithoutInstructions(
  sections: Array<{ id: string; startTime: number; endTime: number }>,
  entries: ArrangementEntry[] | null,
  instructions: ReadonlyArray<{ id: string; startSec: number }> | null | undefined,
  offsetSeconds = 0,
): ArrangementEntry[] | null {
  if (!entries) return null;
  const byId = new Map(sections.map(section => [section.id, section]));
  if (entries.every(entry => byId.has(entry.sectionId))) return entries;
  const repaired: ArrangementEntry[] = [];
  for (const entry of entries) {
    if (byId.has(entry.sectionId)) { repaired.push(entry); continue; }
    const instruction = instructions?.find(item => item.id === entry.sectionId);
    const previous = repaired.length ? byId.get(repaired[repaired.length - 1].sectionId) : null;
    const time = instruction ? instruction.startSec + offsetSeconds : NaN;
    if (!previous || !(time >= previous.startTime - 0.05 && time <= previous.endTime + 0.05)) return null;
  }
  return repaired.length ? repaired : null;
}
