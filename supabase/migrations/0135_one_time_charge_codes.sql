-- 0135 · Paquete 26, paso M7: código de un solo uso para autorizar un pedido
-- a la habitación sin compartir el PIN del titular.
-- OJO: el paso pedía «0134», pero ese número ya es la corrección del layout
-- del acompañante (aplicada en M2); esta migración es la 0135.
--
-- Dinero: montos siempre en centavos enteros + currency. Nada de datos
-- reales. El código en claro (4 dígitos) se devuelve una sola vez al
-- titular; en la base solo queda el hash sha256(id:code). La tabla tiene
-- RLS sin acceso directo para anon/authenticated: todo pasa por funciones
-- SECURITY DEFINER. Función apagada por defecto por hotel
-- (settings.one_time_charge_codes_enabled).
--
-- IMPORTANTE: migración preparada el 15/12/2026. Aplicarla en el entorno
-- compartido requiere autorización del responsable (como en M2/M3).

create table if not exists public.room_charge_one_time_codes (
  id                uuid primary key default gen_random_uuid(),
  hotel_id          uuid not null references public.hotels (id) on delete cascade,
  booking_id        uuid not null references public.bookings (id) on delete cascade,
  companion_id      uuid references public.guest_portal_companions (id) on delete set null,
  code_hash         text not null,
  max_amount_cents  integer check (max_amount_cents is null or max_amount_cents > 0),
  currency          text not null default 'ARS' check (char_length(currency) = 3),
  expires_at        timestamptz not null,
  used_at           timestamptz,
  used_charge_id    uuid references public.booking_charges (id) on delete set null,
  revoked_at        timestamptz,
  created_at        timestamptz not null default now()
);

comment on table public.room_charge_one_time_codes is
  'Códigos de un solo uso (4 dígitos, hash salado) que el titular autoriza para un cargo a su habitación. El código en claro nunca se guarda.';

create index if not exists room_charge_one_time_codes_booking_idx
  on public.room_charge_one_time_codes (booking_id, created_at);

alter table public.room_charge_one_time_codes enable row level security;
revoke all on public.room_charge_one_time_codes from public, anon, authenticated;

alter table public.booking_charges
  add column if not exists one_time_code_id uuid
    references public.room_charge_one_time_codes (id) on delete set null;

comment on column public.booking_charges.one_time_code_id is
  'Código de un solo uso con el que el titular autorizó este cargo (M7); null si fue con el PIN o sin código.';

-- Configuración por hotel: encendido, vencimiento (30–240 min, defecto 120)
-- y tope de monto por código en centavos (null = sin tope).
create or replace function public.set_hotel_one_time_charge_code_config(
  p_hotel_id   uuid,
  p_enabled    boolean,
  p_ttl_minutes integer,
  p_max_cents  integer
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

  if p_ttl_minutes is null or p_ttl_minutes < 30 or p_ttl_minutes > 240 then
    raise exception 'El vencimiento debe estar entre 30 y 240 minutos' using errcode = 'check_violation';
  end if;

  if p_max_cents is not null and p_max_cents <= 0 then
    raise exception 'El tope de monto debe ser mayor a cero (o vacío para sin tope)'
      using errcode = 'check_violation';
  end if;

  update public.hotels
  set settings = coalesce(settings, '{}'::jsonb)
    || jsonb_build_object(
         'one_time_charge_codes_enabled', coalesce(p_enabled, false),
         'one_time_charge_code_ttl_minutes', p_ttl_minutes,
         'one_time_charge_code_max_cents', p_max_cents
       )
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'settings', p_hotel_id::text,
    jsonb_build_object(
      'one_time_charge_codes_enabled', coalesce(p_enabled, false),
      'one_time_charge_code_ttl_minutes', p_ttl_minutes,
      'one_time_charge_code_max_cents', p_max_cents
    )
  );
end;
$$;

comment on function public.set_hotel_one_time_charge_code_config(uuid, boolean, integer, integer) is
  'Configura los códigos de un solo uso del hotel (apagado por defecto): encendido, vencimiento 30–240 min y tope en centavos (null = sin tope). settings.manage.';

revoke all on function public.set_hotel_one_time_charge_code_config(uuid, boolean, integer, integer) from public, anon;
grant execute on function public.set_hotel_one_time_charge_code_config(uuid, boolean, integer, integer) to authenticated;

