import assert from 'node:assert/strict';import {buildSync} from 'esbuild';import vm from 'node:vm';
// Metrónomo digital (canciones sin pista Click) con saltos agendados: arreglo, salto de sección y cambio de
// canción preparado (AutoLink, Sobreponer, Cruzada). Reloj de audio simulado; se revisan los pulsos agendados.
const {outputFiles}=buildSync({entryPoints:['src/services/VirtualClickPlayer.ts'],bundle:true,write:false,format:'cjs',platform:'neutral'});
const clock={ctx:0};const node=()=>({gain:{value:0,setTargetAtTime(v){this.value=v;}},connect(x){return x??this;},disconnect(){}});
const starts=[];
const context={get currentTime(){return clock.ctx;},createGain:node,createChannelMerger:node,
  createBufferSource(){const s={buffer:null,connect(){},disconnect(){},stopped:false,start(at){s.at=at;starts.push(s);},stop(){s.stopped=true;},onended:null};return s;},
  decodeAudioData:async()=>({numberOfChannels:1,getChannelData:()=>new Float32Array([.5])})};
const scope={module:{exports:{}},exports:{},performance:{now:()=>clock.ctx*1000},fetch:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)}),Math,Number,Array,Map,Boolean,Promise,Error};
vm.runInNewContext(outputFiles[0].text,scope);const {VirtualClickPlayer}=scope.module.exports;
const settings=(bpm,origin,numerator,denominator=4)=>({bpm,originSeconds:origin,numerator,denominator,accentConfirmed:true,levels:[0,0,1,0,0]});
const heard=()=>starts.filter(s=>!s.stopped).map(s=>+s.at.toFixed(4)).sort((a,b)=>a-b);
const make=async()=>{starts.length=0;clock.ctx=100;const p=new VirtualClickPlayer({context,destination:node(),readState:()=>({gain:1,route:'both'})});await p.load();return p;};
// Corre de `from` a `to` segundos de reloj; `songAt(ctx)` da el segundo de la canción que informa el motor.
const run=(p,from,to,songAt,hook=()=>{})=>{for(clock.ctx=from;clock.ctx<=to+1e-9;clock.ctx=+(clock.ctx+.025).toFixed(6)){hook(clock.ctx);p.update(songAt(clock.ctx),true);}};
const near=(list,value)=>list.some(x=>Math.abs(x-value)<.002);
const gaps=list=>list.slice(1).map((x,i)=>+(x-list[i]).toFixed(3));

// 1. Arreglo: a los 20 s salta al 8 (mismo tempo, en la grilla). El pulso sigue parejo, sin hueco ni doble.
{const p=await make();p.configure(settings(120,0,4));const jump={boundary:20,target:8};
 run(p,100,110,c=>10+(c-100),c=>p.setJump(c<110?jump:null));
 run(p,110.025,113,c=>c<110.04?20+(c-110):8+(c-110),()=>p.setJump(null));
 const after=heard().filter(x=>x>=108&&x<=113);assert.ok(gaps(after).every(g=>Math.abs(g-.5)<.002),`arreglo: pulsos parejos ${gaps(after)}`);
 assert.ok(near(after,110),'el primer pulso del destino cae justo en el salto');}

