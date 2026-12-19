// Enlace firmado para que un administrador suba (o reemplace) el video de un tutorial:
// queda en tutoriales/<CÓDIGO>-<al azar>.<ext>.
import { S3Client, PutObjectCommand, DeleteObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  assertRequestBodySize,
  consumeRateLimit,
  requireAdminUser,
  securityErrorResponse,
} from '../../lib/server/api-security.js';
import { readEnv } from '../../lib/server/supabase-env.js';
import { outdatedTutorialKeys, tutorialVideoKey } from '../../lib/tutorial-video-keys.js';
import { invalidateTutorialVideoCache } from './tutorial-videos.js';

const MAX_UPLOAD_BYTES = 150 * 1024 * 1024;
const CODE_PATTERN = /^[A-Z]{2,5}-\d{2}$/;
const EXTENSIONS = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/x-m4v': 'm4v', 'video/webm': 'webm' };

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

export const POST = async ({ request, cookies }) => {
  try {
    assertRequestBodySize(request, 4 * 1024);
    const user = await requireAdminUser(cookies);
    await consumeRateLimit({ bucket: 'tutorial-upload-url', actorId: user.id, windowSeconds: 60 * 60, maxRequests: 120 });

    const body = await request.json().catch(() => ({}));
    const code = String(body?.code || '').trim().toUpperCase();
    const fileType = String(body?.fileType || '').trim().toLowerCase();
    const fileSize = Number(body?.fileSize);
    const extension = EXTENSIONS[fileType];

    if (!CODE_PATTERN.test(code)) return json({ error: 'Código de tutorial inválido.' }, 400);
    if (!extension) return json({ error: 'Sube un video MP4 o MOV.' }, 415);
    if (!Number.isFinite(fileSize) || fileSize < 1 || fileSize > MAX_UPLOAD_BYTES) {
      return json({ error: 'El video debe pesar menos de 150 MB.' }, 413);
    }

    const endpoint = readEnv('R2_ENDPOINT');
    const accessKeyId = readEnv('R2_ACCESS_KEY_ID');
    const secretAccessKey = readEnv('R2_SECRET_ACCESS_KEY');
    const bucket = readEnv('R2_BUCKET_NAME');
    if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) return json({ error: 'Almacenamiento no configurado.' }, 503);

    const client = new S3Client({ region: 'auto', endpoint, credentials: { accessKeyId, secretAccessKey } });
    // Se borran las versiones viejas, menos la que se ve ahora: si la subida falla, no se pierde nada.
    const previous = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: `tutoriales/${code}` })).catch(() => null);
    await Promise.all(outdatedTutorialKeys(previous?.Contents, code)
      .map((oldKey) => client.send(new DeleteObjectCommand({ Bucket: bucket, Key: oldKey })).catch(() => {})));

    const key = tutorialVideoKey(code, extension);
    const presignedUrl = await getSignedUrl(
      client,
      new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: fileType, ContentLength: fileSize }),
      { expiresIn: 900 },
    );
    invalidateTutorialVideoCache();
    return json({ presignedUrl, key, expiresIn: 900 });
  } catch (error) {
    if (error?.name === 'ApiSecurityError') return securityErrorResponse(error);
    console.error('[tutorial-upload-url] request failed:', error);
    return securityErrorResponse(error);
  }
};