-- Código nuevo de 4 dígitos (mismo criterio que _new_charge_pin, módulo 10000).
create or replace function public._new_one_time_code()
returns text
language plpgsql
volatile
set search_path = public, extensions, pg_temp
as $$
declare
  v_bytes bytea := gen_random_bytes(4);
  v_num   bigint;
begin
  v_num := get_byte(v_bytes, 0)::bigint * 16777216
         + get_byte(v_bytes, 1)::bigint * 65536
         + get_byte(v_bytes, 2)::bigint * 256
         + get_byte(v_bytes, 3)::bigint;
  return lpad((v_num % 10000)::text, 4, '0');
end;
$$;

revoke all on function public._new_one_time_code() from public, anon, authenticated;

-- Busca el código activo que coincide (hash salado por fila) para una reserva.
-- Solo lo llaman las funciones de cargos (SECURITY DEFINER).
create or replace function public._find_one_time_code(
  p_booking_id uuid,
  p_code       text
)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.id
  from public.room_charge_one_time_codes c
  where c.booking_id = p_booking_id
    and c.used_at is null
    and c.revoked_at is null
    and c.expires_at > now()
    and c.code_hash = encode(
          sha256(convert_to(c.id::text || ':' || btrim(p_code), 'UTF8')), 'hex')
  limit 1
$$;

revoke all on function public._find_one_time_code(uuid, text) from public, anon, authenticated;

