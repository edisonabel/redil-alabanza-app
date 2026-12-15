const EXACT_MEDIA_HOSTS = new Set([
  'drive.google.com',
  'docs.google.com',
  'drive.usercontent.google.com',
  'stems.alabanzaredilestadio.com',
]);

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 5;
// How long a source may take to start answering (redirects included). Once the
// headers arrive the audio keeps streaming with no time limit.
export const MEDIA_HEADERS_TIMEOUT_MS = 20_000;

export const isAllowedMediaUrl = (value: string | URL) => {
  let parsed: URL;
  try {
    parsed = value instanceof URL ? value : new URL(value);
  } catch {
    return false;
  }

  const hostname = parsed.hostname.toLowerCase();
  // Only the team's own R2 domain and Google Drive. The old *.r2.dev wildcard let
  // the proxy fetch any public R2 bucket; no song, warm-up or setlist uses one.
  return parsed.protocol === 'https:' && EXACT_MEDIA_HOSTS.has(hostname);
};

export const fetchAllowedMediaUrl = async (
  value: string | URL,
  init: RequestInit = {},
  headersTimeoutMs = MEDIA_HEADERS_TIMEOUT_MS,
) => {
  let currentUrl = value instanceof URL ? new URL(value.href) : new URL(value);
  const controller = new AbortController();
  const callerSignal = init.signal;
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort(callerSignal.reason);
    else callerSignal.addEventListener('abort', () => controller.abort(callerSignal.reason), { once: true });
  }
  const timer = setTimeout(
    () => controller.abort(new Error('Media source did not answer in time')),
    headersTimeoutMs,
  );

  try {
    for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
      if (!isAllowedMediaUrl(currentUrl)) {
        throw new Error('Media redirect host not allowed');
      }

      const response = await fetch(currentUrl, {
        ...init,
        signal: controller.signal,
        redirect: 'manual',
      });

      if (!REDIRECT_STATUSES.has(response.status)) {
        return response;
      }

      const location = response.headers.get('location');
      if (!location || redirectCount === MAX_REDIRECTS) {
        throw new Error('Media redirect limit exceeded');
      }

      await response.body?.cancel().catch(() => undefined);
      currentUrl = new URL(location, currentUrl);
    }

    throw new Error('Media redirect limit exceeded');
  } finally {
    clearTimeout(timer);
  }
};
