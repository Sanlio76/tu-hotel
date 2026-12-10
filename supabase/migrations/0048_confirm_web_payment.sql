-- 0048 · Confirmación de pago web (Mercado Pago)
-- El webhook llama a esta función cuando un pago online se aprueba: confirma la
-- reserva (pending → confirmed) y registra el pago (inmutable) en una sola
-- transacción. Idempotente: si la reserva ya no está pendiente, no hace nada.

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
  select id, hotel_id, code, status into v_booking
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
    jsonb_build_object('code', v_booking.code, 'via', 'mercadopago', 'payment_id', p_payment_id));
end;
$$;

comment on function public.confirm_web_payment(uuid, integer, text) is
  'Confirma una reserva web y registra su pago online. Idempotente.';

revoke all on function public.confirm_web_payment(uuid, integer, text) from public, anon;
grant execute on function public.confirm_web_payment(uuid, integer, text) to authenticated;
grant execute on function public.confirm_web_payment(uuid, integer, text) to service_role;
