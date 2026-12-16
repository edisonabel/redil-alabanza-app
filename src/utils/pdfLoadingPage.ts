// Computadora: la pestaña que se abre al generar un PDF dice qué está pasando, muestra una barra con
// porcentaje y explica cómo imprimir o guardar el PDF cuando aparezca en esa misma pestaña.

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] as string
));

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');

/**
 * El PDF se arma en el servidor en un solo paso, así que el avance es estimado: sube rápido al
 * principio, se frena cerca del final y nunca pasa de 95 % hasta que el PDF está listo.
 */
export const estimatePdfProgress = (elapsedMs: number, expectedMs: number) => {
  const safeExpected = Math.max(1500, expectedMs);
  const value = 95 * (1 - Math.exp((-2.2 * Math.max(0, elapsedMs)) / safeExpected));
  return Math.max(1, Math.min(95, Math.round(value)));
};

/** Segundos aproximados que tarda el servidor según cuántas canciones lleva el PDF. */
export const estimatePdfSeconds = (songCount = 1) => 4 + Math.max(1, songCount) * 1.6;

export const buildPdfLoadingPageBody = (subject = '') => {
  const printKeys = isMac() ? '⌘ P' : 'Ctrl + P';
  const safeSubject = escapeHtml(subject.trim());
  return `
    <style>
      body { margin: 0; }
      @media (prefers-color-scheme: dark) {
        #redil-pdf-page { background: #000 !important; color: #f5f5f7 !important; }
        #redil-pdf-card { background: #1c1c1e !important; box-shadow: none !important; }
        #redil-pdf-track { background: rgba(255,255,255,0.12) !important; }
        .redil-pdf-muted { color: #98989f !important; }
      }
    </style>
    <div id="redil-pdf-page" style="min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,'SF Pro Text',Segoe UI,Arial,sans-serif;background:#f2f4f8;color:#0f172a;padding:24px;box-sizing:border-box;">
      <div id="redil-pdf-card" style="width:100%;max-width:24rem;background:#fff;border-radius:24px;padding:30px 26px 26px;box-shadow:0 20px 50px rgba(15,23,42,0.10);text-align:center;">
        <h1 style="margin:0;font-size:22px;font-weight:800;letter-spacing:-0.02em;">Generando tu PDF</h1>
        ${safeSubject ? `<p class="redil-pdf-muted" style="margin:6px 0 0;font-size:14px;font-weight:600;color:#64748b;">${safeSubject}</p>` : ''}
        <div style="margin:22px 0 0;display:flex;align-items:center;gap:12px;">
          <div id="redil-pdf-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="1" style="flex:1;height:8px;border-radius:999px;background:#e6e9ef;overflow:hidden;">
            <div id="redil-pdf-bar" style="height:100%;width:1%;border-radius:999px;background:#3a88fe;transition:width 0.35s ease-out;"></div>
          </div>
          <span id="redil-pdf-pct" style="min-width:3ch;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;text-align:right;">1%</span>
        </div>
        <p class="redil-pdf-muted" style="margin:16px 0 0;font-size:14px;line-height:1.55;color:#64748b;">Aparece aquí en unos segundos. Para imprimir: <b style="white-space:nowrap;">${printKeys}</b>.</p>
      </div>
    </div>
  `;
};

/** Pinta la espera en la pestaña recién abierta (todavía en blanco) y mueve la barra hasta que llega el PDF. */
export const showPdfLoadingPage = (target: Window | null | undefined, subject = '', expectedSeconds = estimatePdfSeconds(1)) => {
  if (!target || target.closed) return;
  try {
    target.document.title = 'Generando PDF…';
    target.document.body.innerHTML = buildPdfLoadingPageBody(subject);
  } catch {
    // Otra pestaña ya cargada (otro origen): no se puede escribir en ella.
    return;
  }

  const startedAt = Date.now();
  const expectedMs = expectedSeconds * 1000;
  const timer = window.setInterval(() => {
    try {
      if (target.closed) throw new Error('closed');
      const bar = target.document.getElementById('redil-pdf-bar');
      const pct = target.document.getElementById('redil-pdf-pct');
      const track = target.document.getElementById('redil-pdf-track');
      // Cuando el PDF reemplaza la página, la barra ya no existe y el reloj se detiene.
      if (!bar || !pct) throw new Error('gone');
      const value = estimatePdfProgress(Date.now() - startedAt, expectedMs);
      bar.style.width = `${value}%`;
      pct.textContent = `${value}%`;
      track?.setAttribute('aria-valuenow', String(value));
    } catch {
      window.clearInterval(timer);
    }
  }, 200);
};
