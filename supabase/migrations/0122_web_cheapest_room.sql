-- 0122 — Reserva web con habitaciones del mismo tipo a precios distintos (D-204).
--
-- Decisión del responsable: mostrar «desde $X» y asignar primero la más barata
-- disponible. Si la diferencia de precio es algo que el huésped nota, el hotel
-- debería separarlas en tipos distintos (criterio, no código).
--
-- * `create_web_booking_server`: entre las habitaciones libres del tipo asigna
--   primero la de menor precio para esa estadía (con fin de semana, persona
--   extra y promos, `room_stay_quote`); a igual precio, el orden manual.
-- * `public_category_quotes`: la estimación con fechas sale de la habitación
--   más barata LIBRE en esas fechas, que es la que se asigna: el total que ve
--   el huésped es el que se cobra. Si ninguna está libre (el tipo figura sin
--   disponibilidad), se muestra la más barata del tipo.
-- * Sin fechas no cambia: «desde» = la habitación activa más barata.
-- * Mismas firmas: compatible con el código publicado.

create or replace function public.public_category_quotes(
  p_hotel_id   uuid,
  p_check_in   date,
  p_check_out  date,
  p_max_adults integer
)
returns table (
  category_id  uuid,
  adults       integer,
  total_cents  integer,
  normal_cents integer,
  promo_name   text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.id, a.n, q.total_cents, q.normal_cents, q.promo_name
  from public.room_categories c
  join public.hotels h on h.id = c.hotel_id and h.status = 'active'
  cross join generate_series(0, least(greatest(coalesce(p_max_adults, 1), 1), 20)) a(n)
  cross join lateral (
    select sq.*
    from public.rooms r
    cross join lateral public.room_stay_quote(r.id, p_check_in, p_check_out, nullif(a.n, 0), null) sq
    cross join lateral (
      select not exists (
               select 1 from public.booking_rooms br
               where br.room_id = r.id
                 and br.status in ('pending', 'confirmed')
                 and br.check_in < p_check_out and br.check_out > p_check_in
             )
         and not exists (
               select 1 from public.room_blocks rb
               where rb.hotel_id = r.hotel_id
                 and (rb.room_id = r.id or rb.room_id is null)
                 and rb.check_in < p_check_out and rb.check_out > p_check_in
             ) as is_free
    ) f
    where r.category_id = c.id and r.status = 'active'
    order by f.is_free desc, sq.total_cents asc, r.sort_order, r.code
    limit 1
  ) q
  where c.hotel_id = p_hotel_id
    and c.status = 'active'
    and p_check_out > p_check_in
    and p_check_out - p_check_in <= 60;
$$;

revoke all on function public.public_category_quotes(uuid, date, date, integer) from public;
grant execute on function public.public_category_quotes(uuid, date, date, integer) to anon, authenticated, service_role;

create or replace function public.create_web_booking_server(
  p_hotel_id    uuid,
  p_check_in    date,
  p_check_out   date,
  p_category_id uuid,
  p_rooms       integer,
  p_guest_name  text,
  p_guest_email text,
  p_guest_phone text,
  p_notes       text default null,
  p_adults      integer default 1,
  p_ip          text default null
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
  v_promo_id    uuid;
  v_total       integer := 0;
  v_ttl_hours   integer;
  v_expires_at  timestamptz;
  v_inserted    integer := 0;
  v_ip          text;
  v_deposit_percent integer;
  v_deposit_min integer;
  v_deposit_cents integer;
begin
  select id, settings into v_hotel from public.hotels
  where id = p_hotel_id and status = 'active' and published = true;
  if v_hotel.id is null then
    raise exception 'Hotel no disponible' using errcode = 'insufficient_privilege';
  end if;

  -- Hotel nuevo con el asistente de primer ingreso sin terminar (D-191).
  if public.hotel_onboarding_pending(p_hotel_id) then
    raise exception 'El hotel todavía no recibe reservas web' using errcode = 'insufficient_privilege';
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

  -- IP verificada por el servidor (cabecera del borde). Si no es una IP válida
  -- se trata como desconocida.
  v_ip := nullif(btrim(coalesce(p_ip, '')), '');
  if v_ip is not null then
    begin
      v_ip := lower(host(v_ip::inet));
    exception when others then
      v_ip := null;
    end;
  end if;

  -- Antiabuso (D-185). Un candado por hotel e IP evita que pedidos en paralelo
  -- se cuelen entre el conteo y la inserción.
  perform pg_advisory_xact_lock(hashtext('web_booking:' || p_hotel_id::text || ':' || coalesce(v_ip, '-')));
  if v_ip is not null then
    -- Con IP: máximo 5 solicitudes web por IP y hotel en 1 hora (cualquier estado).
    if (
      select count(*) from public.bookings b
      where b.hotel_id = p_hotel_id
        and b.origin = 'web'
        and b.ip_address = v_ip
        and b.created_at > now() - interval '1 hour'
    ) >= 5 then
      raise exception 'Demasiadas solicitudes desde tu dirección. Probá de nuevo más tarde.'
        using errcode = 'check_violation';
    end if;
  else
    -- Sin IP (no debería pasar detrás de Cloudflare): tope de 10 por hotel en 1 hora.
    if (
      select count(*) from public.bookings b
      where b.hotel_id = p_hotel_id
        and b.origin = 'web'
        and b.ip_address is null
        and b.created_at > now() - interval '1 hour'
    ) >= 10 then
      raise exception 'Demasiadas solicitudes en este momento. Probá de nuevo más tarde.'
        using errcode = 'check_violation';
    end if;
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
    -- La más barata libre primero (D-204); a igual precio, el orden manual.
    order by (select q.total_cents
              from public.room_stay_quote(r.id, p_check_in, p_check_out, p_adults, null) q),
             r.sort_order, r.code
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
           ep.night_cents as base_price_cents,
           ep.extra_guest_cents,
           ep.rate_id
    from public.rooms r
    cross join lateral public.room_effective_price(r.id) ep
    where r.id = any(v_room_ids)
  loop
    -- Persona extra: si extra_guest_cents > 0 se usa ese valor; si no, igual a la noche.
    select q.total_cents, q.promo_id into v_price, v_promo_id
      from public.room_stay_quote(v_room.id, p_check_in, p_check_out, p_adults, null) q;
    v_total := v_total + v_price;
    v_inserted := v_inserted + 1;

    insert into public.booking_rooms
      (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status, rate_id, promo_id)
    values
      (v_booking_id, p_hotel_id, v_room.id, p_check_in, p_check_out, v_price, 'pending', v_room.rate_id, v_promo_id);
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
