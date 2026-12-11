-- 0090 Ã‚Â· Precio propio por habitaciÃƒÂ³n: una habitaciÃƒÂ³n puede valer mÃƒ¡s (o
-- menos) que su categorÃƒÂ­a por motivos propios (vista, tamaÃƒÂ±o, amenities).
-- NULL en rooms.* = hereda la categorÃƒÂ­a. Lo aplica la base al crear reservas
-- (web y panel) y la RPC set_room_prices (rooms.edit) audita el cambio.

alter table public.rooms
  add column base_price_cents   integer check (base_price_cents is null or base_price_cents >= 0),
  add column extra_guest_cents  integer check (extra_guest_cents is null or extra_guest_cents >= 0);

comment on column public.rooms.base_price_cents is
  'Precio base propio de la habitaciÃƒÂ³n por noche (null = el de la categorÃƒÂ­a).';
comment on column public.rooms.extra_guest_cents is
  'Precio propio por persona extra (null = el de la categorÃƒÂ­a, con su regla 0 = precio de la noche).';

create or replace function public.set_room_prices(
  p_room_id        uuid,
  p_base_cents     integer,
  p_extra_cents    integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_room record;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if v_room.id is null then
    raise exception 'HabitaciÃƒÂ³n no encontrada' using errcode = 'no_data_found';
  end if;

  if not (public.is_platform_admin() or public.has_permission(v_room.hotel_id, 'rooms', 'edit')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if (p_base_cents is not null and p_base_cents < 0)
     or (p_extra_cents is not null and p_extra_cents < 0) then
    raise exception 'Los precios no pueden ser negativos' using errcode = 'check_violation';
  end if;

  update public.rooms
  set base_price_cents = p_base_cents,
      extra_guest_cents = p_extra_cents
  where id = p_room_id;

  perform public.log_audit(
    v_room.hotel_id, 'update', 'room_prices', p_room_id::text,
    jsonb_build_object(
      'code', v_room.code,
      'base_price_cents', p_base_cents,
      'extra_guest_cents', p_extra_cents,
      'previous_base_cents', v_room.base_price_cents,
      'previous_extra_cents', v_room.extra_guest_cents
    )
  );
end;
$$;

comment on function public.set_room_prices(uuid, integer, integer) is
  'Fija (o limpia con null) los precios propios de una habitaciÃƒÂ³n. rooms.edit. Audita.';

revoke all on function public.set_room_prices(uuid, integer, integer) from public, anon;
grant execute on function public.set_room_prices(uuid, integer, integer) to authenticated;

-- create_web_booking (definicion 0075 con depositos + precio efectivo por habitacion)
drop function if exists public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, integer);

-- create_web_booking con foto de la seña (definición 0067 + deposit_cents)
-- ===========================================================================
drop function if exists public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, integer);

