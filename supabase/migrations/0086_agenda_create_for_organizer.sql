-- 0086 · Paquete 13 (corrección): el admin global puede cargar un evento en
-- nombre de un organizador desde /admin/agenda (carga asistida), además del
-- portal propio del editor. Solo admin global; nace en borrador. Audita.

create or replace function public.create_agenda_event_for_organizer(
  p_organizer_id     uuid,
  p_title            text,
  p_summary          text,
  p_description      text,
  p_category         text,
  p_venue_name       text,
  p_address          text,
  p_latitude         double precision,
  p_longitude        double precision,
  p_is_free          boolean,
  p_price_text       text,
  p_ticket_url       text,
  p_social_links     jsonb,
  p_title_en         text,
  p_summary_en       text,
  p_description_en   text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_city text;
  v_id uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select city into v_city from public.agenda_organizers where id = p_organizer_id;
  if v_city is null then
    raise exception 'Organizador no encontrado' using errcode = 'no_data_found';
  end if;

  insert into public.agenda_events (
    organizer_id, city, title, summary, description, category, venue_name, address,
    latitude, longitude, is_free, price_text, ticket_url, social_links,
    title_en, summary_en, description_en, status, created_by
  ) values (
    p_organizer_id, v_city, trim(p_title), trim(p_summary), trim(p_description),
    coalesce(nullif(trim(coalesce(p_category, '')), ''), 'otro'),
    trim(p_venue_name), nullif(trim(coalesce(p_address, '')), ''),
    p_latitude, p_longitude, coalesce(p_is_free, false),
    nullif(trim(coalesce(p_price_text, '')), ''),
    nullif(trim(coalesce(p_ticket_url, '')), ''),
    coalesce(p_social_links, '{}'::jsonb),
    nullif(trim(coalesce(p_title_en, '')), ''),
    nullif(trim(coalesce(p_summary_en, '')), ''),
    nullif(trim(coalesce(p_description_en, '')), ''),
    'draft', auth.uid()
  )
  returning id into v_id;

  perform public.log_audit(
    null, 'create', 'agenda_event', v_id::text,
    jsonb_build_object('organizer_id', p_organizer_id, 'city', v_city, 'via', 'admin_global')
  );

  return v_id;
end;
$$;

comment on function public.create_agenda_event_for_organizer(uuid, text, text, text, text, text, text, double precision, double precision, boolean, text, text, jsonb, text, text, text) is
  'Crea un evento en borrador para un organizador (solo admin global, carga asistida). Audita.';

revoke all on function public.create_agenda_event_for_organizer(uuid, text, text, text, text, text, text, double precision, double precision, boolean, text, text, jsonb, text, text, text) from public, anon;
grant execute on function public.create_agenda_event_for_organizer(uuid, text, text, text, text, text, text, double precision, double precision, boolean, text, text, jsonb, text, text, text) to authenticated;
