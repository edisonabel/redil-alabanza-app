// Salida de audio del Live Director: estéreo (todo mezclado al aparato elegido) o multicanal (cada stem por un
// canal fijo de un aparato como BlackHole 16ch, para que un servidor de monitores le dé a cada músico un fader
// por instrumento). Los canales no cambian entre canciones: el stem se clasifica por su nombre.
import { isClickLikeTrack, isGuideLikeTrack } from './liveDirectorVirtualChannels';

export const AUDIO_OUTPUT_STORAGE_KEY = 'redil:live-director:audio-output:v1';
export const AUDIO_OUTPUT_CHANGED_EVENT = 'redil:audio-output-changed';
export const MULTICHANNEL_OUTPUT_CHANNELS = 16;

export type AudioOutputCategory =
  | 'click' | 'guide' | 'drums' | 'percussion' | 'bass' | 'keys' | 'pads'
  | 'electric' | 'acoustic' | 'vocals' | 'backing' | 'other';

export const AUDIO_OUTPUT_CATEGORIES: ReadonlyArray<{ key: AudioOutputCategory; label: string; channel: number }> = [
  { key: 'click', label: 'Click', channel: 1 },
  { key: 'guide', label: 'Guía', channel: 2 },
  { key: 'drums', label: 'Batería', channel: 3 },
  { key: 'percussion', label: 'Percusión', channel: 4 },
  { key: 'bass', label: 'Bajo', channel: 5 },
  { key: 'keys', label: 'Teclados', channel: 6 },
  { key: 'pads', label: 'Pads', channel: 7 },
  { key: 'electric', label: 'Guitarra eléctrica', channel: 8 },
  { key: 'acoustic', label: 'Guitarra acústica', channel: 9 },
  { key: 'vocals', label: 'Voces', channel: 10 },
  { key: 'backing', label: 'Coros', channel: 11 },
  { key: 'other', label: 'Otros', channel: 12 },
];

export type AudioOutputSettings = {
  mode: 'stereo' | 'multichannel';
  /** deviceId de enumerateDevices; '' es el aparato del sistema. */
  deviceId: string;
  /** Nombre del aparato, para reconocerlo si el navegador le cambia el deviceId. */
  deviceLabel: string;
  /** Canal (1–16) de cada tipo de stem. */
  categoryChannels: Record<AudioOutputCategory, number>;
  /** Canal (1–16) elegido a mano para un stem, por su nombre normalizado. */
  stemChannels: Record<string, number>;
  /** En multicanal, poner en el servidor de monitores el nombre del instrumento de cada canal. */
  monitorNaming: boolean;
};

const defaultCategoryChannels = () => Object.fromEntries(
  AUDIO_OUTPUT_CATEGORIES.map(({ key, channel }) => [key, channel]),
) as Record<AudioOutputCategory, number>;

export const DEFAULT_AUDIO_OUTPUT_SETTINGS: AudioOutputSettings = {
  mode: 'stereo', deviceId: '', deviceLabel: '', categoryChannels: defaultCategoryChannels(), stemChannels: {},
  monitorNaming: true,
};

const validChannel = (value: unknown) => {
  const channel = Math.round(Number(value));
  return Number.isInteger(channel) && channel >= 1 && channel <= MULTICHANNEL_OUTPUT_CHANNELS ? channel : null;
};

export const normalizeAudioOutputSettings = (raw: unknown): AudioOutputSettings => {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Partial<AudioOutputSettings>;
  const categoryChannels = defaultCategoryChannels();
  for (const { key } of AUDIO_OUTPUT_CATEGORIES) {
    const channel = validChannel(value.categoryChannels?.[key]);
    if (channel) categoryChannels[key] = channel;
  }
  const stemChannels: Record<string, number> = {};
  for (const [name, rawChannel] of Object.entries(value.stemChannels || {})) {
    const channel = validChannel(rawChannel);
    if (name && channel) stemChannels[name] = channel;
  }
  return {
    mode: value.mode === 'multichannel' ? 'multichannel' : 'stereo',
    deviceId: typeof value.deviceId === 'string' ? value.deviceId : '',
    deviceLabel: typeof value.deviceLabel === 'string' ? value.deviceLabel : '',
    categoryChannels,
    stemChannels,
    monitorNaming: value.monitorNaming !== false,
  };
};

export const readAudioOutputSettings = (): AudioOutputSettings => {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(AUDIO_OUTPUT_STORAGE_KEY);
    return normalizeAudioOutputSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeAudioOutputSettings(null);
  }
};

export const writeAudioOutputSettings = (settings: AudioOutputSettings) => {
  const normalized = normalizeAudioOutputSettings(settings);
  try { localStorage.setItem(AUDIO_OUTPUT_STORAGE_KEY, JSON.stringify(normalized)); } catch { /* sin almacenamiento */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(AUDIO_OUTPUT_CHANGED_EVENT, { detail: normalized }));
  return normalized;
};

/** Elegir el aparato de salida necesita AudioContext.setSinkId: Chrome y Edge sí, Safari y la app de iOS no. */
export const canChooseAudioOutputDevice = () => (
  typeof AudioContext !== 'undefined' && typeof (AudioContext.prototype as { setSinkId?: unknown }).setSinkId === 'function'
);

const fold = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Nombre del stem sin tildes, mayúsculas ni números de orden, para guardar el canal elegido a mano. */
export const audioOutputStemKey = (track: { id?: string; name?: string }) => (
  fold(String(track.name || track.id || '')).replace(/\.[a-z0-9]{2,4}$/, '').replace(/[^a-z]+/g, ' ').trim()
);