create function public.create_web_booking(
  p_hotel_id    uuid,
  p_check_in    date,
  p_check_out   date,
  p_category_id uuid,
  p_rooms       integer,
  p_guest_name  text,
  p_guest_email text,
  p_guest_phone text,
  p_notes       text default null,
  p_adults      integer default 1
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel       record;
  v_guest_id    uuid;
  v_guest_reused boolean := false;
  v_booking_id  uuid;
  v_code        text;
  v_room        record;
  v_room_ids    uuid[];
  v_nights      integer;
  v_price       integer;
  v_total       integer := 0;
  v_ttl_hours   integer;
  v_expires_at  timestamptz;
  v_inserted    integer := 0;
  v_ip          text := public.trusted_ip_from_headers();
  v_deposit_percent integer;
  v_deposit_min integer;
  v_deposit_cents integer;
begin
  select id, settings into v_hotel from public.hotels
  where id = p_hotel_id and status = 'active' and published = true;
  if v_hotel.id is null then
    raise exception 'Hotel no disponible' using errcode = 'insufficient_privilege';
  end if;

  if p_check_in is null or p_check_out is null or p_check_in >= p_check_out then
    raise exception 'Fechas inválidas' using errcode = 'check_violation';
  end if;

  if not exists (
    select 1 from public.room_categories c
    where c.id = p_category_id and c.hotel_id = p_hotel_id and c.status = 'active'
  ) then
    raise exception 'Categoría no disponible' using errcode = 'check_violation';
  end if;

  if p_rooms is null or p_rooms < 1 or p_rooms > 10 then
    raise exception 'Cantidad de habitaciones inválida' using errcode = 'check_violation';
  end if;

  if p_adults is null or p_adults < 1 or p_adults > 20 then
    raise exception 'Cantidad de personas inválida' using errcode = 'check_violation';
  end if;

  if p_guest_name is null or char_length(trim(p_guest_name)) < 2 then
    raise exception 'Falta el nombre' using errcode = 'check_violation';
  end if;

  if p_guest_email is null
     or p_guest_email !~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
    raise exception 'Email inválido' using errcode = 'check_violation';
  end if;

  -- Antiabuso por IP: máximo 5 solicitudes web pendientes por IP en 1 hora.
  if v_ip is not null and (
    select count(*)
    from public.bookings b
    where b.hotel_id = p_hotel_id
      and b.origin = 'web'
      and b.status = 'pending'
      and b.ip_address = v_ip
      and b.created_at > now() - interval '1 hour'
  ) >= 5 then
    raise exception 'Demasiadas solicitudes desde tu dirección' using errcode = 'check_violation';
  end if;

  select array_agg(id) into v_room_ids
  from (
    select r.id
    from public.rooms r
    where r.hotel_id = p_hotel_id
      and r.category_id = p_category_id
      and r.status = 'active'
      and not exists (
        select 1 from public.booking_rooms br
        where br.room_id = r.id
          and br.status in ('pending', 'confirmed')
          and br.check_in < p_check_out and br.check_out > p_check_in
      )
      and not exists (
        select 1 from public.room_blocks rb
        where rb.hotel_id = p_hotel_id
          and (rb.room_id = r.id or rb.room_id is null)
          and rb.check_in < p_check_out and rb.check_out > p_check_in
      )
    order by r.sort_order, r.code
    limit p_rooms
  ) free;

  if v_room_ids is null or array_length(v_room_ids, 1) < p_rooms then
    raise exception 'No hay suficientes habitaciones libres en esas fechas'
      using errcode = 'exclusion_violation';
  end if;

  perform public.validate_booking_rules(p_hotel_id, p_check_in, p_check_out, v_room_ids);

  v_nights := p_check_out - p_check_in;
  v_ttl_hours := coalesce((v_hotel.settings->>'web_booking_ttl_hours')::integer, 24);
  v_expires_at := now() + make_interval(hours => v_ttl_hours);
  v_code := public.next_booking_code();

  -- Huésped: reutilizar la ficha del hotel con este email (sin pisar sus datos
  -- desde el formulario público); crear solo si no existe.
  select id into v_guest_id
  from public.guests
  where hotel_id = p_hotel_id
    and lower(trim(coalesce(email, ''))) = lower(trim(p_guest_email))
  order by created_at asc
  limit 1;
  v_guest_reused := v_guest_id is not null;

  if v_guest_id is null then
    insert into public.guests (hotel_id, full_name, email, phone)
    values (p_hotel_id, trim(p_guest_name), lower(trim(p_guest_email)), nullif(p_guest_phone, ''))
    returning id into v_guest_id;
  end if;

  insert into public.bookings
    (hotel_id, code, guest_id, check_in, check_out, adults, children, origin, status, notes, expires_at, ip_address)
  values
    (p_hotel_id, v_code, v_guest_id, p_check_in, p_check_out,
     p_adults, 0, 'web', 'pending', p_notes, v_expires_at, v_ip)
  returning id into v_booking_id;

  for v_room in
    select r.id,
           coalesce(r.base_price_cents, c.base_price_cents, 0) as base_price_cents,
           coalesce(r.extra_guest_cents, c.extra_guest_cents, 0) as extra_guest_cents
    from public.rooms r
    left join public.room_categories c on c.id = r.category_id
    where r.id = any(v_room_ids)
  loop
    -- Persona extra: si extra_guest_cents > 0 se usa ese valor; si no, igual a la noche.
    v_price := (v_room.base_price_cents
      + coalesce(nullif(v_room.extra_guest_cents, 0), v_room.base_price_cents)
        * greatest(0, p_adults - 1)) * v_nights;
    v_total := v_total + v_price;
    v_inserted := v_inserted + 1;

    insert into public.booking_rooms
      (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
    values
      (v_booking_id, p_hotel_id, v_room.id, p_check_in, p_check_out, v_price, 'pending');
  end loop;

  if v_inserted < p_rooms then
    raise exception 'No hay suficientes habitaciones libres en esas fechas'
      using errcode = 'exclusion_violation';
  end if;

  -- Seña esperada según la configuración vigente al crear la reserva.
  v_deposit_percent := nullif(v_hotel.settings->>'deposit_percent', '')::integer;
  v_deposit_min := nullif(v_hotel.settings->>'deposit_min_cents', '')::integer;
  if v_deposit_percent is not null and v_deposit_percent between 1 and 99 then
    v_deposit_cents := least(
      v_total,
      greatest(round(v_total::numeric * v_deposit_percent / 100)::integer, coalesce(v_deposit_min, 0))
    );
  else
    v_deposit_cents := v_total;
  end if;

  update public.bookings set total_cents = v_total, deposit_cents = v_deposit_cents
  where id = v_booking_id;

  perform public.log_audit(
    p_hotel_id, 'create', 'booking', v_booking_id::text,
    jsonb_build_object('code', v_code, 'status', 'pending', 'origin', 'web', 'total_cents', v_total, 'deposit_cents', v_deposit_cents, 'adults', p_adults, 'guest_reused', v_guest_reused)
  );

  return v_booking_id;
end;
$$;

comment on function public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, integer) is
  'Reserva web anónima con foto de la seña esperada (deposit_cents) según settings.deposit_percent/min.';

revoke all on function public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, integer) from public;
grant execute on function public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, integer) to anon;


