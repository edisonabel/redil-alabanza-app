// Nombres de canal del servidor de monitores: cada canal lleva el instrumento que suena en la canción, los que la
// canción no trae dicen «(vacío)», y la conexión solo manda lo que cambió, se reconecta sola y no falla si el
// servidor está apagado. Usa un WebSocket falso: nunca toca el servidor real de la Mac.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { build } = require('esbuild');
const load = async (entry) => {
  const bundle = await build({ entryPoints: [entry], bundle: true, write: false, format: 'cjs' });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(module, module.exports, require);
  return module.exports;
};
const { buildMonitorChannelNames, normalizeAudioOutputSettings, MONITOR_CHANNEL_NAME_MAX } = await load('src/utils/audioOutputChannels.ts');
const { createMonitorServerClient, MONITOR_SERVER_URL } = await load('src/services/monitorServerClient.ts');

const settings = normalizeAudioOutputSettings({ mode: 'multichannel' });
assert.equal(settings.monitorNaming, true, 'encendido por defecto');
assert.equal(normalizeAudioOutputSettings({ monitorNaming: false }).monitorNaming, false);

// «Ángeles cantando están»: 17 stems, sin voz principal.
const angeles = ['Click', 'Cues', 'Drums', 'Bass', 'Piano', 'Synth', 'Synth 2', 'Acoustic Gtr', 'Electric Gtr', 'Electric Gtr 2',
  'Electric Gtr 3', 'Percussion', 'Percussion 2', 'Background Vocals', 'Choir', 'Pad', 'FX'].map(name => ({ id: name.toLowerCase(), name }));
assert.deepEqual(buildMonitorChannelNames(angeles, settings), [
  'Click', 'Guía', 'Batería', 'Percusión', 'Bajo', 'Teclados', 'Pads', 'Guitarra eléctrica', 'Guitarra acústica',
  'Voces (vacío)', 'Coros', 'Otros', null, null, null, null,
]);

// Canción corta: lo que no trae dice «(vacío)»; Click y Guía nunca, porque el click y la guía digitales salen por ahí.
const names = buildMonitorChannelNames([{ id: 'a', name: 'Piano' }, { id: 'b', name: 'Bass', enabled: false }], settings);
assert.equal(names[0], 'Click');
assert.equal(names[1], 'Guía');
assert.equal(names[4], 'Bajo (vacío)', 'un stem apagado no suena');
assert.equal(names[5], 'Teclados');
assert.equal(names[7], 'Guit. eléctrica (vacío)');
names.forEach(name => assert.ok(name === null || Array.from(name).length <= MONITOR_CHANNEL_NAME_MAX, name));

// Canal cambiado: el bajo en el 13 y stems elegidos a mano. El nombre del stem no cuenta números de orden, así que
// «Electric Gtr» se lleva las tres eléctricas: el canal lleva su tipo y el 8 queda vacío.
const moved = normalizeAudioOutputSettings({ mode: 'multichannel', categoryChannels: { bass: 13 }, stemChannels: { 'electric gtr': 14, piano: 15 } });
const movedNames = buildMonitorChannelNames(angeles, moved);
assert.equal(movedNames[4], null, 'el canal 5 ya no es de nadie: no se toca');
assert.equal(movedNames[12], 'Bajo');
assert.equal(movedNames[13], 'Guitarra eléctrica');
assert.equal(movedNames[7], 'Guit. eléctrica (vacío)');
assert.equal(movedNames[14], 'Piano', 'un solo stem elegido a mano lleva su nombre');
assert.equal(movedNames[5], 'Teclados', 'los sintes siguen en el 6');
const together = normalizeAudioOutputSettings({ mode: 'multichannel', categoryChannels: { vocals: 11 } });
assert.equal(buildMonitorChannelNames([{ id: 'x', name: 'Drums' }], together)[10], 'Voces + Coros (vacío)');

// ── Conexión ──
class FakeSocket {
  static instances = [];
  static refuse = false;
  constructor(url) {
    this.url = url; this.readyState = 0; this.outbox = [];
    this.onopen = this.onmessage = this.onclose = this.onerror = null;
    FakeSocket.instances.push(this);
    queueMicrotask(() => {
      if (FakeSocket.refuse) { this.readyState = 3; this.onerror?.({}); this.onclose?.({}); return; }
      this.readyState = 1; this.onopen?.({});
    });
  }
  send(data) { this.outbox.push(JSON.parse(data)); }
  close() { this.readyState = 3; }
  serverSays(message) { this.onmessage?.({ data: JSON.stringify(message) }); }
  serverCloses() { this.readyState = 3; this.onclose?.({}); }
}
const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
const state = (list) => ({ type: 'state', channelsInfo: list.map((name, index) => ({ index, name, isLinked: false })) });
let clock = 0;
const client = createMonitorServerClient({ WebSocketImpl: FakeSocket, reconnectMs: 30, resendMs: 1000, now: () => clock });
const statuses = [];
client.subscribe(status => statuses.push(status));
assert.equal(MONITOR_SERVER_URL, 'ws://localhost:8080/admin-ws');

