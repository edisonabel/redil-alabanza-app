import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

const result = buildSync({ entryPoints: ['src/utils/mp3Lyrics.ts'], bundle: true, write: false, format: 'esm' });
const { prepareSync, buildSyncedCues, activeCueAt, matchSync, lyricBlocks } =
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
// Marks as the player prepares them: label, start/end on the MP3 clock, block index.
const sections = [
  { label: 'Intro', startSec: 0, endSec: 4.5, lyricIndex: 0, instrumental: true },
  { label: 'Verso 1', startSec: 4.5, endSec: 12, lyricIndex: 1 },
  { label: 'Coro 1', startSec: 12, endSec: 18, lyricIndex: 2 },
];
const sync = await prepareSync(song, saved);
assert.equal(sync.chordproHash.length, 64);
const match = await matchSync(sync, song.mp3.replace(' ','%20'), song.chordpro);
const cues = buildSyncedCues(match, sections, 18);
assert.deepEqual(cues.map(c=>[c.startSec, c.instrumental ? 'i' : c.key]), [[0,'i'],[4,'1:0'],[7,'1:1'],[14,'2:0']]);
assert.equal(cues[0].endSec, 4, 'the intro ends where the voice enters');
assert.equal(cues[1].words[1].s, 4.5);
assert.equal(cues[2].words, undefined);
assert.deepEqual(cues.map(c=>c.sectionIndex), [0,1,1,2]);
assert.equal(activeCueAt(cues,3),0);
assert.equal(activeCueAt(cues,4),1);
assert.equal(activeCueAt(cues,5),-1, 'a rest between sung lines stays dark');
assert.equal(activeCueAt(cues,16),-1);
assert.equal(await matchSync(sync,song.mp3+'?take=2',song.chordpro),null);
assert.equal(await matchSync(sync,song.mp3,'[Coro]\nOtra canción'),null);
assert.equal(await matchSync({...sync,review:'rejected'},song.mp3,song.chordpro),null);

// Partially edited sheet: only the changed block is estimated, inside the silence before the next sung line.
const revised = song.chordpro.replace('Río azul','Río nuevo');
const partial = buildSyncedCues(await matchSync(sync,song.mp3,revised), sections, 18);
assert.deepEqual(partial.filter(c=>!c.instrumental).map(c=>[c.text, c.exact === true]), [['Luna clara',false],['Río nuevo',false],['Luna clara',true]]);
assert(partial.filter(c=>!c.exact && !c.instrumental).every(c=>c.endSec <= 14), 'an estimate never covers the exact chorus');
assert.equal(activeCueAt(partial,14.5), partial.findIndex(c=>c.exact));
assert.equal((await matchSync(sync,song.mp3,song.chordpro.replaceAll('[D]','[G]'))).exact.size,3);
assert.equal(lyricBlocks(song.chordpro)[1].lines[0].key,'1:0');

// A sung block with no mark of its own still appears once, in time order.
const noFinalMark = buildSyncedCues(match, sections.slice(0,2), 18);
assert.equal(noFinalMark.at(-1).key, '2:0');
assert.equal(noFinalMark.at(-1).sectionIndex, -1, 'past the last mark the line keeps no mark');
const noMarks = buildSyncedCues(match, [], 18);
assert.deepEqual(noMarks.map(c=>c.instrumental ? c.label : c.key), ['Intro','1:0','1:1','2:0']);
assert(noMarks.every(c=>c.sectionIndex === -1));

// Two marks a moment apart on a repeated chorus (song 016): no extra estimated lines.
const repeat = { id:'r', mp3:'https://example.test/r.mp3',
  chordpro:'[Verso 1]\n[D]Uno dos\n[Coro 1]\n[G]Santo santo\n[G]Digno eres\n[Interludio 1]\n[D]\n[Coro 2]\n[G]Santo santo\n[G]Digno eres' };
const repeatSync = await prepareSync(repeat, { songId:'r', mp3:repeat.mp3, review:'approved', lines:[
  {key:'0:0',text:'Uno dos',start:2,end:5},{key:'1:0',text:'Santo santo',start:6,end:8},{key:'1:1',text:'Digno eres',start:8,end:10},
  {key:'3:0',text:'Santo santo',start:20,end:22},{key:'3:1',text:'Digno eres',start:22,end:24}]});
