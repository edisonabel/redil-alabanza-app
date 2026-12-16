// Lista de los videos de tutoriales que ya están subidos (tutoriales/REP-03.mp4 …) para que la app
// muestre el «?» solo donde hay algo que ver.
import { S3Client, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { requireAuthenticatedUser, securityErrorResponse } from '../../lib/server/api-security.js';
import { readEnv } from '../../lib/server/supabase-env.js';

const PUBLIC_R2_HOST = 'stems.alabanzaredilestadio.com';
const CODE_FROM_KEY = /^tutoriales\/([A-Z]{2,5}-\d{2})\.(mp4|mov|m4v|webm)$/i;
const CACHE_MS = 60 * 1000;
let cache = { at: 0, videos: null };

const publicBaseUrl = () => {
  const fallback = `https://${PUBLIC_R2_HOST}`;
  try {
    const parsed = new URL(String(readEnv('PUBLIC_R2_URL', 'R2_PUBLIC_URL') || fallback).trim() || fallback);
    if (parsed.hostname.toLowerCase().endsWith('.r2.dev')) {
      parsed.protocol = 'https:';
      parsed.hostname = PUBLIC_R2_HOST;
      parsed.port = '';
    }
    return parsed.href.replace(/\/+$/, '');
  } catch {
    return fallback;
  }
};

export const invalidateTutorialVideoCache = () => { cache = { at: 0, videos: null }; };

const listVideos = async () => {
  if (cache.videos && Date.now() - cache.at < CACHE_MS) return cache.videos;
  const endpoint = readEnv('R2_ENDPOINT');
  const accessKeyId = readEnv('R2_ACCESS_KEY_ID');
  const secretAccessKey = readEnv('R2_SECRET_ACCESS_KEY');
  const bucket = readEnv('R2_BUCKET_NAME');
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) return {};

  const client = new S3Client({ region: 'auto', endpoint, credentials: { accessKeyId, secretAccessKey } });
  const base = publicBaseUrl();
  const videos = {};
  let token;
  do {
    const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: 'tutoriales/', ContinuationToken: token }));
    for (const object of page.Contents || []) {
      const match = String(object.Key || '').match(CODE_FROM_KEY);
      if (!match) continue;
      const code = match[1].toUpperCase();
      const updated = object.LastModified ? new Date(object.LastModified).getTime() : 0;
      // Si hay dos formatos del mismo video, gana el más reciente.
      if (videos[code] && videos[code].updated >= updated) continue;
      videos[code] = { url: `${base}/${object.Key}?v=${updated}`, updated };
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  cache = { at: Date.now(), videos };
  return videos;
};

export const GET = async ({ cookies, url }) => {
  try {
    await requireAuthenticatedUser(cookies);
    if (url.searchParams.get('fresh') === '1') invalidateTutorialVideoCache();
    const videos = await listVideos();
    return new Response(JSON.stringify({ videos }), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, max-age=60' },
    });
  } catch (error) {
    if (error?.name === 'ApiSecurityError') return securityErrorResponse(error);
    console.error('[tutorial-videos] list failed:', error);
    return new Response(JSON.stringify({ videos: {} }), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
};
