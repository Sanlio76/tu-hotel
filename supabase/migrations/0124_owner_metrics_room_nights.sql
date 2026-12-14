-- 0124 — Indicadores del dueño sin doble conteo de noches (E.143).
--
-- El check-out (0113) y el no-show marcan las líneas de la reserva como
-- 'cancelled' para liberar la habitación, pero conservan sus fechas. Si el
-- huésped se va antes y la habitación se vuelve a vender, la línea liberada y
-- la nueva se superponen. owner_metrics_period sumaba noches por línea, así
-- que contaba dos veces esa habitación y noche en «Noches vendidas», la
-- ocupación, la tarifa por noche ocupada (ADR) y las noches por origen.
--
-- Ahora cada habitación y noche cuenta una sola vez. Si dos líneas la
-- reclaman, gana la que sigue activa (no liberada) y después la que empezó
-- más tarde (la nueva venta). Es la misma cuenta que la serie por día, que
-- ya contaba habitaciones distintas.
--
-- Origen: las noches salen de esa misma asignación (suman «Noches
-- vendidas»). El ingreso por origen sale del ingreso por reserva, como el
-- total. Antes se sumaba por línea y una reserva de varias habitaciones
-- contaba su ingreso una vez por habitación.
--
-- Sin cambios: ingreso prorrateado, RevPAR (ingreso / disponibles),
-- cancelaciones, estadía promedio, la serie por día, la forma del JSON,
-- los permisos y owner_metrics. Solo lectura: no cambia datos.

create or replace function public.owner_metrics_period(
  p_hotel_id uuid,
  p_from     date,
  p_to       date
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_days integer := (p_to - p_from) + 1;
  v_rooms integer;
  v_result jsonb;
begin
  if v_days < 1 or v_days > 3660 then
    raise exception 'Rango de fechas inválido' using errcode = 'check_violation';
  end if;

  select count(*)::integer into v_rooms
  from public.rooms
  where hotel_id = p_hotel_id and status = 'active';

  with sold_bookings as (
    select b.id, b.code, b.origin, b.total_cents,
           (b.check_out - b.check_in) as total_nights,
           least(b.check_out, p_to + 1) - greatest(b.check_in, p_from) as overlap_nights
    from public.bookings b
    where b.hotel_id = p_hotel_id
      and b.status in ('confirmed', 'checked_in', 'checked_out')
      and b.check_in < p_to + 1
      and b.check_out > p_from
  ),
  booking_revenue as (
    select id, origin, overlap_nights, total_nights,
           case when total_nights > 0
             then round(total_cents::numeric * overlap_nights / total_nights)
             else 0 end as revenue_cents
    from sold_bookings
  ),
  -- Una fila por habitación y noche reclamada por cada línea vendida.
  line_room_nights as (
    select br.room_id,
           n::date as night,
           b.origin,
           row_number() over (
             partition by br.room_id, n::date
             order by (br.status = 'cancelled'), br.check_in desc, br.id
           ) as pick
    from public.booking_rooms br
    join public.bookings b on b.id = br.booking_id
    cross join lateral generate_series(
      greatest(br.check_in, p_from),
      least(br.check_out, p_to + 1) - 1,
      interval '1 day'
    ) as n
    where b.hotel_id = p_hotel_id
      and br.hotel_id = p_hotel_id
      and b.status in ('confirmed', 'checked_in', 'checked_out')
      and br.check_in < p_to + 1
      and br.check_out > p_from
  ),
  -- Cada habitación y noche, una sola vez.
  room_night_owner as (
    select room_id, night, origin
    from line_room_nights
    where pick = 1
  ),
  agg as (
    select
      coalesce(sum(revenue_cents), 0)::bigint as revenue_cents,
      coalesce(sum(overlap_nights), 0)::integer as booking_nights,
      count(*)::integer as bookings_count,
      coalesce(round(avg(total_nights)::numeric, 2), 0) as avg_stay
    from booking_revenue
  ),
  room_nights as (
    select count(*)::integer as nights
    from room_night_owner
  ),
  cancellations as (
    select count(*)::integer as n
    from public.bookings b
    where b.hotel_id = p_hotel_id
      and b.status = 'cancelled'
      and b.check_in >= p_from and b.check_in <= p_to
  ),
  origin_revenue as (
    select origin,
           count(*) as bookings_count,
           sum(revenue_cents) as revenue_cents
    from booking_revenue
    group by origin
  ),
  origin_nights as (
    select origin, count(*) as nights
    from room_night_owner
    group by origin
  ),
  by_origin as (
    select r.origin,
           r.bookings_count,
           coalesce(n.nights, 0) as nights,
           r.revenue_cents
    from origin_revenue r
    left join origin_nights n on n.origin = r.origin
  ),
  daily as (
    select d::date as day,
           coalesce(count(distinct br.room_id), 0)::integer as occupied
    from generate_series(p_from, p_to, interval '1 day') d
    left join public.booking_rooms br
      on br.hotel_id = p_hotel_id
     and br.check_in <= d::date
     and br.check_out > d::date
     and exists (
       select 1 from public.bookings b
       where b.id = br.booking_id
         and b.status in ('confirmed', 'checked_in', 'checked_out')
     )
    group by d::date
  )
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'days', v_days,
    'rooms', v_rooms,
    'available_room_nights', v_rooms * v_days,
    'revenue_cents', agg.revenue_cents,
    'nights_sold', room_nights.nights,
    'bookings_count', agg.bookings_count,
    'occupancy_pct', case when v_rooms * v_days > 0
                           then round(room_nights.nights::numeric * 100 / (v_rooms * v_days), 2)
                           else 0 end,
    'adr_cents', case when room_nights.nights > 0
                       then round(agg.revenue_cents::numeric / room_nights.nights)
                       else 0 end,
    'revpar_cents', case when v_rooms * v_days > 0
                          then round(agg.revenue_cents::numeric / (v_rooms * v_days))
                          else 0 end,
    'cancellations', cancellations.n,
    'avg_stay_nights', agg.avg_stay,
    'by_origin', coalesce((
      select jsonb_agg(jsonb_build_object(
        'origin', origin,
        'bookings', bookings_count,
        'nights', nights,
        'revenue_cents', revenue_cents
      ) order by revenue_cents desc)
      from by_origin
    ), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', day,
        'occupied', occupied,
        'total', v_rooms,
        'occupancy_pct', case when v_rooms > 0
                               then round(occupied::numeric * 100 / v_rooms, 2)
                               else 0 end
      ) order by day)
      from daily
    ), '[]'::jsonb)
  ) into v_result
  from agg, room_nights, cancellations;

  return v_result;
end;
$$;

comment on function public.owner_metrics_period(uuid, date, date) is
  'Indicadores del dueño de un período (ocupación, ADR, RevPAR, noches, cancelaciones, estadía, origen, diario). Cada habitación y noche cuenta una vez (0124).';

-- Igual que en 0075: solo la usa owner_metrics (security definer).
revoke all on function public.owner_metrics_period(uuid, date, date) from public, anon, authenticated;
