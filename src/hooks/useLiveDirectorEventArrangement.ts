import { useCallback, useEffect, useRef, useState } from 'react';
import { saveEventArrangement } from '../utils/liveDirectorEventArrangement';
import { readEventArrangementForRehearsal } from '../utils/rehearsalDeviceData';
import type { ArrangementEntry } from '../utils/liveDirectorArrangement';
// outdatedEntries: the event's arrangement was made for sections that changed since (e.g. a new
// REAPER import). The song plays in its original order and the director rebuilds the arrangement;
// the old one is only offered as a starting point for the editor, never played.
type State = { key: string; loading: boolean; canEdit: boolean; error: string; entries: ArrangementEntry[] | null; outdatedEntries: ArrangementEntry[] | null; revision: string; sourceSignature: string };
const empty = { loading: false, canEdit: false, error: '', entries: null, outdatedEntries: null, revision: '', sourceSignature: '' };
export function useLiveDirectorEventArrangement(eventId: string, songId: string) {
  const key = `${eventId}:${songId}`;
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<State>({ key: '', ...empty });
  const latestKey = useRef(key); latestKey.current = key;
  useEffect(() => {
    if (!eventId || !songId) return;
    let cancelled = false;
    setState({ key, ...empty, loading: true });
    void readEventArrangementForRehearsal(eventId, songId).then(result => {
      if (cancelled) return;
      const saved = result.arrangement?.entries ?? null;
      const outdated = Boolean(saved && result.arrangement?.sourceSignature !== result.sourceSignature);
      setState({ key, loading: false, canEdit: result.canEdit, error: '', entries: outdated ? null : saved, outdatedEntries: outdated ? saved : null, revision: result.revision, sourceSignature: result.sourceSignature });
    }).catch(reason => { if (!cancelled) setState(previous => ({ ...previous, key, loading: false, error: reason instanceof Error ? reason.message : 'No se pudo cargar el arreglo.' })); });
    return () => { cancelled = true; };
  }, [key, eventId, songId, retry]);
  const scoped = state.key === key ? state : null;
  const save = useCallback(async (entries: ArrangementEntry[] | null) => {
    if (!scoped?.canEdit || scoped.loading || scoped.error) throw new Error('No tienes permiso para guardar el arreglo de este evento.');
    const result = await saveEventArrangement(eventId, songId, { version: 1, entries, sourceSignature: scoped.sourceSignature }, scoped.revision);
    if (latestKey.current !== key) throw new Error('Cambió el evento o la canción durante el guardado.');
    setState(previous => ({ ...previous, entries: result.arrangement.entries, outdatedEntries: null, revision: result.revision }));
  }, [scoped, eventId, songId, key]);
  return {
    entries: scoped?.entries ?? null,
    outdatedEntries: eventId ? scoped?.outdatedEntries ?? null : null,
    canEdit: !eventId || scoped?.canEdit === true,
    loading: Boolean(eventId && (!scoped || scoped.loading)),
    error: eventId ? scoped?.error ?? '' : '',
    save,
    reload: () => setRetry(value => value + 1),
  };
}
