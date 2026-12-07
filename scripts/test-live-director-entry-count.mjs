import assert from 'node:assert/strict';import {buildSync} from 'esbuild';import vm from 'node:vm';
const {outputFiles}=buildSync({entryPoints:['src/utils/liveDirectorEntryCount.ts'],bundle:true,write:false,format:'cjs',platform:'node'});const scope={module:{exports:{}},exports:{}};vm.runInNewContext(outputFiles[0].text,scope);
const {entryCountPlan:plan,entryCountAt:at,scheduledCountTimes:times,countSteps:steps,countLabelAt:labelAt,queueNumberFromKey:key,queueNumberShortcut:shortcut,readGuideLevel:level}=scope.module.exports;
const meter={numerator:4,denominator:4},uno=6.31578947368421,p=plan(76,meter,uno),step=60/76;
assert.equal(p.recorded,true);assert.equal(at(p,0),null);
for(let i=0;i<4;i++)assert.equal(at(p,uno-(4-i)*step+.001),i+1);
assert.equal(at(p,uno),'ENTRA');assert.equal(at(p,uno+.5),null);
assert.equal(plan(76,meter,0).recorded,false,'No recorded prelude means one added bar, not a guessed lyric offset');
assert.equal(plan(76,meter,.5).recorded,false);assert.equal(plan(0,meter,0),null);
// «Gracia más Grande»: el 1 cae justo a un compás (3,29 s a 73): sonando no da tiempo de decir el primer número.
assert.equal(plan(73,meter,4*60/73).recorded,false,'Un compás justo: la cuenta va en la pausa');
assert.equal(plan(73,meter,4*60/73+.5).recorded,true);
// Compases compuestos: corcheas en grupos de tres, cada grupo empieza en 1 (6/8: 1 2 3 – 1 2 3).
const six=plan(120,{numerator:6,denominator:8},3);assert.equal(six.beatSeconds,.25);assert.equal(six.beats,6);assert.equal(six.barBeats,3);assert.equal(six.recorded,true);
[1,2,3,1,2,3].forEach((n,i)=>assert.equal(at(six,3-(6-i)*.25+.001),n,'6/8: 1 2 3 – 1 2 3'));
assert.equal(at(six,3),'ENTRA');
const nine=plan(120,{numerator:9,denominator:8},null);assert.equal(nine.beats,9);assert.equal(nine.barBeats,3);assert.equal(nine.beatSeconds,.25);
const twelve=plan(120,{numerator:12,denominator:8},null);assert.equal(twelve.beats,12);assert.equal(twelve.barBeats,3);
const sevenEight=plan(120,{numerator:7,denominator:8},null);assert.equal(sevenEight.beats,7);assert.equal(sevenEight.beatSeconds,.25);
const twoFour=plan(120,{numerator:2,denominator:4},null);assert.equal(twoFour.beats,2);assert.equal(twoFour.beatSeconds,.5);
const three=plan(90,{numerator:3,denominator:4},4);
for(let i=0;i<3;i++)assert.equal(at(three,4-(3-i)*60/90+.001),i+1);
assert.equal(at(three,4),'ENTRA');
for(let n=1;n<=10;n++){assert.equal(key(n===10?'0':String(n)),n);assert.equal(shortcut(n),n===10?'0':String(n));}
for(const other of ['P','R','E','F','B','S','ArrowLeft','!',''])assert.equal(key(other),null);
assert.equal(shortcut(11),undefined);
console.log('REAPER-aligned count, meter subdivisions, fallback bar and nonconflicting queue numbers: ok');

