// Cola de reproducción del Repertorio (Reproducir todo, aleatorio, seguir con la lista).
// Vive en window para seguir sonando aunque se cambie de pantalla: el reproductor
// global persiste entre páginas y esta cola escucha sus eventos.
import {
  PRO_PLAYER_REPEAT_MODES,
  normalizeProPlayerRepeatMode,
  resolveProPlayerQueueIndex,
} from './proPlayerQueue.js';

export type RepertorioQueueItem = {
  id: string;
  url: string;
  title: string;
  artist: string;
  chordpro?: string;
  sectionMarkers?: unknown[];
  artworkUrl?: string;
};

type QueueState = {
  items: RepertorioQueueItem[];
  source: RepertorioQueueItem[];
  index: number;
  active: boolean;
  shuffle: boolean;
  repeatMode: 'off' | 'all' | 'one';
  trackPlays?: boolean;
};

export const REPERTORIO_QUEUE_OWNER = 'repertorio';
export const REPERTORIO_QUEUE_CHANGE_EVENT = 'redil:rep-queue-change';

type QueueWindow = Window & {
  __REDIL_REP_QUEUE_STATE__?: QueueState;
  __REDIL_REP_QUEUE_INSTALLED__?: boolean;
  __REDIL_PRO_PLAYER__?: {
    open?: (payload: Record<string, unknown>) => unknown;
    setQueueState?: (state: Record<string, unknown>) => void;
  };
};

const getWindow = () => window as QueueWindow;

const getState = (): QueueState => {
  const w = getWindow();
  if (!w.__REDIL_REP_QUEUE_STATE__) {
    w.__REDIL_REP_QUEUE_STATE__ = {
      items: [],
      source: [],
      index: -1,
      active: false,
      shuffle: false,
      repeatMode: PRO_PLAYER_REPEAT_MODES.OFF,
    };
  }
  return w.__REDIL_REP_QUEUE_STATE__;
};

