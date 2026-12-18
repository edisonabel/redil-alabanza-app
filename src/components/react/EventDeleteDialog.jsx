import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../../lib/supabase';
import { getEventThemeAndPreacher } from '../../lib/event-display.js';
import { CalendarCopiesError, deleteEvent, describeEventDeletion } from '../../lib/event-deletion.js';
import { synchronizeAuthenticatedSession } from '../../utils/authenticatedFetch.js';

const dateFormatter = new Intl.DateTimeFormat('es-CO', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota',
});

/**
 * Única ventana para borrar un evento: la abren la tarjeta, la lista, «Ver más» y «Gestionar» con
 * window.requestEventDelete(evento). Dice qué se pierde y pide marcar una casilla antes de borrar.
 */
export default function EventDeleteDialog({ event, onClose, onDeleted }) {
    const [accepted, setAccepted] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [error, setError] = useState('');
    const [calendarCopies, setCalendarCopies] = useState(0);
    const cancelRef = useRef(null);

    useEffect(() => {
        cancelRef.current?.focus({ preventScroll: true });
    }, []);

    useEffect(() => {
        const onKeyDown = (keyEvent) => {
            if (keyEvent.key === 'Escape' && !isDeleting) onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isDeleting, onClose]);

    const { theme } = getEventThemeAndPreacher(event, '');
    const name = theme || event.titulo || 'Evento';
    const date = new Date(event.fecha_hora);
    const warnings = describeEventDeletion(event);

    const confirm = async () => {
        if (!accepted || isDeleting) return;
        setIsDeleting(true);
        setError('');
        try {
            await deleteEvent({
                eventId: event.id,
                database: supabase,
                refreshSession: () => synchronizeAuthenticatedSession({ refresh: true }),
                skipCalendar: calendarCopies > 0,
            });
            onDeleted(event.id);
        } catch (failure) {
            console.error('[evento] no se pudo eliminar', failure);
            if (failure instanceof CalendarCopiesError) setCalendarCopies(failure.copies);
            else setError(failure?.message || 'Revisa tu conexión e intenta otra vez.');
            setIsDeleting(false);
        }
    };

    return createPortal((
        <div
            className="fixed inset-0 z-[210] flex items-end justify-center bg-slate-950/60 backdrop-blur-sm sm:items-center sm:p-4"
            data-ui-modal="true"
            onClick={(clickEvent) => { if (clickEvent.target === clickEvent.currentTarget && !isDeleting) onClose(); }}
        >
            <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="event-delete-title"
                aria-describedby="event-delete-warnings"
                className="max-h-[92dvh] w-full overflow-y-auto rounded-t-[28px] bg-surface px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-6 text-content shadow-2xl sm:max-w-md sm:rounded-[28px] sm:p-7"
            >
                <h2 id="event-delete-title" className="text-xl font-extrabold tracking-tight">¿Eliminar este evento?</h2>
                <div className="mt-3 rounded-2xl bg-background px-4 py-3">
                    <p className="text-base font-bold">{name}</p>
                    {Number.isNaN(date.getTime()) ? null : <p className="mt-0.5 text-sm text-content-muted first-letter:uppercase">{dateFormatter.format(date)}</p>}
                </div>
                <ul id="event-delete-warnings" className="mt-4 grid list-disc gap-1.5 pl-5 text-sm leading-relaxed text-content">
                    {warnings.map((warning) => <li key={warning}>{warning}</li>)}
                </ul>
                <label className="mt-4 flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm font-semibold">
                    <input type="checkbox" checked={accepted} disabled={isDeleting} onChange={(changeEvent) => setAccepted(changeEvent.target.checked)} className="h-5 w-5 shrink-0 accent-red-600" />
                    Entiendo que se borra para todos y no se puede recuperar.
                </label>
                {calendarCopies > 0 && (
                    <p role="alert" className="mt-3 rounded-2xl bg-amber-500/10 px-4 py-3 text-sm font-medium text-amber-800 dark:text-amber-200">
                        {calendarCopies === 1 ? 'No se pudo quitar 1 copia' : `No se pudieron quitar ${calendarCopies} copias`} de Google Calendar. El evento sigue en Redil. Si lo eliminas de todos modos, lo que quedó habrá que quitarlo a mano en ese calendario.
                    </p>
                )}
                {error && <p role="alert" className="mt-3 rounded-2xl bg-red-500/10 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-200">No se eliminó. {error}</p>}
                <div className="mt-5 grid gap-2 sm:grid-cols-2">
                    <button
                        type="button"
                        onClick={confirm}
                        disabled={!accepted || isDeleting}
                        className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-red-600 px-4 text-[15px] font-bold text-white transition-colors hover:bg-red-700 disabled:opacity-40 sm:order-2"
                    >
                        {isDeleting && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden="true" />}
                        {isDeleting ? 'Eliminando…' : calendarCopies > 0 ? 'Eliminar de todos modos' : 'Eliminar evento'}
                    </button>
                    <button
                        ref={cancelRef}
                        type="button"
                        onClick={onClose}
                        disabled={isDeleting}
                        className="min-h-12 rounded-2xl bg-background px-4 text-[15px] font-bold text-content disabled:opacity-40 sm:order-1"
                    >
                        Cancelar
                    </button>
                </div>
            </div>
        </div>
    ), document.body);
}
