-- 0084 · Paquete 13 (Parte E): estadísticas del editor sin hotel_id
-- El editor consulta SOLO totales agregados de su organizador por evento/día
-- y la CANTIDAD de hoteles donde se mostró. Nunca nombres ni ids de hoteles:
-- la salida de esta función no incluye hotel_id.

create or replace function public.agenda_editor_stats(p_event_id uuid default null)
returns table (
  event_id       uuid,
  day            date,
  views          int,
  detail_opens   int,
  calendar_adds  int,
  shares         int,
  kiosk_views    int,
  hotels_count   int
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_organizer uuid := public.agenda_organizer_id();
begin
  if v_organizer is null then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  return query
  with own_events as (
    select e.id
    from public.agenda_events e
    where e.organizer_id = v_organizer
      and (p_event_id is null or e.id = p_event_id)
  ),
  per_day as (
    select
      s.event_id,
      s.day,
      sum(s.views)::int as views,
      sum(s.detail_opens)::int as detail_opens,
      sum(s.calendar_adds)::int as calendar_adds,
      sum(s.shares)::int as shares,
      sum(s.kiosk_views)::int as kiosk_views
    from public.agenda_event_stats s
    join own_events oe on oe.id = s.event_id
    group by s.event_id, s.day
  ),
  hotel_counts as (
    select s.event_id, count(distinct s.hotel_id)::int as hotels_count
    from public.agenda_event_stats s
    join own_events oe on oe.id = s.event_id
    where s.hotel_id is not null
    group by s.event_id
  )
  select
    pd.event_id,
    pd.day,
    pd.views,
    pd.detail_opens,
    pd.calendar_adds,
    pd.shares,
    pd.kiosk_views,
    coalesce(hc.hotels_count, 0)
  from per_day pd
  left join hotel_counts hc on hc.event_id = pd.event_id
  order by pd.event_id, pd.day desc;
end;
$$;

comment on function public.agenda_editor_stats(uuid) is
  'Estadísticas agregadas del organizador del editor (sin hotel_id; solo cantidad de hoteles).';

revoke all on function public.agenda_editor_stats(uuid) from public, anon;
grant execute on function public.agenda_editor_stats(uuid) to authenticated;