// Servidor apagado: no falla, queda desconectado y reintenta solo.
FakeSocket.refuse = true;
client.start();
await tick(80);
assert.equal(client.getStatus(), 'disconnected');
assert.ok(FakeSocket.instances.length >= 2, 'reintenta');
FakeSocket.refuse = false;
await tick(60);
assert.equal(client.getStatus(), 'connected');
let ws = FakeSocket.instances.at(-1);
assert.equal(ws.url, 'ws://localhost:8080/admin-ws');

// Solo manda lo que cambió respecto del último «state».
const wanted = buildMonitorChannelNames(angeles, settings);
client.setNames(wanted);
assert.equal(ws.outbox.length, 0, 'sin «state» todavía no se sabe qué cambió');
const serverNames = ['Click', 'Pistas', 'Batería', ...Array.from({ length: 13 }, (_, i) => `CH ${String(i + 4).padStart(2, '0')}`)];
ws.serverSays({ type: 'levels', levels: [0.1] });
ws.serverSays(state(serverNames));
const sentIndexes = ws.outbox.map(message => message.index);
assert.deepEqual(sentIndexes, [1, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'ni Click ni Batería (ya estaban), ni 13–16 (sin asignar)');
assert.deepEqual(ws.outbox[0], { type: 'channel', index: 1, patch: { name: 'Guía' } });
// El «state» de cada segundo llega antes de aplicarse: no se repite enseguida, pero sí si sigue sin aplicarse.
ws.serverSays(state(serverNames));
assert.equal(ws.outbox.length, 10);
clock += 1500;
ws.serverSays(state(serverNames));
assert.equal(ws.outbox.length, 20);
// Aplicado: no se manda nada más.
const applied = wanted.map((name, i) => name ?? serverNames[i]);
ws.serverSays(state(applied));
ws.serverSays(state(applied));
assert.equal(ws.outbox.length, 20);
// Otra canción: solo los canales que cambian.
client.setNames(buildMonitorChannelNames(angeles.filter(track => track.name !== 'Bass'), settings));
assert.deepEqual(ws.outbox.slice(20), [{ type: 'channel', index: 4, patch: { name: 'Bajo (vacío)' } }]);

// Se cae el servidor: se reconecta solo y vuelve a nombrar con el «state» nuevo.
ws.serverCloses();
assert.equal(client.getStatus(), 'disconnected');
await tick(60);
ws = FakeSocket.instances.at(-1);
assert.equal(client.getStatus(), 'connected');
ws.serverSays(state(serverNames));
assert.ok(ws.outbox.some(message => message.index === 4 && message.patch.name === 'Bajo (vacío)'));

// Apagado: deja de intentar.
client.stop();
const count = FakeSocket.instances.length;
await tick(80);
assert.equal(FakeSocket.instances.length, count);
assert.equal(client.getStatus(), 'off');
assert.deepEqual(statuses.slice(0, 2), ['connecting', 'disconnected']);

// Conexión que no abre ni falla (Chrome esperando el permiso de red local): avisa, pero no la cierra.
const hangingInstances = [];
class Hang {
  constructor(url) {
    this.url = url; this.readyState = 0; this.closed = false;
    this.onopen = this.onmessage = this.onclose = this.onerror = null;
    hangingInstances.push(this);
  }
  send() {}
  close() { this.closed = true; this.readyState = 3; }
}
const waiting = createMonitorServerClient({ WebSocketImpl: Hang, reconnectMs: 20, waitingMs: 40 });
waiting.start();
assert.equal(waiting.getStatus(), 'connecting');
await tick(80);
assert.equal(waiting.getStatus(), 'waiting');
assert.equal(hangingInstances.length, 1, 'no abre otra conexión encima');
assert.equal(hangingInstances[0].closed, false, 'no cierra la que espera el permiso');
// Al dar el permiso, abre.
hangingInstances[0].readyState = 1;
hangingInstances[0].onopen({});
assert.equal(waiting.getStatus(), 'connected');
waiting.stop();
assert.equal(hangingInstances[0].closed, true);

console.log('PASS: cada canal del servidor de monitores toma el nombre de su instrumento y solo se manda lo que cambió.');
