-- 0054 · Firma del webhook de Mercado Pago + importe mínimo
-- 1) Cada cuenta de cobro puede guardar la clave secreta del webhook (panel de
--    Mercado Pago). Con clave, el endpoint exige la firma `x-signature`.
-- 2) `confirm_web_payment` solo confirma si el pago cubre el total de la
--    reserva: defensa en profundidad además del chequeo en el endpoint.

alter table public.hotel_payment_accounts
  add column if not exists webhook_secret text;

comment on column public.hotel_payment_accounts.webhook_secret is
  'Clave secreta del webhook de Mercado Pago. Solo la lee el servidor y el administrador del hotel.';

create or replace function public.confirm_web_payment(
  p_booking_id   uuid,
  p_amount_cents integer,
  p_payment_id   text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
begin
  select id, hotel_id, code, status, total_cents into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if v_booking.status <> 'pending' then
    -- Idempotencia: un reintento del webhook no duplica el pago.
    return;
  end if;

  -- Un pago parcial no confirma la reserva.
  if p_amount_cents is null or p_amount_cents < v_booking.total_cents then
    raise exception 'El pago no cubre el total de la reserva' using errcode = 'check_violation';
  end if;

  insert into public.payments
    (hotel_id, booking_id, amount_cents, currency, method, type, note, created_by)
  values
    (v_booking.hotel_id, v_booking.id, p_amount_cents, 'ARS', 'other', 'full',
     'Mercado Pago ' || p_payment_id, null);

  update public.bookings set status = 'confirmed', expires_at = null
  where id = v_booking.id;

  update public.booking_rooms set status = 'confirmed'
  where booking_id = v_booking.id and status = 'pending';

  perform public.log_audit(v_booking.hotel_id, 'confirm', 'booking', v_booking.id::text,
    jsonb_build_object('code', v_booking.code, 'via', 'mercadopago', 'payment_id',
                       p_payment_id, 'amount_cents', p_amount_cents));
end;
$$;

comment on function public.confirm_web_payment(uuid, integer, text) is
  'Confirma una reserva web y registra su pago online. Idempotente y exige que el pago cubra el total.';

revoke all on function public.confirm_web_payment(uuid, integer, text) from public, anon;
grant execute on function public.confirm_web_payment(uuid, integer, text) to authenticated;
grant execute on function public.confirm_web_payment(uuid, integer, text) to service_role;