-- Reclamo atómico del código junto con el cargo: solo pasa si sigue activo
-- y el monto no supera el tope. Si devuelve false, el llamador aborta y la
-- transacción deshace el cargo (dos usos simultáneos → solo uno pasa).
create or replace function public._claim_one_time_code(
  p_code_id      uuid,
  p_booking_id   uuid,
  p_hotel_id     uuid,
  p_amount_cents integer,
  p_charge_id    uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ok boolean := false;
begin
  update public.room_charge_one_time_codes c
     set used_at = now(),
         used_charge_id = p_charge_id
   where c.id = p_code_id
     and c.booking_id = p_booking_id
     and c.hotel_id = p_hotel_id
     and c.used_at is null
     and c.revoked_at is null
     and c.expires_at > now()
     and (c.max_amount_cents is null or p_amount_cents <= c.max_amount_cents)
  returning true into v_ok;
  return coalesce(v_ok, false);
end;
$$;

revoke all on function public._claim_one_time_code(uuid, uuid, uuid, integer, uuid) from public, anon, authenticated;

-- El titular crea un código de un solo uso (para un acompañante o para
-- cualquiera de su grupo). Devuelve el código en claro UNA sola vez.
create or replace function public.create_one_time_charge_code(
  p_titular_token uuid,
  p_companion_id  uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_booking record;
  v_code    text;
  v_id      uuid := gen_random_uuid();
  v_ttl     integer;
  v_max     integer;
  v_expires timestamptz;
begin
  select b.id, b.hotel_id, b.code, b.status, h.currency, h.settings
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.checkin_token = p_titular_token
    and h.status = 'active'
    and h.published = true
  for update of b;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not coalesce(nullif(v_booking.settings->>'one_time_charge_codes_enabled', '')::boolean, false) then
    raise exception 'Los códigos de un solo uso están apagados en este hotel'
      using errcode = 'check_violation';
  end if;

  if v_booking.status <> 'checked_in' then
    raise exception 'Los códigos de un solo uso se crean con la estadía en curso'
      using errcode = 'check_violation';
  end if;

  if p_companion_id is not null and not exists (
    select 1 from public.guest_portal_companions c
    where c.id = p_companion_id
      and c.booking_id = v_booking.id
      and c.revoked_at is null
      and c.expires_at > now()
  ) then
    raise exception 'Ese acompañante ya no tiene un enlace válido' using errcode = 'check_violation';
  end if;

  v_ttl := case
    when v_booking.settings->>'one_time_charge_code_ttl_minutes' ~ '^[0-9]+$'
      then least(240, greatest(30, (v_booking.settings->>'one_time_charge_code_ttl_minutes')::integer))
    else 120
  end;
  v_max := case
    when v_booking.settings->>'one_time_charge_code_max_cents' ~ '^[0-9]+$'
         and (v_booking.settings->>'one_time_charge_code_max_cents')::integer > 0
      then (v_booking.settings->>'one_time_charge_code_max_cents')::integer
    else null
  end;
  v_expires := now() + make_interval(mins => v_ttl);
  v_code := public._new_one_time_code();

  insert into public.room_charge_one_time_codes
    (id, hotel_id, booking_id, companion_id, code_hash, max_amount_cents, currency, expires_at)
  values
    (v_id, v_booking.hotel_id, v_booking.id, p_companion_id,
     encode(sha256(convert_to(v_id::text || ':' || v_code, 'UTF8')), 'hex'),
     v_max, coalesce(nullif(v_booking.currency, ''), 'ARS'), v_expires);

  perform public.log_audit(
    v_booking.hotel_id, 'create', 'one_time_charge_code', v_booking.id::text,
    jsonb_build_object(
      'booking', v_booking.code,
      'companion_id', p_companion_id,
      'authorized_by', 'titular',
      'expires_at', v_expires,
      'ttl_minutes', v_ttl,
      'max_amount_cents', v_max,
      'currency', coalesce(nullif(v_booking.currency, ''), 'ARS')
    )
  );

  return jsonb_build_object(
    'id', v_id,
    'code', v_code,
    'expires_at', v_expires,
    'max_amount_cents', v_max,
    'currency', coalesce(nullif(v_booking.currency, ''), 'ARS'),
    'companion_id', p_companion_id
  );
end;
$$;

comment on function public.create_one_time_charge_code(uuid, uuid) is
  'Crea un código de un solo uso (4 dígitos) desde el token del titular. Devuelve el código en claro una sola vez; solo se guarda el hash.';

revoke all on function public.create_one_time_charge_code(uuid, uuid) from public, anon;
grant execute on function public.create_one_time_charge_code(uuid, uuid) to anon, authenticated;

-- El titular anula un código propio todavía sin usar.
create or replace function public.revoke_one_time_charge_code(
  p_titular_token uuid,
  p_code_id       uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_ok      boolean := false;
begin
  select b.id, b.hotel_id, b.code
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.checkin_token = p_titular_token
    and h.status = 'active'
    and h.published = true
  for update of b;

  if v_booking.id is null then
    return jsonb_build_object('revoked', false);
  end if;

  update public.room_charge_one_time_codes
     set revoked_at = now()
   where id = p_code_id
     and booking_id = v_booking.id
     and used_at is null
     and revoked_at is null
  returning true into v_ok;

  if coalesce(v_ok, false) then
    perform public.log_audit(
      v_booking.hotel_id, 'revoke', 'one_time_charge_code', v_booking.id::text,
      jsonb_build_object('booking', v_booking.code, 'code_id', p_code_id)
    );
  end if;

  return jsonb_build_object('revoked', coalesce(v_ok, false));
end;
$$;

comment on function public.revoke_one_time_charge_code(uuid, uuid) is
  'Anula un código de un solo uso propio sin usar. Devuelve {revoked:boolean}.';

revoke all on function public.revoke_one_time_charge_code(uuid, uuid) from public, anon;
grant execute on function public.revoke_one_time_charge_code(uuid, uuid) to anon, authenticated;

-- Códigos activos del titular (sin mostrar ningún código, solo metadatos).
create or replace function public.list_one_time_charge_codes(p_titular_token uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_today   date;
begin
  select b.id, b.check_out, h.timezone
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.checkin_token = p_titular_token
    and h.status = 'active'
    and h.published = true;

  if v_booking.id is null then
    return '[]'::jsonb;
  end if;

  v_today := (now() at time zone v_booking.timezone)::date;
  if v_today > v_booking.check_out + 7 then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'companion_id', c.companion_id,
        'companion_label', comp.label,
        'max_amount_cents', c.max_amount_cents,
        'currency', c.currency,
        'expires_at', c.expires_at,
        'created_at', c.created_at
      ) order by c.created_at desc
    )
    from public.room_charge_one_time_codes c
    left join public.guest_portal_companions comp on comp.id = c.companion_id
    where c.booking_id = v_booking.id
      and c.used_at is null
      and c.revoked_at is null
      and c.expires_at > now()
  ), '[]'::jsonb);
end;
$$;

comment on function public.list_one_time_charge_codes(uuid) is
  'Códigos de un solo uso activos de la reserva del titular, sin códigos (solo metadatos).';

revoke all on function public.list_one_time_charge_codes(uuid) from public;
grant execute on function public.list_one_time_charge_codes(uuid) to anon, authenticated;

