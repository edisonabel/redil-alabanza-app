import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, LoaderCircle, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { EnsayoSheet, SheetSection, SheetSegmented } from './EnsayoSheet.jsx';
import { toRgba } from '../../utils/sectionVisuals';
import { PASSING_OPTIONS, describeSteps } from '../../utils/rehearsalSongMap.js';

// Editar el mapa de una canción en la setlist: quitar, agregar y subir el tono de una sección.

const ROUND = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors';

export function SongMapToolbar({ top, dirty, canReset, saving, error, onCancel, onReset, onDone }) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return undefined;
    const timer = window.setTimeout(() => setConfirming(false), 3500);
    return () => window.clearTimeout(timer);
  }, [confirming]);
  return (
    <div className="fixed left-1/2 z-[70] w-[min(26rem,calc(100vw-1rem))] -translate-x-1/2" style={{ top: top + 8 }}>
      <div role="toolbar" aria-label="Editar el mapa" className="flex items-center gap-1 rounded-full border border-zinc-200 bg-white/95 p-1.5 shadow-[0_12px_32px_rgba(15,23,42,0.18)] backdrop-blur-xl dark:border-white/10 dark:bg-zinc-900/95">
        <button
          type="button"
          onClick={() => { if (dirty && !confirming) setConfirming(true); else onCancel(); }}
          disabled={saving}
          aria-label={confirming ? 'Toca otra vez para descartar los cambios' : 'Salir sin guardar'}
          className={confirming
            ? 'flex h-10 shrink-0 items-center gap-1 rounded-full bg-red-600 px-3 text-[13px] font-semibold text-white'
            : `${ROUND} text-zinc-600 hover:bg-zinc-900/[0.05] dark:text-zinc-300 dark:hover:bg-white/[0.06]`}
        >
          <X className="h-5 w-5" />
          {confirming && <span>¿Descartar?</span>}
        </button>
        <span className="min-w-0 flex-1 truncate px-1 text-center text-[15px] font-semibold text-zinc-900 dark:text-zinc-50">{confirming ? '' : 'Editar mapa'}</span>
        <button
          type="button"
          onClick={onReset}
          disabled={!canReset || saving}
          aria-label="Volver a la canción original"
          title="Volver a la canción original"
          className={`${ROUND} text-zinc-600 hover:bg-zinc-900/[0.05] disabled:opacity-30 dark:text-zinc-300 dark:hover:bg-white/[0.06]`}
        >
          <RotateCcw className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={onDone}
          disabled={saving}
          className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-action px-4 text-[15px] font-semibold text-white disabled:opacity-60"
        >
          {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {saving ? 'Guardando' : 'Listo'}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 rounded-2xl bg-red-600 px-4 py-2.5 text-center text-[13px] font-semibold leading-snug text-white shadow-lg">{error}</p>
      )}
    </div>
  );
}

/** Los tres botones de cada sección: su tono, quitarla y agregar otra después. */
export function SongMapSectionControls({ name, keyLabel, changed, canRemove, canAdd, onKey, onRemove, onAdd }) {
  const press = (action) => (event) => { event.preventDefault(); event.stopPropagation(); action(); };
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {keyLabel && (
        <button
          type="button"
          onClick={press(onKey)}
          aria-label={`Tono de ${name}: ${keyLabel}. Cambiar`}
          className={`flex h-10 min-w-11 flex-col items-center justify-center rounded-full px-2.5 transition-colors ${changed
            ? 'bg-action text-white'
            : 'bg-zinc-900/[0.06] text-zinc-900 hover:bg-zinc-900/[0.1] dark:bg-white/[0.1] dark:text-zinc-50 dark:hover:bg-white/[0.16]'}`}
        >
          <span className="text-sm font-bold leading-none">{keyLabel}</span>
          <span className={`mt-0.5 text-[10px] font-medium leading-none ${changed ? 'text-white/85' : 'text-zinc-500 dark:text-zinc-400'}`}>Tono</span>
        </button>
      )}
      <button type="button" onClick={press(onRemove)} disabled={!canRemove} aria-label={`Quitar ${name}`} title="Quitar" className={`${ROUND} bg-red-600 text-white hover:bg-red-700 disabled:opacity-30`}>
        <Minus className="h-5 w-5" strokeWidth={2.6} />
      </button>
      <button type="button" onClick={press(onAdd)} disabled={!canAdd} aria-label={`Agregar una sección después de ${name}`} title="Agregar después" className={`${ROUND} border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100 disabled:opacity-30 dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-50 dark:hover:bg-zinc-700`}>
        <Plus className="h-5 w-5" strokeWidth={2.6} />
      </button>
    </span>
  );
}

