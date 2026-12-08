// Ventana que acompaña la creación de un PDF en el teléfono: primero dice qué está pasando y después
// explica cómo imprimirlo o guardarlo. En la computadora el PDF se abre en otra pestaña (pdfLoadingPage).
import { useEffect, useRef } from 'react';

export type PdfProgressStatus = 'generating' | 'ready' | 'downloaded' | 'error';

type Props = {
  status: PdfProgressStatus | null;
  /** Qué se está generando, p. ej. «Nombre sobre todo» o «Setlist · 6 canciones». */
  subject?: string;
  errorMessage?: string;
  onShare?: () => void;
  onRetry?: () => void;
  onClose: () => void;
};

const Spinner = () => (
  <span aria-hidden="true" className="relative flex h-14 w-14 items-center justify-center">
    <span className="absolute inset-0 rounded-full border-4 border-sky-500/20" />
    <span className="absolute inset-0 animate-spin rounded-full border-4 border-transparent border-t-sky-500" />
    <svg viewBox="0 0 24 24" className="h-6 w-6 text-sky-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
    </svg>
  </span>
);

const Badge = ({ tone }: { tone: 'ok' | 'error' }) => (
  <span
    aria-hidden="true"
    className={[
      'flex h-14 w-14 items-center justify-center rounded-full',
      tone === 'ok' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-red-500/15 text-red-600 dark:text-red-400',
    ].join(' ')}
  >
    <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      {tone === 'ok' ? <path d="M20 6 9 17l-5-5" /> : <><path d="M12 8v5" /><path d="M12 16.5h.01" /><circle cx="12" cy="12" r="9" /></>}
    </svg>
  </span>
);

const Option = ({ title, text }: { title: string; text: string }) => (
  <li className="rounded-2xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 dark:border-white/10 dark:bg-white/5">
    <p className="text-sm font-black text-zinc-900 dark:text-zinc-50">{title}</p>
    <p className="mt-0.5 text-xs leading-5 text-zinc-600 dark:text-zinc-400">{text}</p>
  </li>
);

export default function PdfProgressDialog({ status, subject, errorMessage, onShare, onRetry, onClose }: Props) {
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (status && status !== 'generating') primaryRef.current?.focus();
  }, [status]);

  if (!status) return null;
  const busy = status === 'generating';

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end justify-center bg-zinc-950/60 px-0 pt-10 backdrop-blur-sm sm:items-center sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-progress-title"
      aria-busy={busy}
      onClick={busy ? undefined : onClose}
    >
      <div
        className="w-full max-w-md rounded-t-[2rem] border border-zinc-200 bg-white px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-6 text-zinc-900 shadow-[0_32px_100px_rgba(15,23,42,0.35)] dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-50 sm:rounded-[2rem] sm:pb-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex flex-col items-center text-center" aria-live="polite">
          {busy ? <Spinner /> : <Badge tone={status === 'error' ? 'error' : 'ok'} />}
          <p className="mt-4 text-[10px] font-black uppercase tracking-[0.22em] text-zinc-500 dark:text-zinc-400">PDF</p>
          <h2 id="pdf-progress-title" className="mt-1 text-xl font-black tracking-tight">
            {busy && 'Generando tu PDF'}
            {status === 'ready' && 'Tu PDF está listo'}
            {status === 'downloaded' && 'PDF descargado'}
            {status === 'error' && 'No se pudo generar el PDF'}
          </h2>
          {subject ? <p className="mt-1 max-w-full truncate text-sm font-semibold text-zinc-500 dark:text-zinc-400">{subject}</p> : null}
          <p className="mt-3 text-sm leading-6 text-zinc-600 dark:text-zinc-300">
            {busy && 'Estamos armando la hoja con el tono y el orden que elegiste. Tarda unos segundos; no cierres esta pantalla.'}
            {status === 'ready' && 'Toca el botón y elige qué hacer con él en el menú que se abre:'}
            {status === 'downloaded' && 'Quedó en Descargas (o en la app Archivos). Ábrelo desde ahí y toca Compartir para imprimirlo o enviarlo.'}
            {status === 'error' && (errorMessage || 'Revisa tu conexión e intenta otra vez.')}
          </p>
        </div>

        {status === 'ready' ? (
          <ul className="mt-4 grid gap-2 text-left">
            <Option title="Imprimir" text="Elige la impresora que tengas conectada." />
            <Option title="Guardar en Archivos" text="Queda guardado en el teléfono para abrirlo cuando quieras." />
            <Option title="WhatsApp o correo" text="Para mandárselo a alguien del equipo." />
          </ul>
        ) : null}

        {!busy ? (
          <div className="mt-5 grid gap-2">
            {status === 'ready' && onShare ? (
              <button
                ref={primaryRef}
                type="button"
                onClick={onShare}
                className="inline-flex h-12 w-full items-center justify-center rounded-2xl bg-sky-500 px-4 text-sm font-black text-white shadow-[0_18px_32px_rgba(14,165,233,0.24)] transition hover:bg-sky-600"
              >
                Imprimir o guardar PDF
              </button>
            ) : null}
            {status === 'error' && onRetry ? (
              <button
                ref={primaryRef}
                type="button"
                onClick={onRetry}
                className="inline-flex h-12 w-full items-center justify-center rounded-2xl bg-sky-500 px-4 text-sm font-black text-white transition hover:bg-sky-600"
              >
                Intentar otra vez
              </button>
            ) : null}
            <button
              ref={status === 'downloaded' ? primaryRef : undefined}
              type="button"
              onClick={onClose}
              className="inline-flex h-11 w-full items-center justify-center rounded-2xl border border-zinc-200 bg-white px-4 text-sm font-black text-zinc-700 transition hover:bg-zinc-100 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              {status === 'downloaded' ? 'Entendido' : 'Cerrar'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
