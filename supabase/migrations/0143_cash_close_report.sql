-- 0143 — Arqueo diario por hotel (M14, E.209).
--
-- Definición del responsable: arqueo diario por hotel (no por turno).
-- Suma los cobros del día por método: pagos de reservas (netos de
-- anulaciones, que restan el día que se anulan —A-122) y ventas POS
-- cobradas en el mostrador (status 'paid' con método; las cargadas a la
-- habitación 'charged' no son dinero en caja ese día). El recorte del día
-- usa la zona horaria del hotel. Solo lectura para `reports.view`.

create or replace function public.cash_close_report(
  p_hotel_id uuid,
  p_date     date
)
returns table (method text, cents bigint, movements bigint)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tz   text;
  v_from timestamptz;
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'reports', 'view')) then
    raise exception 'Permiso insuficiente para ver el arqueo' using errcode = 'insufficient_privilege';
  end if;

  select h.timezone into v_tz from public.hotels h where h.id = p_hotel_id;
  if v_tz is null then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  v_from := p_date::timestamp at time zone v_tz;

  return query
  select x.method, sum(x.amount_cents)::bigint as cents, count(*)::bigint as movements
  from (
    select coalesce(p.method, 'other') as method, p.amount_cents::bigint as amount_cents
    from public.payments p
    where p.hotel_id = p_hotel_id
      and p.created_at >= v_from
      and p.created_at < v_from + interval '1 day'
    union all
    select coalesce(s.payment_method, 'other'), s.total_cents::bigint
    from public.pos_sales s
    where s.hotel_id = p_hotel_id
      and s.status = 'paid'
      and s.payment_method is not null
      and s.created_at >= v_from
      and s.created_at < v_from + interval '1 day'
  ) x
  group by x.method
  order by x.method;
end;
$$;

comment on function public.cash_close_report(uuid, date) is
  'Arqueo diario por método: pagos de reserva netos (incluye anulaciones del día) más ventas POS cobradas, en la zona horaria del hotel. Definición: arqueo diario por hotel (no por turno).';

revoke all on function public.cash_close_report(uuid, date) from public, anon;
grant execute on function public.cash_close_report(uuid, date) to authenticated;