const repeatMatch = await matchSync(repeatSync, repeat.mp3, repeat.chordpro);
const marks = [
  { label:'Verso 1', startSec:1, endSec:5.9, lyricIndex:0 },
  { label:'Coro 1', startSec:5.9, endSec:6.6, lyricIndex:1 },
  { label:'Coro 2', startSec:6.6, endSec:19.5, lyricIndex:3 },
  { label:'Coro 3', startSec:19.5, endSec:26, lyricIndex:-1 },
];
const repeated = buildSyncedCues(repeatMatch, marks, 26);
const sung = repeated.filter(c=>!c.instrumental);
assert.deepEqual(sung.map(c=>c.key), ['0:0','1:0','1:1','3:0','3:1'], 'each sung line once, by key');
assert(sung.every(c=>c.exact));
assert.deepEqual(repeated.filter(c=>c.instrumental).map(c=>[c.label,c.startSec,c.endSec]), [['Interludio 1',10,20]]);
assert.equal(activeCueAt(repeated,15), repeated.findIndex(c=>c.instrumental), 'the rest shows the instrumental');
assert.equal(activeCueAt(repeated,21), repeated.findIndex(c=>c.key==='3:0'), 'seeking back and forth uses the MP3 clock');

// An edited chorus before an interlude: the estimate stays short and the interlude still shows.
const editedChorus = repeat.chordpro.replace('[G]Digno eres\n[Interludio 1]', '[G]Digno eres tú\n[Interludio 1]');
const beforeInterlude = buildSyncedCues(await matchSync(repeatSync, repeat.mp3, editedChorus), [], 26);
assert.deepEqual(beforeInterlude.filter(c => !c.exact && !c.instrumental).map(c => c.blockIndex), [1, 1]);
assert(beforeInterlude.filter(c => !c.exact && !c.instrumental).every(c => c.startSec >= 5 && c.endSec <= 15));
assert.equal(beforeInterlude[activeCueAt(beforeInterlude, 17)]?.label, 'Interludio 1');

// A line saved with a long tail does not light up again once the next line ends.
const tail = { ...repeatSync, lines: repeatSync.lines.map(l => l.key==='1:0' ? {...l, end: 15} : l) };
const tailCues = buildSyncedCues(await matchSync(tail, repeat.mp3, repeat.chordpro), [], 26);
assert.equal(activeCueAt(tailCues, 12), tailCues.findIndex(c=>c.instrumental));
// A shorter audio (an excerpt) drops lines beyond its end rather than stretching them.
assert.equal(buildSyncedCues(repeatMatch, [], 12).filter(c=>c.exact).length, 3);

for (const override of [{review:null},{review:'rejected'},{mp3:'other'},{songId:'other'},{lines:[]},
  {lines:saved.lines.map(l=>({...l,spread:true}))}, {lines:saved.lines.map(l=>({...l,start:3}))}]) {
  await assert.rejects(prepareSync(song,{...saved,...override}));
}
assert.deepEqual(lyricBlocks('[Verso 1]\n[Am]Prueba\n(x2)\nCORTE\n(Solo voces)')[0].lines.map(x=>x.text), ['Prueba']);
// The player's mark ↔ block link: with a sync, the fallback by position never reuses a block.
const player = (await import('node:fs')).readFileSync('src/components/ProPlayerGlobal.astro', 'utf8');
const slice = (from, to) => player.slice(player.indexOf(`const ${from} =`), player.indexOf(`const ${to} =`));
const attachSource = slice('normalizeLabel', 'buildSourceCandidates') + slice('baseSectionLabel', 'trimVoiceSectionsToDuration');
assert(attachSource.includes('const attachLyricsToSections'), 'attachLyricsToSections moved: update this test');
const { attachLyricsToSections } = await import('data:text/javascript;base64,' + Buffer.from(buildSync({
  stdin: { contents: attachSource + 'export { attachLyricsToSections }', loader: 'ts' }, bundle: true, write: false, format: 'esm',
}).outputFiles[0].contents).toString('base64'));
const lyricNames = [{ name: 'VERSO 1', lines: ['a'] }, { name: 'CORO 1', lines: ['b'] }, { name: 'PUENTE', lines: ['c'] }];
const markList = ['Verso 1', 'Coro 1', 'Puente', 'Final'].map((label, i) => ({ id: String(i), label, startSec: i * 10, endSec: i * 10 + 10, lyricIndex: -1 }));
const extraMarks = [...markList.slice(0, 2), { ...markList[2], label: 'Vamp' }, markList[2]];
assert.deepEqual(attachLyricsToSections(extraMarks, lyricNames, true).map(s => s.lyricIndex), [0, 1, -1, 2]);
const chorusTwice = ['Coro 1', 'Coro 1', 'Verso 1'].map((label, i) => ({ ...markList[i], label }));
assert.deepEqual(attachLyricsToSections(chorusTwice, lyricNames, true).map(s => s.lyricIndex), [1, -1, 0]);
assert.deepEqual(attachLyricsToSections(chorusTwice, lyricNames).map(s => s.lyricIndex), [1, 1, 0], 'without a sync, a mark may still reuse a block');

console.log('OK · MP3 karaoke');