const shuffled = <T,>(list: T[]): T[] => {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

export const getRepertorioQueueSnapshot = () => {
  const state = getState();
  return {
    active: state.active,
    shuffle: state.shuffle,
    currentId: state.active ? state.items[state.index]?.id || '' : '',
  };
};

const publish = () => {
  const state = getState();
  const detail = {
    active: state.active,
    index: state.index,
    length: state.items.length,
    shuffle: state.shuffle,
    shuffleAvailable: state.active,
  };
  const player = getWindow().__REDIL_PRO_PLAYER__;
  if (player?.setQueueState) player.setQueueState(detail);
  else window.dispatchEvent(new CustomEvent('redil:pro-player-queue-state', { detail }));
  window.dispatchEvent(new CustomEvent(REPERTORIO_QUEUE_CHANGE_EVENT, { detail: getRepertorioQueueSnapshot() }));
};

let onItemStarted: ((item: RepertorioQueueItem) => void) | null = null;

/** Para contar reproducciones sin que esta cola dependa de Supabase. */
export const setRepertorioQueueItemListener = (listener: ((item: RepertorioQueueItem) => void) | null) => {
  onItemStarted = listener;
};

const playIndex = (index: number) => {
  const state = getState();
  const item = state.items[index];
  if (!item) return;
  state.index = index;
  publish();

  // Repertorio fills in chord charts just after the list loads; read them when each song plays.
  const registryEntry = (getWindow() as any).__REDIL_SONG_REGISTRY__?.[item.id];
  const payload = {
    url: item.url,
    title: item.title,
    artist: item.artist,
    autoPlay: true,
    songId: item.id,
    chordpro: item.chordpro || registryEntry?.c || '',
    sectionMarkers: Array.isArray(item.sectionMarkers) && item.sectionMarkers.length
      ? item.sectionMarkers
      : (Array.isArray(registryEntry?.m) ? registryEntry.m : []),
    artworkUrl: item.artworkUrl || '',
    preserveExpanded: true,
    queueOwner: REPERTORIO_QUEUE_OWNER,
  };
  const player = getWindow().__REDIL_PRO_PLAYER__;
  if (player?.open) player.open(payload);
  else window.dispatchEvent(new CustomEvent('play-pro-audio', { detail: payload }));

  try {
    if (state.trackPlays !== false) onItemStarted?.(item);
  } catch (error) {
    console.warn('[repertorio-queue] no se pudo registrar la reproducción', error);
  }
};

export const stopRepertorioQueue = () => {
  const state = getState();
  if (!state.active && state.items.length === 0) return;
  state.active = false;
  state.items = [];
  state.source = [];
  state.index = -1;
  state.shuffle = false;
  publish();
};

const moveQueue = (direction: 'previous' | 'next', { stopAtEnd = false } = {}) => {
  const state = getState();
  if (!state.active) return;
  const nextIndex = resolveProPlayerQueueIndex({
    currentIndex: state.index,
    length: state.items.length,
    direction,
    repeatMode: state.repeatMode,
  });
  if (nextIndex === null) {
    if (stopAtEnd) stopRepertorioQueue();
    return;
  }
  playIndex(nextIndex);
};

const setShuffle = (enabled: boolean) => {
  const state = getState();
  if (!state.active) return;
  const current = state.items[state.index];
  if (enabled) {
    const rest = shuffled(state.source.filter((item) => item !== current));
    state.items = current ? [current, ...rest] : rest;
    state.index = 0;
  } else {
    state.items = [...state.source];
    const position = current ? state.items.indexOf(current) : -1;
    state.index = position >= 0 ? position : 0;
  }
  state.shuffle = enabled;
  publish();
};

const install = () => {
  const w = getWindow();
  if (w.__REDIL_REP_QUEUE_INSTALLED__) return;
  w.__REDIL_REP_QUEUE_INSTALLED__ = true;

  // El <audio> del reproductor global persiste entre páginas (transition:persist).
  document.getElementById('mp3Audio')?.addEventListener('ended', () => {
    if (getState().active) moveQueue('next', { stopAtEnd: true });
  });
  window.addEventListener('redil:pro-player-queue-command', (event) => {
    if (!getState().active) return;
    const direction = (event as CustomEvent).detail?.direction === 'previous' ? 'previous' : 'next';
    moveQueue(direction);
  });
  window.addEventListener('redil:pro-player-repeat-change', (event) => {
    getState().repeatMode = normalizeProPlayerRepeatMode((event as CustomEvent).detail?.mode);
  });
  window.addEventListener('redil:pro-player-shuffle-toggle', () => {
    const state = getState();
    if (state.active) setShuffle(!state.shuffle);
  });
  // Si otra parte de la app abre una canción (voces, ensayo, calentamiento), la cola se suelta.
  window.addEventListener('redil:pro-player-opened', (event) => {
    if ((event as CustomEvent).detail?.owner !== REPERTORIO_QUEUE_OWNER) stopRepertorioQueue();
  });
  window.addEventListener('redil:pro-player-closed', () => stopRepertorioQueue());
};

export const startRepertorioQueue = (
  items: RepertorioQueueItem[],
  { startId = '', shuffle = false, trackPlays = true }: { startId?: string; shuffle?: boolean; trackPlays?: boolean } = {},
) => {
  install();
  const playable = items.filter((item) => item && item.url);
  if (playable.length === 0) return;

  const state = getState();
  const start = startId ? playable.find((item) => item.id === startId) || null : null;
  let list = playable;
  let index = 0;
  if (shuffle) {
    list = shuffled(playable);
    if (start) list = [start, ...list.filter((item) => item !== start)];
  } else if (start) {
    index = playable.indexOf(start);
  }

  state.source = playable;
  state.items = list;
  state.shuffle = shuffle;
  state.active = true;
  // Calentamientos y otras listas usan esta cola sin contar reproducciones de canciones.
  state.trackPlays = trackPlays;
  playIndex(index);
};
