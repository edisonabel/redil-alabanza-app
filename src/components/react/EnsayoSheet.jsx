import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// ---- Apple-style sheets: when a panel opens it takes the screen, so only
// what you are adjusting is shown (our colors, Apple Music's structure). ----
export function EnsayoSheet({ open, title, onClose, panelRef, children, trailing = null, desktopWidth = 'md:max-w-5xl' }) {
  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event) => { if (event.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKey); };
  }, [onClose, open]);
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    // Above the z-[100] shell Repertorio wraps the rehearsal in; sheets live on <body>.
    <div className="fixed inset-0 z-[200] flex flex-col justify-end md:items-center md:justify-center md:p-8">
      <button type="button" aria-label="Cerrar" onClick={onClose} className="absolute inset-0 cursor-default bg-black/45 backdrop-blur-[2px]" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`ensayo-sheet relative mx-auto flex max-h-[94dvh] min-h-[62dvh] w-full max-w-2xl flex-col rounded-t-[1.75rem] bg-zinc-100 text-zinc-950 shadow-[0_-18px_50px_rgba(0,0,0,0.28)] dark:bg-zinc-900 dark:text-zinc-50 md:max-h-[88vh] md:min-h-0 md:rounded-[2rem] md:shadow-[0_30px_80px_rgba(0,0,0,0.35)] ${desktopWidth}`}
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-zinc-300 dark:bg-zinc-700 md:hidden" />
        <div className="grid shrink-0 grid-cols-[2.75rem_1fr_2.75rem] items-center px-3 pb-2 pt-1.5 md:grid-cols-[3rem_1fr_6rem] md:px-6 md:pb-3 md:pt-5">
          <button type="button" onClick={onClose} aria-label="Cerrar" className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-200/90 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
            <X className="h-4.5 w-4.5" />
          </button>
          <h2 className="truncate text-center text-[15px] font-bold md:text-xl">{title}</h2>
          <div className="flex justify-end">{trailing}</div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8 md:px-8 md:pb-10">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
export function SheetSection({ title, note = '', children }) {
  return (
    <section className="mt-5 first:mt-2 md:mt-8 md:first:mt-3">
      {title && <p className="mb-1.5 px-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400 md:mb-2.5 md:text-[13px]">{title}</p>}
      <div className="rounded-2xl bg-white px-3 py-2.5 dark:bg-zinc-800/80 md:rounded-[1.35rem] md:px-6 md:py-5">{children}</div>
      {note && <p className="mt-1.5 px-1 text-xs text-zinc-500 dark:text-zinc-400 md:mt-2 md:text-sm">{note}</p>}
    </section>
  );
}
export function SheetSegmented({ options, value, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl bg-zinc-200/80 p-0.5 dark:bg-zinc-950/60 md:rounded-[0.9rem] md:p-1">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={`flex min-w-0 flex-1 items-center justify-center gap-1 rounded-[0.6rem] px-2 py-1.5 text-[13px] font-semibold transition-colors md:gap-1.5 md:rounded-[0.75rem] md:py-2.5 md:text-[15px] ${active ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-700 dark:text-white' : 'text-zinc-500 dark:text-zinc-400'}`}
          >
            {option.icon}
            <span className="truncate">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
