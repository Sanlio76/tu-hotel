-- 0111 · Cargos a la habitación, primera etapa (D-189; H7, H11, H17, H19; paso 7 del plan 12/12)
--
-- 1) Al cargar a la habitación (POS o cargo manual) es obligatorio indicar quién
--    pidió (titular, acompañante, menor, otro) y por qué canal; nota opcional.
-- 2) Anular un cargo propio, o uno de monto igual o mayor al umbral del hotel
--    (settings.charge_void_authorize_cents; sin valor no hay regla de monto),
--    exige el permiso nuevo charges.authorize (de entrada, Administrador). La
--    regla vive en un trigger: vale para cargos manuales y para ventas POS a la
--    habitación.
-- 3) Apellido: vale cualquier apellido del titular (palabras después del nombre
--    de pila, sueltas o compuestas), sin acentos ni mayúsculas.
-- 4) PIN: reemitirlo pide motivo y no lo devuelve; el huésped lo ve una sola vez
--    en «Mi estadía». La primera emisión (check-in) sigue igual.

insert into public.permissions (module, action, description) values
  ('charges', 'authorize', 'Autorizar anulaciones de cargos (montos altos o cargados por uno mismo)')
on conflict (module, action) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.module = 'charges' and p.action = 'authorize'
where r.code = 'hotel_admin'
on conflict do nothing;

-- 1) Quién pidió y por qué canal.
alter table public.booking_charges
  add column requested_by text check (requested_by in ('titular', 'acompanante', 'menor', 'otro')),
  add column request_channel text
    check (request_channel in ('mostrador', 'telefono_habitacion', 'telefono_huesped', 'whatsapp', 'otro')),
  add column request_note text check (char_length(request_note) <= 200);

alter table public.pos_sales
  add column requested_by text check (requested_by in ('titular', 'acompanante', 'menor', 'otro')),
  add column request_channel text
    check (request_channel in ('mostrador', 'telefono_habitacion', 'telefono_huesped', 'whatsapp', 'otro')),
  add column request_note text check (char_length(request_note) <= 200);

-- 3) Apellido del titular.
create or replace function public.surname_matches(p_full_name text, p_input text)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_input  text := btrim(regexp_replace(public.normalize_last_name(p_input), '[\s-]+', ' ', 'g'));
  v_tokens text[];
  v_n      integer;
begin
  if v_input = '' then
    return false;
  end if;
  v_tokens := regexp_split_to_array(
    btrim(regexp_replace(public.normalize_last_name(p_full_name), '[\s-]+', ' ', 'g')), ' ');
  v_n := coalesce(array_length(v_tokens, 1), 0);
  if v_n = 0 or v_tokens[1] = '' then
    return false;
  end if;
  if v_n = 1 then
    return v_input = v_tokens[1];
  end if;
  for i in 2..v_n loop
    for j in i..v_n loop
      if v_input = array_to_string(v_tokens[i:j], ' ') then
        return true;
      end if;
    end loop;
  end loop;
  return false;
end;
$$;

revoke all on function public.surname_matches(text, text) from public, anon;
grant execute on function public.surname_matches(text, text) to authenticated;

-- ===========================================================================
-- add_booking_charge y create_pos_sale: suman quién pidió y canal (base 0072)
-- ===========================================================================
drop function if exists public.add_booking_charge(uuid, text, integer, boolean, text);

