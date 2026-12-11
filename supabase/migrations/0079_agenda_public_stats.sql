-- 0079 · Paquete 13 (Parte C): destacados pagos, estadísticas y destacados del hotel
-- agenda_featured se crea al confirmarse el pago (Parte D); acá queda la tabla
-- y las RPCs de conteo (anónimas, solo contadores agregados) y de destacado
-- propio del hotel (agenda.highlight, auditado).

create table public.agenda_featured (
  event_id   uuid not null references public.agenda_events (id) on delete cascade,
  from_date  date not null,
  to_date    date not null check (to_date >= from_date),
  created_at timestamptz not null default now(),
  primary key (event_id, from_date)
);

comment on table public.agenda_featured is
  'Destacado pago vigente de un evento (se crea solo al confirmarse el pago, Parte D).';

create index agenda_featured_dates_idx
  on public.agenda_featured (from_date, to_date);

alter table public.agenda_featured enable row level security;

grant select on public.agenda_featured to authenticated, anon;
revoke insert, update, delete on public.agenda_featured from authenticated, anon;

create policy agenda_featured_select_authenticated on public.agenda_featured
  for select to authenticated
  using (
    public.is_platform_admin()
    or exists (
      select 1 from public.agenda_events e
      where e.id = event_id and e.status = 'published'
    )
  );

create policy agenda_featured_select_public on public.agenda_featured
  for select to anon
  using (
    exists (
      select 1 from public.agenda_events e
      where e.id = event_id
        and e.status = 'published'
        and public.agenda_city_has_published_hotel(e.city)
    )
  );

-- ---------------------------------------------------------------------------
-- Conteo de estadísticas (web/kiosco): solo contadores, sin datos personales.
-- Lo llaman las páginas públicas y el endpoint de tracking (anon/auth).
-- ---------------------------------------------------------------------------

create or replace function public.record_agenda_stat(
  p_event_id uuid,
  p_hotel_id uuid,
  p_day      date,
  p_kind     text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event record;
  v_hotel record;
begin
  if p_kind not in ('views', 'detail_opens', 'calendar_adds', 'shares', 'kiosk_views') then
    raise exception 'Tipo de estadística inválido' using errcode = 'check_violation';
  end if;

  select * into v_event from public.agenda_events where id = p_event_id;
  if v_event.id is null or v_event.status <> 'published' then
    raise exception 'Evento no publicado' using errcode = 'check_violation';
  end if;

  select * into v_hotel from public.hotels where id = p_hotel_id;
  if v_hotel.id is null or v_hotel.status <> 'active' or not v_hotel.published then
    raise exception 'Hotel no válido' using errcode = 'check_violation';
  end if;

  if v_hotel.city is distinct from v_event.city then
    raise exception 'El hotel no es de la ciudad del evento' using errcode = 'check_violation';
  end if;

  insert into public.agenda_event_stats (event_id, hotel_id, day)
  values (p_event_id, p_hotel_id, p_day)
  on conflict (event_id, hotel_id, day) do nothing;

  update public.agenda_event_stats
  set views = views + (p_kind = 'views')::int,
      detail_opens = detail_opens + (p_kind = 'detail_opens')::int,
      calendar_adds = calendar_adds + (p_kind = 'calendar_adds')::int,
      shares = shares + (p_kind = 'shares')::int,
      kiosk_views = kiosk_views + (p_kind = 'kiosk_views')::int
  where event_id = p_event_id and hotel_id = p_hotel_id and day = p_day;
end;
$$;

comment on function public.record_agenda_stat(uuid, uuid, date, text) is
  'Suma un contador agregado de agenda (sin datos personales). Valida evento publicado y ciudad del hotel.';

revoke all on function public.record_agenda_stat(uuid, uuid, date, text) from public;
grant execute on function public.record_agenda_stat(uuid, uuid, date, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Destacado del propio hotel (agenda.highlight), auditado
-- ---------------------------------------------------------------------------

create or replace function public.set_agenda_hotel_highlight(
  p_hotel_id   uuid,
  p_event_id   uuid,
  p_highlight  boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event record;
  v_hotel record;
begin
  if not public.has_permission(p_hotel_id, 'agenda', 'highlight') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_hotel from public.hotels where id = p_hotel_id;
  select * into v_event from public.agenda_events where id = p_event_id;
  if v_event.id is null then
    raise exception 'Evento no encontrado' using errcode = 'no_data_found';
  end if;
  if v_event.status <> 'published' or v_hotel.city is distinct from v_event.city then
    raise exception 'Solo se pueden destacar eventos publicados de tu ciudad'
      using errcode = 'check_violation';
  end if;

  if coalesce(p_highlight, false) then
    insert into public.agenda_hotel_highlights (hotel_id, event_id, created_by)
    values (p_hotel_id, p_event_id, auth.uid())
    on conflict do nothing;
    perform public.log_audit(
      p_hotel_id, 'highlight', 'agenda_event', p_event_id::text, jsonb_build_object()
    );
  else
    delete from public.agenda_hotel_highlights
    where hotel_id = p_hotel_id and event_id = p_event_id;
    perform public.log_audit(
      p_hotel_id, 'unhighlight', 'agenda_event', p_event_id::text, jsonb_build_object()
    );
  end if;
end;
$$;

comment on function public.set_agenda_hotel_highlight(uuid, uuid, boolean) is
  'Destaca/quita un evento publicado de la ciudad en la agenda del hotel (agenda.highlight). Audita.';

revoke all on function public.set_agenda_hotel_highlight(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_agenda_hotel_highlight(uuid, uuid, boolean) to authenticated;
