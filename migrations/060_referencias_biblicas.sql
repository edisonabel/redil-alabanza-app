begin;
set local lock_timeout = '3s';
alter table public.canciones add column if not exists referencias_biblicas text[];
comment on column public.canciones.referencias_biblicas is 'Pasajes relacionados con la letra. Una referencia por elemento. No implica atribución del autor.';
notify pgrst, 'reload schema';
commit;