create function public.add_booking_charge(
  p_booking_id      uuid,
  p_description     text,
  p_amount_cents    integer,
  p_adult_confirmed boolean default false,
  p_charge_pin      text default null,
  p_requested_by    text default null,
  p_request_channel text default null,
  p_request_note    text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_id      uuid;
  v_attempts integer;
begin
  select b.id, b.hotel_id, b.code, b.status, b.charge_pin_hash,
         b.charge_pin_failed_attempts, b.charge_pin_locked_at, h.settings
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

  -- Quién pidió y por qué canal (D-189): obligatorio al cargar a la habitación.
  if p_requested_by is null or p_requested_by not in ('titular', 'acompanante', 'menor', 'otro') then
    raise exception 'Indicá quién pidió el consumo' using errcode = 'check_violation';
  end if;
  if p_request_channel is null
     or p_request_channel not in ('mostrador', 'telefono_habitacion', 'telefono_huesped', 'whatsapp', 'otro') then
    raise exception 'Indicá por qué canal se pidió el consumo' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(p_request_note, '')) > 200 then
    raise exception 'La nota del pedido admite hasta 200 caracteres' using errcode = 'check_violation';
  end if;

  if coalesce((v_booking.settings->>'pos_charge_requires_adult')::boolean, false)
     and not coalesce(p_adult_confirmed, false) then
    raise exception 'Este hotel requiere la confirmación de un adulto para cargar consumos a la habitación'
      using errcode = 'check_violation';
  end if;

  if coalesce((v_booking.settings->>'pos_charge_requires_pin')::boolean, false) then
    if v_booking.charge_pin_locked_at is not null then
      -- Centinela de bloqueo (ver encabezado): sin excepción para que el registro persista.
      return '00000000-0000-4000-8000-000000000002'::uuid;
    end if;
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
      begin
        update public.bookings
        set charge_pin_failed_attempts = charge_pin_failed_attempts + 1,
            charge_pin_locked_at = case
              when charge_pin_failed_attempts + 1 >= 5 then now()
              else charge_pin_locked_at
            end
        where id = v_booking.id
        returning charge_pin_failed_attempts into v_attempts;
        perform public.log_audit(
          v_booking.hotel_id, 'charge_pin_failed', 'booking', v_booking.id::text,
          jsonb_build_object('booking', v_booking.code, 'source', 'manual',
                             'attempts', v_attempts, 'locked', v_attempts >= 5)
        );
      end;
      return '00000000-0000-4000-8000-000000000001'::uuid;
    end if;
    if v_booking.charge_pin_failed_attempts > 0 then
      update public.bookings
      set charge_pin_failed_attempts = 0, charge_pin_locked_at = null
      where id = v_booking.id;
    end if;
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'El importe debe ser mayor a cero' using errcode = 'check_violation';
  end if;

  if char_length(trim(coalesce(p_description, ''))) < 2 then
    raise exception 'Indicá el concepto del cargo' using errcode = 'check_violation';
  end if;

  insert into public.booking_charges
    (hotel_id, booking_id, source, description, amount_cents, created_by,
     requested_by, request_channel, request_note)
  values
    (v_booking.hotel_id, v_booking.id, 'manual', trim(p_description), p_amount_cents, auth.uid(),
     p_requested_by, p_request_channel, nullif(btrim(coalesce(p_request_note, '')), ''))
  returning id into v_id;

  perform public.log_audit(
    v_booking.hotel_id, 'create', 'booking_charge', v_id::text,
    jsonb_build_object('booking', v_booking.code, 'description', trim(p_description),
                       'amount_cents', p_amount_cents, 'source', 'manual',
                       'adult_confirmed', coalesce(p_adult_confirmed, false),
                       'requested_by', p_requested_by, 'request_channel', p_request_channel,
                       'charge_pin_verified',
                         coalesce((v_booking.settings->>'pos_charge_requires_pin')::boolean, false))
  );

  return v_id;
end;
$$;

comment on function public.add_booking_charge(uuid, text, integer, boolean, text, text, text, text) is
  'Cargo manual: PIN y adulto según el hotel (0072) y quién pidió/canal obligatorios (D-189).';

revoke all on function public.add_booking_charge(uuid, text, integer, boolean, text, text, text, text) from public, anon;
grant execute on function public.add_booking_charge(uuid, text, integer, boolean, text, text, text, text) to authenticated;

drop function if exists public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean, text);

