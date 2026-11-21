-- 0018 · Transiciones de reserva — Etapa 2, tarea 2.7
-- Cada transición es una función SECURITY DEFINER que valida el estado actual,
-- aplica el cambio en cabecera y líneas, y deja registro de auditoría.
-- Estados: pending -> confirmed | cancelled | expired
--          confirmed -> checked_in | no_show | cancelled
--          checked_in -> checked_out

-- confirmar: aceptar una reserva pendiente (bookings.edit)
create or replace function public.confirm_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
begin
  select id, hotel_id, code, status into v_booking
  from public.bookings where id = p_booking_id for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(v_booking.hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(v_booking.hotel_id, 'bookings', 'edit') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_booking.status <> 'pending' then
    raise exception 'Solo se puede confirmar una reserva pendiente' using errcode = 'check_violation';
  end if;

  update public.bookings set status = 'confirmed', expires_at = null where id = p_booking_id;
  update public.booking_rooms set status = 'confirmed'
  where booking_id = p_booking_id and status = 'pending';

  perform public.log_audit(v_booking.hotel_id, 'confirm', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'from', v_booking.status, 'to', 'confirmed'));
end;
$$;

-- cancelar: pending o confirmed (bookings.cancel)
create or replace function public.cancel_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
begin
  select id, hotel_id, code, status into v_booking
  from public.bookings where id = p_booking_id for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(v_booking.hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(v_booking.hotel_id, 'bookings', 'cancel') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_booking.status not in ('pending', 'confirmed') then
    raise exception 'Solo se puede cancelar una reserva pendiente o confirmada'
      using errcode = 'check_violation';
  end if;

  update public.bookings set status = 'cancelled' where id = p_booking_id;
  update public.booking_rooms set status = 'cancelled' where booking_id = p_booking_id;

  perform public.log_audit(v_booking.hotel_id, 'cancel', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'from', v_booking.status, 'to', 'cancelled'));
end;
$$;

-- check-in: confirmed (reception.operate)
create or replace function public.check_in_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
begin
  select id, hotel_id, code, status into v_booking
  from public.bookings where id = p_booking_id for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(v_booking.hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(v_booking.hotel_id, 'reception', 'operate') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_booking.status <> 'confirmed' then
    raise exception 'Solo se puede hacer check-in de una reserva confirmada'
      using errcode = 'check_violation';
  end if;

  update public.bookings set status = 'checked_in' where id = p_booking_id;

  perform public.log_audit(v_booking.hotel_id, 'check_in', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'from', v_booking.status, 'to', 'checked_in'));
end;
$$;

-- check-out: checked_in (reception.operate). Libera las líneas.
create or replace function public.check_out_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
begin
  select id, hotel_id, code, status into v_booking
  from public.bookings where id = p_booking_id for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(v_booking.hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(v_booking.hotel_id, 'reception', 'operate') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_booking.status <> 'checked_in' then
    raise exception 'Solo se puede hacer check-out de una reserva en curso'
      using errcode = 'check_violation';
  end if;

  update public.bookings set status = 'checked_out' where id = p_booking_id;
  update public.booking_rooms set status = 'cancelled' where booking_id = p_booking_id;

  perform public.log_audit(v_booking.hotel_id, 'check_out', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'from', v_booking.status, 'to', 'checked_out'));
end;
$$;

-- no-show: confirmed (reception.operate). Libera las líneas.
create or replace function public.mark_no_show(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
begin
  select id, hotel_id, code, status into v_booking
  from public.bookings where id = p_booking_id for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(v_booking.hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(v_booking.hotel_id, 'reception', 'operate') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_booking.status <> 'confirmed' then
    raise exception 'Solo se puede marcar no-show una reserva confirmada'
      using errcode = 'check_violation';
  end if;

  update public.bookings set status = 'no_show' where id = p_booking_id;
  update public.booking_rooms set status = 'cancelled' where booking_id = p_booking_id;

  perform public.log_audit(v_booking.hotel_id, 'no_show', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'from', v_booking.status, 'to', 'no_show'));
end;
$$;

revoke all on function public.confirm_booking(uuid) from public;
grant execute on function public.confirm_booking(uuid) to authenticated;

revoke all on function public.cancel_booking(uuid) from public;
grant execute on function public.cancel_booking(uuid) to authenticated;

revoke all on function public.check_in_booking(uuid) from public;
grant execute on function public.check_in_booking(uuid) to authenticated;

revoke all on function public.check_out_booking(uuid) from public;
grant execute on function public.check_out_booking(uuid) to authenticated;

revoke all on function public.mark_no_show(uuid) from public;
grant execute on function public.mark_no_show(uuid) to authenticated;
