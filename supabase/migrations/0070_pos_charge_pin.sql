-- 0070 · PIN de cargo por estadía (verificación para cargar a la habitación)
-- El apellido del titular lo puede saber cualquiera (ej. la habitación de al
-- lado). Con la política activa (settings.pos_charge_requires_pin), cada cargo
-- a la habitación —POS o manual— exige además el PIN de la estadía: un código
-- de 6 dígitos generado en el check-in, entregado al titular en una tarjeta,
-- guardado solo hasheado (sha256(reserva:pin)) y verificado en la base.
-- issue_charge_pin lo emite/reemite (recepción, devuelve el PIN una sola vez
-- para imprimir la tarjeta; audita sin el código). Default apagado.

alter table public.bookings
  add column if not exists charge_pin_hash text;

comment on column public.bookings.charge_pin_hash is
  'Hash sha256 del PIN de cargo de la estadía. El PIN en claro solo se devuelve una vez al emitirlo.';

-- Emisión/reemisión del PIN (recepción operativa del hotel; audita sin el PIN).
create or replace function public.issue_charge_pin(p_booking_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_pin     text;
  v_reissued boolean;
begin
  select id, hotel_id, code, status, charge_pin_hash
    into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(v_booking.hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not (
    public.is_platform_admin()
    or public.has_permission(v_booking.hotel_id, 'reception', 'operate')
  ) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_booking.status not in ('confirmed', 'checked_in') then
    raise exception 'La reserva no admite código de cargo en este estado'
      using errcode = 'check_violation';
  end if;

  v_reissued := v_booking.charge_pin_hash is not null;
  v_pin := lpad((floor(random() * 1000000))::integer::text, 6, '0');

  update public.bookings
  set charge_pin_hash = encode(
    sha256(convert_to(v_booking.id::text || ':' || v_pin, 'UTF8')),
    'hex'
  )
  where id = v_booking.id;

  perform public.log_audit(
    v_booking.hotel_id, 'issue_charge_pin', 'booking', v_booking.id::text,
    jsonb_build_object('code', v_booking.code, 'reissued', v_reissued)
  );

  return v_pin;
end;
$$;

comment on function public.issue_charge_pin(uuid) is
  'Genera (o reemite) el PIN de cargo de una estadía confirmada/en curso y lo devuelve una sola vez. recepción.operate. Audita sin el PIN.';

revoke all on function public.issue_charge_pin(uuid) from public, anon;
grant execute on function public.issue_charge_pin(uuid) to authenticated;

-- check_in_booking: ahora devuelve el PIN emitido (para la tarjeta del huésped).
drop function if exists public.check_in_booking(uuid);

create function public.check_in_booking(p_booking_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_pin     text;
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

  v_pin := public.issue_charge_pin(p_booking_id);

  perform public.log_audit(v_booking.hotel_id, 'check_in', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'from', v_booking.status, 'to', 'checked_in'));

  return v_pin;
end;
$$;

comment on function public.check_in_booking(uuid) is
  'Check-in de recepción: pasa a checked_in, emite el PIN de cargo y lo devuelve una sola vez para la tarjeta.';

revoke all on function public.check_in_booking(uuid) from public, anon;
grant execute on function public.check_in_booking(uuid) to authenticated;

-- Llegada individual: la primera llegada emite el PIN y lo devuelve.
drop function if exists public.set_booking_guest_arrival(uuid, boolean);

create function public.set_booking_guest_arrival(
  p_guest_id uuid,
  p_arrived  boolean
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_guest   record;
  v_booking record;
  v_pin     text;
begin
  select id, hotel_id, booking_id, full_name, arrived_at
  into v_guest
  from public.booking_guests
  where id = p_guest_id
  for update;

  if v_guest.id is null then
    raise exception 'Huésped no encontrado' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(v_guest.hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(v_guest.hotel_id, 'reception', 'operate') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select id, code, status into v_booking
  from public.bookings
  where id = v_guest.booking_id
  for update;

  if v_booking.status not in ('confirmed', 'checked_in') then
    raise exception 'La reserva no está confirmada' using errcode = 'check_violation';
  end if;

  update public.booking_guests
  set arrived_at = case
    when p_arrived then coalesce(arrived_at, now())
    else null
  end
  where id = p_guest_id;

  if p_arrived and v_booking.status = 'confirmed' then
    update public.bookings set status = 'checked_in' where id = v_booking.id;
    v_pin := public.issue_charge_pin(v_booking.id);
    perform public.log_audit(
      v_guest.hotel_id, 'check_in', 'booking', v_booking.id::text,
      jsonb_build_object('code', v_booking.code, 'from', 'confirmed', 'to', 'checked_in',
                         'guest', v_guest.full_name)
    );
  end if;

  perform public.log_audit(
    v_guest.hotel_id, 'update', 'booking_guest', p_guest_id::text,
    jsonb_build_object('booking', v_booking.code, 'arrived', p_arrived,
                       'guest', v_guest.full_name)
  );

  return v_pin;
end;
$$;

comment on function public.set_booking_guest_arrival(uuid, boolean) is
  'Marca la llegada de una persona. La primera llegada pasa a checked_in, emite el PIN de cargo y lo devuelve una vez.';

revoke all on function public.set_booking_guest_arrival(uuid, boolean) from public, anon;
grant execute on function public.set_booking_guest_arrival(uuid, boolean) to authenticated;

-- Configuración POS: adulto + PIN en un solo RPC (reemplaza la firma anterior).
drop function if exists public.set_hotel_pos_config(uuid, boolean);

create function public.set_hotel_pos_config(
  p_hotel_id              uuid,
  p_charge_requires_adult boolean,
  p_charge_requires_pin   boolean default false
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id uuid;
begin
  select id into v_hotel_id from public.hotels where id = p_hotel_id for update;
  if v_hotel_id is null then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(p_hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(p_hotel_id, 'settings', 'manage') then
    raise exception 'Permiso insuficiente para administrar la configuración'
      using errcode = 'insufficient_privilege';
  end if;

  update public.hotels
  set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object(
    'pos_charge_requires_adult', coalesce(p_charge_requires_adult, false),
    'pos_charge_requires_pin', coalesce(p_charge_requires_pin, false)
  )
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'settings', p_hotel_id::text,
    jsonb_build_object(
      'pos_charge_requires_adult', coalesce(p_charge_requires_adult, false),
      'pos_charge_requires_pin', coalesce(p_charge_requires_pin, false)
    )
  );
end;
$$;

comment on function public.set_hotel_pos_config(uuid, boolean, boolean) is
  'Guarda si los cargos a habitación requieren adulto y/o PIN de estadía. settings.manage. Audita.';

revoke all on function public.set_hotel_pos_config(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_hotel_pos_config(uuid, boolean, boolean) to authenticated;

-- ===========================================================================
-- add_booking_charge con verificación de PIN (definición 0068 + PIN)
-- ===========================================================================
drop function if exists public.add_booking_charge(uuid, text, integer, boolean);

create function public.add_booking_charge(
  p_booking_id      uuid,
  p_description     text,
  p_amount_cents    integer,
  p_adult_confirmed boolean default false,
  p_charge_pin      text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_id      uuid;
begin
  select b.id, b.hotel_id, b.code, b.status, b.charge_pin_hash, h.settings
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.id = p_booking_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.has_permission(v_booking.hotel_id, 'charges', 'add') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_booking.status <> 'checked_in' then
    raise exception 'Solo se puede cargar a una reserva con check-in realizado'
      using errcode = 'check_violation';
  end if;

  if coalesce((v_booking.settings->>'pos_charge_requires_adult')::boolean, false)
     and not coalesce(p_adult_confirmed, false) then
    raise exception 'Este hotel requiere la confirmación de un adulto para cargar consumos a la habitación'
      using errcode = 'check_violation';
  end if;

  if coalesce((v_booking.settings->>'pos_charge_requires_pin')::boolean, false) then
    if p_charge_pin is null or trim(p_charge_pin) = '' then
      raise exception 'Este hotel requiere el código de cargo de la habitación'
        using errcode = 'check_violation';
    end if;
    if v_booking.charge_pin_hash is null then
      raise exception 'Esta habitación todavía no tiene código de cargo: emitilo desde Recepción'
        using errcode = 'check_violation';
    end if;
    if encode(sha256(convert_to(v_booking.id::text || ':' || trim(p_charge_pin), 'UTF8')), 'hex')
       <> v_booking.charge_pin_hash then
      raise exception 'El código de cargo no coincide con la habitación'
        using errcode = 'check_violation';
    end if;
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'El importe debe ser mayor a cero' using errcode = 'check_violation';
  end if;

  if char_length(trim(coalesce(p_description, ''))) < 2 then
    raise exception 'Indicá el concepto del cargo' using errcode = 'check_violation';
  end if;

  insert into public.booking_charges
    (hotel_id, booking_id, source, description, amount_cents, created_by)
  values
    (v_booking.hotel_id, v_booking.id, 'manual', trim(p_description), p_amount_cents, auth.uid())
  returning id into v_id;

  perform public.log_audit(
    v_booking.hotel_id, 'create', 'booking_charge', v_id::text,
    jsonb_build_object('booking', v_booking.code, 'description', trim(p_description),
                       'amount_cents', p_amount_cents, 'source', 'manual',
                       'adult_confirmed', coalesce(p_adult_confirmed, false),
                       'charge_pin_verified',
                         coalesce((v_booking.settings->>'pos_charge_requires_pin')::boolean, false))
  );

  return v_id;
end;
$$;

comment on function public.add_booking_charge(uuid, text, integer, boolean, text) is
  'Cargo manual con apellido no aplica; exige adulto y/o PIN de estadía si el hotel lo configura. Solo checked_in.';

revoke all on function public.add_booking_charge(uuid, text, integer, boolean, text) from public, anon;
grant execute on function public.add_booking_charge(uuid, text, integer, boolean, text) to authenticated;

-- ===========================================================================
-- create_pos_sale con verificación de PIN (definición 0069 + PIN)
-- ===========================================================================
drop function if exists public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean);

create function public.create_pos_sale(
  p_hotel_id        uuid,
  p_point_id        uuid,
  p_items           jsonb,
  p_mode            text,
  p_payment_method  text default null,
  p_booking_id      uuid default null,
  p_guest_last_name text default null,
  p_adult_confirmed boolean default false,
  p_charge_pin      text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel       record;
  v_point       record;
  v_item        jsonb;
  v_product     record;
  v_total       integer := 0;
  v_number      integer;
  v_sale_id     uuid;
  v_booking     record;
  v_booking_code text;
  v_guest       record;
  v_expected    text;
  v_provided    text;
  v_guest_surname text;
  v_room_codes  text;
begin
  if p_mode not in ('paid', 'charge') then
    raise exception 'Modo de venta inválido' using errcode = 'check_violation';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta no tiene productos' using errcode = 'check_violation';
  end if;

  -- Bloquea el hotel: serializa el número correlativo y las validaciones.
  select id, name, settings into v_hotel from public.hotels where id = p_hotel_id for update;
  if v_hotel.id is null then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  if not public.has_permission(p_hotel_id, 'pos', 'sell') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_point from public.pos_points
  where id = p_point_id and hotel_id = p_hotel_id and active = true;
  if v_point.id is null then
    raise exception 'Punto de venta no disponible' using errcode = 'check_violation';
  end if;

  if p_mode = 'paid' then
    if p_payment_method is null or p_payment_method not in ('cash', 'debit', 'credit', 'transfer', 'qr') then
      raise exception 'Indicá el medio de pago' using errcode = 'check_violation';
    end if;
  else
    if p_booking_id is null then
      raise exception 'Indicá la reserva a cargar' using errcode = 'check_violation';
    end if;

    select b.id, b.code, b.status, b.guest_id, b.charge_pin_hash into v_booking
    from public.bookings b
    where b.id = p_booking_id and b.hotel_id = p_hotel_id
    for update of b;

    if v_booking.id is null then
      raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
    end if;

    if v_booking.status <> 'checked_in' then
      raise exception 'Solo se puede cargar a una reserva con check-in realizado'
        using errcode = 'check_violation';
    end if;
    v_booking_code := v_booking.code;

    select full_name into v_guest from public.guests where id = v_booking.guest_id;
    v_guest_surname := coalesce(
      (regexp_match(coalesce(v_guest.full_name, ''), '([^\s]+)\s*$'))[1], ''
    );
    v_expected := public.normalize_last_name(v_guest_surname);
    v_provided := public.normalize_last_name(p_guest_last_name);
    if v_provided = '' or v_provided <> v_expected then
      raise exception 'El apellido no coincide con el titular de la reserva'
        using errcode = 'check_violation';
    end if;

    if coalesce((v_hotel.settings->>'pos_charge_requires_adult')::boolean, false)
       and not coalesce(p_adult_confirmed, false) then
      raise exception 'Este hotel requiere la confirmación de un adulto para cargar consumos a la habitación'
        using errcode = 'check_violation';
    end if;

    if coalesce((v_hotel.settings->>'pos_charge_requires_pin')::boolean, false) then
      if p_charge_pin is null or trim(p_charge_pin) = '' then
        raise exception 'Este hotel requiere el código de cargo de la habitación'
          using errcode = 'check_violation';
      end if;
      if v_booking.charge_pin_hash is null then
        raise exception 'Esta habitación todavía no tiene código de cargo: emitilo desde Recepción'
          using errcode = 'check_violation';
      end if;
      if encode(sha256(convert_to(v_booking.id::text || ':' || trim(p_charge_pin), 'UTF8')), 'hex')
         <> v_booking.charge_pin_hash then
        raise exception 'El código de cargo no coincide con la habitación'
          using errcode = 'check_violation';
      end if;
    end if;

    select string_agg(r.code, ', ') into v_room_codes
    from public.booking_rooms br
    join public.rooms r on r.id = br.room_id
    where br.booking_id = v_booking.id;
  end if;

  -- Precios siempre desde la base; cualquier precio del cliente se ignora.
  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_product from public.pos_products
    where id = nullif(btrim(coalesce(v_item->>'product_id', '')), '')::uuid
      and hotel_id = p_hotel_id
      and active = true
      and (point_id is null or point_id = p_point_id)
    for share;

    if v_product.id is null then
      raise exception 'Producto no disponible: %', v_item->>'product_id'
        using errcode = 'check_violation';
    end if;

    if coalesce((v_item->>'quantity')::integer, 0) < 1
       or coalesce((v_item->>'quantity')::integer, 0) > 999 then
      raise exception 'Cantidad inválida para %', v_product.name
        using errcode = 'check_violation';
    end if;

    v_total := v_total + v_product.price_cents * (v_item->>'quantity')::integer;
  end loop;

  if v_total <= 0 then
    raise exception 'El total debe ser mayor a cero' using errcode = 'check_violation';
  end if;

  select coalesce(max(number), 0) + 1 into v_number
  from public.pos_sales where hotel_id = p_hotel_id;

  insert into public.pos_sales
    (hotel_id, point_id, number, status, payment_method, booking_id, total_cents, created_by,
     booking_code, room_code, guest_last_name)
  values
    (p_hotel_id, p_point_id, v_number,
     case when p_mode = 'paid' then 'paid' else 'charged' end,
     case when p_mode = 'paid' then p_payment_method else null end,
     case when p_mode = 'charge' then p_booking_id else null end,
     v_total, auth.uid(),
     case when p_mode = 'charge' then v_booking_code else null end,
     case when p_mode = 'charge' then v_room_codes else null end,
     case when p_mode = 'charge' then v_guest_surname else null end)
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_product from public.pos_products
    where id = nullif(btrim(coalesce(v_item->>'product_id', '')), '')::uuid;

    insert into public.pos_sale_items
      (hotel_id, sale_id, product_id, name, unit_price_cents, quantity)
    values
      (p_hotel_id, v_sale_id, v_product.id, v_product.name,
       v_product.price_cents, (v_item->>'quantity')::integer);
  end loop;

  if p_mode = 'charge' then
    insert into public.booking_charges
      (hotel_id, booking_id, source, pos_sale_id, description, amount_cents, created_by)
    values
      (p_hotel_id, p_booking_id, 'pos', v_sale_id,
       'Venta POS N° ' || v_number || ' (' || v_point.name || ')',
       v_total, auth.uid());
  end if;

  perform public.log_audit(
    p_hotel_id, 'create', 'pos_sale', v_sale_id::text,
    jsonb_build_object('number', v_number, 'total_cents', v_total,
                       'status', case when p_mode = 'paid' then 'paid' else 'charged' end,
                       'booking', v_booking_code, 'point', v_point.name,
                       'room_code', v_room_codes,
                       'adult_confirmed', case when p_mode = 'charge' then coalesce(p_adult_confirmed, false) else null end,
                       'charge_pin_verified',
                         case when p_mode = 'charge'
                           then coalesce((v_hotel.settings->>'pos_charge_requires_pin')::boolean, false)
                           else null end)
  );

  return v_sale_id;
end;
$$;

comment on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean, text) is
  'Venta POS atómica: precios desde la base; charge con apellido, foto de habitación y PIN de estadía/adulto si el hotel lo exige.';

revoke all on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean, text) from public, anon;
grant execute on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean, text) to authenticated;
