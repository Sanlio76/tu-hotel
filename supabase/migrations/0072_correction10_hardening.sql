-- 0072 · Corrección 10: PIN endurecido, check-out con saldo en la base y rol Administrador protegido
-- 1) PIN: aleatoriedad con gen_random_bytes (pgcrypto); el hash y el estado de
--    bloqueo NO son legibles para authenticated (SELECT por columnas sin esas
--    columnas; solo las funciones SECURITY DEFINER los leen). Intentos: cada
--    PIN incorrecto suma un intento (auditoría charge_pin_failed, sin el PIN);
--    a los 5 fallos se bloquea y solo se desbloquea reemitiendo. Como un RAISE
--    haría rollback del intento, el fallo devuelve un UUID centinela (el
--    llamador confirma la transacción y el intento queda registrado):
--    ...0001 = PIN incorrecto, ...0002 = PIN bloqueado.
-- 2) check_out_booking(p_booking_id, p_balance_reason): con saldo > 0 exige
--    motivo y audita check_out_with_balance en la misma función.
-- 3) set_membership_roles: asignar o quitar el rol hotel_admin solo lo puede
--    hacer un admin de plataforma o un Administrador del hotel de ese hotel.

create extension if not exists pgcrypto;

alter table public.bookings
  add column if not exists charge_pin_failed_attempts integer not null default 0
    check (charge_pin_failed_attempts >= 0),
  add column if not exists charge_pin_locked_at timestamptz;

comment on column public.bookings.charge_pin_failed_attempts is
  'Intentos fallidos seguidos del PIN de cargo. No legible por authenticated.';
comment on column public.bookings.charge_pin_locked_at is
  'Momento de bloqueo del PIN (5 fallos). Solo se limpia al reemitir. No legible por authenticated.';

-- SELECT por columnas SIN el hash ni el estado de bloqueo: el resto igual que antes.
revoke select on public.bookings from authenticated, anon;
do $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(column_name), ', ')
    into v_cols
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'bookings'
    and column_name <> 'charge_pin_hash';
  execute 'grant select (' || v_cols || ') on public.bookings to authenticated';
end $$;

-- Emisión/reemisión con aleatoriedad criptográfica; reinicia intentos y bloqueo.
create or replace function public.issue_charge_pin(p_booking_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_pin     text;
  v_bytes   bytea;
  v_num     bigint;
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
  v_bytes := gen_random_bytes(4);
  v_num := get_byte(v_bytes, 0)::bigint * 16777216
         + get_byte(v_bytes, 1)::bigint * 65536
         + get_byte(v_bytes, 2)::bigint * 256
         + get_byte(v_bytes, 3)::bigint;
  v_pin := lpad((v_num % 1000000)::text, 6, '0');

  update public.bookings
  set charge_pin_hash = encode(
        sha256(convert_to(v_booking.id::text || ':' || v_pin, 'UTF8')),
        'hex'
      ),
      charge_pin_failed_attempts = 0,
      charge_pin_locked_at = null
  where id = v_booking.id;

  perform public.log_audit(
    v_booking.hotel_id, 'issue_charge_pin', 'booking', v_booking.id::text,
    jsonb_build_object('code', v_booking.code, 'reissued', v_reissued)
  );

  return v_pin;
end;
$$;

comment on function public.issue_charge_pin(uuid) is
  'Genera (o reemite) el PIN de cargo con gen_random_bytes, reinicia intentos/bloqueo y lo devuelve una sola vez. recepción.operate.';

revoke all on function public.issue_charge_pin(uuid) from public, anon;
grant execute on function public.issue_charge_pin(uuid) to authenticated;

-- ===========================================================================
-- add_booking_charge: política de adulto/PIN con bloqueo por intentos (0070 + bloqueo)
-- ===========================================================================
drop function if exists public.add_booking_charge(uuid, text, integer, boolean, text);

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
  'Cargo manual con PIN de estadía si el hotel lo exige: incorrecto devuelve centinela ...0001 y registra el intento; bloqueado ...0002. Acierto reinicia el contador.';

revoke all on function public.add_booking_charge(uuid, text, integer, boolean, text) from public, anon;
grant execute on function public.add_booking_charge(uuid, text, integer, boolean, text) to authenticated;

-- ===========================================================================
-- create_pos_sale: misma política de PIN con bloqueo (0070 + bloqueo)
-- ===========================================================================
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
  'Venta POS atómica con PIN de estadía si el hotel lo exige: incorrecto devuelve centinela ...0001 y registra el intento; bloqueado ...0002.';

revoke all on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean, text) from public, anon;
grant execute on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean, text) to authenticated;

-- ===========================================================================
-- check_out_booking con saldo controlado en la base (motivo obligatorio)
-- ===========================================================================
drop function if exists public.check_out_booking(uuid);

