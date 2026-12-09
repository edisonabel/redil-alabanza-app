import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import {
  buildLiveDirectorSyncChannelName,
  isLiveDirectorLeaseFresh,
  normalizeLiveDirectorLease,
} from '../src/utils/liveDirectorSync.js';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

assert.equal(
  buildLiveDirectorSyncChannelName({ eventId: 'event-123', playlistId: 'playlist-456' }),
  'ensayo-live-sync:event-event-123',
  'Event scope must win so unrelated rehearsals never share the LIVE lock.',
);
assert.equal(
  buildLiveDirectorSyncChannelName({ playlistId: 'playlist/456' }),
  'ensayo-live-sync:playlist-playlist-456',
  'Playlist scope must remain safe for realtime channel names.',
);

const lease = normalizeLiveDirectorLease({
  clientId: 'director-a',
  leaseId: 'lease-a',
  leaseStartedAt: 10_000,
  timestamp: 14_000,
});
assert.deepEqual(lease, {
  clientId: 'director-a',
  leaseId: 'lease-a',
  leaseStartedAt: 10_000,
  timestamp: 14_000,
});
assert.equal(isLiveDirectorLeaseFresh(lease, 20_000, 7000), true);
assert.equal(isLiveDirectorLeaseFresh(lease, 22_001, 7000), false);
assert.equal(normalizeLiveDirectorLease({ timestamp: Date.now() }), null);

const [directorSource, transmitterSource, hubSource, compactSource, monitorSource, viewSource] = await Promise.all([
  readFile(`${projectRoot}/src/components/react/ModoEnsayoDirector.jsx`, 'utf8'),
  readFile(`${projectRoot}/src/hooks/useLiveDirectorSyncTransmitter.js`, 'utf8'),
  readFile(`${projectRoot}/src/components/react/EnsayoHub.jsx`, 'utf8'),
  readFile(`${projectRoot}/src/components/react/ModoEnsayoCompacto.jsx`, 'utf8'),
  readFile(`${projectRoot}/src/components/react/ConfidenceMonitor.jsx`, 'utf8'),
  readFile(`${projectRoot}/src/components/react/LiveDirectorView.tsx`, 'utf8'),
]);

assert.doesNotMatch(
  directorSource,
  /alert\(|onExit\(\).*DIRECTOR_CLAIMED/,
  'A takeover must never expel the previous Live Director session.',
);
assert.match(
  transmitterSource,
  /Otro dispositivo tomó LIVE\. Sigues en modo local\./,
  'The previous transmitter must fall back to local mode after takeover.',
);
assert.match(
  transmitterSource,
  /DIRECTOR_QUERY[\s\S]+DIRECTOR_HEARTBEAT[\s\S]+LIVE_DIRECTOR_SYNC_LEASE_TTL_MS/,
  'LIVE ownership must be probed, renewed, and allowed to expire.',
);
assert.match(directorSource, /liveBroadcastState=\{broadcastState\}/);
assert.match(directorSource, /sessionPreparationPending=\{isActiveEventMixLoading\}/);
assert.doesNotMatch(directorSource, /activeSong \? 'Cargando stems\.\.\.'/);
assert.match(directorSource, /takeoverCancelButtonRef\.current\?\.focus\(\)/);
assert.match(directorSource, /event\.key === 'Escape'/);
assert.match(hubSource, /buildLiveDirectorSyncChannelName\(\{/);
assert.match(compactSource, /buildLiveDirectorSyncChannelName\(\{ eventId, playlistId \}\)/);
assert.match(monitorSource, /buildLiveDirectorSyncChannelName\(\{ eventId \}\)/);
// LIVE y STEMS viven en su propio archivo; la vista lo muestra y le pasa el estado.
const toolbarToolsSource = await readFile(`${projectRoot}/src/components/react/live-director/LiveDirectorToolbarTools.tsx`, 'utf8');
assert.match(viewSource, /<LiveDirectorToolbarTools\s[^<]*liveBroadcastState=\{liveBroadcastState\}[^<]*onToggleLiveBroadcast=\{onToggleLiveBroadcast\}/);
assert.ok(toolbarToolsSource.includes('data-live-director-control="live-broadcast"'));
assert.ok(
  toolbarToolsSource.indexOf('data-live-director-control="live-broadcast"')
    < toolbarToolsSource.indexOf('data-live-director-control="stems"'),
  'The frequently used LIVE control must appear before the less frequently used STEMS control.',
);
assert.match(toolbarToolsSource, /border-emerald-300\/55 bg-emerald-500\/24 text-emerald-200/);
assert.doesNotMatch(viewSource + toolbarToolsSource, /shadow-\[0_0_8px_rgba\(253,164,175,0\.9\)\]/);
assert.match(
  viewSource,
  /if \(sessionPreparationPending\) \{\s+return undefined;\s+\}[\s\S]+initializeEngineRef\.current/,
  'The engine must wait for the event mix instead of loading a base session twice.',
);
// Mientras se prepara la sesión del evento se muestra su propio aviso, no el mensaje genérico.
// El letrero de preparación vive en su propio archivo; la vista lo muestra y le pasa el estado.
const overlaysSource = await readFile(`${projectRoot}/src/components/react/live-director/LiveDirectorOverlays.tsx`, 'utf8');
assert.match(overlaysSource, /sessionPreparationPending \? `Preparando \$\{songTitle \|\| 'canción'\}…`/);
assert.match(viewSource, /\{\(sessionPreparationPending \|\| busyMessage\) && \(\s*<LiveDirectorPreparationOverlay\s+sessionPreparationPending=\{sessionPreparationPending\}/);

console.log('Live Director scoped sync lease checks passed.');
