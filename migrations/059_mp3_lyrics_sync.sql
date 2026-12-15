-- Opt-in MP3 karaoke. Existing songs keep their section markers and NULL sync.
begin;
alter table public.canciones add column if not exists lyrics_sync jsonb;
comment on column public.canciones.lyrics_sync is 'Approved MP3 line/word timings v1. Independent of REAPER.';

-- Check the exact audio and sheet atomically. Invoker rights preserve canciones RLS.
create or replace function public.publish_mp3_lyrics(p_id uuid, p_sync jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_current_user_admin() then
    raise exception 'Solo administración puede publicar' using errcode = '42501';
  end if;
  if (p_sync @> '{"version":1,"source":"stable-ts","review":"approved"}'
      and jsonb_typeof(p_sync->'lines') = 'array'
      and jsonb_array_length(p_sync->'lines') > 0) is not true then
    raise exception 'Sincronización inválida';
  end if;
  update public.canciones set lyrics_sync = p_sync
  where id = p_id and mp3 = p_sync->>'mp3Url'
    and encode(sha256(convert_to(chordpro, 'UTF8')), 'hex') = p_sync->>'chordproHash';
  if not found then raise exception 'La canción cambió. Vuelve a cargarla y revísala.'; end if;
end;
$$;
revoke all on function public.publish_mp3_lyrics(uuid,jsonb) from public, anon;
grant execute on function public.publish_mp3_lyrics(uuid,jsonb) to authenticated;
commit;
