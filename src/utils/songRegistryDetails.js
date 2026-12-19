// Repertorio carga la lista sin las partes pesadas de cada canción (ChordPro y marcas de
// sección). Esas llegan aquí, en segundo plano, apenas se ve la lista, y se suman al registro
// global que usan el reproductor, Modo ensayo y Voces.

let cachedDetails = null;

/** Suma al registro global lo que ya se descargó. */
export function applySongRegistryDetails() {
  if (typeof window === 'undefined' || !cachedDetails) return;
  const registry = (window.__REDIL_SONG_REGISTRY__ ||= {});
  for (const [id, detail] of cachedDetails) {
    registry[id] = { ...(registry[id] || {}), ...detail };
  }
}

/** Descarga ChordPro y marcas de sección de todas las canciones (una vez por visita). */
export function loadSongRegistryDetails(supabase) {
  if (typeof window === 'undefined') return Promise.resolve();
  applySongRegistryDetails();
  const promise = (async () => {
    const { data, error } = await supabase
      .from('canciones')
      .select('id, chordpro, section_markers');
    if (error) throw error;
    const next = new Map();
    for (const row of data || []) {
      const detail = {};
      if (typeof row.chordpro === 'string' && row.chordpro.trim()) detail.c = row.chordpro;
      if (Array.isArray(row.section_markers) && row.section_markers.length) detail.m = row.section_markers;
      if (Object.keys(detail).length) next.set(String(row.id), detail);
    }
    cachedDetails = next;
    applySongRegistryDetails();
  })().catch((error) => {
    console.warn('Repertorio: no se pudieron cargar los acordes en segundo plano.', error);
  });
  window.__REDIL_SONG_REGISTRY_DETAILS__ = promise;
  return promise;
}

/** Espera los acordes si todavía se están descargando (nunca falla). */
export function waitForSongRegistryDetails() {
  if (typeof window === 'undefined') return Promise.resolve();
  return window.__REDIL_SONG_REGISTRY_DETAILS__ || Promise.resolve();
}