create function public.check_out_booking(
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

  v_balance := public.booking_balance(p_booking_id);
  if v_balance > 0 and char_length(trim(coalesce(p_balance_reason, ''))) < 2 then
    raise exception 'Queda un saldo pendiente. Escribí el motivo para continuar igual con el check-out.'
      using errcode = 'check_violation';
  end if;

  update public.bookings set status = 'checked_out' where id = p_booking_id;
  update public.booking_rooms set status = 'cancelled' where booking_id = p_booking_id;

  perform public.log_audit(v_booking.hotel_id, 'check_out', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'from', v_booking.status, 'to', 'checked_out'));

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
  'Check-out con saldo controlado en la base: saldo > 0 exige motivo y audita check_out_with_balance.';

revoke all on function public.check_out_booking(uuid, text) from public, anon;
grant execute on function public.check_out_booking(uuid, text) to authenticated;

-- ===========================================================================
-- set_membership_roles: el rol Administrador del hotel solo lo asigna/quita
-- un admin de plataforma o un Administrador del hotel de ese hotel
-- ===========================================================================
create or replace function public.set_membership_roles(
  p_membership_id uuid,
  p_role_codes    text[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_membership record;
  v_roles     text[];
  v_has_admin_before boolean;
  v_actor_is_hotel_admin boolean;
begin
  select * into v_membership from public.memberships where id = p_membership_id for update;

  if v_membership.id is null then
    raise exception 'Membresía no encontrada' using errcode = 'no_data_found';
  end if;

  if not (
    public.is_platform_admin()
    or public.has_permission(v_membership.hotel_id, 'staff', 'manage')
  ) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if auth.uid() = v_membership.user_id and not public.is_platform_admin() then
    raise exception 'No podés cambiar tus propios roles' using errcode = 'insufficient_privilege';
  end if;

  if array_length(coalesce(p_role_codes, array[]::text[]), 1) is null
     or coalesce(array_length(p_role_codes, 1), 0) = 0 then
    raise exception 'Asigná al menos un rol' using errcode = 'check_violation';
  end if;

  -- Valida que todos los códigos existan como roles de este hotel.
  if exists (
    select 1
    from unnest(p_role_codes) as requested(code)
    where not exists (
      select 1 from public.roles r
      where r.hotel_id = v_membership.hotel_id and r.code = requested.code
    )
  ) then
    raise exception 'Rol desconocido para este hotel' using errcode = 'check_violation';
  end if;

  select coalesce(array_agg(distinct code), array[]::text[]) into v_roles
  from unnest(p_role_codes) as code;

  -- El rol Administrador del hotel (asignarlo o quitarlo) solo para admin de
  -- plataforma o para quien ya es Administrador del hotel en este hotel.
  select exists (
    select 1
    from public.membership_roles mr
    join public.roles r on r.id = mr.role_id
    where mr.membership_id = p_membership_id and r.code = 'hotel_admin'
  ) or (
    not exists (
      select 1 from public.membership_roles mr2 where mr2.membership_id = p_membership_id
    )
    and exists (
      select 1 from public.roles r
      where r.id = v_membership.role_id and r.code = 'hotel_admin'
    )
  ) into v_has_admin_before;

  select exists (
    select 1
    from public.memberships m
    join public.roles r on r.code = 'hotel_admin'
    join public.membership_roles mr on mr.membership_id = m.id and mr.role_id = r.id
    where m.user_id = auth.uid()
      and m.hotel_id = v_membership.hotel_id
      and m.status = 'active'
  ) or exists (
    select 1
    from public.memberships m
    join public.roles r on r.id = m.role_id and r.code = 'hotel_admin'
    where m.user_id = auth.uid()
      and m.hotel_id = v_membership.hotel_id
      and m.status = 'active'
      and not exists (
        select 1 from public.membership_roles mr2 where mr2.membership_id = m.id
      )
  ) into v_actor_is_hotel_admin;

  if ('hotel_admin' = any (v_roles) or v_has_admin_before)
     and not public.is_platform_admin()
     and not v_actor_is_hotel_admin then
    raise exception 'Solo un administrador del hotel puede asignar o quitar el rol Administrador del hotel'
      using errcode = 'insufficient_privilege';
  end if;

  delete from public.membership_roles where membership_id = p_membership_id;

  insert into public.membership_roles (membership_id, hotel_id, user_id, role_id)
  select p_membership_id, v_membership.hotel_id, v_membership.user_id, r.id
  from public.roles r
  where r.hotel_id = v_membership.hotel_id and r.code = any (v_roles);

  -- El primario queda como el primero de la lista (compatibilidad de listados).
  update public.memberships
  set role_id = (
    select r.id from public.roles r
    where r.hotel_id = v_membership.hotel_id and r.code = v_roles[1]
  )
  where id = p_membership_id;

  perform public.log_audit(
    v_membership.hotel_id, 'update', 'membership_roles', p_membership_id::text,
    jsonb_build_object('user_id', v_membership.user_id, 'roles', to_jsonb(v_roles))
  );
end;
$$;

comment on function public.set_membership_roles(uuid, text[]) is
  'Reemplaza los roles de una membresía. Asignar/quitar hotel_admin solo admin de plataforma o Administrador del hotel. Audita.';

revoke all on function public.set_membership_roles(uuid, text[]) from public, anon;
grant execute on function public.set_membership_roles(uuid, text[]) to authenticated;

notify pgrst, 'reload schema';
