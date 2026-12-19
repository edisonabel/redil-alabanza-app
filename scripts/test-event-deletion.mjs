// Borrar un evento: avisa lo que se pierde, no finge que borró y no se queda trabado por Google Calendar.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CalendarCopiesError, deleteEvent, describeEventDeletion } from '../src/lib/event-deletion.js';

const reply = (status, body) => async () => ({ ok: status < 400, status, json: async () => body });
const fakeDatabase = (results) => {
  const calls = [];
  return {
    calls,
    from: (table) => ({ delete: () => ({ eq: (column, id) => ({ select: async () => { calls.push([table, column, id]); return results.shift(); } }) }) }),
  };
};
const ok = { data: [{ id: 'e1' }], error: null };
const nothing = { data: [], error: null };
const run = (options) => deleteEvent({ eventId: 'e1', request: reply(200, { failed: 0 }), ...options });

let database = fakeDatabase([ok]);
await run({ database });
assert.deepEqual(database.calls, [['eventos', 'id', 'e1']]);

// La base no borró nada (sesión vencida): renueva la sesión y reintenta una vez.
let refreshed = 0;
database = fakeDatabase([nothing, ok]);
await run({ database, refreshSession: async () => { refreshed += 1; } });
assert.equal(refreshed, 1);
assert.equal(database.calls.length, 2);
await assert.rejects(run({ database: fakeDatabase([nothing, nothing]) }), /permiso/, 'nunca dice que borró si no borró');
await assert.rejects(run({ database: fakeDatabase([{ data: null, error: new Error('falla de base') }]) }), /falla de base/);

// Falla una copia de Google Calendar: no borra sin preguntar, pero se puede seguir.
database = fakeDatabase([ok]);
await assert.rejects(run({ database, request: reply(200, { failed: 2 }) }), (error) => error instanceof CalendarCopiesError && error.copies === 2);
assert.equal(database.calls.length, 0);
await run({ database, skipCalendar: true, request: () => assert.fail('no vuelve a llamar a Google') });
assert.equal(database.calls.length, 1);
await assert.rejects(run({ database: fakeDatabase([ok]), request: reply(403, { error: 'sin permisos' }) }), /sin permisos/);
await run({ database: fakeDatabase([ok]), request: reply(503, {}) }); // Google Calendar sin configurar

// Las advertencias cuentan personas, no puestos, y aclaran que la serie se queda.
const person = (id) => ({ perfiles: { id } });
const series = describeEventDeletion({ serie_id: 's1', asignaciones: [person('a'), person('a'), person('b')] });
assert.match(series[0], /2 personas/);
assert.match(series.at(-1), /solo se borra este día/);
assert.match(describeEventDeletion({ asignaciones: [person('a')] })[0], /1 persona /);
assert.equal(describeEventDeletion({}).length, 2);

// Se borra solo desde «Gestionar» (también en el celular): ni «Ver más», ni las tarjetas, ni el menú «…» lo ofrecen.
const source = (file) => readFileSync(`src/components/react/${file}.jsx`, 'utf8');
assert.match(source('ModalEvento'), /window\.requestEventDelete\(/);
assert.doesNotMatch(source('ModalDetalle'), /requestEventDelete|Eliminar evento/);
assert.doesNotMatch(source('CalendarioGrid'), /Eliminar/);
console.log('PASS: borrar eventos con advertencias, sin falsos «listo» y sin trabarse por Google Calendar.');
