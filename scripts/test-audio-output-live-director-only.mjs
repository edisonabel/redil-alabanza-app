// Multicanal solo en el Live Director: Ensayar (y cualquier otra pantalla) suena en estéreo
// por la salida del sistema aunque Ajustes › Salida de audio esté en multicanal.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [engine, hook, view, dialog, naming, compact, audioLab] = await Promise.all([
  read('src/services/StreamingMultitrackEngine.ts'),
  read('src/hooks/useMultitrackEngine.ts'),
  read('src/components/react/LiveDirectorView.tsx'),
  read('src/components/react/live-director/LiveDirectorTrackLoadDialog.tsx'),
  read('src/hooks/useMonitorChannelNaming.ts'),
  read('src/components/react/ModoEnsayoCompacto.jsx'),
  read('src/components/react/audio-lab/AudioLabView.tsx'),
]);

// El motor arranca en estéreo y solo lee los ajustes si se lo piden.
assert.match(engine, /private outputSettings: AudioOutputSettings = DEFAULT_AUDIO_OUTPUT_SETTINGS;/);
assert.match(engine, /this\.usesAudioOutputSettings = options\.useAudioOutputSettings === true;/);
assert.match(engine, /this\.outputSettings = this\.usesAudioOutputSettings \? readAudioOutputSettings\(\) : DEFAULT_AUDIO_OUTPUT_SETTINGS;/);
assert.match(engine, /if \(this\.usesAudioOutputSettings\) \{\s*void this\.applyOutputDevice\(\);/, 'sin ajustes no cambia de aparato');
assert.match(engine, /private applyOutputChannels\(\): void \{\s*if \(!this\.usesAudioOutputSettings\) return;/);
assert.doesNotMatch(engine, /outputSettings: AudioOutputSettings = readAudioOutputSettings\(\)/, 'ya no lee los ajustes al crearse');

// El hook pasa la opción al crear el motor.
assert.match(hook, /useAudioOutputSettings: useAudioOutputSettingsRef\.current,/);

// Live Director: multicanal salvo abierto desde Ensayar.
assert.match(view, /const usesAudioOutputSettings = mode !== 'ensayo';/);
assert.match(view, /useAudioOutputSettings: usesAudioOutputSettings,/);
assert.match(view, /useMonitorChannelNaming\(sessionTracks, usesAudioOutputSettings\);/);
assert.match(view, /onOpenAudioOutput=\{usesAudioOutputSettings \? handleOpenAudioOutput : undefined\}/);
assert.match(dialog, /\{onOpenAudioOutput && \(/, 'sin acción no se muestra el botón de salida');
assert.match(naming, /const enabled = allowed && settings\.mode === 'multichannel' && settings\.monitorNaming;/);

// Ensayar y el laboratorio de audio no piden los ajustes: estéreo.
assert.doesNotMatch(compact, /useAudioOutputSettings/);
assert.doesNotMatch(audioLab, /useAudioOutputSettings/);

console.log('ok: multicanal solo en el Live Director; Ensayar suena en estéreo');