export function SongMapAddSheet({ open, place, sections, onPick, onClose }) {
  return (
    <EnsayoSheet open={open} title="Agregar sección" onClose={onClose} desktopWidth="md:max-w-lg">
      <SheetSection note={place}>
        <ul className="-mx-1 divide-y divide-zinc-200/80 dark:divide-white/10">
          {sections.map((section) => (
            <li key={section.index}>
              <button type="button" onClick={() => onPick(section.index)} className="flex min-h-12 w-full items-center gap-3 px-1 py-2 text-left">
                <span className="flex h-8 min-w-8 items-center justify-center rounded-full px-1.5 text-[12px] font-semibold" style={{ backgroundColor: toRgba(section.rgb, 0.14), color: toRgba(section.rgb, 1) }}>{section.shortLabel}</span>
                <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{section.name}</span>
                <Plus className="h-5 w-5 shrink-0 text-zinc-400" />
              </button>
            </li>
          ))}
        </ul>
      </SheetSection>
    </EnsayoSheet>
  );
}

function PassingChoices({ value, chordsOf, onChange, label, hints = true }) {
  return (
    <div role="radiogroup" aria-label={label} className="-mx-1 divide-y divide-zinc-200/80 dark:divide-white/10">
      {PASSING_OPTIONS.map((option) => {
        const active = option.id === value;
        const chords = chordsOf(option.id);
        return (
          <button key={option.id} type="button" role="radio" aria-checked={active} onClick={() => onChange(option.id)} className="flex min-h-12 w-full items-center gap-3 px-1 py-2.5 text-left">
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold">{option.label}</span>
              {hints && <span className="block text-[13px] font-normal leading-snug text-zinc-500 dark:text-zinc-400">{option.hint}</span>}
            </span>
            {chords.length > 0 && (
              <span className={`shrink-0 text-[15px] font-bold ${active ? 'text-action' : 'text-zinc-700 dark:text-zinc-200'}`}>{chords.join(' – ')}</span>
            )}
            <Check className={`h-5 w-5 shrink-0 text-action ${active ? '' : 'invisible'}`} strokeWidth={2.6} />
          </button>
        );
      })}
    </div>
  );
}

/** Tono de una sección. `keyAt(semitonos)` da el nombre del tono y `chordsAt(semitonos, paso)` sus acordes de paso. */
export function SongMapKeySheet({ open, entry, previous, next, steps, keyAt, chordsAt, toEnd, hasAudio, onKey, onScope, onPassing, onNextPassing, onClose }) {
  if (!open || !entry) return null;
  const change = previous ? entry.semitones - previous.semitones : entry.semitones;
  const returns = next && next.semitones !== entry.semitones;
  return (
    <EnsayoSheet open title={`Tono de «${entry.name}»`} onClose={onClose} desktopWidth="md:max-w-xl">
      <SheetSection
        title="Tono"
        note={hasAudio && entry.semitones !== 0 ? `Cambian los acordes de la hoja. La pista sigue sonando en ${keyAt(0)}.` : ''}
      >
        <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Tono de la sección">
          {steps.map((option) => {
            const active = option === entry.semitones;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onKey(option)}
                className={`flex min-h-[3.15rem] flex-col items-center justify-center rounded-[0.85rem] text-base font-bold leading-none transition-colors ${active
                  ? 'bg-action text-white'
                  : 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200/80 dark:bg-white/[0.07] dark:text-zinc-50 dark:hover:bg-white/[0.12]'}`}
              >
                <span>{keyAt(option)}</span>
                {option === 0 && <span className={`mt-1 text-[11px] font-medium ${active ? 'text-white/85' : 'text-zinc-500 dark:text-zinc-400'}`}>Canción</span>}
              </button>
            );
          })}
        </div>
        {next && (
          <div className="mt-3">
            <SheetSegmented
              label="Hasta dónde"
              value={toEnd ? 'end' : 'one'}
              onChange={(value) => onScope(value === 'end')}
              options={[{ value: 'end', label: 'De aquí en adelante' }, { value: 'one', label: 'Solo esta sección' }]}
            />
          </div>
        )}
      </SheetSection>
      {previous && change !== 0 && (
        <SheetSection title="Acorde de paso" note={`Se toca al final de «${previous.name}», justo antes del cambio.`}>
          <p className="flex items-center gap-2 pb-1 text-[15px] font-bold">
            {keyAt(previous.semitones)} <ArrowRight className="h-4 w-4 text-zinc-400" aria-label="a" /> {keyAt(entry.semitones)}
            <span className="font-medium text-zinc-500 dark:text-zinc-400">{describeSteps(change)}</span>
          </p>
          <PassingChoices label="Acorde de paso" value={entry.passing} chordsOf={(passing) => chordsAt(entry.semitones, passing)} onChange={onPassing} />
        </SheetSection>
      )}
      {returns && (
        <SheetSection title={`Al seguir con «${next.name}»`} note={`Se toca al final de «${entry.name}».`}>
          <p className="flex items-center gap-2 pb-1 text-[15px] font-bold">
            {keyAt(entry.semitones)} <ArrowRight className="h-4 w-4 text-zinc-400" aria-label="a" /> {keyAt(next.semitones)}
            <span className="font-medium text-zinc-500 dark:text-zinc-400">{describeSteps(next.semitones - entry.semitones)}</span>
          </p>
          <PassingChoices label="Acorde de paso de regreso" hints={false} value={next.passing} chordsOf={(passing) => chordsAt(next.semitones, passing)} onChange={onNextPassing} />
        </SheetSection>
      )}
    </EnsayoSheet>
  );
}
