-- 0110 · Traslado de huéspedes en casa por tramos (D-188, H18, H21; paso 6 del plan 12/12)
--
-- Una reserva en casa (checked_in) se traslada de habitación desde una fecha
-- (por defecto hoy, en la zona del hotel): las noches ya cumplidas quedan en la
-- habitación original y las restantes pasan a una línea nueva en la habitación
-- destino. Se conservan la reserva, sus cargos, el PIN y los huéspedes porque
-- todo cuelga de bookings. El total NO cambia: el precio de la línea se reparte
-- proporcional a las noches (A-48); un ajuste se hace aparte con un cargo.
-- Motivo obligatorio, auditado, opcionalmente enlazado a una incidencia. La
-- habitación de origen queda «Por limpiar». Permiso: reception.operate.

create or replace function public.transfer_booking_room(
  p_line_id        uuid,
  p_new_room_id    uuid,
  p_reason         text,
  p_from_date      date default null,
  p_ticket_id      uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line record;
  v_room public.rooms;
  v_from date;
  v_today date;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_total_nights integer;
  v_done_nights integer;
  v_done_price integer;
  v_rest_price integer;
  v_new_line_id uuid;
  v_old_room_code text;
begin
  select br.*, b.hotel_id as b_hotel_id, b.code as b_code, b.status as b_status
    into v_line
  from public.booking_rooms br
  join public.bookings b on b.id = br.booking_id
  where br.id = p_line_id
  for update of br, b;

  if v_line.id is null then
    raise exception 'La habitación de la reserva no fue encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_hotel_member(v_line.b_hotel_id)
          and public.has_permission(v_line.b_hotel_id, 'reception', 'operate')) then
    raise exception 'Permiso insuficiente para trasladar huéspedes' using errcode = 'insufficient_privilege';
  end if;
  if v_line.b_status <> 'checked_in' or v_line.status <> 'confirmed' then
    raise exception 'Solo se trasladan reservas con huéspedes en casa' using errcode = 'check_violation';
  end if;
  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 300 then
    raise exception 'Indicá el motivo del traslado (entre 3 y 300 caracteres)' using errcode = 'check_violation';
  end if;

  v_today := public._hotel_today(v_line.b_hotel_id);
  v_from := coalesce(p_from_date, v_today);
  if v_from < v_today then
    raise exception 'El traslado no puede empezar antes de hoy' using errcode = 'check_violation';
  end if;
  if v_from < v_line.check_in or v_from >= v_line.check_out then
    raise exception 'La fecha del traslado tiene que estar dentro de la estadía en esa habitación'
      using errcode = 'check_violation';
  end if;

  select * into v_room from public.rooms
  where id = p_new_room_id and hotel_id = v_line.b_hotel_id and status = 'active';
  if v_room.id is null then
    raise exception 'La habitación destino no está activa en este hotel' using errcode = 'check_violation';
  end if;
  if v_room.id = v_line.room_id then
    raise exception 'Elegí una habitación distinta de la actual' using errcode = 'check_violation';
  end if;

  if p_ticket_id is not null and not exists (
    select 1 from public.maintenance_tickets t where t.id = p_ticket_id and t.hotel_id = v_line.b_hotel_id
  ) then
    raise exception 'La incidencia no es de este hotel' using errcode = 'foreign_key_violation';
  end if;

  if exists (
    select 1 from public.booking_rooms br
    where br.room_id = v_room.id
      and br.status in ('pending', 'confirmed')
      and br.check_in < v_line.check_out and br.check_out > v_from
  ) then
    raise exception 'La habitación % está ocupada o reservada en esas fechas', v_room.code
      using errcode = 'exclusion_violation';
  end if;
  if exists (
    select 1 from public.room_blocks rb
    where rb.hotel_id = v_line.b_hotel_id
      and (rb.room_id = v_room.id or rb.room_id is null)
      and rb.check_in < v_line.check_out and rb.check_out > v_from
  ) then
    raise exception 'La habitación % está bloqueada en esas fechas', v_room.code
      using errcode = 'exclusion_violation';
  end if;

  select code into v_old_room_code from public.rooms where id = v_line.room_id;
  v_total_nights := v_line.check_out - v_line.check_in;
  v_done_nights := v_from - v_line.check_in;

  begin
    if v_done_nights = 0 then
      -- Todavía no durmió ninguna noche ahí: cambia la habitación de la línea entera.
      update public.booking_rooms set room_id = v_room.id where id = p_line_id;
      v_new_line_id := p_line_id;
      v_done_price := 0;
      v_rest_price := v_line.price_cents;
    else
      v_done_price := round(v_line.price_cents::numeric * v_done_nights / v_total_nights)::integer;
      v_rest_price := v_line.price_cents - v_done_price;
      update public.booking_rooms
         set check_out = v_from, price_cents = v_done_price
       where id = p_line_id;
      insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
      values (v_line.booking_id, v_line.b_hotel_id, v_room.id, v_from, v_line.check_out, v_rest_price, 'confirmed')
      returning id into v_new_line_id;
    end if;
  exception when exclusion_violation then
    raise exception 'La habitación % está ocupada o reservada en esas fechas', v_room.code
      using errcode = 'exclusion_violation';
  end;

  -- La habitación que dejan queda para limpiar (solo si el traslado es hoy).
  if v_from = v_today then
    update public.rooms set clean_status = 'dirty' where id = v_line.room_id;
  end if;

  perform public.log_audit(
    v_line.b_hotel_id, 'transfer', 'booking', v_line.booking_id::text,
    jsonb_build_object(
      'booking_code', v_line.b_code,
      'reason', v_reason,
      'maintenance_ticket_id', p_ticket_id,
      'from_date', v_from,
      'from_room_id', v_line.room_id, 'from_room_code', v_old_room_code,
      'to_room_id', v_room.id, 'to_room_code', v_room.code,
      'kept_line_id', case when v_done_nights = 0 then null else p_line_id end,
      'new_line_id', v_new_line_id,
      'kept_price_cents', v_done_price, 'moved_price_cents', v_rest_price
    )
  );

  return jsonb_build_object(
    'booking_code', v_line.b_code,
    'from_room_code', v_old_room_code,
    'to_room_code', v_room.code,
    'from_date', v_from,
    'split', v_done_nights > 0
  );
end;
$$;

comment on function public.transfer_booking_room(uuid, uuid, text, date, uuid) is
  'Traslada una línea de una reserva en casa desde una fecha: noches cumplidas quedan, el resto pasa a la habitación destino. Total sin cambios. reception.operate. Auditado.';

revoke all on function public.transfer_booking_room(uuid, uuid, text, date, uuid) from public, anon;
grant execute on function public.transfer_booking_room(uuid, uuid, text, date, uuid) to authenticated;
