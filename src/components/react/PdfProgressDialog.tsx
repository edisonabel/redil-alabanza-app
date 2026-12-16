// Ventana que acompaña la creación de un PDF en el teléfono: primero dice qué está pasando y después
// explica cómo imprimirlo o guardarlo. En la computadora el PDF se abre en otra pestaña (pdfLoadingPage).
import { useEffect, useRef, useState } from 'react';
import { estimatePdfProgress, estimatePdfSeconds } from '../../utils/pdfLoadingPage';

export type PdfProgressStatus = 'generating' | 'ready' | 'downloaded' | 'error';

type Props = {
  status: PdfProgressStatus | null;
  /** Qué se está generando, p. ej. «Nombre sobre todo» o «Setlist · 6 canciones». */
  subject?: string;
  errorMessage?: string;
  /** Segundos aproximados que tarda el PDF; mueve la barra de avance. */
  expectedSeconds?: number;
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

export default function PdfProgressDialog({ status, subject, errorMessage, expectedSeconds = estimatePdfSeconds(1), onShare, onRetry, onClose }: Props) {
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  const [progress, setProgress] = useState(1);
  useEffect(() => {
    if (status !== 'generating') return undefined;
    const startedAt = Date.now();
    setProgress(1);
    const timer = window.setInterval(() => {
      setProgress(estimatePdfProgress(Date.now() - startedAt, expectedSeconds * 1000));
    }, 200);
    return () => window.clearInterval(timer);
  }, [status, expectedSeconds]);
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
          <h2 id="pdf-progress-title" className="mt-4 text-xl font-black tracking-tight">
            {busy && 'Generando tu PDF'}
            {status === 'ready' && 'Tu PDF está listo'}
            {status === 'downloaded' && 'PDF descargado'}
            {status === 'error' && 'No se pudo generar el PDF'}
          </h2>
          {subject ? <p className="mt-1 max-w-full truncate text-sm font-semibold text-zinc-500 dark:text-zinc-400">{subject}</p> : null}
          <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-300">
            {status === 'ready' && 'Imprímelo, guárdalo o envíalo.'}
            {status === 'downloaded' && 'Está en Descargas.'}
            {status === 'error' && (errorMessage || 'Intenta otra vez.')}
          </p>
          {busy ? (
            <div className="mt-4 flex w-full items-center gap-3">
              <div
                role="progressbar"
                aria-label="Avance del PDF"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
                className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10"
              >
                <div className="h-full rounded-full bg-action transition-[width] duration-300 ease-out" style={{ width: `${progress}%` }} />
              </div>
              <span className="min-w-[3ch] text-right text-[15px] font-bold tabular-nums">{progress}%</span>
            </div>
          ) : null}
        </div>


        {!busy ? (
          <div className="mt-5 grid gap-2">
            {status === 'ready' && onShare ? (
              <button
                ref={primaryRef}
                type="button"
                onClick={onShare}
                className="inline-flex h-12 w-full items-center justify-center rounded-2xl bg-sky-500 px-4 text-sm font-black text-white shadow-[0_18px_32px_rgba(14,165,233,0.24)] transition hover:bg-sky-600"
              >
                Abrir PDF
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