-- ===========================================================================
-- add_booking_charge y create_pos_sale: PIN o código de un solo uso (base 0111)
-- ===========================================================================
drop function if exists public.add_booking_charge(uuid, text, integer, boolean, text, text, text, text);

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
  v_requires_pin boolean;
  v_one_time_id uuid := null;
  v_verified_by text := null;
  v_code_max integer;
  v_code_currency text;
  v_code_companion uuid;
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

  v_requires_pin := coalesce(nullif(v_booking.settings->>'pos_charge_requires_pin', '')::boolean, false);
  if v_requires_pin or (p_charge_pin is not null and btrim(p_charge_pin) <> '') then
    if v_booking.charge_pin_locked_at is not null then
      -- Centinela de bloqueo (ver encabezado): sin excepción para que el registro persista.
      return '00000000-0000-4000-8000-000000000002'::uuid;
    end if;
    if p_charge_pin is null or btrim(p_charge_pin) = '' then
      raise exception 'Este hotel requiere el código de cargo de la habitación'
        using errcode = 'check_violation';
    end if;
    if v_booking.charge_pin_hash is not null
       and encode(sha256(convert_to(v_booking.id::text || ':' || btrim(p_charge_pin), 'UTF8')), 'hex')
           = v_booking.charge_pin_hash then
      v_verified_by := 'pin';
    else
      -- Código de un solo uso del titular (M7): vale como el PIN, una sola vez.
      if coalesce(nullif(v_booking.settings->>'one_time_charge_codes_enabled', '')::boolean, false) then
        v_one_time_id := public._find_one_time_code(v_booking.id, btrim(p_charge_pin));
        if v_one_time_id is not null then
          v_verified_by := 'one_time';
        end if;
      end if;
      if v_verified_by is null then
        if v_requires_pin and v_booking.charge_pin_hash is null then
          raise exception 'Esta habitación todavía no tiene código de cargo: emitilo desde Recepción'
            using errcode = 'check_violation';
        end if;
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
     requested_by, request_channel, request_note, one_time_code_id)
  values
    (v_booking.hotel_id, v_booking.id, 'manual', trim(p_description), p_amount_cents, auth.uid(),
     p_requested_by, p_request_channel, nullif(btrim(coalesce(p_request_note, '')), ''), v_one_time_id)
  returning id into v_id;

  if v_verified_by = 'one_time' then
    select max_amount_cents, currency, companion_id
      into v_code_max, v_code_currency, v_code_companion
      from public.room_charge_one_time_codes where id = v_one_time_id;
    if v_code_max is not null and p_amount_cents > v_code_max then
      raise exception 'El monto supera el tope de este código de un solo uso'
        using errcode = 'check_violation';
    end if;
    if not public._claim_one_time_code(v_one_time_id, v_booking.id, v_booking.hotel_id, p_amount_cents, v_id) then
      raise exception 'El código de un solo uso ya no está disponible'
        using errcode = 'check_violation';
    end if;
    perform public.log_audit(
      v_booking.hotel_id, 'one_time_code_used', 'one_time_charge_code', v_one_time_id::text,
      jsonb_build_object('booking', v_booking.code, 'amount_cents', p_amount_cents,
                         'currency', v_code_currency, 'charge_id', v_id,
                         'companion_id', v_code_companion, 'authorized_by', 'titular',
                         'used_by', auth.uid()::text)
    );
  end if;

  if v_verified_by is not null and v_booking.charge_pin_failed_attempts > 0 then
    update public.bookings
    set charge_pin_failed_attempts = 0, charge_pin_locked_at = null
    where id = v_booking.id;
  end if;

  perform public.log_audit(
    v_booking.hotel_id, 'create', 'booking_charge', v_id::text,
    jsonb_build_object('booking', v_booking.code, 'description', trim(p_description),
                       'amount_cents', p_amount_cents, 'source', 'manual',
                       'adult_confirmed', coalesce(p_adult_confirmed, false),
                       'requested_by', p_requested_by, 'request_channel', p_request_channel,
                       'charge_pin_verified',
                         v_verified_by = 'pin',
                        'charge_verified_by', v_verified_by,
                        'one_time_code_id', v_one_time_id)
  );

  return v_id;
end;
$$;

comment on function public.add_booking_charge(uuid, text, integer, boolean, text, text, text, text) is
  'Cargo manual: PIN o código de un solo uso del titular según el hotel (0072+M7) y quién pidió/canal obligatorios (D-189).';

