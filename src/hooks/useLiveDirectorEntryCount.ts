import {useCallback, useEffect, useRef, useState} from 'react';
import {countLabelAt, countSteps, entryCountAt, entryCountPlan, readGuideLevel as readLevel, scheduledCountTimes, type CountStep, type GuideLevel as Level} from '../utils/liveDirectorEntryCount';
import type {GuideAudioGraph} from '../services/DynamicGuidePlayer';
import {loadCueBuffer} from '../utils/cueAudioLibrary';
type Options = {
  enabled: boolean; identity: string; ready: boolean; playing: boolean; bpm: number;
  meter?: {numerator:number;denominator:number} | null; unoSeconds?: number | null;
  /** Compases de la cuenta de entrada: 2 con la guía digital («1 · 2 · 1 2 3 4», «1 2 3 1 2 3»). */
  bars?: number;
  getTime:()=>number; getGraph:()=>GuideAudioGraph|null; play:()=>Promise<void>; pause:()=>void;
  /** Guía dinámica: nombre de la primera sección («Intro») en el primer tiempo; los números siguen después. */
  getLeadCue?:()=>AudioBuffer|null;
  /**
   * Guía dinámica con los conteos de la guía grabada: 'play' arranca sin conteo agregado (la voz cuenta
   * en tiempo); un conteo es el que la guía hace al comienzo, que ya no da tiempo de decir sonando: se
   * cuenta en la pausa a ese pulso y la canción entra en `startFrom`.
   */
  getCountOverride?:()=>'play'|{beats:number;beatSeconds:number;startFrom:number}|null;
  seekTo?:(time:number)=>Promise<unknown>;
  /**
   * Metrónomo digital durante el conteo en pausa (la canción todavía no suena, y su click tampoco): marca cada
   * tiempo en `at` (reloj de `context`). Devuelve cómo callarlo, o null si no hay metrónomo digital.
   */
  countClick?:(beats:{at:number;downbeat:boolean}[],context:BaseAudioContext)=>(()=>void)|null;
  /**
   * Arranca la canción en `at` del reloj `clock` (el de la cuenta), así su «1» cae exacto en el «entra»;
   * null si el motor no puede agendarlo y hay que llamar `play()` en el momento.
   */
  playAt?:(at:number,clock:BaseAudioContext)=>Promise<void>|null;
};
/** Entrar en una sección desde la pausa: dónde arranca y su nombre («Coro») para la pantalla. */
export type SectionEntry = {from:number;title?:string};
/** Con cuánta anticipación se prepara el arranque agendado (comprobaciones del motor antes del «1»). */
const SCHEDULED_PLAY_PREPARE_SECONDS = .4;
type Pending = {reject:(error:Error)=>void; timer:ReturnType<typeof setInterval>; sources:AudioBufferSourceNode[]; gains:AudioNode[]; stopClick?:(()=>void)|null};
const abort = () => new DOMException('Conteo cancelado','AbortError');
export function useLiveDirectorEntryCount(options:Options) {
  const latest=useRef(options);latest.current=options;
  const [beat,setBeat]=useState<number|'ENTRA'|null>(null),[pending,setPending]=useState(false),[notice,setNotice]=useState('');
  /** La sección a la que entra la cuenta en curso (null: la entrada de la canción). */
  const [target,setTarget]=useState<string|null>(null);
  const job=useRef<Pending|null>(null),generation=useRef(0);
  const assets=useRef<{context:AudioContext;promise:Promise<Map<number,AudioBuffer>>}|null>(null);
  const preparing=useRef(false),pendingIdentity=useRef('');
  const cancel=useCallback(()=>{
    const wasPending=preparing.current||!!job.current;
    generation.current++;preparing.current=false;
    const old=job.current;job.current=null;
    if(old){clearInterval(old.timer);old.stopClick?.();old.sources.forEach(source=>{try{source.stop()}catch{}source.disconnect()});old.gains.forEach(node=>node.disconnect());old.reject(abort());}
    if(wasPending&&pendingIdentity.current===latest.current.identity)latest.current.pause();
    setPending(false);setBeat(null);setTarget(null);return wasPending;
  },[]);
  const load=useCallback((graph:GuideAudioGraph)=>{
    if(assets.current?.context===graph.context)return assets.current.promise;
    // One compact library per audio context. No worklet/PCM session replacement.
    const promise=Promise.all(Array.from({length:8},async(_,i)=>{
      // Shared with DynamicGuidePlayer: the guide numbers are fetched and decoded once.
      const buffer=await loadCueBuffer(graph.context,i===7?'/audio/click-classic/quarter.wav':`/audio/guide-es/${i+1}.wav`).catch(()=>{throw new Error('No se pudo cargar el conteo.');});
      return [i===7?0:i+1,buffer] as const;
    })).then(entries=>new Map(entries));
    assets.current={context:graph.context,promise};return promise;
  },[]);
  // Warm only small count samples when this song actually needs an added count.
  useEffect(()=>{
    if(!options.enabled||!options.ready)return;
    const plan=entryCountPlan(options.bpm,options.meter,options.unoSeconds,options.bars),graph=latest.current.getGraph();
    if(plan&&!plan.recorded&&graph)void load(graph).catch(()=>{assets.current=null;});
  },[options.enabled,options.ready,options.identity,options.bpm,options.meter?.numerator,options.meter?.denominator,options.unoSeconds,options.bars,load]);
  useEffect(()=>{cancel();setNotice('');return()=>{cancel();};},[options.identity,cancel]);
  // Conteo agendado sobre la canción que suena (Sobreponer / Transición cruzada): va aparte del conteo en
  // pausa, así cancelarlo nunca pausa la canción.
  const scheduled=useRef<{cancel:()=>void}|null>(null);
  useEffect(()=>()=>{scheduled.current?.cancel();},[]);
  /**
   * Cuenta la entrada («1, 2, 3») que termina justo en `untilSeconds` (desde ahora), donde entra la canción
   * nueva; con `leadCue`, antes dice la sección («Intro»). Si no cabe entera, cuenta su último compás; si ni
   * ese cabe, no cuenta. Devuelve cómo cancelarlo.
   */
  const schedule=useCallback((untilSeconds:number,count:{beats:number;beatSeconds:number;barBeats:number;steps?:CountStep[];barLength?:number},leadCue?:AudioBuffer|null)=>{
    scheduled.current?.cancel();scheduled.current=null;
    const graph=latest.current.getGraph(),context=graph?.context;
    const clock=()=>context?context.currentTime:performance.now()/1000;
    const times=scheduledCountTimes(clock(),untilSeconds,count,leadCue?.duration);
    if(!times)return null;
    const {startAt,endAt,leadAt,steps}=times,lead=leadAt!==null?leadCue:null,timing={steps,beatSeconds:count.beatSeconds};
    const sources:AudioBufferSourceNode[]=[],nodes:AudioNode[]=[];let gain:GainNode|undefined,left:GainNode|undefined,right:GainNode|undefined;
    let cancelled=false,timer:ReturnType<typeof setInterval>|null=null;
    const release=()=>{sources.forEach(source=>source.disconnect());nodes.forEach(node=>node.disconnect());};
    const finish=()=>{if(timer!==null)clearInterval(timer);timer=null;if(scheduled.current===entry)scheduled.current=null;};
    const entry={cancel:()=>{
      if(cancelled)return;cancelled=true;finish();
      // Ya en el «1» no se corta el último número: termina solo.
      if(clock()<endAt){sources.forEach(source=>{try{source.stop()}catch{}});release();setBeat(null);}else setTimeout(release,1500);
    }};
    scheduled.current=entry;
    if(graph)void graph.context.resume().then(()=>load(graph)).then(buffers=>{
      if(cancelled||clock()>startAt-.05)return;
      gain=graph.context.createGain();left=graph.context.createGain();right=graph.context.createGain();const merger=graph.context.createChannelMerger(2);
      gain.connect(left).connect(merger,0,0);gain.connect(right).connect(merger,0,1);merger.connect(graph.destination);nodes.push(gain,left,right,merger);
      const at=(buffer:AudioBuffer,time:number)=>{const source=graph.context.createBufferSource();source.buffer=buffer;source.connect(gain!);source.start(time);sources.push(source);};
      if(lead&&leadAt!==null&&clock()<leadAt-.02)at(lead,leadAt);
      for(const step of steps){const buffer=buffers.get(step.label)??buffers.get(0);if(buffer)at(buffer,startAt+step.beat*count.beatSeconds);}
    }).catch(()=>{/* sin voz: queda el conteo en pantalla */});
    let level:Level|null=graph?readLevel([graph],null):null;
    const tick=()=>{
      if(cancelled)return;
      if(graph&&gain&&left&&right){const state=level=readLevel([latest.current.getGraph(),graph],level);if(state){gain.gain.setTargetAtTime(Math.max(0,Math.min(2,state.gain)),graph.context.currentTime,.005);left.gain.value=state.route==='right'?0:1;right.gain.value=state.route==='right'?1:0;}}
      const time=clock();
      if(time>=endAt+Math.min(.45,count.beatSeconds*.7)){finish();setBeat(null);setTimeout(release,1500);return;}
      const next=time>=endAt?'ENTRA':time>=startAt?countLabelAt(timing,time-startAt):null;
      setBeat(previous=>previous===next?previous:next);
    };
    timer=setInterval(tick,10);
    return entry.cancel;
  },[load]);
  useEffect(()=>{
    const timer=setInterval(()=>{
      const o=latest.current;if(job.current||preparing.current||scheduled.current)return;
      const plan=entryCountPlan(o.bpm,o.meter,o.unoSeconds,o.bars);
      const next=o.enabled&&o.ready&&o.playing&&plan ? entryCountAt(plan,o.getTime()) : null;
      setBeat(previous=>previous===next?previous:next);
    },25);return()=>clearInterval(timer);
  },[]);
  /**
   * Cuenta y arranca. Sin `section`, la entrada de la canción; con `section`, entra en esa sección desde la
   * pausa: cuenta al tempo y compás de la canción (sin nada sonando antes) y la canción arranca en su inicio.
   */
  const start=useCallback(async(section?:SectionEntry)=>{
    cancel();const token=generation.current,o=latest.current,override=section?null:o.getCountOverride?.()??null;
    const bars=o.bars===2?2:1;
    const plan=override==='play'?{beats:0,beatSeconds:0,entrySeconds:null,recorded:true,barBeats:1,steps:[]}
      :override?{beats:override.beats*bars,beatSeconds:override.beatSeconds,entrySeconds:null,recorded:false,barBeats:override.beats,steps:countSteps(override.beats,override.beats,bars)}
      :entryCountPlan(o.bpm,o.meter,section?null:o.unoSeconds,bars);
    setNotice(''); setTarget(section?section.title||'Sección':null); pendingIdentity.current=o.identity;
    if(!plan)throw new Error('Configura el tempo para dar la entrada.');
    if(plan.recorded){
      preparing.current=true;setPending(true);
      try{await o.play();if(generation.current!==token){if(latest.current.identity===o.identity)o.pause();throw abort();}}
      finally{if(generation.current===token){preparing.current=false;setPending(false);}}
      return;
    }
    preparing.current=true;setPending(true);setBeat(null);
    const seekTarget=section?section.from:override&&override!=='play'?override.startFrom:null;
    if(seekTarget!==null&&o.seekTo&&Math.abs(o.getTime()-seekTarget)>.03){
      try{await o.seekTo(seekTarget);}catch{/* entra desde donde está */}
      if(generation.current!==token)throw abort();
    }
    // El «1» de la canción cae sobre el «entra»: si la canción tiene algo antes del 1 (un compás corto, una
    // anacrusa, el compás de cuenta de la guía), empieza a sonar durante la cuenta, justo a tiempo, sin
    // recortar nada; si eso dura más que la cuenta, la cuenta espera (tiempo agregado) en vez de adelantar el 1.
    const playLead=override||section?0:Math.max(0,o.unoSeconds??0);
    const graph=o.getGraph();let buffers:Map<number,AudioBuffer>|null=null;
    if(graph){
      try{await graph.context.resume();buffers=await load(graph);}catch{setNotice('Conteo visual; guía no disponible.');}
    }else setNotice('Conteo visual; no hay pista Click o Guide activa.');
    if(generation.current!==token)throw abort();
    const context=graph?.context,clock=()=>context?context.currentTime:performance.now()/1000;
    // Guía dinámica: primero el nombre de la sección («Intro») y, en tiempo, el «1, 2, 3, 4» completo.
    const lead=graph&&buffers?o.getLeadCue?.()??null:null;
    const leadSeconds=lead?Math.ceil((lead.duration+.1)/plan.beatSeconds)*plan.beatSeconds:0,countSeconds=plan.beats*plan.beatSeconds;
    const base=clock()+.1,endAt=base+Math.max(leadSeconds+countSeconds,playLead),startAt=endAt-countSeconds,leadAt=startAt-leadSeconds;
    const sources:AudioBufferSourceNode[]=[],gains:AudioNode[]=[];
    let left:GainNode|undefined,right:GainNode|undefined,gain:GainNode|undefined;
    if(graph&&buffers){
      gain=graph.context.createGain();left=graph.context.createGain();right=graph.context.createGain();const merger=graph.context.createChannelMerger(2);
      gain.connect(left).connect(merger,0,0);gain.connect(right).connect(merger,0,1);merger.connect(graph.destination);gains.push(gain,left,right,merger);
      if(lead){const source=graph.context.createBufferSource();source.buffer=lead;source.connect(gain);source.start(leadAt);sources.push(source);}
      for(const step of plan.steps){
        const buffer=buffers.get(step.label)??buffers.get(0);if(!buffer)continue;
        const source=graph.context.createBufferSource();source.buffer=buffer;source.connect(gain);source.start(startAt+step.beat*plan.beatSeconds);sources.push(source);
      }
    }
    // El click: cada tiempo de la cuenta hasta que arranca la canción (desde ahí lo marca el metrónomo de la canción).
    const songAt=endAt-playLead,clickBeats=Array.from({length:plan.beats},(_,i)=>({at:startAt+i*plan.beatSeconds,downbeat:i%Math.max(1,plan.barBeats)===0}))
      .filter(beat=>beat.at<songAt-.02);
    let stopClick:(()=>void)|null=null;
    if(context&&clickBeats.length){try{stopClick=o.countClick?.(clickBeats,context)??null;}catch{stopClick=null;}}
    let playing:Promise<void>|null=null,level:Level|null=graph?readLevel([graph],null):null;
    await new Promise<void>((resolve,reject)=>{
      const tick=()=>{
        if(generation.current!==token)return;
        if(graph&&gain&&left&&right){const state=level=readLevel([graph],level);if(state){gain.gain.setTargetAtTime(Math.max(0,Math.min(2,state.gain)),graph.context.currentTime,.005);left.gain.value=state.route==='right'?0:1;right.gain.value=state.route==='right'?1:0;}}
        // Con el motor en el mismo reloj, el arranque se agenda antes: suena exacto en su momento.
        if(!playing&&context&&clock()>=endAt-playLead-SCHEDULED_PLAY_PREPARE_SECONDS)playing=latest.current.playAt?.(Math.max(endAt-playLead,clock()),context)??null;
        if(!playing&&clock()>=endAt-playLead)playing=latest.current.play();
        const elapsed=clock()-startAt;if(elapsed<0)return;
        if(clock()>=endAt){
          const current=job.current;job.current=null;if(current)clearInterval(current.timer);sources.forEach(source=>source.disconnect());gains.forEach(node=>node.disconnect());setBeat('ENTRA');
          void (playing??latest.current.play()).then(()=>{if(generation.current!==token){if(latest.current.identity===o.identity)o.pause();reject(abort());return;}preparing.current=false;setPending(false);setBeat(null);setTarget(null);resolve();}).catch(error=>{if(generation.current===token){preparing.current=false;setPending(false);setBeat(null);setTarget(null);}reject(error);});return;
        }
        const next=countLabelAt(plan,elapsed);setBeat(previous=>previous===next?previous:next);
      };
      job.current={reject,timer:setInterval(tick,10),sources,gains,stopClick};tick();
    });
  },[cancel,load]);
  return {beat,pending,notice,target,cancel,start,schedule,needsCount:()=>{const o=latest.current;return o.enabled&&(!!o.getCountOverride?.()||!!entryCountPlan(o.bpm,o.meter,o.unoSeconds,o.bars))&&o.getTime()<.1;}};
}
