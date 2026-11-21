-- 0016 · Vencimiento de reservas pendientes — Etapa 2, tarea 2.4
-- Una reserva pendiente retiene inventario (sus líneas están en 'pending') y,
-- al vencer, se marca 'expired' y libera las habitaciones (líneas 'cancelled').
-- La función es idempotente: se puede llamar bajo demanda o por pg_cron.

create or replace function public.expire_pending_bookings()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_count integer := 0;
begin
  for v_booking in
    select id, hotel_id, code
    from public.bookings
    where status = 'pending'
      and expires_at is not null
      and expires_at <= now()
    order by expires_at
    for update
  loop
    update public.bookings set status = 'expired' where id = v_booking.id;

    update public.booking_rooms
    set status = 'cancelled'
    where booking_id = v_booking.id and status = 'pending';

    perform public.log_audit(
      v_booking.hotel_id, 'expire', 'booking', v_booking.id::text,
      jsonb_build_object('code', v_booking.code)
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.expire_pending_bookings() from public;
grant execute on function public.expire_pending_bookings() to authenticated;