// En orden: lo más específico primero («Perc Loop» es percusión, «BGV Vocals» son coros, «Synth Bass» es bajo,
// «Lead Gtr» es guitarra).
const CATEGORY_RULES: ReadonlyArray<[AudioOutputCategory, RegExp]> = [
  ['percussion', /\b(perc|percs|percussion|percusion|shaker|shakers|tamb|tambourine|pandereta|conga|congas|bongo|bongos|cajon|claps?|loops?)\b/],
  ['backing', /\b(bgv|bgvs|bv|bvs|bg|coros?|choir|harmony|harmonies|armonias?|backing|backings|background|backgrounds|alto|tenor|soprano)\b/],
  ['bass', /\b(bass|bajo|bajos|sub|subs|808)\b/],
  ['acoustic', /\b(acoustic|acustica|acusticas|acous|agtr|ag)\b/],
  ['electric', /\b(electric|electrica|electricas|elec|egtr|eg|gtr|gtrs|guitar|guitars|guitarra|guitarras)\b/],
  ['pads', /\b(pad|pads|atmos|atmosphere|ambient|ambiente|drone|drones|texture|textures|swell|swells)\b/],
  ['keys', /\b(keys|key|keyboard|keyboards|teclado|teclados|piano|pianos|synth|synths|sinte|organ|organo|rhodes|wurli|ep)\b/],
  ['vocals', /\b(vox|vocal|vocals|voz|voces|lead|leads|singer)\b/],
  ['drums', /\b(drum|drums|bateria|kick|snare|hats?|hihat|toms?|overheads?|oh|cymbals?|platillos?|bombo|redoblante|kit)\b/],
];

export const classifyAudioOutputStem = (track: { id?: string; name?: string }): AudioOutputCategory => {
  if (isClickLikeTrack(track)) return 'click';
  if (isGuideLikeTrack(track)) return 'guide';
  const text = fold(`${track.name || ''} ${track.id || ''}`).replace(/[^a-z0-9]+/g, ' ');
  return CATEGORY_RULES.find(([, pattern]) => pattern.test(text))?.[0] ?? 'other';
};

/** Canal de salida del stem, contando desde 1: el elegido a mano para ese nombre, o el de su tipo. */
export const resolveAudioOutputChannel = (track: { id?: string; name?: string }, settings: AudioOutputSettings) => (
  settings.stemChannels[audioOutputStemKey(track)] ?? settings.categoryChannels[classifyAudioOutputStem(track)]
);

/** Largo máximo del nombre de un canal en el servidor de monitores. */
export const MONITOR_CHANNEL_NAME_MAX = 24;

const EMPTY_SUFFIX = ' (vacío)';
const SHORT_LABELS: Partial<Record<AudioOutputCategory, string>> = { electric: 'Guit. eléctrica', acoustic: 'Guit. acústica' };
const clipName = (value: string) => {
  const chars = Array.from(value.trim());
  return chars.length <= MONITOR_CHANNEL_NAME_MAX ? chars.join('') : `${chars.slice(0, MONITOR_CHANNEL_NAME_MAX - 1).join('').trimEnd()}…`;
};

/**
 * Nombre de cada canal (índice 0 = canal 1) para el servidor de monitores, con los stems que suenan en esta canción.
 * Un canal con stems lleva su instrumento; uno asignado a un tipo que la canción no trae dice «(vacío)»; Click y
 * Guía nunca quedan vacíos porque el click y la guía digitales también salen por ahí. null = canal sin asignar:
 * no se toca, por si el músico lo usa para otra cosa.
 */
export const buildMonitorChannelNames = (
  tracks: ReadonlyArray<{ id?: string; name?: string; enabled?: boolean }>,
  settings: AudioOutputSettings,
): Array<string | null> => {
  // Un stem elegido a mano lleva su nombre; si comparte el canal con otros, el canal lleva sus tipos.
  const playing = new Map<number, Array<{ label: string; category: AudioOutputCategory }>>();
  for (const track of tracks) {
    if (track.enabled === false) continue;
    const category = classifyAudioOutputStem(track);
    const override = settings.stemChannels[audioOutputStemKey(track)];
    const channel = override ?? settings.categoryChannels[category];
    const label = override ? String(track.name || track.id || '').trim() || categoryLabelOf(category) : categoryLabelOf(category);
    playing.set(channel, [...(playing.get(channel) ?? []), { label, category }]);
  }
  const channelLabel = (entries: Array<{ label: string; category: AudioOutputCategory }>) => {
    const labels = [...new Set(entries.map(entry => entry.label))];
    return labels.length === 1 ? labels[0] : [...new Set(entries.map(entry => categoryLabelOf(entry.category)))].join(' + ');
  };
  return Array.from({ length: MULTICHANNEL_OUTPUT_CHANNELS }, (_, index) => {
    const channel = index + 1;
    const entries = playing.get(channel);
    if (entries?.length) return clipName(channelLabel(entries));
    const assigned = AUDIO_OUTPUT_CATEGORIES.filter(({ key }) => settings.categoryChannels[key] === channel);
    if (!assigned.length) return null;
    const live = assigned.find(({ key }) => key === 'click' || key === 'guide');
    if (live) return live.label;
    const label = assigned.map(({ key, label: full }) => (assigned.length > 1 || full.length + EMPTY_SUFFIX.length > MONITOR_CHANNEL_NAME_MAX ? SHORT_LABELS[key] ?? full : full)).join(' + ');
    return `${clipName(label).slice(0, MONITOR_CHANNEL_NAME_MAX - EMPTY_SUFFIX.length).trimEnd()}${EMPTY_SUFFIX}`;
  });
};

const categoryLabelOf = (key: AudioOutputCategory) => AUDIO_OUTPUT_CATEGORIES.find(category => category.key === key)?.label ?? key;
