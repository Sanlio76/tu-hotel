-- 0017 · Reglas de estadía por categoría (con herencia del hotel) — Etapa 2, tarea 2.5
-- min_stay / max_stay / checkin_days / checkout_days viven en room_categories.
-- Si una categoría deja una regla en NULL, hereda el valor por defecto del hotel
-- (hotels.settings). La validación se aplica dentro de create_booking.

create or replace function public.validate_booking_rules(
  p_hotel_id   uuid,
  p_check_in   date,
  p_check_out  date,
  p_room_ids   uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_nights        integer;
  v_settings      jsonb;
  v_room          record;
  v_min_stay      integer;
  v_max_stay      integer;
  v_checkin_days  smallint[];
  v_checkout_days smallint[];
  v_checkin_dow   integer;
  v_checkout_dow  integer;
begin
  v_nights := p_check_out - p_check_in;

  select settings into v_settings from public.hotels where id = p_hotel_id;

  for v_room in
    select r.id, c.min_stay, c.max_stay, c.checkin_days, c.checkout_days
    from public.rooms r
    left join public.room_categories c on c.id = r.category_id
    where r.id = any(p_room_ids) and r.hotel_id = p_hotel_id
  loop
    -- Resolver cada regla: categoría, y si es NULL hereda del hotel.
    v_min_stay := v_room.min_stay;
    if v_min_stay is null then
      v_min_stay := (v_settings->>'min_stay')::integer;
    end if;

    v_max_stay := v_room.max_stay;
    if v_max_stay is null then
      v_max_stay := (v_settings->>'max_stay')::integer;
    end if;

    v_checkin_days := v_room.checkin_days;
    if v_checkin_days is null and jsonb_typeof(v_settings->'checkin_days') = 'array' then
      select array_agg(x::smallint) into v_checkin_days
      from jsonb_array_elements_text(v_settings->'checkin_days') as x;
    end if;

    v_checkout_days := v_room.checkout_days;
    if v_checkout_days is null and jsonb_typeof(v_settings->'checkout_days') = 'array' then
      select array_agg(x::smallint) into v_checkout_days
      from jsonb_array_elements_text(v_settings->'checkout_days') as x;
    end if;

    if v_min_stay is not null and v_nights < v_min_stay then
      raise exception 'La estadía mínima es de % noches', v_min_stay
        using errcode = 'check_violation';
    end if;

    if v_max_stay is not null and v_nights > v_max_stay then
      raise exception 'La estadía máxima es de % noches', v_max_stay
        using errcode = 'check_violation';
    end if;

    v_checkin_dow := extract(isodow from p_check_in)::integer;
    if v_checkin_days is not null
       and cardinality(v_checkin_days) > 0
       and not (v_checkin_dow = any(v_checkin_days)) then
      raise exception 'El ingreso no está permitido en ese día de la semana'
        using errcode = 'check_violation';
    end if;

    v_checkout_dow := extract(isodow from p_check_out)::integer;
    if v_checkout_days is not null
       and cardinality(v_checkout_days) > 0
       and not (v_checkout_dow = any(v_checkout_days)) then
      raise exception 'La salida no está permitida en ese día de la semana'
        using errcode = 'check_violation';
    end if;
  end loop;
end;
$$;

revoke all on function public.validate_booking_rules(uuid, date, date, uuid[]) from public;

-- ---------------------------------------------------------------------------
-- Redefine create_booking para aplicar las reglas antes de insertar.
-- ---------------------------------------------------------------------------

create or replace function public.create_booking(
  p_hotel_id    uuid,
  p_check_in    date,
  p_check_out   date,
  p_room_ids    uuid[],
  p_guest_id    uuid      default null,
  p_guest_name  text      default null,
  p_guest_email text      default null,
  p_guest_phone text      default null,
  p_adults      integer   default 1,
  p_children    integer   default 0,
  p_origin      text      default 'phone',
  p_status      text      default 'confirmed',
  p_notes       text      default null,
  p_expires_at  timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking_id uuid;
  v_guest_id   uuid;
  v_code       text;
  v_room       record;
  v_room_ids   uuid[];
  v_nights     integer;
  v_price      integer;
  v_total      integer := 0;
  v_inserted   integer := 0;
begin
  if not public.is_hotel_member(p_hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(p_hotel_id, 'bookings', 'create') then
    raise exception 'Permiso insuficiente para crear reservas' using errcode = 'insufficient_privilege';
  end if;

  if p_check_in is null or p_check_out is null or p_check_in >= p_check_out then
    raise exception 'La fecha de salida debe ser posterior a la de ingreso'
      using errcode = 'check_violation';
  end if;

  if p_origin not in ('phone', 'whatsapp', 'walk_in', 'web', 'email', 'ota') then
    raise exception 'Origen de reserva inválido' using errcode = 'check_violation';
  end if;

  if p_status not in ('pending', 'confirmed') then
    raise exception 'Estado de reserva inválido' using errcode = 'check_violation';
  end if;

  select coalesce(array_agg(distinct x), '{}')
    into v_room_ids
    from unnest(p_room_ids) as x;

  if v_room_ids = '{}' then
    raise exception 'Indicá al menos una habitación' using errcode = 'check_violation';
  end if;

  perform public.validate_booking_rules(p_hotel_id, p_check_in, p_check_out, v_room_ids);

  -- Huésped: existente o nuevo.
  if p_guest_id is not null then
    select id into v_guest_id from public.guests where id = p_guest_id and hotel_id = p_hotel_id;
    if v_guest_id is null then
      raise exception 'El huésped no pertenece a este hotel' using errcode = 'check_violation';
    end if;
  else
    if p_guest_name is null or char_length(trim(p_guest_name)) < 2 then
      raise exception 'Falta el nombre del huésped' using errcode = 'check_violation';
    end if;
    insert into public.guests (hotel_id, full_name, email, phone)
    values (p_hotel_id, trim(p_guest_name), nullif(p_guest_email, ''), nullif(p_guest_phone, ''))
    returning id into v_guest_id;
  end if;

  v_nights := p_check_out - p_check_in;
  v_code := public.next_booking_code();

  insert into public.bookings
    (hotel_id, code, guest_id, check_in, check_out, adults, children, origin, status, notes, expires_at)
  values
    (p_hotel_id, v_code, v_guest_id, p_check_in, p_check_out,
     coalesce(p_adults, 1), coalesce(p_children, 0), p_origin, p_status, p_notes,
     case when p_status = 'pending' then coalesce(p_expires_at, now() + interval '24 hours') else null end)
  returning id into v_booking_id;

  for v_room in
    select r.id, coalesce(c.base_price_cents, 0) as base_price_cents
    from public.rooms r
    left join public.room_categories c on c.id = r.category_id
    where r.id = any(v_room_ids) and r.hotel_id = p_hotel_id and r.status = 'active'
  loop
    if exists (
      select 1 from public.room_blocks
      where hotel_id = p_hotel_id
        and (room_id = v_room.id or room_id is null)
        and check_in < p_check_out and check_out > p_check_in
    ) then
      raise exception 'La habitación % está bloqueada en esas fechas', v_room.id
        using errcode = 'exclusion_violation';
    end if;

    if exists (
      select 1 from public.booking_rooms
      where hotel_id = p_hotel_id
        and room_id = v_room.id
        and status in ('pending', 'confirmed')
        and check_in < p_check_out and check_out > p_check_in
    ) then
      raise exception 'La habitación % ya está reservada en esas fechas', v_room.id
        using errcode = 'exclusion_violation';
    end if;

    v_price := v_room.base_price_cents * v_nights;
    v_total := v_total + v_price;
    v_inserted := v_inserted + 1;

    insert into public.booking_rooms
      (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
    values
      (v_booking_id, p_hotel_id, v_room.id, p_check_in, p_check_out, v_price, p_status);
  end loop;

  if v_inserted <> array_length(v_room_ids, 1) then
    raise exception 'Una o más habitaciones no están activas o no pertenecen al hotel'
      using errcode = 'check_violation';
  end if;

  update public.bookings set total_cents = v_total where id = v_booking_id;

  perform public.log_audit(
    p_hotel_id, 'create', 'booking', v_booking_id::text,
    jsonb_build_object(
      'code', v_code,
      'status', p_status,
      'rooms', v_room_ids,
      'check_in', p_check_in,
      'check_out', p_check_out,
      'total_cents', v_total,
      'origin', p_origin
    )
  );

  return v_booking_id;
end;
$$;

revoke all on function public.create_booking(uuid, date, date, uuid[], uuid, text, text, text, integer, integer, text, text, text, timestamptz) from public;
grant execute on function public.create_booking(uuid, date, date, uuid[], uuid, text, text, text, integer, integer, text, text, text, timestamptz) to authenticated;
