// Computadora: la pestaña que se abre al generar un PDF dice qué está pasando y cómo imprimir o guardar
// el PDF cuando aparezca en esa misma pestaña.

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] as string
));

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');

export const buildPdfLoadingPageBody = (subject = '') => {
  const printKeys = isMac() ? '⌘ P' : 'Ctrl + P';
  const safeSubject = escapeHtml(subject.trim());
  return `
    <style>
      @keyframes redil-pdf-spin { to { transform: rotate(360deg); } }
      body { margin: 0; }
    </style>
    <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,Segoe UI,Arial,sans-serif;background:#f8fafc;color:#0f172a;padding:24px;box-sizing:border-box;">
      <div style="width:100%;max-width:24rem;background:#fff;border:1px solid #e2e8f0;border-radius:28px;padding:32px 28px;box-shadow:0 24px 60px rgba(15,23,42,0.12);text-align:center;">
        <div style="width:56px;height:56px;margin:0 auto;border-radius:999px;border:4px solid rgba(14,165,233,0.2);border-top-color:#0ea5e9;animation:redil-pdf-spin 0.9s linear infinite;"></div>
        <h1 style="margin:20px 0 0;font-size:24px;font-weight:900;letter-spacing:-0.01em;">Generando tu PDF</h1>
        ${safeSubject ? `<p style="margin:6px 0 0;font-size:14px;font-weight:600;color:#64748b;">${safeSubject}</p>` : ''}
        <p style="margin:12px 0 0;font-size:14px;line-height:1.6;color:#475569;">Aparece aquí en unos segundos. Para imprimir: <b>${printKeys}</b>.</p>
      </div>
    </div>
  `;
};

/** Pinta la espera en la pestaña recién abierta (todavía en blanco). */
export const showPdfLoadingPage = (target: Window | null | undefined, subject = '') => {
  if (!target || target.closed) return;
  try {
    target.document.title = 'Generando PDF…';
    target.document.body.innerHTML = buildPdfLoadingPageBody(subject);
  } catch {
    // Otra pestaña ya cargada (otro origen): no se puede escribir en ella.
  }
};
