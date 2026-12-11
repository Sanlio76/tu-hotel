-- 0068 · Cargos a la habitación con confirmación de adulto (configurable por hotel)
-- Política por hotel en hotels.settings.pos_charge_requires_adult (default false:
-- comportamiento actual, solo apellido del titular). Si está en true, create_pos_sale
-- (modo charge) y add_booking_charge exigen p_adult_confirmed = true: el empleado
-- confirma que un adulto responsable autorizó el consumo (presente o a distancia).
-- El cobro inmediato (paid) no se afecta. Default false preserva el comportamiento
-- de los hoteles que aceptan cargos pedidos por menores con el apellido.

drop function if exists public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text);
drop function if exists public.add_booking_charge(uuid, text, integer);

-- Configuración POS del hotel (settings.manage), auditada.
create or replace function public.set_hotel_pos_config(
  p_hotel_id             uuid,
  p_charge_requires_adult boolean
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
    'pos_charge_requires_adult', coalesce(p_charge_requires_adult, false)
  )
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'settings', p_hotel_id::text,
    jsonb_build_object(
      'pos_charge_requires_adult', coalesce(p_charge_requires_adult, false)
    )
  );
end;
$$;

comment on function public.set_hotel_pos_config(uuid, boolean) is
  'Guarda si los cargos a habitación requieren confirmación de un adulto. settings.manage. Audita.';

revoke all on function public.set_hotel_pos_config(uuid, boolean) from public, anon;
grant execute on function public.set_hotel_pos_config(uuid, boolean) to authenticated;

-- ===========================================================================
-- add_booking_charge con confirmación de adulto opcional obligatoria por hotel
-- ===========================================================================
create or replace function public.add_booking_charge(
  p_booking_id      uuid,
  p_description     text,
  p_amount_cents    integer,
  p_adult_confirmed boolean default false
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
  select b.id, b.hotel_id, b.code, b.status, h.settings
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
                       'adult_confirmed', coalesce(p_adult_confirmed, false))
  );

  return v_id;
end;
$$;

comment on function public.add_booking_charge(uuid, text, integer, boolean) is
  'Cargo manual a la cuenta de una reserva en curso. Si el hotel exige adulto, p_adult_confirmed debe ser true.';

revoke all on function public.add_booking_charge(uuid, text, integer, boolean) from public, anon;
grant execute on function public.add_booking_charge(uuid, text, integer, boolean) to authenticated;

-- ===========================================================================
-- create_pos_sale con confirmación de adulto (definición 0060 + política)
-- ===========================================================================
create or replace function public.create_pos_sale(
  p_hotel_id        uuid,
  p_point_id        uuid,
  p_items           jsonb,
  p_mode            text,
  p_payment_method  text default null,
  p_booking_id      uuid default null,
  p_guest_last_name text default null,
  p_adult_confirmed boolean default false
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

    select b.id, b.code, b.status, b.guest_id into v_booking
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
    v_expected := public.normalize_last_name(
      coalesce((regexp_match(coalesce(v_guest.full_name, ''), '([^\s]+)\s*$'))[1], '')
    );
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
    (hotel_id, point_id, number, status, payment_method, booking_id, total_cents, created_by)
  values
    (p_hotel_id, p_point_id, v_number,
     case when p_mode = 'paid' then 'paid' else 'charged' end,
     case when p_mode = 'paid' then p_payment_method else null end,
     case when p_mode = 'charge' then p_booking_id else null end,
     v_total, auth.uid())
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
                       'adult_confirmed', case when p_mode = 'charge' then coalesce(p_adult_confirmed, false) else null end)
  );

  return v_sale_id;
end;
$$;

comment on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean) is
  'Venta POS atómica: precios desde la base; modo paid o charge a habitación checked_in con apellido. Si el hotel exige adulto, p_adult_confirmed debe ser true.';

revoke all on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean) from public, anon;
grant execute on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean) to authenticated;
