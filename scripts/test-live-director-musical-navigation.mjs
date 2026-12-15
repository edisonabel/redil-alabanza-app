import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {build} from 'esbuild';
const {chromium}=createRequire(import.meta.url)('/Users/edisonaular/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');

const bundle=await build({stdin:{contents:`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {useLiveDirectorMusicalNavigation} from './src/hooks/useLiveDirectorMusicalNavigation';import{nextMusicalBar}from'./src/utils/liveDirectorMusicalNavigation';
window.clock=7;window.selected=[];window.boundaries=[];window.cancelled=0;window.counts=0;window.dest={recordedEntry:true};window.scheduledCounts=[];window.countsCancelled=0;
function Harness(){const[opts,update]=useState({enabled:true,identity:'source',ready:true,playing:true,busy:false,recordedEntry:true});const ctrl=useLiveDirectorMusicalNavigation({...opts,getTime:()=>window.clock,nextBar:t=>nextMusicalBar(t,120,{numerator:3,denominator:4},.5),sectionEnd:t=>t<12?12:24,beforeArm:()=>{},prepareSong:async()=>{await new Promise(r=>window.loaded=r);return{tracks:[{id:'a'}],...window.dest}},prepareAudio:async()=>({serial:2,completion:new Promise(r=>window.completed=r)}),prepareRestart:async()=>({serial:1,completion:new Promise(r=>window.completed=r)}),schedule:(_,boundary)=>window.boundaries.push(boundary),cancelAudio:()=>window.cancelled++,select:(id,recorded)=>window.selected.push({id,recorded}),startCount:async()=>window.counts++,scheduleCount:(until,count)=>{window.scheduledCounts.push({until,count});return()=>window.countsCancelled++;}});window.ctrl={...ctrl,update:p=>update(o=>({...o,...p}))};return null;}createRoot(document.getElementById('root')).render(React.createElement(Harness));`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser'});
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});const page=await browser.newPage();const tick=()=>page.waitForTimeout(55);
try{await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});await page.waitForFunction(()=>window.ctrl);
await page.evaluate(()=>{window.job=window.ctrl.arm('song','next','Next')});await tick();assert.equal(await page.evaluate(()=>window.ctrl.pending.phase),'preparing');assert.deepEqual(await page.evaluate(()=>window.selected),[]);
await page.evaluate(()=>{window.clock=10.1;window.loaded()});await tick();assert.equal(await page.evaluate(()=>window.ctrl.pending.phase),'ready');assert.equal(await page.evaluate(()=>window.boundaries.at(-1)),12,'Preparation keeps the end of the section playing at key-down (no moving to a later bar)');assert.deepEqual(await page.evaluate(()=>window.selected),[]);
await page.evaluate(()=>window.completed(true));await tick();assert.deepEqual(await page.evaluate(()=>window.selected),[{id:'next',recorded:true}]);
await page.evaluate(()=>{window.clock=7;window.job=window.ctrl.arm('restart','source','Source')});await tick();assert.equal(await page.evaluate(()=>window.boundaries.at(-1)),12);assert.equal(await page.evaluate(()=>window.counts),0);await page.evaluate(()=>window.ctrl.cancel());await page.evaluate(()=>window.completed(false));await tick();assert.equal(await page.evaluate(()=>window.counts),0);
await page.evaluate(()=>window.ctrl.update({recordedEntry:false}));await tick();await page.evaluate(()=>{window.job=window.ctrl.arm('restart','source','Source')});await tick();await page.evaluate(()=>window.completed(true));await tick();assert.equal(await page.evaluate(()=>window.counts),1);
await page.evaluate(()=>{window.job=window.ctrl.arm('song','wrong','Wrong')});await tick();await page.evaluate(()=>window.ctrl.cancel());await page.evaluate(()=>window.loaded());await tick();assert.equal(await page.evaluate(()=>window.selected.length),1);
// Sobreponer / Cruzada hacia una canción que no trae su conteo (arreglo): un compás sobre el final de esta,
// terminando donde entra la nueva. Si la nueva cuenta sola, no se agrega nada.
const count={beats:3,beatSeconds:.88,barBeats:3,leadName:'Intro'};
await page.evaluate(c=>{window.clock=7;window.dest={recordedEntry:false,count:c};window.job=window.ctrl.arm('song','blend','Blend',{mode:'overlap',seconds:5})},count);await tick();
await page.evaluate(()=>window.loaded());await tick();
const switchAt=await page.evaluate(()=>window.boundaries.at(-1));assert.ok(switchAt<12,'La mezcla empieza antes del final');
assert.deepEqual(await page.evaluate(()=>window.scheduledCounts.at(-1)),{until:switchAt-7,count},'El compás termina donde entra la canción nueva');
await page.evaluate(()=>window.completed(true));await tick();assert.equal(await page.evaluate(()=>window.countsCancelled),0,'Al entrar no se corta el último número');
assert.deepEqual(await page.evaluate(()=>window.selected.at(-1)),{id:'blend',recorded:true},'Sigue sonando: sin pausa ni conteo en pausa');
await page.evaluate(()=>{window.clock=7;window.job=window.ctrl.arm('song','blend2','Blend 2',{mode:'crossfade',seconds:5})});await tick();await page.evaluate(()=>window.loaded());await tick();
assert.equal(await page.evaluate(()=>window.scheduledCounts.length),2);await page.evaluate(()=>window.ctrl.cancel());assert.equal(await page.evaluate(()=>window.countsCancelled),1,'Cancelar el cambio cancela el conteo');
await page.evaluate(c=>{window.clock=7;window.dest={recordedEntry:true,count:c};window.job=window.ctrl.arm('song','own','Own',{mode:'overlap',seconds:5})},count);await tick();await page.evaluate(()=>window.loaded());await tick();
assert.equal(await page.evaluate(()=>window.scheduledCounts.length),2,'La canción que cuenta en su audio no lleva conteo agregado');await page.evaluate(()=>window.ctrl.cancel());
await page.evaluate(c=>{window.clock=7;window.dest={recordedEntry:false,count:c};window.job=window.ctrl.arm('song','link','Link')},count);await tick();await page.evaluate(()=>window.loaded());await tick();
assert.equal(await page.evaluate(()=>window.scheduledCounts.length),2,'AutoLink sigue contando en la pausa');await page.evaluate(()=>window.ctrl.cancel());
// Guía digital: aunque la nueva cuente sobre su intro, se cuenta desde la anterior (su voz nace tarde).
await page.evaluate(c=>{window.clock=7;window.dest={recordedEntry:true,digitalEntry:true,count:c};window.job=window.ctrl.arm('song','fast','Fast',{mode:'overlap',seconds:5})},count);await tick();await page.evaluate(()=>window.loaded());await tick();
assert.equal(await page.evaluate(()=>window.scheduledCounts.length),3,'Sobreponer con guía digital: conteo agendado');await page.evaluate(()=>window.ctrl.cancel());
await page.evaluate(c=>{window.clock=7;window.dest={recordedEntry:true,digitalEntry:true,count:c};window.job=window.ctrl.arm('song','auto','Auto')},count);await tick();await page.evaluate(()=>window.loaded());await tick();
assert.equal(await page.evaluate(()=>window.scheduledCounts.length),4,'AutoLink con guía digital que cuenta en su intro: conteo agendado');
await page.evaluate(()=>window.completed(true));await tick();assert.deepEqual(await page.evaluate(()=>window.selected.at(-1)),{id:'auto',recorded:true},'sigue sonando, sin pausa');
console.log('Sobreponer / Cruzada count the new song over the old one\'s end: ok');
console.log('Musical navigation waits for ready PCM, selects a future bar, restarts at section end and cancels stale loads: ok');
}finally{await browser.close();}