-- ===========================================================================
-- create_booking (panel) con precio efectivo por habitaciÃƒÂ³n (definiciÃƒÂ³n 0067
-- + override en la base).
-- ===========================================================================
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
  v_guest_reused boolean := false;
  v_code       text;
  v_room       record;
  v_room_ids   uuid[];
  v_nights     integer;
  v_price      integer;
  v_total      integer := 0;
  v_inserted   integer := 0;
begin
  if not public.is_hotel_member(p_hotel_id) then
    raise exception 'No tenÃƒÂ©s acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(p_hotel_id, 'bookings', 'create') then
    raise exception 'Permiso insuficiente para crear reservas' using errcode = 'insufficient_privilege';
  end if;

  if p_check_in is null or p_check_out is null or p_check_in >= p_check_out then
    raise exception 'La fecha de salida debe ser posterior a la de ingreso'
      using errcode = 'check_violation';
  end if;

  if p_origin not in ('phone', 'whatsapp', 'walk_in', 'web', 'email', 'ota') then
    raise exception 'Origen de reserva invÃƒ¡lido' using errcode = 'check_violation';
  end if;

  if p_status not in ('pending', 'confirmed') then
    raise exception 'Estado de reserva invÃƒ¡lido' using errcode = 'check_violation';
  end if;

  select coalesce(array_agg(distinct x), '{}')
    into v_room_ids
    from unnest(p_room_ids) as x;

  if v_room_ids = '{}' then
    raise exception 'IndicÃƒ¡ al menos una habitaciÃƒÂ³n' using errcode = 'check_violation';
  end if;

  perform public.validate_booking_rules(p_hotel_id, p_check_in, p_check_out, v_room_ids);

  -- HuÃƒÂ©sped: existente explÃƒÂ­cito, o reutilizar por email, o nuevo.
  if p_guest_id is not null then
    select id into v_guest_id from public.guests where id = p_guest_id and hotel_id = p_hotel_id;
    if v_guest_id is null then
      raise exception 'El huÃƒÂ©sped no pertenece a este hotel' using errcode = 'check_violation';
    end if;
  else
    if p_guest_name is null or char_length(trim(p_guest_name)) < 2 then
      raise exception 'Falta el nombre del huÃƒÂ©sped' using errcode = 'check_violation';
    end if;

    if p_guest_email is not null and trim(p_guest_email) <> '' then
      select id into v_guest_id
      from public.guests
      where hotel_id = p_hotel_id
        and lower(trim(coalesce(email, ''))) = lower(trim(p_guest_email))
      order by created_at asc
      limit 1;
      v_guest_reused := v_guest_id is not null;
    end if;

    if v_guest_reused then
      -- Desde el panel (personal autenticado) se completa solo el telÃƒÂ©fono faltante.
      update public.guests
      set phone = coalesce(nullif(trim(phone), ''), nullif(trim(p_guest_phone), ''))
      where id = v_guest_id;
    else
      insert into public.guests (hotel_id, full_name, email, phone)
      values (
        p_hotel_id,
        trim(p_guest_name),
        nullif(lower(trim(p_guest_email)), ''),
        nullif(trim(p_guest_phone), '')
      )
      returning id into v_guest_id;
    end if;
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
    select r.id, coalesce(r.base_price_cents, c.base_price_cents, 0) as base_price_cents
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
      raise exception 'La habitaciÃƒÂ³n % estÃƒ¡ bloqueada en esas fechas', v_room.id
        using errcode = 'exclusion_violation';
    end if;

    if exists (
      select 1 from public.booking_rooms
      where hotel_id = p_hotel_id
        and room_id = v_room.id
        and status in ('pending', 'confirmed')
        and check_in < p_check_out and check_out > p_check_in
    ) then
      raise exception 'La habitaciÃƒÂ³n % ya estÃƒ¡ reservada en esas fechas', v_room.id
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
    raise exception 'Una o mÃƒ¡s habitaciones no estÃƒ¡n activas o no pertenecen al hotel'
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
      'origin', p_origin,
      'guest_reused', v_guest_reused
    )
  );

  return v_booking_id;
end;
$$;
