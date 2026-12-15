-- Dueño de las setlists personalizadas (playlists sin evento).
--
-- Antes: cualquiera con sesión podía cambiar o borrar la setlist personalizada de otro,
-- porque las guardas de 057 dejaban pasar todo lo que tuviera evento_id NULL.
-- Ahora: la setlist guarda quién la creó (created_by). Solo esa persona o un
-- administrador puede cambiarla, cambiar sus canciones o borrarla.
-- Todos los que tienen sesión la siguen pudiendo ver y ensayar con el enlace.
-- Las setlists viejas quedan con created_by NULL: solo un administrador puede editarlas.
-- Las playlists de evento conservan exactamente la misma regla de 051/057.
BEGIN;

ALTER TABLE public.playlists
  ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.playlists.created_by IS
  'Quién creó la setlist personalizada (evento_id NULL). NULL en las anteriores a 058 y en las de evento.';

-- Dueño o administrador. Con created_by NULL solo pasa el administrador.
CREATE OR REPLACE FUNCTION public.can_edit_custom_setlist(owner_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (owner_id IS NOT NULL AND owner_id = auth.uid()) OR public.is_current_user_admin();
$$;

REVOKE ALL ON FUNCTION public.can_edit_custom_setlist(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_edit_custom_setlist(uuid) TO authenticated;

DROP POLICY IF EXISTS playlists_scheduling_insert_guard ON public.playlists;
DROP POLICY IF EXISTS playlists_scheduling_update_guard ON public.playlists;
DROP POLICY IF EXISTS playlists_scheduling_delete_guard ON public.playlists;
DROP POLICY IF EXISTS playlist_canciones_scheduling_insert_guard ON public.playlist_canciones;
DROP POLICY IF EXISTS playlist_canciones_scheduling_update_guard ON public.playlist_canciones;
DROP POLICY IF EXISTS playlist_canciones_scheduling_delete_guard ON public.playlist_canciones;

-- Al crear una setlist personalizada, created_by tiene que ser quien la crea
-- (la columna lo pone sola con auth.uid(); nadie puede crearla a nombre de otro).
CREATE POLICY playlists_scheduling_insert_guard ON public.playlists AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (CASE WHEN evento_id IS NULL
    THEN created_by = auth.uid()
    ELSE public.can_program_event_songs(evento_id) END);

-- WITH CHECK también impide pasarle la setlist a otra persona o asignarle un evento sin permiso.
CREATE POLICY playlists_scheduling_update_guard ON public.playlists AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (CASE WHEN evento_id IS NULL
    THEN public.can_edit_custom_setlist(created_by)
    ELSE public.can_program_event_songs(evento_id) END)
  WITH CHECK (CASE WHEN evento_id IS NULL
    THEN public.can_edit_custom_setlist(created_by)
    ELSE public.can_program_event_songs(evento_id) END);

CREATE POLICY playlists_scheduling_delete_guard ON public.playlists AS RESTRICTIVE FOR DELETE TO authenticated
  USING (CASE WHEN evento_id IS NULL
    THEN public.can_edit_custom_setlist(created_by)
    ELSE public.can_program_event_songs(evento_id) END);

CREATE POLICY playlist_canciones_scheduling_insert_guard ON public.playlist_canciones AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.playlists p WHERE p.id = playlist_id
    AND CASE WHEN p.evento_id IS NULL
      THEN public.can_edit_custom_setlist(p.created_by)
      ELSE public.can_program_event_songs(p.evento_id) END));

CREATE POLICY playlist_canciones_scheduling_update_guard ON public.playlist_canciones AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.playlists p WHERE p.id = playlist_id
    AND CASE WHEN p.evento_id IS NULL
      THEN public.can_edit_custom_setlist(p.created_by)
      ELSE public.can_program_event_songs(p.evento_id) END))
  WITH CHECK (EXISTS (SELECT 1 FROM public.playlists p WHERE p.id = playlist_id
    AND CASE WHEN p.evento_id IS NULL
      THEN public.can_edit_custom_setlist(p.created_by)
      ELSE public.can_program_event_songs(p.evento_id) END));

CREATE POLICY playlist_canciones_scheduling_delete_guard ON public.playlist_canciones AS RESTRICTIVE FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.playlists p WHERE p.id = playlist_id
    AND CASE WHEN p.evento_id IS NULL
      THEN public.can_edit_custom_setlist(p.created_by)
      ELSE public.can_program_event_songs(p.evento_id) END));

COMMIT;