revoke all on function public.add_booking_charge(uuid, text, integer, boolean, text, text, text, text) from public, anon;
grant execute on function public.add_booking_charge(uuid, text, integer, boolean, text, text, text, text) to authenticated;

drop function if exists public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean, text, text, text, text);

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
  v_requires_pin boolean;
  v_one_time_id uuid := null;
  v_verified_by text := null;
  v_code_max integer;
  v_code_currency text;
  v_code_companion uuid;
  v_charge_id uuid;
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

    v_requires_pin := coalesce(nullif(v_hotel.settings->>'pos_charge_requires_pin', '')::boolean, false);
    if v_requires_pin or (p_charge_pin is not null and btrim(p_charge_pin) <> '') then
      if v_booking.charge_pin_locked_at is not null then
        return '00000000-0000-4000-8000-000000000002'::uuid;
      end if;
      if p_charge_pin is null or btrim(p_charge_pin) = '' then
        raise exception 'Este hotel requiere el código de cargo de la habitación'
          using errcode = 'check_violation';
      end if;
      if v_booking.charge_pin_hash is not null
         and encode(sha256(convert_to(v_booking.id::text || ':' || btrim(p_charge_pin), 'UTF8')), 'hex')
             = v_booking.charge_pin_hash then
        v_verified_by := 'pin';
      else
        -- Código de un solo uso del titular (M7): vale como el PIN, una sola vez.
        if coalesce(nullif(v_hotel.settings->>'one_time_charge_codes_enabled', '')::boolean, false) then
          v_one_time_id := public._find_one_time_code(v_booking.id, btrim(p_charge_pin));
          if v_one_time_id is not null then
            v_verified_by := 'one_time';
          end if;
        end if;
        if v_verified_by is null then
          if v_requires_pin and v_booking.charge_pin_hash is null then
            raise exception 'Esta habitación todavía no tiene código de cargo: emitilo desde Recepción'
              using errcode = 'check_violation';
          end if;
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

  if v_verified_by = 'one_time' then
    select max_amount_cents, currency, companion_id
      into v_code_max, v_code_currency, v_code_companion
      from public.room_charge_one_time_codes where id = v_one_time_id;
    if v_code_max is not null and v_total > v_code_max then
      raise exception 'El monto supera el tope de este código de un solo uso'
        using errcode = 'check_violation';
    end if;
  end if;

  if p_mode = 'charge' and v_verified_by is not null then
    if v_booking.charge_pin_failed_attempts > 0 then
      update public.bookings
      set charge_pin_failed_attempts = 0, charge_pin_locked_at = null
      where id = v_booking.id;
    end if;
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
       requested_by, request_channel, request_note, one_time_code_id)
    values
      (p_hotel_id, p_booking_id, 'pos', v_sale_id,
       'Venta POS N° ' || v_number || ' (' || v_point.name || ')',
       v_total, auth.uid(),
       p_requested_by, p_request_channel, nullif(btrim(coalesce(p_request_note, '')), ''), v_one_time_id)
    returning id into v_charge_id;

    if v_verified_by = 'one_time' then
      if not public._claim_one_time_code(v_one_time_id, v_booking.id, p_hotel_id, v_total, v_charge_id) then
        raise exception 'El código de un solo uso ya no está disponible'
          using errcode = 'check_violation';
      end if;
      perform public.log_audit(
        p_hotel_id, 'one_time_code_used', 'one_time_charge_code', v_one_time_id::text,
        jsonb_build_object('booking', v_booking_code, 'amount_cents', v_total,
                           'currency', v_code_currency, 'charge_id', v_charge_id,
                           'sale_id', v_sale_id,
                           'companion_id', v_code_companion, 'authorized_by', 'titular',
                           'used_by', auth.uid()::text)
      );
    end if;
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
                         case when p_mode = 'charge' then (v_verified_by = 'pin') else null end,
                        'charge_verified_by', case when p_mode = 'charge' then v_verified_by else null end,
                        'one_time_code_id', case when p_mode = 'charge' then v_one_time_id else null end)
  );

  return v_sale_id;
end;
$$;

comment on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean, text, text, text, text) is
  'Venta POS atómica: PIN o código de un solo uso del titular y adulto según el hotel (0072+M7); al cargar a la habitación, cualquier apellido del titular y quién pidió/canal obligatorios (D-189).';

revoke all on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean, text, text, text, text) from public, anon;
grant execute on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean, text, text, text, text) to authenticated;

