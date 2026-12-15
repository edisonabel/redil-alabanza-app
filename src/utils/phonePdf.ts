// PDF en el teléfono. Con la app instalada (pantalla de inicio) el teléfono no abre el diálogo de imprimir
// (`window.print()` no hace nada) ni deja abrir el PDF en otra pestaña: el botón parecía muerto. Aquí el PDF
// se genera igual que en la computadora y se entrega con el menú Compartir del teléfono (Guardar en Archivos,
// Imprimir, WhatsApp…); si el teléfono no lo tiene, se descarga.

export const isPhonePrintDevice = () => {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  return Boolean(nav.userAgentData?.mobile)
    || /Android|iPad|iPhone|iPod/i.test(nav.userAgent)
    || (/Macintosh/i.test(nav.userAgent) && nav.maxTouchPoints > 1);
};

export type PhonePdf = { file: File; url: string };

/** El PDF ya generado, listo para entregar (el `url` se libera con `releasePhonePdf`). */
export const preparePhonePdf = (blob: Blob, fileName: string): PhonePdf => {
  const name = /\.pdf$/i.test(fileName) ? fileName : `${fileName || 'hoja'}.pdf`;
  const file = new File([blob], name, { type: 'application/pdf' });
  return { file, url: URL.createObjectURL(file) };
};

export const releasePhonePdf = (pdf: PhonePdf | null | undefined) => {
  if (pdf) URL.revokeObjectURL(pdf.url);
};

const canShareFile = (file: File) => {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  try { return typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] }); } catch { return false; }
};

const download = (pdf: PhonePdf) => {
  const link = document.createElement('a');
  link.href = pdf.url; link.download = pdf.file.name; link.rel = 'noopener';
  document.body.appendChild(link); link.click(); link.remove();
};

/**
 * Entrega el PDF: menú Compartir del teléfono o, sin él, descarga. `'needs-tap'`: el teléfono pide que el
 * Compartir salga de un toque (pasó mucho rato generando): hay que mostrar un botón para tocar otra vez.
 */
export async function deliverPhonePdf(pdf: PhonePdf, { fromTap = true } = {}): Promise<'shared' | 'cancelled' | 'downloaded' | 'needs-tap'> {
  if (canShareFile(pdf.file)) {
    try {
      await navigator.share({ files: [pdf.file], title: pdf.file.name.replace(/\.pdf$/i, '') });
      return 'shared';
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'AbortError') return 'cancelled';
      if (name === 'NotAllowedError' && !fromTap) return 'needs-tap';
    }
  }
  download(pdf);
  return 'downloaded';
}

/** Pide el PDF al servidor con un límite de tiempo (en el teléfono no hay otra salida mientras espera). */
export async function fetchPdf(path: string, payload: unknown, timeoutMs = 45000): Promise<Blob> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(path, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ payload }), signal: controller.signal,
    });
    if (!response.ok) throw new Error(`No se pudo generar el PDF (${response.status}).`);
    const blob = await response.blob();
    return blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
  } catch (error) {
    if (controller.signal.aborted) throw new Error('El PDF tardó demasiado. Intenta otra vez.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
