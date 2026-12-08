// Ayudantes del Live Director entre la sesión guardada y el motor de audio: leer el tiempo compartido del
// motor sin tomar una escritura a medias, armar el mapa de salidas por pista y convertir la sesión guardada
// en la que carga el motor. Movido tal cual desde LiveDirectorView.tsx.
import type { TrackData } from '../services/MultitrackEngine';
import type { SharedStreamingTelemetry } from '../services/StreamingMultitrackEngine';
import type { LiveDirectorResolvedSession } from './liveDirectorSessionLoader';
import type { LiveDirectorPersistedSession } from './liveDirectorSongSession';
import {
  resolveTrackOutputRoute,
  resolveTrackOutputRouteForLayout,
  type LiveDirectorOutputLayout,
  type TrackOutputRoute,
} from './liveDirectorTrackRouting';

export const readStableStreamingTelemetryTime = (telemetry: SharedStreamingTelemetry) => {
  let before = 0;
  let after = 0;
  let currentTime = 0;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    before = Atomics.load(telemetry.sequence, 0);
    currentTime = telemetry.currentTime[0] || 0;
    after = Atomics.load(telemetry.sequence, 0);

    if (before === after && before % 2 === 0) {
      break;
    }
  }

  return currentTime;
};

export const buildTrackOutputRouteMap = (
  tracks: Array<Pick<TrackData, 'id' | 'name' | 'sourceFileName' | 'outputRoute'>>,
  layout: LiveDirectorOutputLayout = 'guide-left',
): Record<string, TrackOutputRoute> => (
  tracks.reduce<Record<string, TrackOutputRoute>>((routes, track) => {
    routes[track.id] = resolveTrackOutputRouteForLayout(track, layout);
    return routes;
  }, {})
);

export const toResolvedSession = (
  session: LiveDirectorPersistedSession,
): LiveDirectorResolvedSession => ({
  songId: session.songId,
  sectionMarkers: session.sectionMarkers,
  instructionMarkers: session.instructionMarkers,
  reaperTiming: session.reaperTiming,
  guideMode: session.guideMode,
  padKitId: session.padKitId,
  clickPreference: session.clickPreference,
  mode: session.mode,
  sessionLabel: session.songTitle || 'Saved Session',
  tracks: session.tracks.map((track) => ({
    id: track.id,
    name: track.name,
    url: track.url,
    iosUrl: track.iosUrl,
    nativeUrl: track.nativeUrl,
    optimizedUrl: track.optimizedUrl,
    cafUrl: track.cafUrl,
    pcmUrl: track.pcmUrl,
    volume: track.volume,
    isMuted: track.isMuted,
    enabled: track.enabled !== false,
    sourceFileName: track.sourceFileName,
    outputRoute: resolveTrackOutputRoute(track),
    activityEnvelope: track.activityEnvelope,
  })),
  objectUrls: [],
  unmatchedFiles: session.unmatchedFiles || [],
  sectionOffsetSeconds: Number.isFinite(Number(session.sectionOffsetSeconds))
    ? Number(session.sectionOffsetSeconds)
    : 0,
});