-- ===========================================================================
-- Portal del huésped: configuración de códigos y cargo autorizado en consumos
-- ===========================================================================
-- Portal del huésped: suma guest_portal_layout al hotel (0129/0130/0131 igual).
create or replace function public.guest_portal_info(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_today   date;
  v_in_stay boolean;
  v_charges jsonb;
begin
  select b.id, b.hotel_id, b.code, b.check_in, b.check_out, b.adults, b.children,
         b.status, b.total_cents, b.deposit_cents, b.charge_pin_hash, h.name as hotel_name,
         h.slug as hotel_slug, h.timezone, h.settings, h.contact
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.checkin_token = p_token
    and h.status = 'active'
    and h.published = true;

  if v_booking.id is null then
    return jsonb_build_object('ok', false);
  end if;

  v_today := (now() at time zone v_booking.timezone)::date;

  if v_today > v_booking.check_out + 7 then
    return jsonb_build_object('ok', false);
  end if;

  v_in_stay := v_today >= v_booking.check_in and v_today <= v_booking.check_out;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'description', c.description,
      'amount_cents', c.amount_cents,
      'source', c.source,
      'created_at', c.created_at,
       'one_time_code_id', c.one_time_code_id
    ) order by c.created_at
  ), '[]'::jsonb)
  into v_charges
  from public.booking_charges c
  where c.booking_id = v_booking.id and c.voided_at is null;

  return jsonb_build_object(
    'ok', true,
    'hotel', jsonb_build_object(
      'id', v_booking.hotel_id,
      'name', v_booking.hotel_name,
      'slug', v_booking.hotel_slug,
      'timezone', v_booking.timezone,
      'address', nullif(v_booking.settings->>'legal_address', ''),
      'whatsapp', nullif(v_booking.contact->>'whatsapp', ''),
      'email', nullif(v_booking.contact->>'email', ''),
      'arrival_instructions', nullif(v_booking.settings->>'arrival_instructions', ''),
      'guest_portal_layout', v_booking.settings -> 'guest_portal_layout',
      'one_time_charge_codes_enabled', coalesce(nullif(v_booking.settings->>'one_time_charge_codes_enabled', '')::boolean, false),
      'one_time_charge_code_ttl_minutes', case when v_booking.settings->>'one_time_charge_code_ttl_minutes' ~ '^[0-9]+$' then (v_booking.settings->>'one_time_charge_code_ttl_minutes')::integer else 120 end,
      'one_time_charge_code_max_cents', case when v_booking.settings->>'one_time_charge_code_max_cents' ~ '^[0-9]+$' then (v_booking.settings->>'one_time_charge_code_max_cents')::integer else null end,
      'wifi_ssid', case when v_in_stay then nullif(v_booking.settings->>'wifi_ssid', '') else null end,
      'wifi_password', case when v_in_stay then nullif(v_booking.settings->>'wifi_password', '') else null end
    ),
    'booking', jsonb_build_object(
      'code', v_booking.code,
      'check_in', v_booking.check_in,
      'check_out', v_booking.check_out,
      'adults', v_booking.adults,
      'children', v_booking.children,
      'status', v_booking.status,
      'total_cents', v_booking.total_cents,
      'deposit_cents', v_booking.deposit_cents,
      'has_charge_pin', v_booking.charge_pin_hash is not null,
      'paid_cents', coalesce((
        select sum(amount_cents) from public.payments where booking_id = v_booking.id
      ), 0),
      'balance_cents', v_booking.total_cents
        + coalesce((select sum(amount_cents) from public.booking_charges where booking_id = v_booking.id and voided_at is null), 0)
        - coalesce((select sum(amount_cents) from public.payments where booking_id = v_booking.id), 0),
      'room_codes', coalesce((
        select jsonb_agg(r.code order by r.sort_order, r.code)
        from public.booking_rooms br
        join public.rooms r on r.id = br.room_id
        where br.booking_id = v_booking.id
      ), '[]'::jsonb)
    ),
    'charges', v_charges
  );
end;
$$;

comment on function public.guest_portal_info(uuid) is
  'Portal del huésped por token: reserva (incl. has_charge_pin y guest_portal_layout), wifi solo en estadía, consumos y saldo. Vence 7 días tras el check-out.';

revoke all on function public.guest_portal_info(uuid) from public;
grant execute on function public.guest_portal_info(uuid) to anon, authenticated;
