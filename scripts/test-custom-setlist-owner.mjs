import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const migration = await read('../migrations/058_custom_setlist_owner.sql');
const ensayoPage = await read('../src/pages/ensayo/[id].astro');

// La columna se llena sola con quien crea la setlist.
assert.match(migration, /ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth\.uid\(\)/);

// Dueño o administrador; con created_by NULL (setlists viejas) solo el administrador.
assert.match(
  migration,
  /\(owner_id IS NOT NULL AND owner_id = auth\.uid\(\)\) OR public\.is_current_user_admin\(\)/,
);

// Nadie crea una setlist personalizada a nombre de otro.
assert.match(
  migration,
  /playlists_scheduling_insert_guard[\s\S]+?WHEN evento_id IS NULL\s+THEN created_by = auth\.uid\(\)\s+ELSE public\.can_program_event_songs\(evento_id\)/,
);

// Cambiar, borrar y tocar canciones de una setlist personalizada pasa por el dueño.
for (const guard of [
  'playlists_scheduling_update_guard',
  'playlists_scheduling_delete_guard',
  'playlist_canciones_scheduling_insert_guard',
  'playlist_canciones_scheduling_update_guard',
  'playlist_canciones_scheduling_delete_guard',
]) {
  const block = migration.split(`CREATE POLICY ${guard}`)[1]?.split(';')[0] || '';
  assert.ok(block, `${guard} debe existir`);
  assert.match(block, /AS RESTRICTIVE/, `${guard} debe ser restrictiva`);
  assert.match(block, /can_edit_custom_setlist\((p\.)?created_by\)/, `${guard} debe exigir dueño o administrador`);
  assert.match(block, /can_program_event_songs\((p\.)?evento_id\)/, `${guard} debe mantener la regla de los eventos`);
  assert.doesNotMatch(block, /evento_id IS NULL OR/, `${guard} no puede dejar pasar cualquier setlist sin evento`);
}

// La página de ensayo solo muestra edición al dueño o a un administrador.
assert.doesNotMatch(
  ensayoPage,
  /playlistDbId = String\(customPlaylist\.id\);\s*canEditSetlist = true;/,
  'Abrir el enlace de una setlist ajena no puede dar permiso de edición.',
);
assert.match(ensayoPage, /customPlaylistOwner === user\.id/);
assert.match(ensayoPage, /canEditSetlist = Boolean\(Astro\.locals\.perfil\?\.is_admin\)/);

console.log('custom setlist owner checks passed');
