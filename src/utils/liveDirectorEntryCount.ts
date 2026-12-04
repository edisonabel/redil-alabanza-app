/** barBeats: numbers said before restarting at 1; a 6/8 count says 1 2 3 – 1 2 3. */
export type EntryCountPlan = { beats: number; beatSeconds: number; entrySeconds: number | null; recorded: boolean; barBeats: number };
/** The number spoken (and shown) for the 0-based count step. */
export const entryCountLabel = (plan: Pick<EntryCountPlan, 'barBeats'>, index: number) => (index % Math.max(1, plan.barBeats || 1)) + 1;
export const ENTRY_COUNT_MARGIN_SECONDS = .35;
export function entryCountPlan(bpm: number, meter?: { numerator: number; denominator: number } | null, unoSeconds?: number | null): EntryCountPlan | null {
  if (!Number.isFinite(bpm) || bpm < 30 || bpm > 300) return null;
  const numerator = meter?.numerator ?? 4, denominator = meter?.denominator ?? 4;
  if (!Number.isInteger(numerator) || numerator < 1 || numerator > 16 || ![1,2,4,8,16].includes(denominator)) return null;
  // Compound meters (6/8, 9/8, 12/8) count every eighth in groups of three,
  // each group restarting at 1: 6/8 says 1 2 3 – 1 2 3. One bar, like 4/4.
  const compound = denominator === 8 && numerator >= 6 && numerator % 3 === 0;
  const beats = numerator;
  const beatSeconds = 60 / bpm * 4 / denominator;
  // La voz cuenta sonando solo si el compás de cuenta cabe antes del 1 con margen para agendarla; si el 1 cae
  // justo al compás (o antes), la cuenta va en la pausa.
  const entrySeconds = typeof unoSeconds === 'number' && Number.isFinite(unoSeconds) && unoSeconds >= beats * beatSeconds + ENTRY_COUNT_MARGIN_SECONDS ? unoSeconds : null;
  return { beats, beatSeconds, entrySeconds, recorded: entrySeconds !== null, barBeats: compound ? 3 : numerator };
}
/** Margen mínimo para agendar un sonido antes de que toque. */
const SCHEDULE_MARGIN_SECONDS = .15;
/**
 * Conteo sobre una canción que suena: el compás termina en `now + untilSeconds` (el «1» de la que entra) y,
 * si cabe, el nombre de la sección va antes, redondeado a tiempos enteros. null si el compás ya no cabe.
 */
export function scheduledCountTimes(now: number, untilSeconds: number, count: { beats: number; beatSeconds: number }, leadDuration?: number | null) {
  if (!Number.isFinite(now) || !(untilSeconds > 0) || !(count.beats > 0) || !(count.beatSeconds > 0)) return null;
  const endAt = now + untilSeconds, startAt = endAt - count.beats * count.beatSeconds;
  if (startAt < now + SCHEDULE_MARGIN_SECONDS) return null;
  const leadSeconds = typeof leadDuration === 'number' && leadDuration > 0 ? Math.ceil((leadDuration + .1) / count.beatSeconds) * count.beatSeconds : 0;
  const leadAt = leadSeconds && startAt - leadSeconds >= now + SCHEDULE_MARGIN_SECONDS ? startAt - leadSeconds : null;
  return { startAt, endAt, leadAt };
}
export function entryCountAt(plan: EntryCountPlan, time: number): number | 'ENTRA' | null {
  if (plan.entrySeconds === null || !Number.isFinite(time)) return null;
  const start = plan.entrySeconds - plan.beats * plan.beatSeconds;
  if (time < start - .00001 || time >= plan.entrySeconds + Math.min(.45, plan.beatSeconds * .7)) return null;
  if (time >= plan.entrySeconds - .00001) return 'ENTRA';
  return entryCountLabel(plan, Math.min(plan.beats, Math.floor(Math.max(0, time - start) / plan.beatSeconds + .00001) + 1) - 1);
}
export function queueNumberFromKey(key: string): number | null {
  return /^[0-9]$/.test(key) ? key === '0' ? 10 : Number(key) : null;
}
export const queueNumberShortcut = (number: number): string | undefined => number >= 1 && number <= 9 ? String(number) : number === 10 ? '0' : undefined;