create function public.create_pos_sale(
  p_hotel_id        uuid,
  p_point_id        uuid,
  p_items           jsonb,
  p_mode            text,
  p_payment_method  text default null,
  p_booking_id      uuid default null,
  p_guest_last_name text default null,
  p_adult_confirmed boolean default false,
  p_charge_pin      text default null,
  p_requested_by    text default null,
  p_request_channel text default null,
  p_request_note    text default null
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
  v_attempts    integer;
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

    select b.id, b.code, b.status, b.guest_id, b.charge_pin_hash,
           b.charge_pin_failed_attempts, b.charge_pin_locked_at into v_booking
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

    -- Quién pidió y por qué canal (D-189): obligatorio al cargar a la habitación.
    if p_requested_by is null or p_requested_by not in ('titular', 'acompanante', 'menor', 'otro') then
      raise exception 'Indicá quién pidió el consumo' using errcode = 'check_violation';
    end if;
    if p_request_channel is null
       or p_request_channel not in ('mostrador', 'telefono_habitacion', 'telefono_huesped', 'whatsapp', 'otro') then
      raise exception 'Indicá por qué canal se pidió el consumo' using errcode = 'check_violation';
    end if;
    if char_length(coalesce(p_request_note, '')) > 200 then
      raise exception 'La nota del pedido admite hasta 200 caracteres' using errcode = 'check_violation';
    end if;

    -- Cualquier apellido del titular, sin acentos ni mayúsculas; no el nombre de pila (D-189).
    select full_name into v_guest from public.guests where id = v_booking.guest_id;
    if not public.surname_matches(v_guest.full_name, p_guest_last_name) then
      raise exception 'El apellido no coincide con el titular de la reserva'
        using errcode = 'check_violation';
    end if;
    v_guest_surname := btrim(p_guest_last_name);

    if coalesce((v_hotel.settings->>'pos_charge_requires_adult')::boolean, false)
       and not coalesce(p_adult_confirmed, false) then
      raise exception 'Este hotel requiere la confirmación de un adulto para cargar consumos a la habitación'
        using errcode = 'check_violation';
    end if;

    if coalesce((v_hotel.settings->>'pos_charge_requires_pin')::boolean, false) then
      if v_booking.charge_pin_locked_at is not null then
        return '00000000-0000-4000-8000-000000000002'::uuid;
      end if;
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
        begin
          update public.bookings
          set charge_pin_failed_attempts = charge_pin_failed_attempts + 1,
              charge_pin_locked_at = case
                when charge_pin_failed_attempts + 1 >= 5 then now()
                else charge_pin_locked_at
              end
          where id = v_booking.id
          returning charge_pin_failed_attempts into v_attempts;
          perform public.log_audit(
            p_hotel_id, 'charge_pin_failed', 'booking', v_booking.id::text,
            jsonb_build_object('booking', v_booking.code, 'source', 'pos',
                               'attempts', v_attempts, 'locked', v_attempts >= 5)
          );
        end;
        return '00000000-0000-4000-8000-000000000001'::uuid;
      end if;
      if v_booking.charge_pin_failed_attempts > 0 then
        update public.bookings
        set charge_pin_failed_attempts = 0, charge_pin_locked_at = null
        where id = v_booking.id;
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
     booking_code, room_code, guest_last_name, requested_by, request_channel, request_note)
  values
    (p_hotel_id, p_point_id, v_number,
     case when p_mode = 'paid' then 'paid' else 'charged' end,
     case when p_mode = 'paid' then p_payment_method else null end,
     case when p_mode = 'charge' then p_booking_id else null end,
     v_total, auth.uid(),
     case when p_mode = 'charge' then v_booking_code else null end,
     case when p_mode = 'charge' then v_room_codes else null end,
     case when p_mode = 'charge' then v_guest_surname else null end,
     case when p_mode = 'charge' then p_requested_by else null end,
     case when p_mode = 'charge' then p_request_channel else null end,
     case when p_mode = 'charge' then nullif(btrim(coalesce(p_request_note, '')), '') else null end)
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
      (hotel_id, booking_id, source, pos_sale_id, description, amount_cents, created_by,
       requested_by, request_channel, request_note)
    values
      (p_hotel_id, p_booking_id, 'pos', v_sale_id,
       'Venta POS N° ' || v_number || ' (' || v_point.name || ')',
       v_total, auth.uid(),
       p_requested_by, p_request_channel, nullif(btrim(coalesce(p_request_note, '')), ''));
  end if;

  perform public.log_audit(
    p_hotel_id, 'create', 'pos_sale', v_sale_id::text,
    jsonb_build_object('number', v_number, 'total_cents', v_total,
                       'status', case when p_mode = 'paid' then 'paid' else 'charged' end,
                       'booking', v_booking_code, 'point', v_point.name,
                       'room_code', v_room_codes,
                       'requested_by', case when p_mode = 'charge' then p_requested_by else null end,
                       'request_channel', case when p_mode = 'charge' then p_request_channel else null end,
                       'adult_confirmed', case when p_mode = 'charge' then coalesce(p_adult_confirmed, false) else null end,
                       'charge_pin_verified',
                         case when p_mode = 'charge'
                           then coalesce((v_hotel.settings->>'pos_charge_requires_pin')::boolean, false)
                           else null end)
  );

  return v_sale_id;
