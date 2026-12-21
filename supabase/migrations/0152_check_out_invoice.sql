-- 0152 — `check_out_booking` guarda el comprobante en la misma transacción.
--
-- Problema: el N° de comprobante solo se cargaba desde Recepción y después
-- del RPC, con un UPDATE del cliente admin sin control de error: el
-- check-out podía quedar registrado sin comprobante (y con auditoría que
-- decía lo contrario), y desde Reservas era directamente imposible cargarlo.
--
-- Solución: la firma pasa a (uuid, p_balance_reason text default null,
-- p_invoice_number text default null), reemplazando la (uuid, text) de 0144:
-- las llamadas actuales con (p_booking_id, p_balance_reason) siguen
-- funcionando igual (defaults), así que el orden seguro es aplicar esta
-- migración **antes** de desplegar el código que envía el comprobante (el
-- código además trae un fallback a la firma anterior por si se desplegara
-- antes). El comprobante se valida (tope 40, como la UI) y se guarda sobre
-- la fila bloqueada, en la misma transacción que el check-out, y queda en el
-- detalle de la misma auditoría `check_out` (el número de comprobante no es
-- un dato personal). Permisos, saldo/motivo, estados, habitación por limpiar
-- y avisos: idénticos a 0144. Grants: solo authenticated (sin anon/PUBLIC).

drop function if exists public.check_out_booking(uuid, text);

create function public.check_out_booking(
  p_booking_id     uuid,
  p_balance_reason text default null,
  p_invoice_number text default null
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
  v_invoice text := nullif(trim(coalesce(p_invoice_number, '')), '');
  v_detail  jsonb;
begin
  if char_length(coalesce(v_invoice, '')) > 40 then
    raise exception 'El número de comprobante es demasiado largo (máximo 40 caracteres)'
      using errcode = 'check_violation';
  end if;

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

  update public.bookings
  set status = 'checked_out',
      invoice_number = case when v_invoice is not null then v_invoice else invoice_number end
  where id = p_booking_id;
  update public.booking_rooms set status = 'cancelled' where booking_id = p_booking_id;

  v_detail := jsonb_build_object('code', v_booking.code, 'from', v_booking.status,
                                 'to', 'checked_out', 'room_marked_dirty', v_dirty);
  if v_invoice is not null then
    v_detail := v_detail || jsonb_build_object('invoice_number', v_invoice);
  end if;

  perform public.log_audit(v_booking.hotel_id, 'check_out', 'booking', p_booking_id::text, v_detail);

  if v_balance > 0 then
    perform public.log_audit(
      v_booking.hotel_id, 'check_out_with_balance', 'booking', p_booking_id::text,
      jsonb_build_object('code', v_booking.code, 'balance_cents', v_balance,
                         'reason', trim(p_balance_reason))
    );
  end if;
end;
$$;

comment on function public.check_out_booking(uuid, text, text) is
  'Check-out con saldo controlado (0072), habitación «Por limpiar» salvo settings.checkout_marks_dirty = false (0113), aviso interno a Limpieza (0144) y comprobante atómico opcional (0152).';

revoke all on function public.check_out_booking(uuid, text, text) from public, anon;
grant execute on function public.check_out_booking(uuid, text, text) to authenticated;
