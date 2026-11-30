-- 0038 · Límite de rango en reportes (auditoría 8.16, S-07)
-- Evita que una URL con un rango arbitrario genere millones de filas.
-- Se valida en la base, además de la pantalla y la API de exportación.

create or replace function public.assert_report_range(p_from date, p_to date)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if p_from is null or p_to is null then
    raise exception 'Rango de fechas inválido' using errcode = 'check_violation';
  end if;

  if p_from > p_to then
    raise exception 'La fecha desde no puede ser posterior a la fecha hasta'
      using errcode = 'check_violation';
  end if;

  -- 366 días inclusive: el mismo tope que usa la aplicación.
  if (p_to - p_from + 1) > 366 then
    raise exception 'El rango máximo es de 366 días' using errcode = 'check_violation';
  end if;
end;
$$;

revoke all on function public.assert_report_range(date, date) from public;

-- Ocupación por día.
create or replace function public.occupancy_report(p_hotel_id uuid, p_from date, p_to date)
returns table (day date, occupied bigint, total bigint)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.has_permission(p_hotel_id, 'reports', 'view') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  perform public.assert_report_range(p_from, p_to);

  return query
  select
    d::date,
    (select count(distinct br.room_id)
     from public.booking_rooms br
     join public.bookings b on b.id = br.booking_id
     where b.hotel_id = p_hotel_id
       and b.status in ('confirmed', 'checked_in')
       and br.check_in <= d::date and br.check_out > d::date)::bigint,
    (select count(*) from public.rooms
     where hotel_id = p_hotel_id and status = 'active')::bigint
  from generate_series(p_from, p_to, interval '1 day') as d;
end;
$$;

-- Ingresos: total de reservas (confirmadas/en curso/finalizadas) y cobros del período.
create or replace function public.revenue_report(p_hotel_id uuid, p_from date, p_to date)
returns table (revenue_cents bigint, collected_cents bigint)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.has_permission(p_hotel_id, 'reports', 'view') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  perform public.assert_report_range(p_from, p_to);

  return query
  select
    coalesce(sum(b.total_cents), 0)::bigint,
    coalesce((
      select sum(p.amount_cents) from public.payments p
      where p.hotel_id = p_hotel_id
        and p.created_at >= p_from
        and p.created_at < p_to + interval '1 day'
    ), 0)::bigint
  from public.bookings b
  where b.hotel_id = p_hotel_id
    and b.status in ('confirmed', 'checked_in', 'checked_out')
    and b.check_in >= p_from
    and b.check_in < p_to + interval '1 day';
end;
$$;

-- Llegadas y salidas por día.
create or replace function public.arrivals_departures(p_hotel_id uuid, p_from date, p_to date)
returns table (day date, arrivals bigint, departures bigint)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.has_permission(p_hotel_id, 'reports', 'view') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  perform public.assert_report_range(p_from, p_to);

  return query
  select
    d::date,
    (select count(*) from public.bookings b
     where b.hotel_id = p_hotel_id
       and b.check_in = d::date
       and b.status in ('confirmed', 'checked_in'))::bigint,
    (select count(*) from public.bookings b
     where b.hotel_id = p_hotel_id
       and b.check_out = d::date
       and b.status = 'checked_in')::bigint
  from generate_series(p_from, p_to, interval '1 day') as d;
end;
$$;

-- Tarifa media (ADR) en centavos: ingresos ÷ noches-habitación.
create or replace function public.adr_report(p_hotel_id uuid, p_from date, p_to date)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_revenue bigint;
  v_room_nights bigint;
begin
  if not public.has_permission(p_hotel_id, 'reports', 'view') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  perform public.assert_report_range(p_from, p_to);

  select coalesce(sum(b.total_cents), 0) into v_revenue
  from public.bookings b
  where b.hotel_id = p_hotel_id
    and b.status in ('confirmed', 'checked_in', 'checked_out')
    and b.check_in >= p_from and b.check_in < p_to + interval '1 day';

  select coalesce(sum(br.check_out - br.check_in), 0) into v_room_nights
  from public.booking_rooms br
  join public.bookings b on b.id = br.booking_id
  where b.hotel_id = p_hotel_id
    and b.status in ('confirmed', 'checked_in')
    and br.check_in >= p_from and br.check_in < p_to + interval '1 day';

  if v_room_nights = 0 then
    return 0;
  end if;

  return v_revenue / v_room_nights;
end;
$$;

revoke all on function public.occupancy_report(uuid, date, date) from public;
grant execute on function public.occupancy_report(uuid, date, date) to authenticated;

revoke all on function public.revenue_report(uuid, date, date) from public;
grant execute on function public.revenue_report(uuid, date, date) to authenticated;

revoke all on function public.arrivals_departures(uuid, date, date) from public;
grant execute on function public.arrivals_departures(uuid, date, date) to authenticated;

revoke all on function public.adr_report(uuid, date, date) from public;
grant execute on function public.adr_report(uuid, date, date) to authenticated;