end;
$$;

comment on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean, text, text, text, text) is
  'Venta POS atómica: PIN y adulto según el hotel (0072); al cargar a la habitación, cualquier apellido del titular y quién pidió/canal obligatorios (D-189).';

revoke all on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean, text, text, text, text) from public, anon;
grant execute on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean, text, text, text, text) to authenticated;

-- ===========================================================================
-- 2) Anulaciones sensibles: encargado (trigger sobre el cargo)
-- ===========================================================================
create or replace function public._booking_charge_void_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_threshold integer;
begin
  if new.voided_at is null or old.voided_at is not null or auth.uid() is null then
    return new;
  end if;
  select nullif(h.settings->>'charge_void_authorize_cents', '')::integer into v_threshold
  from public.hotels h where h.id = old.hotel_id;

  if old.created_by = auth.uid() then
    if not public.has_permission(old.hotel_id, 'charges', 'authorize') then
      raise exception 'Un cargo que cargaste vos lo tiene que anular un encargado'
        using errcode = 'insufficient_privilege';
    end if;
  elsif v_threshold is not null and old.amount_cents >= v_threshold then
    if not public.has_permission(old.hotel_id, 'charges', 'authorize') then
      raise exception 'Anular un cargo de este monto lo tiene que hacer un encargado'
        using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public._booking_charge_void_guard() from public, anon, authenticated;

create trigger booking_charges_void_guard
  before update of voided_at on public.booking_charges
  for each row execute function public._booking_charge_void_guard();

-- Umbral del hotel (Configuración y paso 4 del asistente). null = sin regla de monto.
create or replace function public.set_hotel_charge_void_threshold(p_hotel_id uuid, p_cents integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.hotels where id = p_hotel_id) then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;
  if not (public.is_hotel_member(p_hotel_id) and public.has_permission(p_hotel_id, 'settings', 'manage')) then
    raise exception 'Permiso insuficiente para administrar la configuración' using errcode = 'insufficient_privilege';
  end if;
  if p_cents is not null and p_cents <= 0 then
    raise exception 'El monto tiene que ser mayor a cero' using errcode = 'check_violation';
  end if;
  update public.hotels
     set settings = case
       when p_cents is null then coalesce(settings, '{}'::jsonb) - 'charge_void_authorize_cents'
       else coalesce(settings, '{}'::jsonb) || jsonb_build_object('charge_void_authorize_cents', p_cents)
     end
   where id = p_hotel_id;
  perform public.log_audit(p_hotel_id, 'update', 'hotel_charge_void_threshold', p_hotel_id::text,
                           jsonb_build_object('cents', p_cents));
end;
$$;

revoke all on function public.set_hotel_charge_void_threshold(uuid, integer) from public, anon;
grant execute on function public.set_hotel_charge_void_threshold(uuid, integer) to authenticated;

-- ===========================================================================
-- 4) PIN: reemisión con motivo, visible una vez en «Mi estadía»
-- ===========================================================================
alter table public.bookings
  add column charge_pin_pending text,
  add column charge_pin_pending_at timestamptz;

comment on column public.bookings.charge_pin_pending is
  'PIN reemitido que el huésped todavía no vio en Mi estadía. No legible por authenticated; se borra al mostrarlo.';

revoke select (charge_pin_pending) on public.bookings from authenticated, anon;
grant select (charge_pin_pending_at) on public.bookings to authenticated;

create or replace function public._new_charge_pin()
returns text
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_bytes bytea := gen_random_bytes(4);
  v_num   bigint;
begin
  v_num := get_byte(v_bytes, 0)::bigint * 16777216
         + get_byte(v_bytes, 1)::bigint * 65536
         + get_byte(v_bytes, 2)::bigint * 256
         + get_byte(v_bytes, 3)::bigint;
  return lpad((v_num % 1000000)::text, 6, '0');
end;
$$;

revoke all on function public._new_charge_pin() from public, anon, authenticated;

