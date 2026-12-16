import {entryCountPlan} from '../utils/liveDirectorEntryCount';
import { guideVoiceLead, resolveGuideCue, type GuideCuePlan, type GuideInstructionCue } from '../utils/liveDirectorGuideCues';
import type { TrackOutputRoute } from '../utils/liveDirectorTrackRouting';
import { loadCueBuffer } from '../utils/cueAudioLibrary';
import { guideCountForBoundary, guideCountPulse, type GuideCountSeries } from '../utils/liveDirectorGuideCounts';
export type GuideAudioGraph = {
  context: AudioContext; destination: AudioNode;
  /** `missing`: la pista Guide ya no está en el motor (entró otra canción); no dice nada de su nivel. */
  readState: () => { gain: number; route: TrackOutputRoute; missing?: boolean };
  setOverride: (enabled: boolean) => void;
  scheduleRecordedGuideDuck: (startAudioTime: number, endAudioTime: number, boundarySeconds?: number, voiceEndAudioTime?: number) => Promise<void>;
  clearRecordedGuideDuck: () => void;
};
type CueAsset = { key: string; url: string; label: string };
export class DynamicGuidePlayer {
  private buffers = new Map<string, AudioBuffer>();
  private gain: GainNode;
  private left: GainNode;
  private right: GainNode;
  private merger: ChannelMergerNode;
  private sources = new Set<AudioBufferSourceNode>();
  private duckScheduled = false;
  private cueGeneration = 0;
  private planKey = '';
  private played = new Set<string>();
  private lastTime: number | null = null;
  private lastWall = 0;
  private disposed = false;
  private previousGain = Number.NaN;
  private previousRoute = '';
  private available = new Set<string>();
  // Instructions keep their own sources and memory: a section cue change never cancels them.
  private cueSources = new Set<AudioBufferSourceNode>();
  private spoken = new Set<string>();
  // Ventanas (tiempo de audio) ya ocupadas por voces. El anuncio de sección con su conteo va pegado al
  // compás y manda; las órdenes buscan un hueco antes, o justo después, para no encimarse nunca.
  private windows: Array<{ kind: 'section' | 'cue'; start: number; end: number; source?: AudioBufferSourceNode; key?: string; latest?: number; boundary?: number }> = [];
  // Conteos de la guía grabada (tiempo de canción): la voz cuenta donde contaba ella, al pulso de la canción.
  private counts: GuideCountSeries[] = [];
  private attacks = new WeakMap<AudioBuffer, number>();
  private cueTime: number | null = null;
  private cueWall = 0;
  public events: Array<{ key: string; status: 'scheduled' | 'late' | 'missing' | 'cancelled' | 'collision'; audioTime: number; boundary?: number }> = [];
  constructor(private graph: GuideAudioGraph) {
    const context = graph.context;
    this.gain = context.createGain(); this.left = context.createGain(); this.right = context.createGain();
    this.merger = context.createChannelMerger(2);
    this.gain.connect(this.left).connect(this.merger, 0, 0);
    this.gain.connect(this.right).connect(this.merger, 0, 1);
    this.merger.connect(graph.destination);
    this.syncMix();
  }
  setGuideCounts(series: GuideCountSeries[]) {
    this.counts = series; this.planKey = '';
  }
  /** Segundos de silencio antes de la palabra: el ataque, no el comienzo del archivo, cae en el tiempo. */
  private attack(buffer: AudioBuffer): number {
    let seconds = this.attacks.get(buffer);
    if (seconds === undefined) {
      const data = buffer.getChannelData(0);
      let peak = 0; for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
      let index = 0; while (index < data.length && Math.abs(data[index]) < peak * .1) index++;
      seconds = index < data.length ? index / buffer.sampleRate : 0;
      this.attacks.set(buffer, seconds);
    }
    return seconds;
  }
  private record(key: string, status: 'scheduled' | 'late' | 'missing' | 'cancelled' | 'collision', boundary?: number) {
    this.events.push({ key, status, audioTime: this.graph.context.currentTime, boundary });
    if (this.events.length > 64) this.events.shift();
  }
  async load(signal: AbortSignal) {
    const response = await fetch('/audio/guide-es/manifest.json', { signal });
    if (!response.ok) throw new Error('No se encontró la biblioteca de voces.');
    const assets = await response.json() as CueAsset[];
    // Small local mono samples; keep network/decode concurrency bounded.
    let index = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (index < assets.length) {
        const asset = assets[index++];
        let buffer: AudioBuffer;
        try { buffer = await loadCueBuffer(this.graph.context, asset.url); }
        catch { throw new Error(`No se pudo preparar la voz ${asset.label}.`); }
        if (signal.aborted || this.disposed) throw new DOMException('Cancelado', 'AbortError');
        this.buffers.set(asset.key, buffer); this.available.add(asset.key);
      }
    }));
    return this.buffers.size;
  }
  syncMix() {
    const { context } = this.graph, state = this.graph.readState();
    // Al entrar otra canción la pista de esta deja de existir: la voz no se calla por eso (sigue su último nivel).
    if (state.missing) return;
    const gain = Math.max(0, Math.min(2, state.gain));
    if (!Number.isFinite(this.previousGain) || Math.abs(gain - this.previousGain) > .0001) {
      if (gain === 0) {
        this.gain.gain.cancelScheduledValues(context.currentTime);
        this.gain.gain.setValueAtTime(0, context.currentTime);
      } else this.gain.gain.setTargetAtTime(gain, context.currentTime, .005);
      this.previousGain = gain;
    }
    // Guide is mono and hard-panned to the guide route, never stereo.
    if (state.route !== this.previousRoute) {
      this.left.gain.setValueAtTime(state.route === 'right' ? 0 : 1, context.currentTime);
      this.right.gain.setValueAtTime(state.route === 'right' ? 1 : 0, context.currentTime);
      this.previousRoute = state.route;
    }
  }
  private stopSource() {
    this.cueGeneration++;
    if (this.sources.size) {
      for(const source of this.sources){try{source.stop();}catch{}source.disconnect();}
      this.sources.clear();this.record(this.planKey,'cancelled');
    }
    if (this.duckScheduled) {
      this.graph.clearRecordedGuideDuck();
      this.duckScheduled = false;
    }
    this.windows = this.windows.filter(window => window.kind !== 'section');
  }
  private stopInstructions() {
    for (const source of this.cueSources) { try { source.stop(); } catch {} source.disconnect(); }
    this.cueSources.clear();
    this.windows = this.windows.filter(window => window.kind !== 'cue');
  }
  private startVoice(key: string, when: number, boundary?: number) {
    const source = this.graph.context.createBufferSource(); source.buffer = this.buffers.get(key)!;
    source.connect(this.gain); this.cueSources.add(source);
    source.onended = () => { source.disconnect(); this.cueSources.delete(source); };
    source.start(when); this.record(key, 'scheduled', boundary);
    return source;
  }
  /** Primer inicio libre para una voz: lo preferido o antes; si no cabe, después, sin pasar de `latest`. */
  private freeSlot(duration: number, preferred: number, latest: number): number | null {
    const now = this.graph.context.currentTime, earliest = now + .12, gap = .12;
    this.windows = this.windows.filter(window => window.end > now);
    const clash = (start: number) => this.windows.find(window => start < window.end + gap && start + duration + gap > window.start);
    for (let start = preferred, tries = 0; start >= earliest && tries < 8; tries++) {
      const busy = clash(start); if (!busy) return start;
      start = busy.start - gap - duration;
    }
    for (let start = Math.max(earliest, preferred), tries = 0; start <= latest && tries < 8; tries++) {
      const busy = clash(start); if (!busy) return start;
      start = busy.end + gap;
    }
    return null;
  }
  private placeCue(key: string, preferred: number, latest: number, boundary?: number) {
    const duration = this.buffers.get(key)!.duration, when = this.freeSlot(duration, preferred, latest);
    if (when === null) { this.record(key, 'collision', boundary); return; }
    const source = this.startVoice(key, when, boundary);
    this.windows.push({ kind: 'cue', start: when, end: when + duration, source, key, latest, boundary });
  }
  /** Reserva el anuncio de sección y aparta las órdenes ya programadas que caen encima. */
  private reserveSection(start: number, end: number) {
    const gap = .12;
    const displaced = this.windows.filter(window => window.kind === 'cue' && window.start < end + gap && window.end + gap > start);
    this.windows = this.windows.filter(window => !displaced.includes(window));
    this.windows.push({ kind: 'section', start, end });
    for (const cue of displaced) {
      if (cue.source) { try { cue.source.stop(); } catch {} cue.source.disconnect(); this.cueSources.delete(cue.source); }
      if (cue.key) this.placeCue(cue.key, cue.start, cue.latest ?? cue.start, cue.boundary);
    }
  }
  pause() {
    this.stopSource(); this.planKey = ''; this.lastTime = null; this.played.clear();
    this.stopInstructions(); this.spoken.clear(); this.cueTime = null; this.windows = [];
  }
  /** Speaks each instruction before its point with the section-name lead, gain and route. */
  updateInstructions(cues: ReadonlyArray<GuideInstructionCue>, songTime: number, bpm: number) {
    if (this.disposed) return;
    const wall = performance.now();
    if (this.cueTime !== null && (songTime < this.cueTime - .1 || songTime - this.cueTime > (wall - this.cueWall) / 1000 + .4)) {
      this.stopInstructions(); this.spoken.clear();
    }
    this.cueTime = songTime; this.cueWall = wall;
    const context = this.graph.context;
    for (const cue of cues) {
      const id = `${cue.id}:${cue.startSec}`;
      if (cue.startSec < songTime || this.spoken.has(id)) continue;
      const key = resolveGuideCue(cue.name, this.available);
      if (!key) { this.spoken.add(id); this.record(cue.name, 'missing', cue.startSec); continue; }
      const voice = this.buffers.get(key)!.duration;
      const delay = cue.startSec - guideVoiceLead(voice, bpm) - songTime;
      if (delay > 8) break;
      this.spoken.add(id);
      if (cue.startSec - songTime < voice + .3) { this.record(key, 'late', cue.startSec); continue; }
      // Puede correrse hasta medio segundo después de su punto si un anuncio de sección ocupa el hueco.
      this.placeCue(key, context.currentTime + Math.max(.12, delay), context.currentTime + (cue.startSec - songTime) + .5, cue.startSec);
    }
  }
  /** Manual instruction from the live controls: speak it now. */
  /** Audio ya cargado de un nombre de sección («Intro»), o null si no hay voz para él. */
  cueBuffer(name: string): AudioBuffer | null {
    const key = this.disposed ? null : resolveGuideCue(name, this.available);
    return key ? this.buffers.get(key) ?? null : null;
  }
  speakNow(name: string): boolean {
    const key = this.disposed ? null : resolveGuideCue(name, this.available);
    if (!key) return false;
    this.syncMix(); this.startVoice(key, this.graph.context.currentTime + .05);
    return true;
  }
  /** `range`: el tramo de tempo de la sección que entra (medley); el pulso de la guía se toma solo de ahí. */
  update(plan: GuideCuePlan | null, songTime: number, bpm: number,meter?:{numerator:number;denominator:number}|null,range?:{start:number;end:number}|null) {
    if (this.disposed) return;
    this.syncMix();
    const wall = performance.now();
    if (this.lastTime !== null && (songTime < this.lastTime - .1 || songTime - this.lastTime > (wall - this.lastWall) / 1000 + .4)) {
      this.stopSource(); this.planKey = ''; this.played.clear();
    }
    this.lastTime = songTime; this.lastWall = wall;
    const key = plan ? `${plan.id}:${plan.boundary}:${plan.name}:${plan.countIn?`${plan.countBars??1}:${bpm}:${meter?.numerator??4}/${meter?.denominator??4}:${this.counts.length}`:'voice'}` : '';
    if (key !== this.planKey) { this.stopSource(); this.planKey = key; }
    if (!plan || this.played.has(key)) return;
    const cueKey=resolveGuideCue(plan.name,this.available),buffer=cueKey?this.buffers.get(cueKey):undefined;
    const context=this.graph.context,boundaryAudioTime=context.currentTime+plan.boundary-songTime;
    // Donde contaba la guía grabada, en esos mismos tiempos; si no, un compás al pulso con que ella cuenta
    // (o al tempo). Cada número suena entero, a su velocidad, con el ataque sobre el tiempo.
    // La entrada de la canción cuenta dos compases («1 · 2 · 1 2 3 4», «1 2 3 1 2 3»), al pulso de la guía.
    const bars=plan.countBars===2?2:1;
    const count=plan.countIn?entryCountPlan(bpm,meter,null,bars):null,detected=plan.countIn&&bars===1?guideCountForBoundary(this.counts,plan.boundary):null;
    const step=guideCountPulse(this.counts,range)??count?.beatSeconds;
    const countTimes=detected?detected.onsets:count&&step?count.steps.map(item=>plan.boundary-(count.beats-item.beat)*step):null;
    // A recorded count keeps its own numbers; an added 6/8 count restarts at 1 each bar.
    const label=(i:number)=>String(!detected&&count?count.steps[i].label:i+1);
    const canCount=countTimes&&countTimes.every((_,i)=>this.buffers.has(label(i)));
    const voices:Array<{key:string;buffer:AudioBuffer;when:number;rate:number}>=[];
    if(canCount&&countTimes){
      const numbers=countTimes.map((time,i)=>{const buffer=this.buffers.get(label(i))!;return {key:label(i),buffer,when:context.currentTime+time-songTime-this.attack(buffer),rate:1};});
      const start=numbers[0].when;
      if(start>=context.currentTime+.12){
        const nameStart=buffer?start-buffer.duration-.15:start;
        if(nameStart-context.currentTime>8)return;
        if(buffer&&cueKey&&nameStart>=context.currentTime+.12)voices.push({key:cueKey,buffer,when:nameStart,rate:1});
        voices.push(...numbers);
      }else{
        // Never start an incomplete count. The existing destination-name cue
        // can still replace a misleading recorded phrase when there is time.
        this.record('count-in','late',plan.boundary);
      }
    }
    if(!voices.length){
      if(!buffer||!cueKey){this.played.add(key);this.record(key,'missing',plan.boundary);return;}
      const lead=Math.max(buffer.duration+.15,4*60/(Number.isFinite(bpm)&&bpm>0?bpm:120));
      const delay=plan.boundary-lead-songTime;if(delay>8)return;
      if(plan.boundary-songTime<buffer.duration+.3){this.played.add(key);this.record(cueKey,'late',plan.boundary);return;}
      voices.push({key:cueKey,buffer,when:context.currentTime+Math.max(.12,delay),rate:1});
    }
    this.played.add(key);
    const first=voices[0],last=voices[voices.length-1];
    const voiceEndAudioTime=last.when+last.buffer.duration/last.rate+.06;
    const preRoll=Math.max(.25,2*60/(Number.isFinite(bpm)&&bpm>0?bpm:120));
    const generation=this.cueGeneration;this.duckScheduled=true;
    const prepared=this.graph.scheduleRecordedGuideDuck(
      Math.max(context.currentTime,first.when-preRoll),Math.max(boundaryAudioTime,voiceEndAudioTime),plan.boundary,voiceEndAudioTime,
    );
    void prepared.then(()=>{
      if(this.disposed||generation!==this.cueGeneration)return;
      if(first.when<context.currentTime+.02){this.stopSource();this.record(plan.countIn?'count-in':cueKey!,'late',plan.boundary);return;}
      this.reserveSection(first.when,voiceEndAudioTime);
      voices.forEach((voice,index)=>{
        const source=context.createBufferSource();source.buffer=voice.buffer;source.playbackRate.value=voice.rate;
        source.connect(this.gain);this.sources.add(source);
        source.onended=()=>{source.disconnect();this.sources.delete(source);};
        source.start(voice.when);this.record(voice.key,'scheduled',plan.boundary);
        // Solo en un tempo muy rápido (el siguiente entra antes de la mitad de este) se corta donde entra el otro;
        // la cola de un número sobre el ataque del siguiente suena natural.
        const next=voices[index+1];if(next&&next.when<voice.when+voice.buffer.duration*.6/voice.rate)source.stop(next.when);
      });
    }).catch(()=>{
      if(this.disposed||generation!==this.cueGeneration)return;
      this.stopSource();this.record(plan.countIn?'count-in':cueKey!,'late',plan.boundary);
    });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true; this.pause(); this.graph.setOverride(false);
    this.gain.disconnect(); this.left.disconnect(); this.right.disconnect(); this.merger.disconnect(); this.buffers.clear(); this.available.clear();
  }
}
