-- 0107 · Asistente de primer ingreso del dueño y bloqueos hasta completarlo (D-191, 3b)
--
-- Los hoteles creados con el alta nueva (0106) tienen
-- settings.onboarding.required = true. El asistente tiene 4 pasos:
--   datos        datos, contacto y zona horaria
--   habitaciones al menos una habitación activa con precio
--   reservas     seña y vencimiento de las solicitudes web
--   cargos       PIN y confirmación de adulto
-- Cada paso queda en settings.onboarding.steps; con los 4 se fija completed_at.
-- Mientras falte, no se puede publicar el sitio ni recibir reservas web.
-- Los hoteles sin la marca (todos los existentes) no cambian.

create or replace function public.hotel_onboarding_pending(p_hotel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select (h.settings->'onboarding'->>'required') = 'true'
            and (h.settings->'onboarding'->>'completed_at') is null
     from public.hotels h where h.id = p_hotel_id),
    false
  );
$$;

comment on function public.hotel_onboarding_pending(uuid) is
  'True si el hotel tiene el asistente de primer ingreso sin terminar (D-191).';

revoke all on function public.hotel_onboarding_pending(uuid) from public;
grant execute on function public.hotel_onboarding_pending(uuid) to anon, authenticated, service_role;

-- Marca un paso como hecho; con los 4 cierra el asistente. Uso interno.
create or replace function public._onboarding_mark_step(p_hotel_id uuid, p_step text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_onboarding jsonb;
  v_steps jsonb;
begin
  select coalesce(settings->'onboarding', '{}'::jsonb) into v_onboarding
  from public.hotels where id = p_hotel_id for update;

  v_steps := coalesce(v_onboarding->'steps', '{}'::jsonb) || jsonb_build_object(p_step, true);
  v_onboarding := v_onboarding || jsonb_build_object('steps', v_steps);

  if (v_onboarding->>'required') = 'true'
     and (v_onboarding->>'completed_at') is null
     and (v_steps->>'datos') = 'true'
     and (v_steps->>'habitaciones') = 'true'
     and (v_steps->>'reservas') = 'true'
     and (v_steps->>'cargos') = 'true' then
    v_onboarding := v_onboarding || jsonb_build_object('completed_at', now());
    perform public.log_audit(p_hotel_id, 'complete', 'hotel_onboarding', p_hotel_id::text, '{}'::jsonb);
  end if;

  update public.hotels
  set settings = settings || jsonb_build_object('onboarding', v_onboarding)
  where id = p_hotel_id;

  return v_onboarding;
end;
$$;

revoke all on function public._onboarding_mark_step(uuid, text) from public, anon, authenticated;

-- Paso 1: nombre, contacto y zona horaria.
create or replace function public.save_onboarding_basics(
  p_hotel_id  uuid,
  p_name      text,
  p_timezone  text,
  p_email     text,
  p_phone     text default null,
  p_whatsapp  text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.has_permission(p_hotel_id, 'settings', 'manage') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 120 then
    raise exception 'El nombre debe tener entre 2 y 120 caracteres' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from pg_timezone_names where name = p_timezone) then
    raise exception 'Zona horaria inválida' using errcode = 'check_violation';
  end if;
  if btrim(coalesce(p_email, '')) !~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
    raise exception 'Email de contacto inválido' using errcode = 'check_violation';
  end if;

  update public.hotels
  set name = btrim(p_name),
      timezone = p_timezone,
      contact = jsonb_build_object(
        'email',    lower(btrim(p_email)),
        'phone',    nullif(btrim(coalesce(p_phone, '')), ''),
        'whatsapp', nullif(btrim(coalesce(p_whatsapp, '')), '')
      )
  where id = p_hotel_id;

  perform public.log_audit(p_hotel_id, 'update', 'hotel_basics', p_hotel_id::text,
    jsonb_build_object('timezone', p_timezone));
  return public._onboarding_mark_step(p_hotel_id, 'datos');
end;
$$;

revoke all on function public.save_onboarding_basics(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.save_onboarding_basics(uuid, text, text, text, text, text) to authenticated;

-- Paso 3: vencimiento de las solicitudes web (la seña se guarda con set_hotel_deposit_config).
create or replace function public.set_web_booking_ttl(p_hotel_id uuid, p_hours integer)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.has_permission(p_hotel_id, 'settings', 'manage') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  if p_hours is null or p_hours not between 1 and 168 then
    raise exception 'El vencimiento debe estar entre 1 y 168 horas' using errcode = 'check_violation';
  end if;

  update public.hotels
  set settings = settings || jsonb_build_object('web_booking_ttl_hours', p_hours)
  where id = p_hotel_id;

  perform public.log_audit(p_hotel_id, 'update', 'hotel_settings', p_hotel_id::text,
    jsonb_build_object('web_booking_ttl_hours', p_hours));
end;
$$;

revoke all on function public.set_web_booking_ttl(uuid, integer) from public, anon;
grant execute on function public.set_web_booking_ttl(uuid, integer) to authenticated;

-- Pasos 2, 3 y 4: se confirman después de guardar con las funciones de siempre.
create or replace function public.complete_onboarding_step(p_hotel_id uuid, p_step text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.has_permission(p_hotel_id, 'settings', 'manage') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  if p_step not in ('habitaciones', 'reservas', 'cargos') then
    raise exception 'Paso inválido' using errcode = 'check_violation';
  end if;

  if p_step = 'habitaciones' and not exists (
    select 1
    from public.rooms r
    left join public.room_categories c on c.id = r.category_id
    where r.hotel_id = p_hotel_id
      and r.status = 'active'
      and coalesce(r.base_price_cents, c.base_price_cents, 0) > 0
  ) then
    raise exception 'Cargá al menos una habitación activa con precio' using errcode = 'check_violation';
  end if;

  return public._onboarding_mark_step(p_hotel_id, p_step);
end;
$$;

revoke all on function public.complete_onboarding_step(uuid, text) from public, anon;
grant execute on function public.complete_onboarding_step(uuid, text) to authenticated;

-- Bloqueo: publicar el sitio.
create or replace function public.publish_website_content(p_hotel_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.has_permission(p_hotel_id, 'website', 'publish') then
    raise exception 'Permiso insuficiente para publicar' using errcode = 'insufficient_privilege';
  end if;
  if public.hotel_onboarding_pending(p_hotel_id) then
    raise exception 'Terminá la configuración inicial antes de publicar el sitio'
      using errcode = 'check_violation';
  end if;

  update public.website_content set published = draft where hotel_id = p_hotel_id;
end;
$$;

create or replace function public.set_site_published(p_hotel_id uuid, p_published boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.has_permission(p_hotel_id, 'website', 'publish') then
    raise exception 'Permiso insuficiente para publicar' using errcode = 'insufficient_privilege';
  end if;
  if p_published and public.hotel_onboarding_pending(p_hotel_id) then
    raise exception 'Terminá la configuración inicial antes de publicar el sitio'
      using errcode = 'check_violation';
  end if;

  update public.hotels set published = p_published where id = p_hotel_id;
end;
$$;

-- Bloqueo: reservas web (misma función que la 0104, con el control al principio).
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


