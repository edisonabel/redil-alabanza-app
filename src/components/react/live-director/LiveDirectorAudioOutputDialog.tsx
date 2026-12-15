// Ajustes › Salida de audio: estéreo (todo mezclado al aparato elegido) o multicanal (cada stem por su canal fijo,
// por ejemplo a BlackHole 16ch para un servidor de monitores). El modo y el aparato se aplican al recargar; los
// canales de cada stem cambian en vivo.
import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  AUDIO_OUTPUT_CATEGORIES,
  MULTICHANNEL_OUTPUT_CHANNELS,
  audioOutputStemKey,
  canChooseAudioOutputDevice,
  classifyAudioOutputStem,
  readAudioOutputSettings,
  resolveAudioOutputChannel,
  writeAudioOutputSettings,
  type AudioOutputCategory,
  type AudioOutputSettings,
} from '../../../utils/audioOutputChannels';
import {
  getMonitorServerClient,
  queryLocalNetworkPermission,
  type LocalNetworkPermission,
  type MonitorServerStatus,
} from '../../../services/monitorServerClient';

type OutputDevice = { deviceId: string; label: string };

const CHANNELS = Array.from({ length: MULTICHANNEL_OUTPUT_CHANNELS }, (_, index) => index + 1);
const MONITOR_STATUS: Record<MonitorServerStatus, { text: string; dot: string }> = {
  connected: { text: 'Conectado: los faders llevan el nombre de cada instrumento.', dot: 'bg-emerald-400' },
  connecting: { text: 'Buscando el servidor de monitores…', dot: 'bg-amber-300' },
  waiting: { text: 'El servidor no responde: Chrome está esperando tu permiso.', dot: 'bg-amber-300' },
  disconnected: { text: 'Desconectado: abre Mi Monitor en esta Mac. Se vuelve a intentar solo.', dot: 'bg-rose-400' },
  off: { text: 'Apagado.', dot: 'bg-white/30' },
};

const categoryLabel = (key: AudioOutputCategory) => AUDIO_OUTPUT_CATEGORIES.find(category => category.key === key)?.label ?? key;

const listOutputDevices = async (): Promise<OutputDevice[]> => {
  const devices = await navigator.mediaDevices?.enumerateDevices?.() ?? [];
  return devices
    .filter(device => device.kind === 'audiooutput' && device.deviceId !== 'default' && device.deviceId !== 'communications')
    .map((device, index) => ({ deviceId: device.deviceId, label: device.label || `Salida ${index + 1}` }));
};

