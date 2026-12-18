/** Quedaron copias en Google Calendar (p. ej. una conexión vencida): quien borra decide si sigue. */
export class CalendarCopiesError extends Error {
  constructor(copies) {
    super('No se pudieron quitar todas las copias de Google Calendar.');
    this.name = 'CalendarCopiesError';
    this.copies = copies;
  }
}

/** Lo que se pierde al borrar, en frases cortas para la advertencia. */
export function describeEventDeletion(event) {
  const people = new Set((event?.asignaciones || []).map((item) => item?.perfiles?.id || item?.perfil_id).filter(Boolean)).size;
  return [
    people === 0 ? 'Todavía no hay nadie asignado.'
      : people === 1 ? 'Se quita a 1 persona que ya está asignada.'
        : `Se quita a ${people} personas que ya están asignadas.`,
    'Se borran también su equipo, su repertorio y sus ajustes de ensayo.',
    ...(event?.serie_id ? ['Es parte de una serie: solo se borra este día, los demás se quedan.'] : []),
  ];
}

/**
 * Quita las copias de Google Calendar y borra el evento. Sin permiso o con la sesión vencida, la base
 * no da error: simplemente no borra nada. Por eso se comprueba que el evento de verdad haya salido.
 */
export async function deleteEvent({ eventId, database, refreshSession, skipCalendar = false, request = fetch }) {
  if (!skipCalendar) {
    const response = await request('/api/calendar/google/sync', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ evento_id: eventId, remove_event: true }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok && response.status !== 503) throw new Error(payload?.error || 'No se pudo revisar Google Calendar.');
    const failed = Number(payload?.failed || 0);
    if (response.ok && failed > 0) throw new CalendarCopiesError(failed);
  }

  const remove = async () => {
    const { data, error } = await database.from('eventos').delete().eq('id', eventId).select('id');
    if (error) throw error;
    return (data || []).length > 0;
  };
  if (await remove()) return;
  await refreshSession?.();
  if (await remove()) return;
  throw new Error('Tu sesión venció o no tienes permiso. Cierra la app, entra otra vez e inténtalo de nuevo.');
}
