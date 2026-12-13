-- 0118 — Tarifas, etapa 2 (D-199, H26, E.130): semana y fin de semana.
--
-- * Cada tarifa puede tener precio de fin de semana (noche y persona extra);
--   vacío = igual que entre semana, así nada cambia hasta que el hotel lo cargue.
-- * Cada hotel elige qué noches son de fin de semana (por defecto viernes y
--   sábado: la noche que empieza ese día) y cómo se cobra una estadía mixta
--   (por defecto cada noche con su precio; A-53). Opciones: `per_night`,
--   `all_weekday` (toda la estadía a precio de semana) y `all_weekend` (toda a
--   precio de fin de semana).
-- * El precio de una estadía lo calcula una sola función, `room_stay_price`,
--   usada por las reservas del panel y de la web y al mover reservas. El precio
--   propio de una habitación (excepción) vale para todas las noches.
-- * Compatible con el código publicado: sin precios de fin de semana cargados,
--   el resultado es el mismo que hoy.

alter table public.rates
  add column weekend_night_cents integer check (weekend_night_cents is null or weekend_night_cents >= 0),
  add column weekend_extra_guest_cents integer check (weekend_extra_guest_cents is null or weekend_extra_guest_cents >= 0);

comment on column public.rates.weekend_night_cents is
  'Precio por noche de fin de semana (null = el de semana).';
comment on column public.rates.weekend_extra_guest_cents is
  'Persona extra en noche de fin de semana (null = la de semana; 0 = igual a la noche).';

alter table public.hotels
  add column weekend_nights smallint[] not null default '{5,6}'
    check (weekend_nights <@ '{1,2,3,4,5,6,7}'::smallint[]),
  add column mixed_stay_rule text not null default 'per_night'
    check (mixed_stay_rule in ('per_night', 'all_weekday', 'all_weekend'));

comment on column public.hotels.weekend_nights is
  'Noches de fin de semana por día ISO en que empiezan (1 = lunes … 7 = domingo). Por defecto viernes y sábado.';
comment on column public.hotels.mixed_stay_rule is
  'Estadía con noches de semana y de fin de semana: per_night (cada una a su precio), all_weekday o all_weekend.';

