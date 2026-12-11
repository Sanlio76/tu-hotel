-- 0088 · Diseño de pantalla (kiosco) por evento: layout, fondo, logo, video,
-- color de acento y posición de la descripción. Editable por el editor del
-- organizador o el admin global. Cambiar el video de un privado publicado lo
-- vuelve a revisión; el resto son cambios menores (como fotos/links).

alter table public.agenda_events
  add column kiosk_layout          text not null default 'clasico'
    check (kiosk_layout in ('clasico', 'fondo_completo', 'centrado', 'inverso')),
  add column kiosk_description_pos text not null default 'hidden'
    check (kiosk_description_pos in ('footer', 'overlay', 'hidden')),
  add column kiosk_bg_path         text,
  add column kiosk_logo_path       text,
  add column kiosk_video_url       text,
  add column kiosk_accent_color    text
    check (kiosk_accent_color is null or kiosk_accent_color ~ '^#[0-9a-fA-F]{6}$');

comment on column public.agenda_events.kiosk_layout is
  'Layout de la pantalla del kiosco para este evento (Paquete 13 ajuste).';

create or replace function public.update_agenda_event_kiosk(
  p_event_id           uuid,
  p_layout             text,
  p_description_pos    text,
  p_bg_path            text,
  p_logo_path          text,
  p_video_url          text,
  p_accent_color       text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
  v_kind text;
  v_sent_to_review boolean := false;
begin
  v_event := public.agenda_assert_event_writable(p_event_id);
  select kind into v_kind from public.agenda_organizers where id = v_event.organizer_id;

  if not public.is_platform_admin() then
    perform public.agenda_require_editable(v_event.status);
  end if;

  if coalesce(p_layout, 'clasico') not in ('clasico', 'fondo_completo', 'centrado', 'inverso') then
    raise exception 'Layout de pantalla inválido' using errcode = 'check_violation';
  end if;
  if coalesce(p_description_pos, 'hidden') not in ('footer', 'overlay', 'hidden') then
    raise exception 'Posición de descripción inválida' using errcode = 'check_violation';
  end if;
  if p_accent_color is not null and trim(p_accent_color) !~ '^#[0-9a-fA-F]{6}$' then
    raise exception 'Color de acento inválido' using errcode = 'check_violation';
  end if;

  -- Cambiar el video de un privado publicado vuelve a revisión (contenido nuevo).
  if v_event.status = 'published' and v_kind = 'private'
     and nullif(trim(coalesce(p_video_url, '')), '') is distinct from v_event.kiosk_video_url then
    v_sent_to_review := true;
  end if;

  update public.agenda_events
  set kiosk_layout = coalesce(p_layout, 'clasico'),
      kiosk_description_pos = coalesce(p_description_pos, 'hidden'),
      kiosk_bg_path = nullif(trim(coalesce(p_bg_path, '')), ''),
      kiosk_logo_path = nullif(trim(coalesce(p_logo_path, '')), ''),
      kiosk_video_url = nullif(trim(coalesce(p_video_url, '')), ''),
      kiosk_accent_color = nullif(trim(coalesce(p_accent_color, '')), ''),
      status = case when v_sent_to_review then 'in_review' else status end,
      published_at = case when v_sent_to_review then null else published_at end
  where id = p_event_id;

  perform public.log_audit(
    null, 'update', 'agenda_event_kiosk', p_event_id::text,
    jsonb_build_object(
      'layout', p_layout, 'description_pos', p_description_pos,
      'sent_to_review', v_sent_to_review
    )
  );
end;
$$;

comment on function public.update_agenda_event_kiosk(uuid, text, text, text, text, text, text) is
  'Actualiza el diseño de pantalla (kiosco) del evento. Cambiar el video de un privado publicado vuelve a revisión. Audita.';

revoke all on function public.update_agenda_event_kiosk(uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.update_agenda_event_kiosk(uuid, text, text, text, text, text, text) to authenticated;
