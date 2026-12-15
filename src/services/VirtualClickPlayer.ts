import type { GuideAudioGraph } from './DynamicGuidePlayer';
import { clickLayerGrid, type GeneratedClickSettings } from '../utils/liveDirectorGeneratedClick';

// Click para canciones sin pista Click: el mismo metrónomo digital de siempre (sus sonidos y sus capas Acento,
// Blancas, Negras, Corcheas y Semicorcheas, con el panel del metrónomo), agendado en el reloj del audio a partir
// del tiempo de la canción. Las capas siguen las mismas reglas que el click generado del motor.
const LOOKAHEAD_SECONDS = .25;
// Igual que el motor: los archivos tienen pico ~0,6; +3 dB en todas las capas, y el acento igualado a la negra.
const SAMPLE_GAIN = 1.41;
const SAMPLE_NAMES = ['accents', 'quarter', 'eighth', 'sixteenth'] as const;
let samplesPromise: { context: BaseAudioContext; promise: Promise<AudioBuffer[]> } | null = null;

function loadSamples(context: BaseAudioContext) {
  if (samplesPromise?.context === context) return samplesPromise.promise;
  const promise = Promise.all(SAMPLE_NAMES.map(async name => {
    const response = await fetch(`/audio/click-classic/${name}.wav`);
    if (!response.ok) throw new Error('No se pudieron cargar los sonidos del metrónomo.');
    return context.decodeAudioData(await response.arrayBuffer());
  })).then(buffers => {
    const peak = (buffer: AudioBuffer) => Math.max(...Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel).reduce((max, value) => Math.max(max, Math.abs(value)), 0)));
    const accentGain = peak(buffers[1]) > peak(buffers[0]) && peak(buffers[0]) > 0 ? Math.min(4, peak(buffers[1]) / peak(buffers[0])) : 1;
    buffers.forEach((buffer, index) => {
      const gain = SAMPLE_GAIN * (index === 0 ? accentGain : 1);
      for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
        const data = buffer.getChannelData(channel);
        for (let i = 0; i < data.length; i += 1) data[i] = Math.max(-1, Math.min(1, data[i] * gain));
      }
    });
    return buffers;
  }).catch(error => { samplesPromise = null; throw error; });
  samplesPromise = { context, promise };
  return promise;
}

/**
 * Un salto que ya está agendado en el motor: al llegar a `boundary` (segundo de lo que suena) la canción pasa a
 * `target`. `settings` cambia el metrónomo en ese instante (otra canción; null lo calla); sin él sigue el mismo.
 */
export type VirtualClickJump = { boundary: number; target: number; settings?: GeneratedClickSettings | null };
type Scheduled = { source: AudioBufferSourceNode; at: number };
const gridKey = (value: GeneratedClickSettings | null | undefined) => value ? `${value.bpm}:${value.originSeconds}:${value.numerator}/${value.denominator}` : '';
const sameJump = (a: VirtualClickJump | null, b: VirtualClickJump | null) => a === b || (!!a && !!b && Math.abs(a.boundary - b.boundary) < 1e-4
  && Math.abs(a.target - b.target) < 1e-4 && ('settings' in a) === ('settings' in b) && gridKey(a.settings) === gridKey(b.settings));
// Tras un cambio de canción preparado, el panel de la anterior se desmonta (apaga el metrónomo) antes de que el
// de la nueva lo encienda: en ese rato sigue el metrónomo que se preparó para la nueva.
const SWITCH_HANDOFF_MS = 3000;
// Lo que puede tardar el motor en avisar que ya entró la otra canción (o la otra sección) después del salto.
const JUMP_COMMIT_GRACE_SECONDS = 1;