// 2. Cambio de canción preparado: «Nombre sobre todo» (66, 4/4, 1 en 7,27) → «Ante el trono» (68, 3/4, 1 en
// 5,30) en el segundo 280 de la primera. La nueva entra con su pulso en su «1», justo en el cambio.
{const p=await make();p.configure(settings(66,7.27,4));const next=settings(68,5.30128,3);
 run(p,100,101,c=>270+(c-100));p.prepareSwitch({boundary:280,target:5.30128,settings:next});
 run(p,101.025,110,c=>270+(c-100));
 // El motor avisa el cambio 40 ms tarde; mientras, informa la canción anterior.
 run(p,110.025,114,c=>c<110.04?280+(c-110):5.30128+(c-110));
 const list=heard(),beatOld=60/66,beatNew=60/68;
 assert.ok(list.filter(x=>x<110-1e-3).every(x=>Math.abs(((x-100+270-7.27)/beatOld)-Math.round((x-100+270-7.27)/beatOld))<.01),'antes: la grilla de la anterior');
 assert.ok(near(list,110),'el «1» de la nueva suena en el cambio');
 const after=list.filter(x=>x>=110-1e-3);assert.ok(gaps(after).every(g=>Math.abs(g-beatNew)<.002),`después: la grilla de la nueva ${gaps(after)}`);
 assert.ok(!list.some(x=>x>110-beatOld+1e-3&&x<110-1e-3&&!near(list,x)),'sin pulso de la anterior pegado al cambio');
 // El panel de la anterior se desmonta (apaga) y el de la nueva enciende el mismo metrónomo: no se corta.
 const before=heard().length;p.configure(null);p.configure(next);run(p,114.025,116,c=>5.30128+(c-110));
 const tail=heard().filter(x=>x>=113.9);assert.ok(gaps(tail).every(g=>Math.abs(g-beatNew)<.002),'el relevo entre paneles no deja hueco');assert.ok(heard().length>before);}

// 3. La nueva trae pista Click: el digital de la anterior calla justo en el cambio.
{const p=await make();p.configure(settings(120,0,4));run(p,100,101,c=>50+(c-100));p.prepareSwitch({boundary:55,target:0,settings:null});
 run(p,101.025,105,c=>50+(c-100));run(p,105.025,108,c=>c<105.04?55+(c-105):c-105);
 assert.ok(!heard().some(x=>x>=105-1e-3),'sin click digital después del cambio');assert.ok(near(heard(),104.5));}

// 4. Un salto que no se dio (la canción siguió de corrido): el pulso vuelve solo, en la grilla de la canción.
{const p=await make();p.configure(settings(120,0,4));run(p,100,104,c=>10+(c-100),()=>p.setJump({boundary:12,target:30}));
 run(p,104.025,108,c=>10+(c-100));const late=heard().filter(x=>x>=104);assert.ok(late.some(x=>x>=104&&x<=105)&&near(late,107),'vuelve el pulso');
 assert.ok(late.filter(x=>x>103.5).every(x=>Math.abs(((x-100+10)/.5)-Math.round((x-100+10)/.5))<.01),'en la grilla de la canción');}

// 5. Cancelar el cambio antes de tiempo deja la canción con su metrónomo.
{const p=await make();p.configure(settings(120,0,4));p.prepareSwitch({boundary:20,target:0,settings:settings(90,1,3)});run(p,100,105,c=>10+(c-100));
 p.prepareSwitch(null);run(p,105.025,112,c=>10+(c-100));const list=heard().filter(x=>x>=109);assert.ok(gaps(list).every(g=>Math.abs(g-.5)<.002)&&near(list,110),'sigue el de la canción');}
// 6. Conteo de entrada en pausa (la canción no suena): marca cada tiempo con la voz; acento en el 1 de cada compás.
{const p=await make();p.configure({...settings(68,5.3,3),levels:[1,0,1,0,0]});run(p,100,100.5,()=>0,()=>{});
 const step=60/68,beats=Array.from({length:6},(_,i)=>({at:101+i*step,downbeat:i%3===0}));starts.length=0;
 const stop=p.countIn(beats,context);assert.ok(stop,'hay metrónomo digital');
 const list=heard();assert.equal(list.filter(x=>x>=101).length,8,'6 tiempos + 2 acentos');assert.ok(beats.every(b=>near(list,+b.at.toFixed(4))));
 // Sigue en pausa: el metrónomo de la canción no lo calla.
 run(p,100.525,101.5,()=>0);assert.equal(heard().length,8);
 stop();assert.equal(heard().filter(x=>x>101.5).length,0,'cancelar el conteo calla lo que falta');
 // Otro reloj, o sin metrónomo elegido: no marca.
 assert.equal(p.countIn(beats,{}),null);p.configure(null);assert.equal(p.countIn(beats,context),null);}
console.log('virtual click: arrangement jumps, prepared song switch and handoff keep the pulse without gaps: ok');
