-- 0141 — Registrar pagos al tomar la reserva y después (M12, E.202).
--
-- Problema: un pago solo se registraba en Recepción (check-in → seña;
-- salida → parcial). No había forma de anotar la seña o el total al reservar
-- por teléfono ni desde la cuenta de la reserva.
--
-- Solución: una sola RPC `register_booking_payment` que valida en la base
-- (permiso, reserva del hotel en un estado cobrable, importe > 0 y no mayor
-- al saldo pendiente, método válido), inserta el pago con el actor y la fecha
-- del momento y la moneda del hotel, y audita el acto sin datos personales.
-- NO cambia el estado de la reserva: registrar o no un pago no altera la
-- confirmación (M12 punto 6).
--
-- Estados que NO admiten pagos: `cancelled`, `expired` y `no_show` (no hay
-- estadía ni cargo cobrable). Sí admiten: `pending`, `confirmed`,
-- `checked_in` y `checked_out` (una finalizada con saldo puede cobrarse).
--
-- El tipo del pago lo calcula la base (sin parámetro del cliente):
-- * `deposit` si la reserva todavía no tuvo check-in y el pago no cubre el saldo;
-- * `full` si el importe cubre exactamente el saldo pendiente;
-- * `partial` en el resto (ya hubo check-in y el pago es menor al saldo).
-- No se agregan valores al enum (0027 ya tiene deposit/partial/full).
--
-- La moneda sale de `hotels.currency` (no del default fijo ARS de la columna).

drop function if exists public.register_booking_payment(uuid, integer, text, text);

create or replace function public.register_booking_payment(
  p_booking_id   uuid,
  p_amount_cents integer,
  p_method       text
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id uuid;
  v_code     text;
  v_status   text;
  v_currency char(3);
  v_balance  integer;
  v_type     text;
begin
  select b.hotel_id, b.code, b.status, h.currency
    into v_hotel_id, v_code, v_status, v_currency
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.id = p_booking_id
  for update of b;

  if v_hotel_id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not (public.is_platform_admin() or public.has_permission(v_hotel_id, 'payments', 'create')) then
    raise exception 'Permiso insuficiente para registrar pagos' using errcode = 'insufficient_privilege';
  end if;

  if v_status in ('cancelled', 'expired', 'no_show') then
    raise exception 'La reserva está % y no admite pagos', case
        when v_status = 'cancelled' then 'cancelada'
        when v_status = 'expired' then 'vencida'
        else 'marcada como no-show'
      end
      using errcode = 'check_violation';
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'El importe debe ser mayor a 0' using errcode = 'check_violation';
  end if;

  if p_method is null or p_method not in ('cash', 'debit', 'credit', 'transfer', 'qr', 'other') then
    raise exception 'Método de pago inválido' using errcode = 'check_violation';
  end if;

  -- Saldo pendiente = alojamiento + consumos vigentes - pagos (0060).
  select b.total_cents
    + coalesce((select sum(c.amount_cents) from public.booking_charges c
                where c.booking_id = b.id and c.voided_at is null), 0)
    - coalesce((select sum(p.amount_cents) from public.payments p
                where p.booking_id = b.id), 0)
    into v_balance
  from public.bookings b where b.id = p_booking_id;

  if p_amount_cents > v_balance then
    raise exception 'El importe supera el saldo pendiente de la reserva'
      using errcode = 'check_violation';
  end if;

  -- Tipo calculado por la base (ver encabezado).
  v_type := case
    when p_amount_cents = v_balance then 'full'
    when v_status not in ('checked_in', 'checked_out') then 'deposit'
    else 'partial'
  end;

  insert into public.payments
    (hotel_id, booking_id, amount_cents, currency, method, type, created_by)
  values
    (v_hotel_id, p_booking_id, p_amount_cents, v_currency, p_method, v_type, auth.uid());

  perform public.log_audit(v_hotel_id, 'create', 'payment', p_booking_id::text,
    jsonb_build_object(
      'code', v_code,
      'method', p_method,
      'type', v_type,
      'amount_cents', p_amount_cents
    ));

  return v_balance - p_amount_cents;
end;
$$;

comment on function public.register_booking_payment(uuid, integer, text) is
  'Registra un pago de una reserva validando permiso payments.create, reserva en estado cobrable (no cancelled/expired/no_show) e importe mayor a 0 y no mayor al saldo pendiente. El tipo (deposit/full/partial) lo calcula la base y la moneda sale del hotel. Audita sin datos personales y NO cambia el estado de la reserva.';

revoke all on function public.register_booking_payment(uuid, integer, text) from public, anon;
grant execute on function public.register_booking_payment(uuid, integer, text) to authenticated;
