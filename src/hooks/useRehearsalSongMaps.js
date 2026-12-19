import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchWithSessionRetry } from '../utils/authenticatedFetch.js';
import { SONG_MAP_VERSION } from '../utils/rehearsalSongMap.js';

const API = '/api/rehearsal-song-map';
const cacheKey = (playlistId) => `redil:song-maps:v1:${playlistId}`;
const remember = (playlistId, maps) => {
  try { window.localStorage.setItem(cacheKey(playlistId), JSON.stringify(maps)); } catch { /* sin almacenamiento */ }
};
const recall = (playlistId) => {
  try { return JSON.parse(window.localStorage.getItem(cacheKey(playlistId)) || '{}') || {}; } catch { return {}; }
};
const readBody = async (response) => {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error || `No se pudo guardar el mapa (${response.status}).`);
  return body;
};

export async function fetchRehearsalSongMaps(playlistId) {
  return readBody(await fetchWithSessionRetry(`${API}?playlist_id=${encodeURIComponent(playlistId)}`, { credentials: 'same-origin', cache: 'no-store' }));
}

/** Mapas de la setlist por canción. Sin conexión se usa lo último que vio este equipo, sin editar. */
export function useRehearsalSongMaps(playlistId = '') {
  const [state, setState] = useState({ playlistId: '', maps: {}, canEdit: false });
  const current = useRef(playlistId);
  current.current = playlistId;
  useEffect(() => {
    if (!playlistId) return undefined;
    let cancelled = false;
    setState({ playlistId, maps: recall(playlistId), canEdit: false });
    fetchRehearsalSongMaps(playlistId).then(({ maps = {}, canEdit }) => {
      if (cancelled) return;
      remember(playlistId, maps);
      setState({ playlistId, maps, canEdit: canEdit === true });
    }).catch((error) => console.warn('[Mapa] Se usa lo guardado en este equipo.', error));
    return () => { cancelled = true; };
  }, [playlistId]);

  const scoped = state.playlistId === playlistId ? state : null;
  const maps = scoped?.maps || {};
  /** `entries` null = volver a la canción original. */
  const saveSongMap = useCallback(async (songId, entries) => {
    const key = String(songId).toLowerCase();
    const revision = maps[key]?.revision || '';
    const request = entries
      ? { method: 'PUT', body: { map: { version: SONG_MAP_VERSION, entries }, revision } }
      : { method: 'DELETE', body: {} };
    const saved = await readBody(await fetchWithSessionRetry(API, {
      method: request.method, credentials: 'same-origin', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ playlist_id: playlistId, cancion_id: songId, ...request.body }),
    }));
    if (current.current !== playlistId) return;
    setState((previous) => {
      const next = { ...previous.maps };
      if (entries) next[key] = { entries: saved.entries, revision: saved.revision }; else delete next[key];
      remember(playlistId, next);
      return { ...previous, maps: next };
    });
  }, [maps, playlistId]);

  return { songMaps: maps, canEditSongMaps: scoped?.canEdit === true, saveSongMap };
}
