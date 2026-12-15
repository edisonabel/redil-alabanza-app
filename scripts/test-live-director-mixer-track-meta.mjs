import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const modulePath = process.env.LIVE_DIRECTOR_MIXER_META_MODULE || '../src/utils/liveDirectorMixerTrackMeta.ts';
const {
  MIXER_TRACKS,
  GENERIC_TRACK_ACCENTS,
  TRACK_META_BY_ID,
  getTrackBaseId,
  buildShortTrackLabel,
  buildMixerTrackMeta,
} = await import(modulePath);

// Pistas conocidas, en el orden de siempre.
assert.deepEqual(
  MIXER_TRACKS.map((track) => `${track.id}:${track.shortLabel}`),
  [
    'click:CLK', 'guide:GDE', 'cues:CUE', 'drums:DRM', 'percussion:PRC', 'bass:BSS', 'synth-bass:SB',
    'acoustic-gtr:AG', 'electric-gtr:EG', 'keys:KEY', 'piano:PNO', 'organ:ORG', 'pad:PAD', 'strings:STR',
    'synth:SYN', 'background-vocals:BGV', 'choir:CHR',
  ],
);
assert.equal(TRACK_META_BY_ID.size, MIXER_TRACKS.length);
assert.equal(TRACK_META_BY_ID.get('click').defaultVolume, 0.34);
assert.equal(GENERIC_TRACK_ACCENTS.length, 6);

// Id base: quita el sufijo numérico de las pistas repetidas.
assert.equal(getTrackBaseId('drums-2'), 'drums');
assert.equal(getTrackBaseId('click'), 'click');
assert.equal(getTrackBaseId('custom-10-banjo'), 'custom-10-banjo');
assert.equal(getTrackBaseId('custom-10-banjo-3'), 'custom-10-banjo');

// Etiqueta corta de pistas que no están en la lista.
assert.equal(buildShortTrackLabel(''), 'TRK');
assert.equal(buildShortTrackLabel('   '), 'TRK');
assert.equal(buildShortTrackLabel('banjo'), 'BAN');
assert.equal(buildShortTrackLabel('Banjo Eléctrico Doble'), 'BE');
assert.equal(buildShortTrackLabel('  lead   vocal '), 'LV');

// Pista conocida: toma nombre corto, color y volumen de la lista, pero respeta id y nombre propios.
assert.deepEqual(buildMixerTrackMeta({ id: 'drums-2', name: 'Batería 2', volume: 0.1 }, 5), {
  id: 'drums-2',
  label: 'Batería 2',
  shortLabel: 'DRM',
  accent: '#66d4f0',
  defaultVolume: 0.83,
});
assert.equal(buildMixerTrackMeta({ id: 'click', name: '', volume: 1 }, 0).label, 'Click');

// Pista desconocida: etiqueta propia, color por posición y su volumen.
assert.deepEqual(buildMixerTrackMeta({ id: 'custom-banjo', name: 'Banjo', volume: 0.7 }, 7), {
  id: 'custom-banjo',
  label: 'Banjo',
  shortLabel: 'BAN',
  accent: GENERIC_TRACK_ACCENTS[1],
  defaultVolume: 0.7,
});
assert.deepEqual(buildMixerTrackMeta({ id: 'x-1', name: '', volume: 0.5 }, 2), {
  id: 'x-1',
  label: 'Track 3',
  shortLabel: 'X-1',
  accent: GENERIC_TRACK_ACCENTS[2],
  defaultVolume: 0.5,
});

// LiveDirectorView usa el módulo y ya no tiene copias propias.
if (!process.env.LIVE_DIRECTOR_MIXER_META_MODULE) {
  const view = await readFile(new URL('../src/components/react/LiveDirectorView.tsx', import.meta.url), 'utf8');
  assert.match(view, /from '\.\.\/\.\.\/utils\/liveDirectorMixerTrackMeta';/);
  assert.doesNotMatch(view, /const (MIXER_TRACKS|GENERIC_TRACK_ACCENTS|TRACK_META_BY_ID|getTrackBaseId|buildShortTrackLabel|buildMixerTrackMeta) =/);
  assert.doesNotMatch(view, /^type MixerTrackMeta = \{/m);
}

console.log('Live Director mixer track meta checks passed.');
