// Enlace firmado para que un administrador suba (o reemplace) el video de un tutorial:
// queda en tutoriales/<CÓDIGO>.<ext>, por ejemplo tutoriales/REP-03.mp4.
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  assertRequestBodySize,
  consumeRateLimit,
  requireAdminUser,
  securityErrorResponse,
} from '../../lib/server/api-security.js';
import { readEnv } from '../../lib/server/supabase-env.js';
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
    // Al reemplazar con otro formato, que no quede el video anterior.
    await Promise.all(Object.values(EXTENSIONS)
      .filter((ext) => ext !== extension)
      .map((ext) => client.send(new DeleteObjectCommand({ Bucket: bucket, Key: `tutoriales/${code}.${ext}` })).catch(() => {})));

    const key = `tutoriales/${code}.${extension}`;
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
