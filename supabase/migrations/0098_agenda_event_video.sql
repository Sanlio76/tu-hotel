-- 0098 · Paquete 14: video público del detalle (validado por trigger)

create or replace function public.set_agenda_event_video(
  p_event_id uuid,
  p_video_url text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
begin
  v_event := public.agenda_assert_event_writable(p_event_id);
  if not public.is_platform_admin() then
    perform public.agenda_require_editable(v_event.status);
  end if;

  update public.agenda_events
  set video_url = nullif(trim(coalesce(p_video_url, '')), '')
  where id = p_event_id;

  perform public.log_audit(
    null, 'update', 'agenda_event_video', p_event_id::text,
    jsonb_build_object('has_video', nullif(trim(coalesce(p_video_url, '')), '') is not null)
  );
end;
$$;

comment on function public.set_agenda_event_video(uuid, text) is
  'Fija el video público del detalle (YouTube, Vimeo o bucket propio; valida el trigger). Audita.';

revoke all on function public.set_agenda_event_video(uuid, text) from public, anon;
grant execute on function public.set_agenda_event_video(uuid, text) to authenticated;
