// Canales digitales del Live Director (guía y click): sus ids, el nivel que se recuerda en el equipo,
// cómo se reconoce una pista de guía o de click y el metrónomo preparado para un cambio de canción.
// Movido tal cual desde LiveDirectorView.tsx.
import { normalizeGeneratedClick, type GeneratedClickSettings } from './liveDirectorGeneratedClick';
import { newestClickPreference, readDeviceClickPreference } from './liveDirectorClickPreference';
import type { LiveDirectorPersistedSession } from './liveDirectorSongSession';
import type { resolveLiveDirectorReaperTransportTiming } from './liveDirectorSongSession';

// Canales digitales: aparecen cuando la canción no trae pista Guide o Click. Su nivel se recuerda en el equipo.
export const VIRTUAL_GUIDE_TRACK_ID = '__virtual-guide__';
export const VIRTUAL_CLICK_TRACK_ID = '__virtual-click__';
export const VIRTUAL_LEVELS_STORAGE_KEY = 'redil:live-director:virtual-levels:v1';
export type VirtualLevel = { volume: number; muted: boolean };
export type VirtualLevels = { guide: VirtualLevel; click: VirtualLevel };
export const DEFAULT_VIRTUAL_LEVELS: VirtualLevels = { guide: { volume: 0.85, muted: false }, click: { volume: 0.5, muted: false } };
export const readVirtualLevels = (): VirtualLevels => {
  try {
    const saved = JSON.parse(localStorage.getItem(VIRTUAL_LEVELS_STORAGE_KEY) || 'null');
    const level = (value: unknown, fallback: VirtualLevel): VirtualLevel => {
      const raw = value as Partial<VirtualLevel> | null;
      const volume = Number(raw?.volume);
      return { volume: Number.isFinite(volume) && volume >= 0 && volume <= 1 ? volume : fallback.volume, muted: raw?.muted === true };
    };
    return { guide: level(saved?.guide, DEFAULT_VIRTUAL_LEVELS.guide), click: level(saved?.click, DEFAULT_VIRTUAL_LEVELS.click) };
  } catch { return DEFAULT_VIRTUAL_LEVELS; }
};
// «Cues» es como MultiTracks llama a la pista de guía grabada.
export const isGuideLikeTrack = (track: { id?: string; name?: string }) => /\b(guide|guia|cues?)\b/i.test(`${track.id} ${track.name}`.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
export const isClickLikeTrack = (track: { id?: string; name?: string }) => /\b(click|metronomo|metronome)\b/i.test(`${track.id} ${track.name}`.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
// El metrónomo digital que el panel de la canción va a usar (mismo tempo, compás, origen y capas), para que en
// un cambio preparado entre en su primer pulso. null si no se sabe sin abrirla (sin REAPER ni metrónomo guardado).
export const preparedVirtualClick = (
  songId: string, session: LiveDirectorPersistedSession, timing: ReturnType<typeof resolveLiveDirectorReaperTransportTiming>,
): GeneratedClickSettings | null => {
  const saved = newestClickPreference(session.clickPreference, readDeviceClickPreference(songId));
  const reaper = timing?.timeSignature && timing.clickGrid ? { grid: timing.clickGrid, meter: timing.timeSignature } : null;
  const grid = reaper ? null : saved;
  const bpm = reaper?.grid.bpm ?? grid?.bpm, originSeconds = reaper?.grid.originSeconds ?? grid?.originSeconds;
  if (!bpm || typeof originSeconds !== 'number') return null;
  return normalizeGeneratedClick({
    bpm, originSeconds,
    numerator: reaper?.meter.numerator ?? grid?.numerator ?? 4, denominator: reaper?.meter.denominator ?? grid?.denominator ?? 4,
    accentConfirmed: reaper ? true : Boolean(grid?.accentConfirmed),
    levels: (saved?.levels ?? [.65, 0, .7, .35, 0]) as GeneratedClickSettings['levels'],
  });
};
