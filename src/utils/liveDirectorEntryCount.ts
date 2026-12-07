import type {GuideAudioGraph} from '../services/DynamicGuidePlayer';
/** Un número del conteo: `beat` tiempos después de que empieza la cuenta. */
export type CountStep = { beat: number; label: number };
/**
 * barBeats: numbers said before restarting at 1; a 6/8 count says 1 2 3 – 1 2 3.
 * beats: lo que dura la cuenta, en tiempos; steps: los números que se dicen y cuándo.
 */
export type EntryCountPlan = { beats: number; beatSeconds: number; entrySeconds: number | null; recorded: boolean; barBeats: number; steps: CountStep[] };
/** La entrada de una canción se cuenta en dos compases, para que no entre de golpe. */
export const ENTRY_COUNT_BARS = 2;
/**
 * Los números de `bars` compases. Con dos, el primero va más espaciado si el compás es par (4/4 «1 · 2 ·»,
 * 6/8 «1 · · 2 · ·») y entero si no (3/4 «1 2 3»); el último, siempre entero: 4/4 «1 · 2 · 1 2 3 4»,
 * 3/4 «1 2 3 1 2 3».
 */
export function countSteps(numerator: number, barBeats: number, bars = 1): CountStep[] {
  const bar = Array.from({ length: numerator }, (_, beat) => ({ beat, label: beat % Math.max(1, barBeats) + 1 }));
  if (bars < 2) return bar;
  const first = numerator >= 4 && numerator % 2 === 0 ? [{ beat: 0, label: 1 }, { beat: numerator / 2, label: 2 }] : bar;
  return [...first, ...bar.map(step => ({ beat: step.beat + numerator, label: step.label }))];
}
/** El número que se muestra en `elapsed` segundos de cuenta (el último dicho), o null antes del primero. */
export function countLabelAt(plan: Pick<EntryCountPlan, 'steps' | 'beatSeconds'>, elapsed: number): number | null {
  let label: number | null = null;
  for (const step of plan.steps) if (elapsed >= step.beat * plan.beatSeconds - .00001) label = step.label;
  return label;
}
/** The number spoken (and shown) for the 0-based count step. */
export const entryCountLabel = (plan: Pick<EntryCountPlan, 'barBeats'>, index: number) => (index % Math.max(1, plan.barBeats || 1)) + 1;
export const ENTRY_COUNT_MARGIN_SECONDS = .35;
export function entryCountPlan(bpm: number, meter?: { numerator: number; denominator: number } | null, unoSeconds?: number | null, bars = 1): EntryCountPlan | null {
  if (!Number.isFinite(bpm) || bpm < 30 || bpm > 300) return null;
  const numerator = meter?.numerator ?? 4, denominator = meter?.denominator ?? 4;
  if (!Number.isInteger(numerator) || numerator < 1 || numerator > 16 || ![1,2,4,8,16].includes(denominator)) return null;
  // Compound meters (6/8, 9/8, 12/8) count every eighth in groups of three,
  // each group restarting at 1: 6/8 says 1 2 3 – 1 2 3.
  const compound = denominator === 8 && numerator >= 6 && numerator % 3 === 0;
  const count = Math.max(1, Math.min(2, Math.round(bars) || 1)), beats = numerator * count;
  const beatSeconds = 60 / bpm * 4 / denominator;
  // La voz cuenta sonando solo si la cuenta entera cabe antes del 1 con margen para agendarla; si no, va en la
  // pausa y la canción arranca durante la cuenta, justo para que su 1 caiga en el «entra».
  const entrySeconds = typeof unoSeconds === 'number' && Number.isFinite(unoSeconds) && unoSeconds >= beats * beatSeconds + ENTRY_COUNT_MARGIN_SECONDS ? unoSeconds : null;
  const barBeats = compound ? 3 : numerator;
  return { beats, beatSeconds, entrySeconds, recorded: entrySeconds !== null, barBeats, steps: countSteps(numerator, barBeats, count) };
}
/** Margen mínimo para agendar un sonido antes de que toque. */
const SCHEDULE_MARGIN_SECONDS = .15;
/**
 * Conteo sobre una canción que suena: la cuenta termina en `now + untilSeconds` (el «1» de la que entra) y,
 * si cabe, el nombre de la sección va antes, redondeado a tiempos enteros. Si los dos compases no caben, se
 * cuenta solo el último (`barLength` tiempos); null si ni ese cabe.
 */
export function scheduledCountTimes(now: number, untilSeconds: number,
  count: { beats: number; beatSeconds: number; steps?: CountStep[]; barLength?: number }, leadDuration?: number | null) {
  if (!Number.isFinite(now) || !(untilSeconds > 0) || !(count.beats > 0) || !(count.beatSeconds > 0)) return null;
  const endAt = now + untilSeconds;
  let beats = count.beats, steps = count.steps ?? Array.from({ length: beats }, (_, beat) => ({ beat, label: beat + 1 }));
  if (endAt - beats * count.beatSeconds < now + SCHEDULE_MARGIN_SECONDS && count.barLength && count.barLength < beats) {
    const skip = beats - count.barLength;
    beats = count.barLength; steps = steps.filter(step => step.beat >= skip).map(step => ({ beat: step.beat - skip, label: step.label }));
  }
  const startAt = endAt - beats * count.beatSeconds;
  if (startAt < now + SCHEDULE_MARGIN_SECONDS) return null;
  const leadSeconds = typeof leadDuration === 'number' && leadDuration > 0 ? Math.ceil((leadDuration + .1) / count.beatSeconds) * count.beatSeconds : 0;
  const leadAt = leadSeconds && startAt - leadSeconds >= now + SCHEDULE_MARGIN_SECONDS ? startAt - leadSeconds : null;
  return { startAt, endAt, leadAt, steps };
}
export function entryCountAt(plan: EntryCountPlan, time: number): number | 'ENTRA' | null {
  if (plan.entrySeconds === null || !Number.isFinite(time)) return null;
  const start = plan.entrySeconds - plan.beats * plan.beatSeconds;
  if (time < start - .00001 || time >= plan.entrySeconds + Math.min(.45, plan.beatSeconds * .7)) return null;
  if (time >= plan.entrySeconds - .00001) return 'ENTRA';
  return countLabelAt(plan, time - start);
}
export function queueNumberFromKey(key: string): number | null {
  return /^[0-9]$/.test(key) ? key === '0' ? 10 : Number(key) : null;
}
export const queueNumberShortcut = (number: number): string | undefined => number >= 1 && number <= 9 ? String(number) : number === 10 ? '0' : undefined;
export type GuideLevel = ReturnType<GuideAudioGraph['readState']>;
/**
 * Nivel y lado de la voz del conteo. En Sobreponer / Cruzada la cuenta sigue después de que entra la canción
 * nueva, y ahí la pista Guide de la anterior ya no existe: la voz pasa al nivel de la guía de la nueva y, si
 * todavía no está, conserva el último que tuvo. Nunca se calla porque una pista desapareció.
 */
export const readGuideLevel=(graphs:(GuideAudioGraph|null|undefined)[],last:GuideLevel|null)=>{
  for(const graph of graphs){if(!graph)continue;try{const state=graph.readState();if(!state.missing)return state;}catch{/* el siguiente */}}
  return last;
};
