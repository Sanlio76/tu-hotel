-- 0144 — Aviso de limpieza al hacer check-out (M14, E.210).
--
-- El marcado automático de la habitación «por limpiar» ya existe desde
-- 0113 (salvo settings.checkout_marks_dirty = false). Definición del
-- responsable: automática + AVISO. Esta migración conserva intacta la
-- lógica de check_out_booking de 0113 y solo agrega, cuando la habitación
-- queda marcada sucia, una notificación interna por habitación
-- (tipo 'housekeeping') para que Limpieza la vea en Notificaciones.

create or replace function public.check_out_booking(
  p_booking_id     uuid,
  p_balance_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_balance integer;
  v_today   date;
  v_dirty   boolean;
begin
  select b.id, b.hotel_id, b.code, b.status, h.settings into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.id = p_booking_id
  for update of b;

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

  v_balance := public.booking_balance(p_booking_id);
  if v_balance > 0 and char_length(trim(coalesce(p_balance_reason, ''))) < 2 then
    raise exception 'Queda un saldo pendiente. Escribí el motivo para continuar igual con el check-out.'
      using errcode = 'check_violation';
  end if;

  -- Habitación del tramo en curso o que termina hoy (antes de liberar las líneas).
  v_today := public._hotel_today(v_booking.hotel_id);
  v_dirty := coalesce((v_booking.settings->>'checkout_marks_dirty')::boolean, true);
  if v_dirty then
    update public.rooms r
       set clean_status = 'dirty'
     where r.id in (
       select br.room_id from public.booking_rooms br
        where br.booking_id = p_booking_id
          and br.status <> 'cancelled'
          and br.check_in <= v_today
          and br.check_out >= v_today
     );

    -- Aviso a Limpieza: una notificación por habitación marcada.
    insert into public.notifications (hotel_id, type, title, body)
    select v_booking.hotel_id,
           'housekeeping',
           'Habitación por limpiar',
           'La habitación ' || r.code || ' quedó por limpiar al hacer check-out (reserva ' || v_booking.code || ').'
      from public.rooms r
     where r.id in (
       select br.room_id from public.booking_rooms br
        where br.booking_id = p_booking_id
          and br.status <> 'cancelled'
          and br.check_in <= v_today
          and br.check_out >= v_today
     );
  end if;

  update public.bookings set status = 'checked_out' where id = p_booking_id;
  update public.booking_rooms set status = 'cancelled' where booking_id = p_booking_id;

  perform public.log_audit(v_booking.hotel_id, 'check_out', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'from', v_booking.status, 'to', 'checked_out',
                       'room_marked_dirty', v_dirty));

  if v_balance > 0 then
    perform public.log_audit(
      v_booking.hotel_id, 'check_out_with_balance', 'booking', p_booking_id::text,
      jsonb_build_object('code', v_booking.code, 'balance_cents', v_balance,
                         'reason', trim(p_balance_reason))
    );
  end if;
end;
$$;

comment on function public.check_out_booking(uuid, text) is
  'Check-out con saldo controlado (0072), habitación «Por limpiar» salvo settings.checkout_marks_dirty = false (0113), y aviso interno a Limpieza por cada habitación marcada (0144).';