export class VirtualClickPlayer {
  private gain: GainNode; private left: GainNode; private right: GainNode; private merger: ChannelMergerNode;
  private layerGains: GainNode[];
  private samples: AudioBuffer[] | null = null;
  private settings: GeneratedClickSettings | null = null;
  private scheduled = new Map<string, Scheduled>();
  // Pulsos del destino de un salto agendado (después del salto), en la grilla del destino.
  private nextScheduled = new Map<string, Scheduled>();
  // Conteo de entrada en pausa: la canción todavía no suena, así que estos pulsos no siguen su tiempo.
  private countScheduled = new Map<string, Scheduled>();
  private songSwitch: VirtualClickJump | null = null;
  private jump: VirtualClickJump | null = null;
  private handoffUntil = 0;
  // Ya se agendaron pulsos del destino: el salto se da por hecho hasta ver dónde quedó la canción.
  private crossing = false;
  private anchor: number | null = null;
  private lastReading: { time: number; wall: number } | null = null;
  private drift = 0;
  constructor(private graph: Pick<GuideAudioGraph, 'context' | 'destination' | 'readState'>) {
    const { context } = graph;
    this.gain = context.createGain(); this.left = context.createGain(); this.right = context.createGain();
    this.merger = context.createChannelMerger(2);
    this.gain.connect(this.left).connect(this.merger, 0, 0); this.gain.connect(this.right).connect(this.merger, 0, 1);
    this.merger.connect(graph.destination);
    this.layerGains = Array.from({ length: 5 }, () => { const layer = context.createGain(); layer.gain.value = 0; layer.connect(this.gain); return layer; });
  }
  async load() { this.samples = await loadSamples(this.graph.context); }
  /** Lo que eligió el panel del metrónomo; null lo apaga. Cambiar el tempo o el compás rehace lo agendado. */
  configure(settings: GeneratedClickSettings | null) {
    if (!settings && this.settings && performance.now() < this.handoffUntil) return Boolean(this.samples);
    if (gridKey(settings) !== gridKey(this.settings)) this.stop();
    this.applySettings(settings);
    return Boolean(this.samples);
  }
  private applySettings(settings: GeneratedClickSettings | null) {
    this.settings = settings;
    const now = this.graph.context.currentTime;
    this.layerGains.forEach((layer, index) => {
      const level = !settings || (index === 0 && !settings.accentConfirmed) ? 0 : settings.levels[index];
      layer.gain.setTargetAtTime(level, now, .01);
    });
  }
  /** Cambio de canción (o reinicio) agendado en el motor; null cuando se cancela. Tiene prioridad sobre `setJump`. */
  prepareSwitch(next: VirtualClickJump | null) {
    if (sameJump(next, this.songSwitch) || (this.songSwitch && this.locked())) return;
    if (next?.settings && !this.samples) void this.load().catch(() => undefined);
    this.songSwitch = next; this.dropNext();
  }
  /** El próximo salto de sección agendado (arreglo, salto o repetición); null si la canción sigue de corrido. */
  setJump(next: VirtualClickJump | null) {
    if (sameJump(next, this.jump) || (this.jump && this.next === this.jump && this.locked())) return;
    const before = this.songSwitch ?? this.jump;
    this.jump = next;
    if ((this.songSwitch ?? this.jump) !== before) this.dropNext();
  }
  private get next() { return this.songSwitch ?? this.jump; }
  // A un instante del salto ya no se cambia: el motor tampoco puede cancelarlo, y la pantalla puede avisar tarde
  // (con la sección o la canción de antes) que ya no hay salto. Se resuelve solo al ver dónde quedó la canción.
  private locked() {
    const next = this.next, reading = this.lastReading;
    return Boolean(next && (this.crossing || (reading && reading.time >= next.boundary - LOOKAHEAD_SECONDS - .05)));
  }
  private syncMix() {
    const { context } = this.graph, state = this.graph.readState();
    this.gain.gain.setTargetAtTime(Math.max(0, Math.min(2, state.gain)), context.currentTime, .005);
    this.left.gain.value = state.route === 'right' ? 0 : 1;
    this.right.gain.value = state.route === 'left' ? 0 : 1;
  }
  // Solo se callan los pulsos que todavía no sonaron: uno que ya empezó termina entero (cortarlo se oye).
  private silence(map: Map<string, Scheduled>) {
    const now = this.graph.context.currentTime;
    for (const { source, at } of map.values()) {
      if (at > now + .005) { try { source.stop(); } catch { /* ya terminó */ } source.disconnect(); }
    }
    map.clear();
  }
  private dropNext() { this.silence(this.nextScheduled); this.crossing = false; }
  stop() {
    this.silence(this.scheduled); this.dropNext();
    this.anchor = null; this.lastReading = null; this.drift = 0;
  }
  private commitNext(next: VirtualClickJump, anchor: number | null) {
    this.silence(this.scheduled);
    this.scheduled = this.nextScheduled; this.nextScheduled = new Map();
    if ('settings' in next) {
      this.applySettings(next.settings ?? null);
      if (next.settings) this.handoffUntil = performance.now() + SWITCH_HANDOFF_MS;
    }
    if (next === this.songSwitch) this.songSwitch = null; else this.jump = null;
    this.anchor = anchor; this.drift = 0; this.crossing = false;
  }
  /**
   * Conteo de entrada en pausa («1 2 3 1 2 3»): el metrónomo marca cada tiempo junto a la voz, con su volumen,
   * su salida y sus capas (negras en cada tiempo, acento en el primero de cada compás). `at` va en el reloj de
   * `context`; si no es el reloj de este metrónomo, o no hay metrónomo elegido, no marca. Devuelve cómo callarlo.
   */
  countIn(beats: { at: number; downbeat: boolean }[], context: BaseAudioContext) {
    this.silence(this.countScheduled);
    const settings = this.settings, samples = this.samples, levels = settings?.levels;
    if (context !== this.graph.context || !settings || !samples || !levels || !beats.length) return null;
    this.syncMix();
    // Las negras; si el panel las tiene apagadas, la capa de pulso más fuerte que esté sonando.
    const samplesByLayer = [0, 1, 1, 2, 3];
    const pulse = levels[2] > 0 ? 2 : [1, 3, 4].reduce((best, index) => levels[index] > levels[best] ? index : best, 1);
    const accent = settings.accentConfirmed && levels[0] > 0;
    if (!(levels[pulse] > 0) && !accent) return null;
    const map = this.countScheduled;
    const play = (layer: number, at: number, key: string) => {
      if (at < this.graph.context.currentTime) return;
      const source = this.graph.context.createBufferSource();
      source.buffer = samples[samplesByLayer[layer]];
      source.connect(this.layerGains[layer]);
      const entry = { source, at };
      source.onended = () => { source.disconnect(); if (map.get(key) === entry) map.delete(key); };
      source.start(at);
      map.set(key, entry);
    };
    beats.forEach((beat, index) => {
      if (levels[pulse] > 0) play(pulse, beat.at, `pulse:${index}`);
      if (accent && beat.downbeat) play(0, beat.at, `accent:${index}`);
    });
    return () => { if (this.countScheduled === map) this.silence(map); };
  }
  /** Agenda los pulsos de `settings` entre `from` y `to` (segundos de esa grilla), sonando en `base + segundo`. */
  private schedule(settings: GeneratedClickSettings, samples: AudioBuffer[], map: Map<string, Scheduled>, from: number, to: number, base: number) {
    if (!(to >= from)) return;
    // Capas como en el motor: acento por compás, blancas, negras, corcheas a contratiempo y semicorcheas.
    const samplesByLayer = [0, 1, 1, 2, 3];
    const layers = clickLayerGrid(settings.bpm, settings.numerator, settings.denominator)
      .map((layer, index) => ({ ...layer, sample: samplesByLayer[index] }));
    layers.forEach((layer, layerIndex) => {
      const level = layerIndex === 0 && !settings.accentConfirmed ? 0 : settings.levels[layerIndex];
      if (!(level > 0)) return;
      const start = settings.originSeconds + layer.phase;
      const first = Math.ceil((from - start) / layer.period - 1e-6), last = Math.floor((to - start) / layer.period + 1e-6);
      for (let index = first; index <= last; index += 1) {
        const at = start + index * layer.period, key = `${layerIndex}:${index}`;
        if (at < 0 || at > to + 1e-6 || map.has(key)) continue;
        const source = this.graph.context.createBufferSource();
        source.buffer = samples[layer.sample];
        source.connect(this.layerGains[layerIndex]);
        const entry = { source, at: base + at };
        source.onended = () => { source.disconnect(); if (map.get(key) === entry) map.delete(key); };
        source.start(base + at);
        map.set(key, entry);
      }
    });
  }
  /** `time`: segundo de la canción ahora mismo. Sin tocar, sin sonidos o sin metrónomo elegido, calla. */
  update(time: number, playing: boolean) {
    this.syncMix();
    const samples = this.samples, pending = this.next;
    if (!playing || !samples || !Number.isFinite(time) || (!this.settings && !pending?.settings)) { this.stop(); return; }
    // Al arrancar o saltar, la primera lectura del tiempo puede venir corrida: se agenda solo cuando dos
    // lecturas seguidas avanzan al paso del reloj real.
    const wall = performance.now() / 1000, previous = this.lastReading;
    this.lastReading = { time, wall };
    if (!previous || Math.abs((time - previous.time) - (wall - previous.wall)) > .015) return;
    const measured = this.graph.context.currentTime - time;
    // El salto agendado ya ocurrió: el destino sigue con la referencia del reloj que tenía (sin hueco ni
    // pulso repetido). Si pasó el punto y la canción siguió de corrido, el salto no se hizo.
    if (pending) {
      const nearTarget = time >= pending.target - .1 && time < pending.target + 2;
      const expected = this.anchor === null ? null : this.anchor + pending.boundary - pending.target;
      if (nearTarget && (expected === null ? Math.abs(time - pending.boundary) > 2 : Math.abs(measured - expected) < .25)) {
        this.commitNext(pending, expected);
      } else if (this.anchor !== null && Math.abs(measured - this.anchor) < .25 && time >= pending.boundary + JUMP_COMMIT_GRACE_SECONDS) {
        if (pending === this.songSwitch) this.songSwitch = null; else this.jump = null;
        this.dropNext();
      }
    }
    // La referencia del reloj queda fija mientras la canción avanza pareja (la lectura del tiempo llega por
    // bloques de audio y movería cada pulso unos milisegundos). Un salto no agendado (otra sección, una
    // repetición) la renueva al instante; una diferencia chica solo si se mantiene varias lecturas.
    const deviation = this.anchor === null ? 0 : Math.abs(measured - this.anchor);
    this.drift = deviation > .02 ? this.drift + 1 : 0;
    if (deviation > .25 || this.drift >= 4) { this.stop(); this.lastReading = { time, wall }; }
    if (this.anchor === null) this.anchor = measured;
    const anchor = this.anchor, horizon = time + LOOKAHEAD_SECONDS, next = this.next;
    // Antes del salto suena la grilla de lo que suena (sin el pulso del punto de salto: ese es el primero del
    // destino); desde el salto, la del destino, en la misma referencia del reloj.
    const limit = next ? next.boundary - 1e-4 : Infinity;
    if (this.settings) this.schedule(this.settings, samples, this.scheduled, time, Math.min(horizon, limit), anchor);
    if (next && horizon >= next.boundary) {
      const settings = 'settings' in next ? next.settings : this.settings;
      this.crossing = true;
      if (settings) this.schedule(settings, samples, this.nextScheduled, next.target, next.target + (horizon - next.boundary), anchor + next.boundary - next.target);
    }
  }
  dispose() { this.stop(); this.silence(this.countScheduled); this.songSwitch = null; this.jump = null; this.layerGains.forEach(layer => layer.disconnect()); this.merger.disconnect(); this.gain.disconnect(); }
}
