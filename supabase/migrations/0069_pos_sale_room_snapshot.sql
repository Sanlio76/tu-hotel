-- 0069 · Foto de la habitación en la venta POS (ticket y buscador de ventas)
-- El ticket y la lista de ventas leían la habitación desde la reserva, pero un
-- usuario solo de Comercio (sin bookings.view) no puede leerla por RLS y el
-- ticket quedaba sin habitación. Se guarda en la venta, al momento de vender:
-- código de reserva, habitación(es) y apellido del titular. Las ventas
-- cargadas existentes se completan desde su reserva (backfill).

alter table public.pos_sales
  add column if not exists booking_code   text,
  add column if not exists room_code      text,
  add column if not exists guest_last_name text;

comment on column public.pos_sales.booking_code is
  'Código de la reserva cargada (foto al vender; para ticket y búsqueda sin leer bookings).';
comment on column public.pos_sales.room_code is
  'Habitación(es) de la reserva cargada al momento de la venta (foto).';
comment on column public.pos_sales.guest_last_name is
  'Apellido del titular de la reserva cargada al momento de la venta (foto).';

update public.pos_sales s
set booking_code = b.code,
    room_code = (
      select string_agg(r.code, ', ')
      from public.booking_rooms br
      join public.rooms r on r.id = br.room_id
      where br.booking_id = b.id
    ),
    guest_last_name = coalesce(
      (regexp_match(coalesce(g.full_name, ''), '([^\s]+)\s*$'))[1], ''
    )
from public.bookings b
left join public.guests g on g.id = b.guest_id
where s.booking_id = b.id
  and s.booking_code is null;

drop function if exists public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean);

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
                       'adult_confirmed', case when p_mode = 'charge' then coalesce(p_adult_confirmed, false) else null end)
  );

  return v_sale_id;
end;
$$;

comment on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean) is
  'Venta POS atómica: precios desde la base; charge a habitación checked_in con apellido y foto de habitación/reserva/apellido en la venta.';

revoke all on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean) from public, anon;
grant execute on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text, boolean) to authenticated;
