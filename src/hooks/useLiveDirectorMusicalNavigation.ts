import {useCallback,useEffect,useRef,useState} from 'react';
import type {TrackData} from '../services/MultitrackEngine';
import type {SongBlend} from '../services/StreamingMultitrackEngine';
import type {CountStep} from '../utils/liveDirectorEntryCount';
type Prepared={serial:number;completion:Promise<boolean>};
/** Un compás de conteo al tempo de la canción nueva; `leadName`: la sección con la que entra («Intro»). */
/** steps: los números de la cuenta (dos compases con guía digital); barLength: tiempos del último compás. */
export type TransitionCount={beats:number;beatSeconds:number;barBeats:number;leadName?:string;steps?:CountStep[];barLength?:number;
  /** Segundos desde que entra la canción nueva hasta su «1» (lo que suena antes del compás). */
  entryOffset?:number;
  /** La canción nueva: su voz no repite la entrada que ya se contó desde la anterior. */
  songId?:string};
type Pending={kind:'restart'|'song';id:string;title:string;phase:'preparing'|'ready';boundary:number|null};
type Options={enabled:boolean;identity:string;playing:boolean;ready:boolean;busy:boolean;getTime:()=>number;
  sectionEnd:(time:number)=>number|null;recordedEntry:boolean;
  prepareSong?:(id:string)=>Promise<{tracks:TrackData[];recordedEntry:boolean;startSeconds?:number;firstSectionSeconds?:number;count?:TransitionCount|null;
    /** La nueva tiene guía digital: su voz nace recién después del cambio. */
    digitalEntry?:boolean}>;
  /** Cuenta sobre la canción que suena y termina en `untilSeconds` (desde ahora); devuelve cómo cancelarlo. */
  scheduleCount?:(untilSeconds:number,count:TransitionCount)=>(()=>void)|null;
  prepareAudio?:(tracks:TrackData[],pauseAtTarget?:boolean,startSeconds?:number)=>Promise<Prepared>;
  prepareRestart?:(pauseAtTarget:boolean)=>Promise<Prepared>;
  schedule?:(serial:number,boundary:number,blend?:SongBlend)=>void;cancelAudio?:()=>void;
  afterRestart?:()=>void;
  beforeArm:()=>void;select:(id:string,recorded:boolean)=>void;startCount:()=>Promise<void>;
};
// Margen mínimo entre tener lista la canción nueva y el inicio de la mezcla.
const BLEND_SCHEDULE_MARGIN_SECONDS=.5;
/** Sobreponer / Transición cruzada: la mezcla termina justo al final de la canción que suena. */
export type SongTransitionBlend={mode:SongBlend['mode'];seconds:number};
/** `until`: el cambio cae al final de la canción aunque se prepare en una sección anterior (Final corto). */
export type ArmOptions={until?:number};
export function useLiveDirectorMusicalNavigation(options:Options){
 const latest=useRef(options);latest.current=options;
 const[pending,setPending]=useState<Pending|null>(null),[notice,setNotice]=useState('');
 const job=useRef<Pending|null>(null),generation=useRef(0),committing=useRef(false),countCancel=useRef<(()=>void)|null>(null);
 const dropCount=()=>{countCancel.current?.();countCancel.current=null;};
 const cancel=useCallback(()=>{if(!job.current)return false;generation.current++;job.current=null;dropCount();latest.current.cancelAudio?.();setPending(null);setNotice('');return true;},[]);
 useEffect(()=>{if(job.current){dropCount();latest.current.cancelAudio?.();}generation.current++;job.current=null;setPending(null);setNotice('');},[options.identity]);
 useEffect(()=>()=>{dropCount();if(job.current)latest.current.cancelAudio?.();generation.current++;},[]);
 useEffect(()=>{if(pending&&(!options.enabled||!options.playing||!options.ready||options.busy)&&!committing.current)cancel();},[options.enabled,options.playing,options.ready,options.busy,pending,cancel]);
 const arm=useCallback(async(kind:'restart'|'song',id:string,title:string,blendRequest?:SongTransitionBlend,armOptions?:ArmOptions)=>{
  const o=latest.current;if(!o.enabled){setNotice('Este motor necesita pausa para cambiar de canción.');return false;}if(!o.ready||!o.playing||o.busy)return false;
  cancel();
  // Lock the end of the section that was playing when the user requested the
  // change. Preparing destination stems must never move the boundary forward
  // to a bar or a later section and make the transition feel unexpected.
  const requestedAt=o.getTime(),boundary=armOptions?.until??o.sectionEnd(requestedAt);
  if(boundary===null||boundary-requestedAt<.05){setNotice('No hay tiempo suficiente para preparar el cambio antes del final de esta sección.');return false;}
  o.beforeArm();const token=++generation.current;
  const initial:Pending={kind,id,title,phase:'preparing',boundary:null};job.current=initial;setPending(initial);setNotice('');
  try{
   // Sin forma de cargar la siguiente canción sonando, no se finge el cambio con un reinicio de esta.
   if(kind==='song'&&!o.prepareSong)throw new Error('Esta pantalla no puede preparar la siguiente canción sin pausa.');
   const destination=kind==='song'?await o.prepareSong?.(id):null;
   if(generation.current!==token)return false;
   // La mezcla dura lo menor entre lo pedido, la primera sección de la nueva y el tiempo que queda; si
   // ya no cabe, la canción nueva entra al final como en AutoLink.
   const blendSeconds=kind==='song'&&blendRequest?Math.min(blendRequest.seconds,destination?.firstSectionSeconds??blendRequest.seconds,
     boundary-latest.current.getTime()-BLEND_SCHEDULE_MARGIN_SECONDS-1):0;
   const blend=blendRequest&&blendSeconds>=.25?{mode:blendRequest.mode,seconds:blendSeconds}:undefined;
   const recorded=kind==='song'?(blend?true:destination?.recordedEntry??false):o.recordedEntry;
   const prepared=kind==='song'&&destination?await o.prepareAudio?.(destination.tracks,!recorded,destination.startSeconds):await o.prepareRestart?.(!recorded);
   if(generation.current!==token)return false;
   if(!prepared)throw new Error('El motor no admite este cambio preparado.');
   const switchAt=blend?boundary-blend.seconds:boundary;
   if(blend&&switchAt-latest.current.getTime()<BLEND_SCHEDULE_MARGIN_SECONDS)throw new Error('No dio tiempo de preparar la mezcla. La canción continúa.');
   latest.current.schedule?.(prepared.serial,switchAt,blend);
   // En la mezcla la canción nueva entra sonando: si no trae su propio conteo (con arreglo empieza en su
   // primera sección, después del conteo de su guía), se cuenta su compás sobre el final de esta.
   // Con guía digital, aunque la nueva cuente sobre su propia intro, también se cuenta desde aquí: la voz de
   // la nueva arranca después del cambio (carga y se ubica) y en un cambio rápido llegaba tarde a los primeros números.
   const countHere=!!destination?.count&&(blend&&!destination.recordedEntry||destination.recordedEntry&&!!destination.digitalEntry);
   if(countHere&&destination?.count)countCancel.current=latest.current.scheduleCount?.(switchAt-latest.current.getTime(),destination.count)??null;
   const armed={...initial,phase:'ready' as const,boundary:switchAt};job.current=armed;setPending(armed);
   const done=await prepared.completion;if(generation.current!==token)return false;
   if(!done)throw new Error('El audio no estuvo listo para el cierre. La canción continúa.');
   committing.current=true;job.current=null;countCancel.current=null;setPending(null);setNotice('');
   if(kind==='song')latest.current.select(id,recorded);else {latest.current.afterRestart?.();if(!recorded)await latest.current.startCount();}
   committing.current=false;return true;
  }catch(error){if(generation.current===token){job.current=null;dropCount();latest.current.cancelAudio?.();setPending(null);setNotice(error instanceof Error?error.message:'No se pudo preparar el cambio.');}committing.current=false;return false;}
 },[cancel]);
 return{pending,notice,cancel,arm,clearNotice:()=>setNotice('')};
}