export function LiveDirectorAudioOutputDialog({
  tracks,
  status,
  onClose,
}: {
  tracks: Array<{ id: string; name: string }>;
  status: { channels: number; error: string | null } | null;
  onClose: () => void;
}) {
  const [saved] = useState(readAudioOutputSettings);
  const [draft, setDraft] = useState<AudioOutputSettings>(saved);
  const [devices, setDevices] = useState<OutputDevice[]>([]);
  const [devicesHaveNames, setDevicesHaveNames] = useState(false);
  const [deviceMessage, setDeviceMessage] = useState('');
  const canChooseDevice = canChooseAudioOutputDevice();
  const [monitorStatus, setMonitorStatus] = useState<MonitorServerStatus>(() => getMonitorServerClient().getStatus());
  useEffect(() => getMonitorServerClient().subscribe(setMonitorStatus), []);
  // Antes de guardar el interruptor recién encendido, la conexión todavía no empezó.
  const shownMonitorStatus: MonitorServerStatus = saved.monitorNaming ? monitorStatus : 'off';
  const [networkPermission, setNetworkPermission] = useState<LocalNetworkPermission>(null);
  useEffect(() => {
    if (shownMonitorStatus === 'connected' || shownMonitorStatus === 'off') return;
    let alive = true;
    void queryLocalNetworkPermission().then(state => { if (alive) setNetworkPermission(state); });
    return () => { alive = false; };
  }, [shownMonitorStatus]);
  // Esperando el aviso de Chrome, o con el permiso bloqueado: se explica cómo darlo.
  const permissionHelp = shownMonitorStatus === 'waiting' || (shownMonitorStatus === 'disconnected' && networkPermission === 'denied')
    ? (networkPermission === 'denied' ? 'denied' : 'prompt')
    : null;

  useEffect(() => {
    if (!canChooseDevice) return;
    void listOutputDevices().then(list => {
      setDevices(list);
      setDevicesHaveNames(list.some(device => !device.label.startsWith('Salida ')));
    }).catch(() => setDeviceMessage('No se pudo leer la lista de aparatos.'));
  }, [canChooseDevice]);

  // Chrome solo da los nombres de los aparatos después de permitir el micrófono una vez; no se graba nada.
  const revealDeviceNames = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(track => track.stop());
      const list = await listOutputDevices();
      setDevices(list);
      setDevicesHaveNames(true);
      setDeviceMessage('');
    } catch {
      setDeviceMessage('Sin el permiso, el navegador no muestra los nombres de los aparatos.');
    }
  };

  const needsReload = draft.mode !== saved.mode || draft.deviceId !== saved.deviceId;
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const stems = useMemo(() => tracks.map(track => ({
    ...track,
    key: audioOutputStemKey(track),
    category: classifyAudioOutputStem(track),
    channel: resolveAudioOutputChannel(track, draft),
  })), [draft, tracks]);

  const setCategoryChannel = (key: AudioOutputCategory, channel: number) => (
    setDraft(current => ({ ...current, categoryChannels: { ...current.categoryChannels, [key]: channel } }))
  );
  const setStemChannel = (stemKey: string, channel: number | null) => setDraft((current) => {
    const stemChannels = { ...current.stemChannels };
    if (channel) stemChannels[stemKey] = channel; else delete stemChannels[stemKey];
    return { ...current, stemChannels };
  });
  const save = () => {
    writeAudioOutputSettings(draft);
    if (needsReload) window.location.reload();
    else onClose();
  };

  const select = 'h-9 rounded-lg border border-white/12 bg-black/40 px-2 text-[0.8rem] text-white outline-none focus:border-cyan-300/50';
  const sectionTitle = 'text-[0.6rem] font-black uppercase tracking-[0.2em] text-white/45';

  return (
    <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/55 px-4 py-4 backdrop-blur-[10px]" role="dialog" aria-modal="true" aria-labelledby="live-director-audio-output-title">
      <div className="flex max-h-[calc(100dvh-2rem)] w-full max-w-[40rem] flex-col overflow-hidden rounded-[1.75rem] border border-white/10 bg-[linear-gradient(180deg,rgba(18,20,22,0.98),rgba(13,15,17,0.98))] shadow-[0_32px_72px_rgba(0,0,0,0.44)]">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-white/8 px-5 py-4">
          <div className="min-w-0">
            <p className="text-[0.66rem] font-black uppercase tracking-[0.24em] text-cyan-100/58">Ajustes</p>
            <h3 id="live-director-audio-output-title" className="mt-1 text-[1.15rem] font-semibold tracking-tight text-white">Salida de audio</h3>
            <p className="mt-1 text-[0.76rem] text-white/54">
              Multicanal manda cada stem por un canal fijo (por ejemplo a BlackHole 16ch) para que cada músico arme su mezcla.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar salida de audio"
            className="ui-pressable-soft flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-black/26 text-white/58 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <section className="space-y-2">
            <p className={sectionTitle}>Modo</p>
            <div className="grid grid-cols-2 gap-2">
              {([['stereo', 'Estéreo', 'Todo mezclado, como siempre'], ['multichannel', 'Multicanal', 'Cada stem por su canal']] as const).map(([mode, label, hint]) => (
                <button key={mode} type="button" aria-pressed={draft.mode === mode}
                  onClick={() => setDraft(current => ({ ...current, mode }))}
                  className={`ui-pressable-soft rounded-[1rem] border px-3 py-2.5 text-left ${draft.mode === mode ? 'border-cyan-300/40 bg-cyan-300/[0.12] text-cyan-50' : 'border-white/10 bg-white/[0.04] text-white/70'}`}>
                  <span className="block text-[0.86rem] font-semibold">{label}</span>
                  <span className="block text-[0.7rem] text-white/50">{hint}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <p className={sectionTitle}>Aparato de salida</p>
            {canChooseDevice ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label="Aparato de salida" className={`${select} min-w-0 flex-1`} value={draft.deviceId}
                    onChange={(event) => {
                      const device = devices.find(item => item.deviceId === event.target.value);
                      setDraft(current => ({ ...current, deviceId: device?.deviceId ?? '', deviceLabel: device?.label ?? '' }));
                    }}>
                    <option value="">Salida del sistema</option>
                    {draft.deviceId && !devices.some(device => device.deviceId === draft.deviceId) && (
                      <option value={draft.deviceId}>{draft.deviceLabel || 'Aparato guardado'}</option>
                    )}
                    {devices.map(device => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
                  </select>
                  {!devicesHaveNames && (
                    <button type="button" onClick={revealDeviceNames}
                      className="ui-pressable-soft h-9 rounded-lg border border-white/12 bg-white/[0.05] px-3 text-[0.72rem] font-semibold text-white/80">
                      Mostrar nombres
                    </button>
                  )}
                </div>
                {deviceMessage && <p className="text-[0.72rem] text-amber-200/80">{deviceMessage}</p>}
              </>
            ) : (
              <p className="text-[0.76rem] text-amber-200/80">
                Este navegador no deja elegir el aparato: suena por la salida del sistema. Para BlackHole, abre el Live Director en Chrome o Edge en la Mac.
              </p>
            )}
            {status && (
              <p className="text-[0.72rem] text-white/50">
                Ahora: {status.channels} {status.channels === 1 ? 'canal' : 'canales'} llegan al aparato.
                {status.error ? ` ${status.error}` : ''}
              </p>
            )}
            {draft.mode === 'multichannel' && status && status.channels < MULTICHANNEL_OUTPUT_CHANNELS && !needsReload && (
              <p className="text-[0.72rem] text-amber-200/80">
                Este aparato recibe {status.channels} canales: los stems de canales más altos no suenan. Elige BlackHole 16ch o una interfaz multicanal.
              </p>
            )}
          </section>

          {draft.mode === 'multichannel' && (
            <>
              <section className="space-y-2">
                <p className={sectionTitle}>Canal de cada tipo de stem</p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {AUDIO_OUTPUT_CATEGORIES.map(({ key, label }) => (
                    <label key={key} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-3 py-1.5 text-[0.8rem] text-white/80">
                      <span>{label}</span>
                      <select aria-label={`Canal de ${label}`} className={`${select} shrink-0`} style={{ width: '7.5rem' }} value={draft.categoryChannels[key]}
                        onChange={event => setCategoryChannel(key, Number(event.target.value))}>
                        {CHANNELS.map(channel => <option key={channel} value={channel}>Canal {channel}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
                <p className="text-[0.7rem] text-white/45">Si la canción no trae ese stem, su canal queda en silencio. Varios stems del mismo tipo suenan juntos en su canal.</p>
              </section>

              {stems.length > 0 && (
                <section className="space-y-2">
                  <p className={sectionTitle}>Stems de esta canción</p>
                  <div className="space-y-1.5">
                    {stems.map(stem => (
                      <div key={stem.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-3 py-1.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[0.82rem] text-white/85">{stem.name}</p>
                          <p className="text-[0.66rem] text-white/45">{categoryLabel(stem.category)}</p>
                        </div>
                        <select aria-label={`Canal de ${stem.name}`} className={`${select} shrink-0`} style={{ width: '12.5rem' }}
                          value={draft.stemChannels[stem.key] ?? ''}
                          onChange={event => setStemChannel(stem.key, event.target.value ? Number(event.target.value) : null)}>
                          <option value="">Según tipo (canal {draft.categoryChannels[stem.category]})</option>
                          {CHANNELS.map(channel => <option key={channel} value={channel}>Canal {channel}</option>)}
                        </select>
                      </div>
                    ))}
                  </div>
                  <p className="text-[0.7rem] text-white/45">El canal elegido para un stem se recuerda por su nombre en todas las canciones.</p>
                </section>
              )}

              <section className="space-y-2">
                <p className={sectionTitle}>Servidor de monitores</p>
                <label className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.03] px-3 py-2 text-[0.8rem] text-white/85">
                  <span>Nombrar canales en el servidor de monitores</span>
                  <input type="checkbox" className="h-4 w-4 shrink-0 accent-cyan-300" checked={draft.monitorNaming}
                    onChange={event => setDraft(current => ({ ...current, monitorNaming: event.target.checked }))} />
                </label>
                {draft.monitorNaming && !needsReload && (
                  <p className="flex items-center gap-2 text-[0.72rem] text-white/60" role="status">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${MONITOR_STATUS[shownMonitorStatus].dot}`} aria-hidden="true" />
                    {permissionHelp === 'denied' ? 'Chrome bloqueó el permiso de red local para esta página.' : MONITOR_STATUS[shownMonitorStatus].text}
                  </p>
                )}
                {draft.monitorNaming && !needsReload && permissionHelp && (
                  <div className="rounded-lg border border-amber-300/25 bg-amber-300/[0.07] px-3 py-2.5 text-[0.74rem] text-amber-50/90">
                    <p className="font-semibold">Cómo dar el permiso en Chrome</p>
                    <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-amber-50/80">
                      {permissionHelp === 'prompt' && (
                        <li>Busca el aviso junto a la barra de dirección («quiere acceder a otras apps y servicios de este dispositivo») y toca Permitir.</li>
                      )}
                      <li>{permissionHelp === 'prompt' ? 'Si no lo ves: toca' : 'Toca'} el ícono de ajustes a la izquierda de la dirección › Configuración del sitio.</li>
                      <li>En «Red local» (o «Apps y servicios del dispositivo») elige Permitir.</li>
                      <li>Recarga la página (Cmd+R).</li>
                    </ol>
                  </div>
                )}
                <p className="text-[0.7rem] text-white/45">
                  Al cargar cada canción, cada canal toma el nombre de su instrumento; los que la canción no trae dicen «(vacío)». Chrome puede pedir permiso para acceder a otras apps y servicios de este aparato (red local): acéptalo. En Safari puede no funcionar; usa Chrome.
                </p>
              </section>
            </>
          )}
        </div>

        <div className="shrink-0 border-t border-white/8 bg-black/16 px-5 py-4">
          {needsReload && (
            <p className="mb-2 text-[0.72rem] text-amber-200/85">Cambiar el modo o el aparato recarga el Live Director: hazlo antes de empezar.</p>
          )}
          <div className="flex items-center gap-3">
            <button type="button" onClick={onClose}
              className="ui-pressable-soft h-12 flex-1 rounded-[1rem] border border-white/10 bg-white/[0.04] text-[0.82rem] font-semibold uppercase tracking-[0.14em] text-white/70 hover:bg-white/[0.07] hover:text-white">
              Cancelar
            </button>
            <button type="button" onClick={save} disabled={!changed}
              className="ui-pressable-soft h-12 flex-[1.25] rounded-[1rem] border border-cyan-300/30 bg-cyan-300/[0.12] text-[0.82rem] font-semibold uppercase tracking-[0.14em] text-cyan-50 hover:bg-cyan-300/[0.16] disabled:cursor-not-allowed disabled:opacity-40">
              {needsReload ? 'Guardar y recargar' : 'Guardar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
