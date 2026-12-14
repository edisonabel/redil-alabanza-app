// En multicanal, le pone a cada canal del servidor de monitores el instrumento que suena en la canción cargada
// (Ajustes › Salida de audio › «Nombrar canales en el servidor de monitores», encendido por defecto).
import { useEffect, useState } from 'react';
import {
  AUDIO_OUTPUT_CHANGED_EVENT,
  buildMonitorChannelNames,
  readAudioOutputSettings,
} from '../utils/audioOutputChannels';
import { getMonitorServerClient } from '../services/monitorServerClient';

type NamedTrack = { id?: string; name?: string; enabled?: boolean };

export function useMonitorChannelNaming(tracks: ReadonlyArray<NamedTrack>, allowed = true) {
  const [settings, setSettings] = useState(readAudioOutputSettings);

  useEffect(() => {
    const refresh = () => setSettings(readAudioOutputSettings());
    window.addEventListener(AUDIO_OUTPUT_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(AUDIO_OUTPUT_CHANGED_EVENT, refresh);
  }, []);

  // Solo en multicanal: en estéreo no hay canales por instrumento, y así nadie más ve el aviso de red local de Chrome.
  const enabled = allowed && settings.mode === 'multichannel' && settings.monitorNaming;

  useEffect(() => {
    if (!enabled) return undefined;
    const client = getMonitorServerClient();
    client.start();
    return () => client.stop();
  }, [enabled]);

  const signature = tracks.map(track => `${track.id}:${track.name}:${track.enabled !== false}`).join('|');
  useEffect(() => {
    // Al cambiar de canción la lista queda vacía un instante: no se marcan todos los canales como vacíos.
    if (!enabled || !tracks.length) return undefined;
    const names = buildMonitorChannelNames(tracks, settings);
    const timer = setTimeout(() => getMonitorServerClient().setNames(names), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, settings, signature]);
}
