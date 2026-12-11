-- 0067 · Huéspedes sin duplicados por email + fusión de fichas
-- 1) Limpieza: por (hotel, email normalizado) con duplicados, la ficha con
--    más reservas queda como principal; las demás se reasignan y se borran
--    (conservando teléfono/documento/notas/preferencias faltantes).
-- 2) Índice único parcial por (hotel, email normalizado) cuando hay email.
-- 3) create_web_booking reutiliza la ficha existente por email (sin pisar
--    datos desde el formulario público).
-- 4) merge_guests para fusionar manualmente desde el panel.

-- Normaliza emails existentes (minúsculas y sin espacios) para la clave única.
update public.guests
set email = lower(trim(email))
where email is not null and trim(email) <> '' and email <> lower(trim(email));

do $$
declare
  g record;
  v_canonical record;
  v_dup record;
begin
  for g in
    select hotel_id, lower(trim(email)) as norm_email
    from public.guests
    where email is not null and trim(email) <> ''
    group by hotel_id, lower(trim(email))
    having count(*) > 1
  loop
    select * into v_canonical
    from public.guests gu
    where gu.hotel_id = g.hotel_id and lower(trim(gu.email)) = g.norm_email
    order by (
      select count(*) from public.bookings b where b.guest_id = gu.id
    ) desc, gu.created_at asc
    limit 1;

    for v_dup in
      select * from public.guests
      where hotel_id = g.hotel_id
        and lower(trim(email)) = g.norm_email
        and id <> v_canonical.id
    loop
      update public.bookings set guest_id = v_canonical.id
      where guest_id = v_dup.id;

      update public.guests
      set phone = coalesce(nullif(trim(phone), ''), nullif(trim(v_dup.phone), '')),
          document = coalesce(nullif(trim(document), ''), nullif(trim(v_dup.document), '')),
          notes = coalesce(nullif(trim(notes), ''), nullif(trim(v_dup.notes), '')),
          preferences = coalesce(nullif(trim(preferences), ''), nullif(trim(v_dup.preferences), ''))
      where id = v_canonical.id;

      delete from public.guests where id = v_dup.id;
    end loop;
  end loop;
end;
$$;

create unique index if not exists guests_hotel_email_unique
  on public.guests (hotel_id, (lower(trim(email))))
  where email is not null and trim(email) <> '';

comment on index public.guests_hotel_email_unique is
  'Un huésped por email (normalizado) y hotel. Sin email se permiten homónimos.';

-- Fusión manual desde el panel (guests.edit o admin global).
create or replace function public.merge_guests(
  p_primary_id   uuid,
  p_duplicate_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_primary   record;
  v_duplicate record;
  v_moved     integer;
begin
  if p_primary_id is null or p_duplicate_id is null or p_primary_id = p_duplicate_id then
    raise exception 'Elegí dos fichas distintas para fusionar' using errcode = 'check_violation';
  end if;

  select * into v_primary from public.guests where id = p_primary_id for update;
  select * into v_duplicate from public.guests where id = p_duplicate_id for update;

  if v_primary.id is null or v_duplicate.id is null then
    raise exception 'Huésped no encontrado' using errcode = 'no_data_found';
  end if;

  if not (
    public.is_platform_admin()
    or public.has_permission(v_primary.hotel_id, 'guests', 'edit')
  ) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_primary.hotel_id <> v_duplicate.hotel_id then
    raise exception 'Las fichas pertenecen a hoteles distintos' using errcode = 'check_violation';
  end if;

  update public.bookings set guest_id = v_primary.id where guest_id = v_duplicate.id;
  get diagnostics v_moved = row_count;

  update public.guests
  set phone = coalesce(nullif(trim(phone), ''), nullif(trim(v_duplicate.phone), '')),
      document = coalesce(nullif(trim(document), ''), nullif(trim(v_duplicate.document), '')),
      notes = coalesce(nullif(trim(notes), ''), nullif(trim(v_duplicate.notes), '')),
      preferences = coalesce(nullif(trim(preferences), ''), nullif(trim(v_duplicate.preferences), ''))
  where id = v_primary.id;

  delete from public.guests where id = v_duplicate.id;

  perform public.log_audit(
    v_primary.hotel_id, 'merge', 'guest', v_primary.id::text,
    jsonb_build_object('merged_from', v_duplicate.id, 'bookings_moved', v_moved)
  );
end;
$$;

comment on function public.merge_guests(uuid, uuid) is
  'Fusiona una ficha duplicada en otra del mismo hotel (reasigna reservas y conserva datos). Audita.';

revoke all on function public.merge_guests(uuid, uuid) from public, anon;
grant execute on function public.merge_guests(uuid, uuid) to authenticated;

-- ===========================================================================
-- create_web_booking con reuso de ficha por email (definición 0051 + dedup)
-- ===========================================================================
drop function if exists public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, integer);

create or replace function public.create_web_booking(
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
           coalesce(c.base_price_cents, 0) as base_price_cents,
           coalesce(c.extra_guest_cents, 0) as extra_guest_cents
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

  update public.bookings set total_cents = v_total where id = v_booking_id;

  perform public.log_audit(
    p_hotel_id, 'create', 'booking', v_booking_id::text,
    jsonb_build_object('code', v_code, 'status', 'pending', 'origin', 'web', 'total_cents', v_total, 'adults', p_adults, 'guest_reused', v_guest_reused)
  );

  return v_booking_id;
end;
$$;

revoke all on function public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, integer) from public;
grant execute on function public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, integer) to anon;

-- ===========================================================================
-- create_booking (panel) con reuso de ficha por email (definición 0017 + dedup)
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

  -- Huésped: existente explícito, o reutilizar por email, o nuevo.
  if p_guest_id is not null then
    select id into v_guest_id from public.guests where id = p_guest_id and hotel_id = p_hotel_id;
    if v_guest_id is null then
      raise exception 'El huésped no pertenece a este hotel' using errcode = 'check_violation';
    end if;
  else
    if p_guest_name is null or char_length(trim(p_guest_name)) < 2 then
      raise exception 'Falta el nombre del huésped' using errcode = 'check_violation';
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
      -- Desde el panel (personal autenticado) se completa solo el teléfono faltante.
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
      'origin', p_origin,
      'guest_reused', v_guest_reused
    )
  );

  return v_booking_id;
end;
$$;

revoke all on function public.create_booking(uuid, date, date, uuid[], uuid, text, text, text, integer, integer, text, text, text, timestamptz) from public;
grant execute on function public.create_booking(uuid, date, date, uuid[], uuid, text, text, text, integer, integer, text, text, text, timestamptz) to authenticated;