-- Primera emisión (check-in): igual que antes, pero ya no reemite.
create or replace function public.issue_charge_pin(p_booking_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_pin     text;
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
  if not (public.is_platform_admin() or public.has_permission(v_booking.hotel_id, 'reception', 'operate')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  if v_booking.status not in ('confirmed', 'checked_in') then
    raise exception 'La reserva no admite código de cargo en este estado' using errcode = 'check_violation';
  end if;
  if v_booking.charge_pin_hash is not null then
    raise exception 'Esta reserva ya tiene código de cargo: reemitilo con motivo' using errcode = 'check_violation';
  end if;

  v_pin := public._new_charge_pin();
  update public.bookings
     set charge_pin_hash = encode(sha256(convert_to(v_booking.id::text || ':' || v_pin, 'UTF8')), 'hex'),
         charge_pin_failed_attempts = 0,
         charge_pin_locked_at = null
   where id = v_booking.id;

  perform public.log_audit(
    v_booking.hotel_id, 'issue_charge_pin', 'booking', v_booking.id::text,
    jsonb_build_object('code', v_booking.code, 'reissued', false)
  );
  return v_pin;
end;
$$;

-- El check-in emite el PIN solo si todavía no hay uno.
create or replace function public.check_in_booking(p_booking_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_pin     text;
begin
  select id, hotel_id, code, status, charge_pin_hash into v_booking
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
    raise exception 'Solo se puede hacer check-in de una reserva confirmada' using errcode = 'check_violation';
  end if;

  update public.bookings set status = 'checked_in' where id = p_booking_id;

  if v_booking.charge_pin_hash is null then
    v_pin := public.issue_charge_pin(p_booking_id);
  end if;

  perform public.log_audit(v_booking.hotel_id, 'check_in', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'from', v_booking.status, 'to', 'checked_in'));

  return v_pin;
end;
$$;

-- Reemisión: motivo obligatorio; el PIN no vuelve al empleado.
create or replace function public.reissue_charge_pin(p_booking_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_pin     text;
  v_reason  text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select id, hotel_id, code, status into v_booking
  from public.bookings where id = p_booking_id for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_hotel_member(v_booking.hotel_id)
          and public.has_permission(v_booking.hotel_id, 'reception', 'operate')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  if v_booking.status <> 'checked_in' then
    raise exception 'El código se reemite solo con huéspedes en casa' using errcode = 'check_violation';
  end if;
  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 200 then
    raise exception 'Indicá el motivo de la reemisión (entre 3 y 200 caracteres)' using errcode = 'check_violation';
  end if;

  v_pin := public._new_charge_pin();
  update public.bookings
     set charge_pin_hash = encode(sha256(convert_to(v_booking.id::text || ':' || v_pin, 'UTF8')), 'hex'),
         charge_pin_failed_attempts = 0,
         charge_pin_locked_at = null,
         charge_pin_pending = v_pin,
         charge_pin_pending_at = now()
   where id = v_booking.id;

  perform public.log_audit(
    v_booking.hotel_id, 'issue_charge_pin', 'booking', v_booking.id::text,
    jsonb_build_object('code', v_booking.code, 'reissued', true, 'reason', v_reason, 'delivery', 'mi_estadia')
  );
end;
$$;

revoke all on function public.reissue_charge_pin(uuid, text) from public, anon;
grant execute on function public.reissue_charge_pin(uuid, text) to authenticated;

-- «Mi estadía»: hay un PIN nuevo para ver (sin mostrarlo).
create or replace function public.stay_pin_pending(p_token uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.bookings b
    join public.hotels h on h.id = b.hotel_id
    where b.checkin_token = p_token
      and b.status = 'checked_in'
      and b.charge_pin_pending is not null
      and h.status = 'active'
  )
$$;

revoke all on function public.stay_pin_pending(uuid) from public;
grant execute on function public.stay_pin_pending(uuid) to anon, authenticated;

-- «Mi estadía»: muestra el PIN nuevo una sola vez y lo borra.
create or replace function public.reveal_stay_pin(p_token uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking record;
begin
  select b.id, b.hotel_id, b.code, b.charge_pin_pending into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.checkin_token = p_token
    and b.status = 'checked_in'
    and h.status = 'active'
  for update of b;

  if v_booking.id is null or v_booking.charge_pin_pending is null then
    return null;
  end if;

  update public.bookings set charge_pin_pending = null where id = v_booking.id;
  perform public.log_audit(v_booking.hotel_id, 'charge_pin_revealed', 'booking', v_booking.id::text,
                           jsonb_build_object('code', v_booking.code));
  return v_booking.charge_pin_pending;
end;
$$;

revoke all on function public.reveal_stay_pin(uuid) from public;
grant execute on function public.reveal_stay_pin(uuid) to anon, authenticated;
