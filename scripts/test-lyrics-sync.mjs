import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

const result = buildSync({ entryPoints: ['src/utils/mp3Lyrics.ts'], bundle: true, write: false, format: 'esm' });
const { prepareSync, applyTimings, activeCueAt, matchSync, lyricBlocks } =
  await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));

const song = {
  id: 'example', mp3: 'https://example.test/audio file.mp3',
  chordpro: '[Intro]\n[D]\n[Verso 1|Con voz]\n[D]Luna clara\n[A]Río azul\n[Coro 1]\n[Bm]Luna clara'
};
const saved = { songId: song.id, mp3: song.mp3, review: 'approved', lead: 0.25, lines: [
  { key: '1:0', text: 'Luna clara', start: 4.25, end: 5.25, words: [{w:'Luna',s:4.25,e:4.75},{w:'clara',s:4.75,e:5.25}] },
  { key: '1:1', text: 'Río azul', start: 7.25, end: 10.25, words: [{w:'Otra',s:7.25,e:7.5}] },
  { key: '2:0', text: 'Luna clara', start: 14.25, end: 15.25 },
]};
const fallback = [
  { text:'•••', startSec:0, endSec:4.5, sectionIndex:0, instrumental:true },
  { text:'Luna clara', startSec:4.5, endSec:8, sectionIndex:1 },
  { text:'Río azul', startSec:8, endSec:12, sectionIndex:1 },
  { text:'Luna clara', startSec:12, endSec:18, sectionIndex:2 }
];
const sections = [0,1,2].map(lyricIndex => ({lyricIndex}));
const sync = await prepareSync(song, saved);
assert.equal(sync.chordproHash.length, 64);
const match = await matchSync(sync, song.mp3.replace(' ','%20'), song.chordpro);
const cues = applyTimings(fallback, match, sections, 18);
assert.deepEqual(cues.map(c=>c.startSec), [0,4,7,14]);
assert.equal(cues[1].words[1].s, 4.5);
assert.equal(cues[2].words, undefined);
assert.equal(cues[0],fallback[0]);
assert.equal(activeCueAt(cues,3),0);
assert.equal(activeCueAt(cues,4),1);
assert.equal(activeCueAt(cues,5),-1);
assert.equal(activeCueAt(cues,16),-1);
assert.equal(applyTimings(fallback,null,sections,18),fallback);
assert.equal(await matchSync(sync,song.mp3+'?take=2',song.chordpro),null);
assert.equal(await matchSync(sync,song.mp3,'[Coro]\nOtra canción'),null);
assert.equal(await matchSync({...sync,review:'rejected'},song.mp3,song.chordpro),null);
const revised = song.chordpro.replace('Río azul','Río nuevo');
const newCues = fallback.map(c=>({...c,text:c.text.replace('azul','nuevo')}));
assert.deepEqual(applyTimings(newCues,await matchSync(sync,song.mp3,revised),sections,18).map(c=>c.startSec),[0,4.5,8,14]);
assert.equal((await matchSync(sync,song.mp3,song.chordpro.replaceAll('[D]','[G]'))).exact.size,3);
assert.equal(lyricBlocks(song.chordpro)[1].lines[0].key,'1:0');
assert.equal(applyTimings(fallback.slice(0,3),match,sections.slice(0,2),18).at(-1).startSec,14);
assert.deepEqual(applyTimings(fallback.slice(1).map(c=>({...c,sectionIndex:-1})),match,[],18).map(c=>c.startSec),[4,7,14]);
for (const override of [{review:null},{review:'rejected'},{mp3:'other'},{songId:'other'},{lines:[]},
  {lines:saved.lines.map(l=>({...l,spread:true}))}, {lines:saved.lines.map(l=>({...l,start:3}))}]) {
  await assert.rejects(prepareSync(song,{...saved,...override}));
}
assert.deepEqual(lyricBlocks('[Verso 1]\n[Am]Prueba\n(x2)\nCORTE\n(Solo voces)')[0].lines.map(x=>x.text), ['Prueba']);
console.log('OK · MP3 karaoke');