-- ---------------------------------------------------------------------------
-- Precios de semana y fin de semana de una habitación (uso interno)
-- ---------------------------------------------------------------------------
create or replace function public.room_night_prices(p_room_id uuid)
returns table (
  weekday_night_cents integer,
  weekday_extra_cents integer,
  weekend_night_cents integer,
  weekend_extra_cents integer,
  weekend_nights smallint[],
  mixed_stay_rule text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    coalesce(r.base_price_cents, rt.night_cents, 0)::integer,
    coalesce(r.extra_guest_cents, rt.extra_guest_cents, 0)::integer,
    coalesce(r.base_price_cents, rt.weekend_night_cents, rt.night_cents, 0)::integer,
    coalesce(r.extra_guest_cents, rt.weekend_extra_guest_cents, rt.extra_guest_cents, 0)::integer,
    h.weekend_nights,
    h.mixed_stay_rule
  from public.rooms r
  join public.hotels h on h.id = r.hotel_id
  left join public.room_categories c on c.id = r.category_id
  left join public.rates rt on rt.id = coalesce(r.rate_id, c.rate_id)
  where r.id = p_room_id;
$$;

revoke all on function public.room_night_prices(uuid) from public, anon, authenticated;

-- Precio de una estadía. p_adults null = sin persona extra (reservas del panel,
-- como hasta ahora); con valor, cada persona después de la primera paga la
-- persona extra de esa noche (0 = igual a la noche).
create or replace function public.room_stay_price(
  p_room_id   uuid,
  p_check_in  date,
  p_check_out date,
  p_adults    integer default null
)
returns integer
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v           record;
  v_nights    integer := p_check_out - p_check_in;
  v_weekend   integer;
  v_day       date;
  v_is_we     boolean;
  v_night     integer;
  v_extra     integer;
  v_total     bigint := 0;
begin
  if p_check_in is null or p_check_out is null or v_nights <= 0 then
    return 0;
  end if;
  select * into v from public.room_night_prices(p_room_id);
  if not found then
    return 0;
  end if;

  select count(*) into v_weekend
  from generate_series(p_check_in, p_check_out - 1, interval '1 day') g
  where extract(isodow from g)::smallint = any(v.weekend_nights);

  for v_day in
    select g::date from generate_series(p_check_in, p_check_out - 1, interval '1 day') g
  loop
    v_is_we := extract(isodow from v_day)::smallint = any(v.weekend_nights);
    if v_weekend > 0 and v_weekend < v_nights then
      if v.mixed_stay_rule = 'all_weekday' then
        v_is_we := false;
      elsif v.mixed_stay_rule = 'all_weekend' then
        v_is_we := true;
      end if;
    end if;
    v_night := case when v_is_we then v.weekend_night_cents else v.weekday_night_cents end;
    v_extra := case when v_is_we then v.weekend_extra_cents else v.weekday_extra_cents end;
    v_total := v_total + v_night;
    if p_adults is not null then
      v_total := v_total + coalesce(nullif(v_extra, 0), v_night) * greatest(0, p_adults - 1);
    end if;
  end loop;

  return v_total::integer;
end;
$$;

comment on function public.room_stay_price(uuid, date, date, integer) is
  'Precio de una estadía en una habitación, noche por noche, con fin de semana y regla de estadía mixta del hotel (D-199). Uso interno.';

revoke all on function public.room_stay_price(uuid, date, date, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Lecturas para pantallas: suman fin de semana y la configuración del hotel
-- ---------------------------------------------------------------------------
drop function public.hotel_room_prices(uuid);

create function public.hotel_room_prices(p_hotel_id uuid)
returns table (
  room_id uuid,
  night_cents integer,
  extra_guest_cents integer,
  weekend_night_cents integer,
  weekend_extra_cents integer,
  rate_id uuid,
  rate_name text,
  source text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not (public.is_platform_admin()
          or (public.is_hotel_member(p_hotel_id) and public.has_permission(p_hotel_id, 'rooms', 'view'))) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  return query
    select r.id, ep.night_cents, ep.extra_guest_cents,
           np.weekend_night_cents, np.weekend_extra_cents,
           coalesce(r.rate_id, c.rate_id), rt.name, ep.source
    from public.rooms r
    left join public.room_categories c on c.id = r.category_id
    left join public.rates rt on rt.id = coalesce(r.rate_id, c.rate_id)
    cross join lateral public.room_effective_price(r.id) ep
    cross join lateral public.room_night_prices(r.id) np
    where r.hotel_id = p_hotel_id;
end;
$$;

revoke all on function public.hotel_room_prices(uuid) from public, anon;
grant execute on function public.hotel_room_prices(uuid) to authenticated;

drop function public.public_category_prices(uuid);

create function public.public_category_prices(p_hotel_id uuid)
returns table (
  category_id uuid,
  night_cents integer,
  extra_guest_cents integer,
  from_night_cents integer,
  weekend_night_cents integer,
  weekend_extra_cents integer,
  from_weekend_night_cents integer,
  weekend_nights smallint[],
  mixed_stay_rule text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.id,
         coalesce(rt.night_cents, 0)::integer,
         coalesce(rt.extra_guest_cents, 0)::integer,
         coalesce(
           (select min(np.weekday_night_cents)
              from public.rooms r
              cross join lateral public.room_night_prices(r.id) np
             where r.category_id = c.id and r.status = 'active'),
           rt.night_cents, 0)::integer,
         coalesce(rt.weekend_night_cents, rt.night_cents, 0)::integer,
         coalesce(rt.weekend_extra_guest_cents, rt.extra_guest_cents, 0)::integer,
         coalesce(
           (select min(np.weekend_night_cents)
              from public.rooms r
              cross join lateral public.room_night_prices(r.id) np
             where r.category_id = c.id and r.status = 'active'),
           rt.weekend_night_cents, rt.night_cents, 0)::integer,
         h.weekend_nights,
         h.mixed_stay_rule
  from public.room_categories c
  join public.hotels h on h.id = c.hotel_id and h.status = 'active'
  left join public.rates rt on rt.id = c.rate_id
  where c.hotel_id = p_hotel_id and c.status = 'active';
$$;

revoke all on function public.public_category_prices(uuid) from public;
grant execute on function public.public_category_prices(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tarifas: alta y edición con fin de semana (reemplazan las de la 0117)
-- ---------------------------------------------------------------------------
drop function public.create_rate(uuid, text, integer, integer);
drop function public.update_rate(uuid, text, integer, integer);

create function public.create_rate(
  p_hotel_id                  uuid,
  p_name                      text,
  p_night_cents               integer,
  p_extra_guest_cents         integer default 0,
  p_weekend_night_cents       integer default null,
  p_weekend_extra_guest_cents integer default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id   uuid;
  v_name text := trim(coalesce(p_name, ''));
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'El nombre de la tarifa debe tener entre 2 y 80 caracteres' using errcode = 'check_violation';
  end if;
  if p_night_cents is null or p_night_cents < 0 or coalesce(p_extra_guest_cents, 0) < 0
     or coalesce(p_weekend_night_cents, 0) < 0 or coalesce(p_weekend_extra_guest_cents, 0) < 0 then
    raise exception 'Los precios no pueden ser negativos' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.rates
             where hotel_id = p_hotel_id and archived_at is null and lower(name) = lower(v_name)) then
    raise exception 'Ya hay una tarifa con ese nombre' using errcode = 'unique_violation';
  end if;

  insert into public.rates
    (hotel_id, name, night_cents, extra_guest_cents, weekend_night_cents,
     weekend_extra_guest_cents, currency, created_by)
  select p_hotel_id, v_name, p_night_cents, coalesce(p_extra_guest_cents, 0),
         p_weekend_night_cents, p_weekend_extra_guest_cents, h.currency, auth.uid()
  from public.hotels h where h.id = p_hotel_id
  returning id into v_id;

  if v_id is null then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  perform public.log_audit(p_hotel_id, 'create', 'rate', v_id::text,
    jsonb_build_object('name', v_name, 'night_cents', p_night_cents,
                       'extra_guest_cents', coalesce(p_extra_guest_cents, 0),
                       'weekend_night_cents', p_weekend_night_cents,
                       'weekend_extra_guest_cents', p_weekend_extra_guest_cents));
  return v_id;
end;
$$;

revoke all on function public.create_rate(uuid, text, integer, integer, integer, integer) from public, anon;
grant execute on function public.create_rate(uuid, text, integer, integer, integer, integer) to authenticated;

create function public.update_rate(
  p_rate_id                   uuid,
  p_name                      text,
  p_night_cents               integer,
  p_extra_guest_cents         integer,
  p_weekend_night_cents       integer default null,
  p_weekend_extra_guest_cents integer default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rate public.rates;
  v_name text := trim(coalesce(p_name, ''));
begin
  select * into v_rate from public.rates where id = p_rate_id for update;
  if v_rate.id is null or v_rate.archived_at is not null then
    raise exception 'Tarifa no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_platform_admin() or public.has_permission(v_rate.hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'El nombre de la tarifa debe tener entre 2 y 80 caracteres' using errcode = 'check_violation';
  end if;
  if p_night_cents is null or p_night_cents < 0 or coalesce(p_extra_guest_cents, 0) < 0
     or coalesce(p_weekend_night_cents, 0) < 0 or coalesce(p_weekend_extra_guest_cents, 0) < 0 then
    raise exception 'Los precios no pueden ser negativos' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.rates
             where hotel_id = v_rate.hotel_id and archived_at is null
               and lower(name) = lower(v_name) and id <> v_rate.id) then
    raise exception 'Ya hay una tarifa con ese nombre' using errcode = 'unique_violation';
  end if;

  update public.rates
  set name = v_name,
      night_cents = p_night_cents,
      extra_guest_cents = coalesce(p_extra_guest_cents, 0),
      weekend_night_cents = p_weekend_night_cents,
      weekend_extra_guest_cents = p_weekend_extra_guest_cents,
      updated_at = now()
  where id = v_rate.id;

  -- La tarifa automática de una categoría mantiene al día sus columnas viejas.
  if v_rate.is_auto and v_rate.auto_category_id is not null then
    update public.room_categories
    set base_price_cents = p_night_cents,
        extra_guest_cents = coalesce(p_extra_guest_cents, 0)
    where id = v_rate.auto_category_id and rate_id = v_rate.id;
  end if;

  perform public.log_audit(v_rate.hotel_id, 'update', 'rate', v_rate.id::text,
    jsonb_build_object(
      'before', jsonb_build_object('name', v_rate.name, 'night_cents', v_rate.night_cents,
                                   'extra_guest_cents', v_rate.extra_guest_cents,
                                   'weekend_night_cents', v_rate.weekend_night_cents,
                                   'weekend_extra_guest_cents', v_rate.weekend_extra_guest_cents),
      'after', jsonb_build_object('name', v_name, 'night_cents', p_night_cents,
                                  'extra_guest_cents', coalesce(p_extra_guest_cents, 0),
                                  'weekend_night_cents', p_weekend_night_cents,
                                  'weekend_extra_guest_cents', p_weekend_extra_guest_cents)));
end;
$$;

revoke all on function public.update_rate(uuid, text, integer, integer, integer, integer) from public, anon;
grant execute on function public.update_rate(uuid, text, integer, integer, integer, integer) to authenticated;

-- Configuración del hotel: noches de fin de semana y regla de estadía mixta.
create or replace function public.set_weekend_settings(
  p_hotel_id       uuid,
  p_weekend_nights smallint[],
  p_mixed_rule     text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_before record;
  v_nights smallint[];
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  if p_mixed_rule not in ('per_night', 'all_weekday', 'all_weekend') then
    raise exception 'Regla de estadía mixta inválida' using errcode = 'check_violation';
  end if;
  select coalesce(array_agg(distinct x order by x), '{}') into v_nights
  from unnest(coalesce(p_weekend_nights, '{}')) x;
  if not (v_nights <@ '{1,2,3,4,5,6,7}'::smallint[]) then
    raise exception 'Noches de fin de semana inválidas' using errcode = 'check_violation';
  end if;

  select weekend_nights, mixed_stay_rule into v_before
  from public.hotels where id = p_hotel_id for update;
  if not found then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  update public.hotels
  set weekend_nights = v_nights, mixed_stay_rule = p_mixed_rule
  where id = p_hotel_id;

  perform public.log_audit(p_hotel_id, 'update', 'weekend_settings', p_hotel_id::text,
    jsonb_build_object(
      'before', jsonb_build_object('weekend_nights', v_before.weekend_nights, 'mixed_stay_rule', v_before.mixed_stay_rule),
      'after', jsonb_build_object('weekend_nights', v_nights, 'mixed_stay_rule', p_mixed_rule)));
end;
$$;

revoke all on function public.set_weekend_settings(uuid, smallint[], text) from public, anon;
grant execute on function public.set_weekend_settings(uuid, smallint[], text) to authenticated;

-- ---------------------------------------------------------------------------
-- Funciones que cobran: mismas definiciones de la 0117, con room_stay_price
-- ---------------------------------------------------------------------------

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
    select r.id, r.code, ep.night_cents as base_price_cents, ep.rate_id
    from public.rooms r
    cross join lateral public.room_effective_price(r.id) ep
    where r.id = any(v_room_ids) and r.hotel_id = p_hotel_id and r.status = 'active'
  loop
    if exists (
      select 1 from public.room_blocks
      where hotel_id = p_hotel_id
        and (room_id = v_room.id or room_id is null)
        and check_in < p_check_out and check_out > p_check_in
    ) then
      raise exception 'La habitación % está bloqueada en esas fechas', v_room.code
        using errcode = 'exclusion_violation';
    end if;

    if exists (
      select 1 from public.booking_rooms
      where hotel_id = p_hotel_id
        and room_id = v_room.id
        and status in ('pending', 'confirmed')
        and check_in < p_check_out and check_out > p_check_in
    ) then
      raise exception 'La habitación % ya está reservada en esas fechas', v_room.code
        using errcode = 'exclusion_violation';
    end if;

    v_price := public.room_stay_price(v_room.id, p_check_in, p_check_out, null);
    v_total := v_total + v_price;
    v_inserted := v_inserted + 1;

    insert into public.booking_rooms
      (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status, rate_id)
    values
      (v_booking_id, p_hotel_id, v_room.id, p_check_in, p_check_out, v_price, p_status, v_room.rate_id);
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
           ep.night_cents as base_price_cents,
           ep.extra_guest_cents,
           ep.rate_id
    from public.rooms r
    cross join lateral public.room_effective_price(r.id) ep
    where r.id = any(v_room_ids)
  loop
    -- Persona extra: si extra_guest_cents > 0 se usa ese valor; si no, igual a la noche.
    v_price := public.room_stay_price(v_room.id, p_check_in, p_check_out, p_adults);
    v_total := v_total + v_price;
    v_inserted := v_inserted + 1;

    insert into public.booking_rooms
      (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status, rate_id)
    values
      (v_booking_id, p_hotel_id, v_room.id, p_check_in, p_check_out, v_price, 'pending', v_room.rate_id);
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

create or replace function public.move_booking_room(
  p_line_id              uuid,
  p_new_room_id          uuid,
  p_new_check_in         date,
  p_new_check_out        date,
  p_accept_price_change boolean default false
)
returns table (
  old_total_cents integer,
  new_total_cents integer,
  old_line_price_cents integer,
  new_line_price_cents integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line record;
  v_booking record;
  v_room record;
  v_cat record;
  v_hotel record;
  v_nights integer;
  v_eff_base integer;
  v_eff_extra integer;
  v_rate_id   uuid;
  v_new_price integer;
  v_old_total integer;
  v_new_total integer;
  v_payments integer;
  v_deposit_percent integer;
  v_deposit_min integer;
  v_new_deposit integer;
  v_new_check_in date;
  v_new_check_out date;
begin
  select br.*, b.hotel_id as b_hotel_id, b.code as b_code, b.status as b_status,
         b.origin as b_origin, b.adults as b_adults, b.total_cents as b_total
  into v_line
  from public.booking_rooms br
  join public.bookings b on b.id = br.booking_id
  where br.id = p_line_id
  for update of br, b;

  if v_line.id is null then
    raise exception 'La habitación de la reserva no fue encontrada' using errcode = 'no_data_found';
  end if;

  if not (public.is_platform_admin() or public.has_permission(v_line.b_hotel_id, 'bookings', 'edit')) then
    raise exception 'Permiso insuficiente para modificar reservas' using errcode = 'insufficient_privilege';
  end if;

  if v_line.b_status not in ('pending', 'confirmed') then
    raise exception 'Esta reserva ya no se puede mover (estado %)', v_line.b_status
      using errcode = 'check_violation';
  end if;

  if p_new_check_in is null or p_new_check_out is null or p_new_check_in >= p_new_check_out then
    raise exception 'La fecha de salida debe ser posterior a la de ingreso' using errcode = 'check_violation';
  end if;

  select * into v_room from public.rooms
  where id = p_new_room_id and hotel_id = v_line.b_hotel_id and status = 'active';
  if v_room.id is null then
    raise exception 'La habitación destino no está activa en este hotel' using errcode = 'check_violation';
  end if;

  select * into v_cat from public.room_categories where id = v_room.category_id;
  select * into v_hotel from public.hotels where id = v_line.b_hotel_id;

  -- Reglas de estadía existentes (mín/máx noches, días de ingreso/salida).
  perform public.validate_booking_rules(
    v_line.b_hotel_id, p_new_check_in, p_new_check_out, array[p_new_room_id]
  );

  -- Superposición con otras líneas de la misma habitación (excluye esta).
  if exists (
    select 1 from public.booking_rooms br
    where br.room_id = p_new_room_id
      and br.id <> p_line_id
      and br.status in ('pending', 'confirmed')
      and br.check_in < p_new_check_out and br.check_out > p_new_check_in
  ) then
    raise exception 'La habitación % ya está reservada en esas fechas', v_room.code
      using errcode = 'exclusion_violation';
  end if;

  if exists (
    select 1 from public.room_blocks rb
    where rb.hotel_id = v_line.b_hotel_id
      and (rb.room_id = p_new_room_id or rb.room_id is null)
      and rb.check_in < p_new_check_out and rb.check_out > p_new_check_in
  ) then
    raise exception 'La habitación % está bloqueada en esas fechas', v_room.code
      using errcode = 'exclusion_violation';
  end if;

  -- Precio efectivo con la regla vigente según origen.
  v_nights := p_new_check_out - p_new_check_in;
  select ep.night_cents, ep.extra_guest_cents, ep.rate_id
    into v_eff_base, v_eff_extra, v_rate_id
    from public.room_effective_price(v_room.id) ep;
  -- Persona extra solo en reservas web, como hasta ahora (A-55).
  v_new_price := public.room_stay_price(
    v_room.id, p_new_check_in, p_new_check_out,
    case when v_line.b_origin = 'web' then coalesce(v_line.b_adults, 1) else null end);

  select coalesce(sum(amount_cents), 0)::integer into v_payments
  from public.payments where booking_id = v_line.booking_id;

  if v_new_price is distinct from v_line.price_cents
     and v_payments > 0 and not coalesce(p_accept_price_change, false) then
    raise exception 'El precio de esta reserva cambia y ya hay pagos registrados: confirmá el cambio para continuar'
      using errcode = 'check_violation';
  end if;

  v_old_total := v_line.b_total;

  begin
    update public.booking_rooms
    set room_id = p_new_room_id,
        check_in = p_new_check_in,
        check_out = p_new_check_out,
        price_cents = v_new_price,
        rate_id = v_rate_id
    where id = p_line_id;
  exception when exclusion_violation then
    raise exception 'La habitación % ya está reservada en esas fechas', v_room.code
      using errcode = 'exclusion_violation';
  end;

  -- Encabezado: fechas min/max entre líneas y total = suma de líneas.
  select coalesce(sum(price_cents), 0)::integer, min(check_in), max(check_out)
  into v_new_total, v_new_check_in, v_new_check_out
  from public.booking_rooms where booking_id = v_line.booking_id;

  if v_line.b_origin = 'web' and v_line.b_status = 'pending' and v_payments = 0 then
    v_deposit_percent := nullif(v_hotel.settings->>'deposit_percent', '')::integer;
    v_deposit_min := nullif(v_hotel.settings->>'deposit_min_cents', '')::integer;
    if v_deposit_percent is not null and v_deposit_percent between 1 and 99 then
      v_new_deposit := least(
        v_new_total,
        greatest(round(v_new_total::numeric * v_deposit_percent / 100)::integer, coalesce(v_deposit_min, 0))
      );
    else
      v_new_deposit := v_new_total;
    end if;
    update public.bookings
    set total_cents = v_new_total, deposit_cents = v_new_deposit,
        check_in = v_new_check_in, check_out = v_new_check_out
    where id = v_line.booking_id;
  else
    update public.bookings
    set total_cents = v_new_total,
        check_in = v_new_check_in, check_out = v_new_check_out
    where id = v_line.booking_id;
  end if;

  perform public.log_audit(
    v_line.b_hotel_id, 'move', 'booking_room', p_line_id::text,
    jsonb_build_object(
      'booking_code', v_line.b_code,
      'before', jsonb_build_object(
        'room_id', v_line.room_id, 'check_in', v_line.check_in,
        'check_out', v_line.check_out, 'price_cents', v_line.price_cents,
        'total_cents', v_old_total
      ),
      'after', jsonb_build_object(
        'room_id', p_new_room_id, 'room_code', v_room.code,
        'check_in', p_new_check_in, 'check_out', p_new_check_out,
        'price_cents', v_new_price, 'total_cents', v_new_total
      )
    )
  );

  return query select v_old_total, v_new_total, v_line.price_cents, v_new_price;
end;
$$;
