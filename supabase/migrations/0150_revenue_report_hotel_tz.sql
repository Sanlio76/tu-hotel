-- 0150 — `revenue_report`: los cobros se acotan por el día del hotel, no por UTC.
--
-- Problema: la versión vigente (0038) acotaba `payments.created_at` contra
-- `p_from`/`p_to + 1 day` sin zona horaria (cast de `date` a timestamptz en la
-- TZ de sesión): un pago de las 23:30 hora del hotel caía en el día UTC
-- siguiente y el informe de cobros lo contaba otro día que el arqueo (0143) y
-- el cierre de Comercio. El resto de la función (ingresos por `check_in`, que
-- es una fecha) no cambia.
--
-- Solución: resolver `hotels.timezone` como en `cash_close_report` (0143) y
-- acotar los pagos entre `(p_from::timestamp at time zone v_tz)` y
-- `((p_to + 1)::timestamp at time zone v_tz)`. Sin hotel que coincida, la
-- zona cae a UTC y el resultado sigue siendo cero como antes. Firma, permisos
-- y grants idénticos a 0038.

create or replace function public.revenue_report(p_hotel_id uuid, p_from date, p_to date)
returns table (revenue_cents bigint, collected_cents bigint)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tz text;
begin
  if not public.has_permission(p_hotel_id, 'reports', 'view') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  perform public.assert_report_range(p_from, p_to);

  select coalesce(h.timezone, 'UTC') into v_tz from public.hotels h where h.id = p_hotel_id;
  v_tz := coalesce(nullif(trim(v_tz), ''), 'UTC');

  return query
  select
    coalesce(sum(b.total_cents), 0)::bigint,
    coalesce((
      select sum(p.amount_cents) from public.payments p
      where p.hotel_id = p_hotel_id
        and p.created_at >= (p_from::timestamp at time zone v_tz)
        and p.created_at < ((p_to + 1)::timestamp at time zone v_tz)
    ), 0)::bigint
  from public.bookings b
  where b.hotel_id = p_hotel_id
    and b.status in ('confirmed', 'checked_in', 'checked_out')
    and b.check_in >= p_from
    and b.check_in < p_to + interval '1 day';
end;
$$;

revoke all on function public.revenue_report(uuid, date, date) from public;
grant execute on function public.revenue_report(uuid, date, date) to authenticated;
