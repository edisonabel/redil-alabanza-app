// Mapas de las canciones de una setlist o de un evento (secciones, tono de cada una y acorde de paso).
// La ve quien puede ver la setlist. La edita quien creó la setlist personal; en un evento, su director
// musical y su líder de alabanza. Un administrador, siempre. La canción original no se toca.
import type { APIRoute } from 'astro';
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { ApiSecurityError, assertRequestBodySize, requireAuthenticatedUser, securityErrorResponse, serviceRoleClient } from '../../lib/server/api-security.js';
import { getServerAuthTokens } from '../../lib/server/auth-cookies.js';
import { createSupabaseUserClient } from '../../lib/server/supabase-user-client.js';
import { readEnv } from '../../lib/server/supabase-env.js';
import { getLiveDirectorEventAccess } from '../../lib/server/live-director-event-permissions.js';
import { normalizeSongMap } from '../../utils/rehearsalSongMap.js';

export const prerender = false;
const PREFIX = 'rehearsal/song-maps/';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
type Cookies = Parameters<typeof requireAuthenticatedUser>[0];

function storage() {
  const endpoint = readEnv('R2_ENDPOINT'), accessKeyId = readEnv('R2_ACCESS_KEY_ID'), secretAccessKey = readEnv('R2_SECRET_ACCESS_KEY'), bucket = readEnv('R2_BUCKET_NAME');
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) throw new ApiSecurityError('Almacenamiento no configurado.', 503);
  return { bucket, client: new S3Client({ region: 'auto', endpoint, credentials: { accessKeyId, secretAccessKey } }) };
}

async function playlistAccess(cookies: Cookies, playlistId: string) {
  if (!uuid.test(playlistId)) throw new ApiSecurityError('Setlist inválida.', 400);
  const user = await requireAuthenticatedUser(cookies);
  if (!serviceRoleClient) throw new ApiSecurityError('Autorización no disponible.', 503);
  // Con la sesión de la persona: si no puede ver la setlist, aquí no aparece.
  const database = createSupabaseUserClient(getServerAuthTokens(cookies).accessToken);
  const playlist = await database.from('playlists').select('*').eq('id', playlistId).maybeSingle();
  if (playlist.error) throw playlist.error;
  if (!playlist.data) throw new ApiSecurityError('Setlist no disponible.', 404);
  let canEdit = false;
  if (playlist.data.evento_id) {
    const access = await getLiveDirectorEventAccess(serviceRoleClient, user.id, playlist.data.evento_id)
      .catch(() => { throw new ApiSecurityError('No se pudo comprobar el permiso.', 503); });
    canEdit = access.canWriteMix;
  } else if (playlist.data.created_by && playlist.data.created_by === user.id) {
    canEdit = true;
  } else {
    const profile = await serviceRoleClient.from('perfiles').select('is_admin').eq('id', user.id).maybeSingle();
    if (profile.error) throw new ApiSecurityError('No se pudo comprobar el permiso.', 503);
    canEdit = profile.data?.is_admin === true;
  }
  return { user, database, canEdit };
}

async function writeContext(cookies: Cookies, payload: Record<string, unknown>) {
  const playlistId = String(payload.playlist_id || ''), songId = String(payload.cancion_id || '');
  if (!uuid.test(songId)) throw new ApiSecurityError('Canción inválida.', 400);
  const access = await playlistAccess(cookies, playlistId);
  if (!access.canEdit) throw new ApiSecurityError('Solo quien creó la setlist, o quien dirige este evento, puede cambiar el mapa.', 403);
  const item = await access.database.from('playlist_canciones').select('id').eq('playlist_id', playlistId).eq('cancion_id', songId).limit(1).maybeSingle();
  if (item.error) throw item.error;
  if (!item.data) throw new ApiSecurityError('La canción no está en esta setlist.', 404);
  return { ...access, key: `${PREFIX}${playlistId.toLowerCase()}/${songId.toLowerCase()}.json` };
}

async function readPayload(request: Request, url: URL) {
  if (request.headers.get('origin') && request.headers.get('origin') !== url.origin) throw new ApiSecurityError('Origen no permitido.', 403);
  assertRequestBodySize(request, 32 * 1024);
  const payload = await request.json().catch(() => null);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new ApiSecurityError('Solicitud inválida.', 400);
  return payload as Record<string, unknown>;
}

export const GET: APIRoute = async ({ cookies, url }) => {
  try {
    const playlistId = (url.searchParams.get('playlist_id') || '').toLowerCase();
    const { canEdit } = await playlistAccess(cookies, playlistId);
    const { client, bucket } = storage();
    const prefix = `${PREFIX}${playlistId}/`;
    const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix }));
    const maps: Record<string, { entries: unknown[]; revision: string }> = {};
    await Promise.all((page.Contents || []).map(async ({ Key }) => {
      const songId = String(Key || '').slice(prefix.length).replace(/\.json$/, '');
      if (!uuid.test(songId)) return;
      const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key }));
      try {
        const { entries } = normalizeSongMap(JSON.parse(await object.Body!.transformToString()).map);
        maps[songId] = { entries, revision: object.ETag || '' };
      } catch { /* Un mapa dañado no impide ensayar: la canción se ve original. */ }
    }));
    return json({ maps, canEdit });
  } catch (error) { return securityErrorResponse(error); }
};

export const PUT: APIRoute = async ({ request, cookies, url }) => {
  try {
    const payload = await readPayload(request, url);
    const access = await writeContext(cookies, payload);
    let map;
    try { map = normalizeSongMap(payload.map); } catch { throw new ApiSecurityError('Mapa inválido.', 400); }
    const revision = payload.revision ?? '';
    if (typeof revision !== 'string' || revision.length > 200) throw new ApiSecurityError('Revisión inválida.', 400);
    const { client, bucket } = storage();
    try {
      const result = await client.send(new PutObjectCommand({
        Bucket: bucket, Key: access.key, ContentType: 'application/json', CacheControl: 'no-store',
        Body: JSON.stringify({ map, updatedBy: access.user.id, updatedAt: new Date().toISOString() }),
        ...(revision ? { IfMatch: revision } : { IfNoneMatch: '*' }),
      }));
      return json({ entries: map.entries, revision: result.ETag || '' });
    } catch (error) {
      if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 412) throw new ApiSecurityError('Alguien más cambió este mapa. Recarga la página antes de guardar.', 409);
      throw error;
    }
  } catch (error) { return securityErrorResponse(error); }
};

/** Volver a la canción original: se borra solo el mapa de esta setlist. */
export const DELETE: APIRoute = async ({ request, cookies, url }) => {
  try {
    const access = await writeContext(cookies, await readPayload(request, url));
    const { client, bucket } = storage();
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: access.key }));
    return json({ ok: true });
  } catch (error) { return securityErrorResponse(error); }
};
