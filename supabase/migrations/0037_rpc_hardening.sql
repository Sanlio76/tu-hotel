-- 0037 · Endurecimiento de RPCs expuestas (auditoría 8.16, S-01…S-04)
-- 1) create_web_booking deja de aceptar p_ip: la IP se deriva de las cabeceras
--    de la petición, no del llamador.
-- 2) booking_balance y room_occupancy comprueban hotel y permiso.
-- 3) expire_pending_bookings() deja de ser ejecutable por usuarios autenticados;
--    se añade un wrapper por hotel.

-- ---------------------------------------------------------------------------
-- IP confiable leída dentro de la base de datos
-- ---------------------------------------------------------------------------
create or replace function public.trusted_ip_from_headers()
returns text
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_headers jsonb;
  v_header  text;
  v_ip      text;
begin
  -- PostgREST publica las cabeceras en request.headers. Fuera de la plataforma
  -- (por ejemplo en tests) la GUC puede no existir: fail-open, como en la app.
  v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  if v_headers is null then
    return null;
  end if;

  -- La plataforma fija el nombre en app.trusted_ip_header; por defecto Netlify.
  -- Nunca se lee x-forwarded-for: lo puede inventar el cliente.
  v_header := nullif(btrim(coalesce(current_setting('app.trusted_ip_header', true), '')), '');
  if v_header is null then
    v_header := 'x-nf-client-connection-ip';
  end if;

  v_ip := nullif(btrim(v_headers ->> v_header), '');
  if v_ip is null or length(v_ip) > 64 or v_ip ~ '[[:space:],;]' then
    return null;
  end if;

  begin
    perform v_ip::inet;
  exception when others then
    return null;
  end;

  return lower(v_ip);
end;
$$;

revoke all on function public.trusted_ip_from_headers() from public;
grant execute on function public.trusted_ip_from_headers() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- S-01 · Solicitud web: sin p_ip en la firma
-- ---------------------------------------------------------------------------
drop function if exists public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, text);

create or replace function public.create_web_booking(
  p_hotel_id    uuid,
  p_check_in    date,
  p_check_out   date,
  p_category_id uuid,
  p_rooms       integer,
  p_guest_name  text,
  p_guest_email text,
  p_guest_phone text,
  p_notes       text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel       record;
  v_guest_id    uuid;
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

  if p_guest_name is null or char_length(trim(p_guest_name)) < 2 then
    raise exception 'Falta el nombre' using errcode = 'check_violation';
  end if;

  if p_guest_email is null
     or p_guest_email !~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
    raise exception 'Email inválido' using errcode = 'check_violation';
  end if;

  -- Antiabuso: una sola solicitud pendiente por email en 10 minutos.
  if exists (
    select 1 from public.bookings b
    join public.guests g on g.id = b.guest_id
    where b.hotel_id = p_hotel_id
      and b.origin = 'web'
      and b.status = 'pending'
      and g.email = lower(p_guest_email)
      and b.created_at > now() - interval '10 minutes'
  ) then
    raise exception 'Ya enviaste una solicitud hace poco' using errcode = 'check_violation';
  end if;

  -- Antiabuso por IP: máximo 5 solicitudes web pendientes por IP en 1 hora.
  -- La IP viene de la cabecera de confianza, nunca de un parámetro del llamador.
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

  insert into public.guests (hotel_id, full_name, email, phone)
  values (p_hotel_id, trim(p_guest_name), lower(p_guest_email), nullif(p_guest_phone, ''))
  returning id into v_guest_id;

  insert into public.bookings
    (hotel_id, code, guest_id, check_in, check_out, adults, children, origin, status, notes, expires_at, ip_address)
  values
    (p_hotel_id, v_code, v_guest_id, p_check_in, p_check_out,
     p_rooms, 0, 'web', 'pending', p_notes, v_expires_at, v_ip)
  returning id into v_booking_id;

  for v_room in
    select r.id, coalesce(c.base_price_cents, 0) as base_price_cents
    from public.rooms r
    left join public.room_categories c on c.id = r.category_id
    where r.id = any(v_room_ids)
  loop
    v_price := v_room.base_price_cents * v_nights;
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

  update public.bookings set total_cents = v_total where id = v_booking_id;

  perform public.log_audit(
    p_hotel_id, 'create', 'booking', v_booking_id::text,
    jsonb_build_object('code', v_code, 'status', 'pending', 'origin', 'web', 'total_cents', v_total)
  );

  return v_booking_id;
end;
$$;

revoke all on function public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text) from public;
grant execute on function public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text) to anon;

-- ---------------------------------------------------------------------------
-- S-02 · booking_balance con control de hotel y permiso
-- ---------------------------------------------------------------------------
create or replace function public.booking_balance(p_booking_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id uuid;
begin
  select hotel_id into v_hotel_id from public.bookings where id = p_booking_id;
  if v_hotel_id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.has_permission(v_hotel_id, 'payments', 'view') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  return coalesce((
    select b.total_cents - coalesce((
      select sum(p.amount_cents) from public.payments p where p.booking_id = b.id
    ), 0)
    from public.bookings b where b.id = p_booking_id
  ), 0);
end;
$$;

revoke all on function public.booking_balance(uuid) from public;
grant execute on function public.booking_balance(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- S-03 · room_occupancy con control de hotel y permiso
-- ---------------------------------------------------------------------------
create or replace function public.room_occupancy(p_room_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id uuid;
begin
  select hotel_id into v_hotel_id from public.rooms where id = p_room_id;
  if v_hotel_id is null then
    raise exception 'Habitación no encontrada' using errcode = 'no_data_found';
  end if;

  if not (
    public.has_permission(v_hotel_id, 'housekeeping', 'view')
    or public.has_permission(v_hotel_id, 'rooms', 'view')
  ) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  return case when exists (
    select 1 from public.booking_rooms br
    join public.bookings b on b.id = br.booking_id
    where br.room_id = p_room_id
      and b.status = 'checked_in'
      and br.check_in <= current_date
      and br.check_out > current_date
  ) then 'occupied' else 'vacant' end;
end;
$$;

revoke all on function public.room_occupancy(uuid) from public;
grant execute on function public.room_occupancy(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- S-04 · Vencimiento: global solo para tareas programadas, wrapper por hotel
-- ---------------------------------------------------------------------------
revoke all on function public.expire_pending_bookings() from public, anon, authenticated;
grant execute on function public.expire_pending_bookings() to postgres;

create or replace function public.expire_pending_bookings_for_hotel(p_hotel_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_count   integer := 0;
begin
  if not public.has_permission(p_hotel_id, 'bookings', 'edit') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  for v_booking in
    select id, hotel_id, code
    from public.bookings
    where hotel_id = p_hotel_id
      and status = 'pending'
      and expires_at is not null
      and expires_at <= now()
    order by expires_at
    for update
  loop
    update public.bookings set status = 'expired' where id = v_booking.id;

    update public.booking_rooms
    set status = 'cancelled'
    where booking_id = v_booking.id and status = 'pending';

    perform public.log_audit(
      v_booking.hotel_id, 'expire', 'booking', v_booking.id::text,
      jsonb_build_object('code', v_booking.code)
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.expire_pending_bookings_for_hotel(uuid) from public;
grant execute on function public.expire_pending_bookings_for_hotel(uuid) to authenticated;