// Sobreponer / Cruzada hacia «Ante el trono» (68, 3/4): el compás termina justo en el «1» de la que entra y
// el nombre de la sección va antes, en tiempos enteros.
{const beat=60/68,count={beats:3,beatSeconds:beat},t=times(100,6,count,.7);
assert.ok(Math.abs(t.endAt-106)<1e-9);assert.ok(Math.abs(t.startAt-(106-3*beat))<1e-9);
assert.ok(Math.abs(t.leadAt-(t.startAt-beat))<1e-9,'«Intro» un tiempo antes del 1');
assert.ok(Math.abs(times(100,6,count,1).leadAt-(t.startAt-2*beat))<1e-9,'Un nombre largo ocupa dos tiempos');
assert.equal(times(100,3*beat+.5,count,.7).leadAt,null,'Sin lugar para el nombre: solo los números');
assert.equal(times(100,3*beat,count,null),null,'Si el compás ya no cabe, no se cuenta a medias');
assert.equal(times(100,0,count,null),null);assert.equal(times(100,6,{beats:0,beatSeconds:beat}),null);}

// Guía digital: la entrada en dos compases. 4/4 «1 · 2 · 1 2 3 4», 3/4 «1 2 3 1 2 3», 6/8 «1 · · 2 · · 1 2 3 1 2 3».
{const flat=list=>list.map(step=>`${step.beat}:${step.label}`).join(' ');
assert.equal(flat(steps(4,4,2)),'0:1 2:2 4:1 5:2 6:3 7:4');
assert.equal(flat(steps(3,3,2)),'0:1 1:2 2:3 3:1 4:2 5:3');
assert.equal(flat(steps(6,3,2)),'0:1 3:2 6:1 7:2 8:3 9:1 10:2 11:3');
assert.equal(flat(steps(2,2,2)),'0:1 1:2 2:1 3:2');assert.equal(flat(steps(4,4)),'0:1 1:2 2:3 3:4','las secciones siguen con un compás');
// «Ante el trono» (68, 3/4, 1 en 5,30 s): dos compases no caben sonando antes del 1, se cuentan en la pausa.
const ante=plan(68,{numerator:3,denominator:4},5.30128,2);assert.equal(ante.beats,6);assert.equal(ante.recorded,false);
assert.equal(plan(68,{numerator:3,denominator:4},5.30128).recorded,true,'con un compás sí cabía');
const long=plan(60,{numerator:4,denominator:4},9,2);assert.equal(long.recorded,true);
assert.deepEqual([0,.5,1,2,3,4.5,5,7.9].map(t=>at(long,1+t+.001)),[1,1,1,2,2,1,2,4],'en pantalla, el último número dicho');assert.equal(at(long,9),'ENTRA');
assert.equal(labelAt({steps:steps(4,4,2),beatSeconds:1},-.1),null);
// Sobre el final de la anterior (Sobreponer, Cruzada): si los dos compases no caben, se cuenta el último.
const beat=60/68,count={beats:6,beatSeconds:beat,steps:steps(3,3,2),barLength:3};
assert.equal(times(100,7,count,null).steps.length,6);
const short=times(100,4,count,null);assert.equal(short.steps.map(s=>s.label).join(''),'123');assert.ok(Math.abs(short.startAt-(104-3*beat))<1e-9);
assert.equal(times(100,2,count,null),null);}
// En vivo: en Sobreponer / Cruzada la pista Guide de la canción que se va deja de existir al entrar la nueva y
// el conteo se callaba después del «1». La voz pasa a la guía de la nueva o conserva su último nivel.
{const old={state:{gain:.8,route:'right'},readState(){return this.state;}};
 const first=level([old],null);assert.deepEqual(first,{gain:.8,route:'right'});
 old.state={gain:0,route:'left',missing:true};
 assert.deepEqual(level([null,old],first),{gain:.8,route:'right'},'sin la pista vieja, sigue el último nivel');
 const fresh={readState:()=>({gain:.6,route:'left'})};assert.deepEqual(level([fresh,old],first),{gain:.6,route:'left'},'con la guía de la nueva, su nivel');
 const muted={readState:()=>({gain:0,route:'left'})};assert.equal(level([muted],first).gain,0,'silenciada a propósito sigue silenciada');
 assert.deepEqual(level([{readState(){throw new Error('x');}},old],first),first);
 console.log('Guide level survives the outgoing song\'s Guide track disappearing: ok');}
