import { GetObjectCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { ApiSecurityError, serviceRoleClient } from './api-security.js';
import { readEnv } from './supabase-env.js';
import { EVENT_KEY_PREFIX, isEventKeyFresh } from '../../utils/liveDirectorEventKey';

// Tonos de un evento (copias transportadas en R2). Lo usan la API del tono y la hoja para imprimir.
const PREFIX = EVENT_KEY_PREFIX.slice(0, -1);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const eventKeysStorage = () => {
  const endpoint = readEnv('R2_ENDPOINT'), accessKeyId = readEnv('R2_ACCESS_KEY_ID'), secretAccessKey = readEnv('R2_SECRET_ACCESS_KEY'), bucket = readEnv('R2_BUCKET_NAME');
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) throw new ApiSecurityError('Almacenamiento no configurado.', 503);
  return { bucket, client: new S3Client({ region: 'auto', endpoint, credentials: { accessKeyId, secretAccessKey } }) };
};

// Sin canción: los tonos de todo el evento, para la lista de canciones. El tono no es privado: lo ve
// cualquier persona con sesión que abra el evento, también quien no está asignado.
export const readEventKeys = async (eventId: string): Promise<Record<string, { semitones: number; targetKey: string; originalKey: string; mp3?: unknown }>> => {
  const { bucket, client } = eventKeysStorage();
  const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: `${PREFIX}/${eventId}/`, Delimiter: '/' }));
  const songIds = (page.CommonPrefixes || []).map(item => item.Prefix!.split('/').at(-2)!).filter(id => UUID.test(id));
  if (!songIds.length || !serviceRoleClient) return {};
  const { data } = await serviceRoleClient.from('canciones').select('id,multitrack_session').in('id', songIds);
  const keys: Record<string, { semitones: number; targetKey: string; originalKey: string; mp3?: unknown }> = {};
  await Promise.all(songIds.map(async songId => {
    const stored = await client.send(new GetObjectCommand({ Bucket: bucket, Key: `${PREFIX}/${eventId}/${songId}/key.json` })).catch(() => null);
    if (!stored) return;
    const key = JSON.parse(await stored.Body!.transformToString());
    // Si se volvió a subir la secuencia la copia ya no suena: la lista no puede anunciar ese tono.
    if (isEventKeyFresh(data?.find(song => song.id === songId)?.multitrack_session, key)) {
      keys[songId] = { semitones: key.semitones, targetKey: key.targetKey, originalKey: key.originalKey, mp3: key.mp3 };
    }
  }));
  return keys;
};
