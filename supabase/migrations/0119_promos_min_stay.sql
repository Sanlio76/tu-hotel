-- 0119 — Tarifas, etapa 3 (D-199, H26, E.131): promos y combos, y estadía mínima.
--
-- * `promos`: promo o combo del hotel sobre la tarifa normal.
--   - Tipo: `package` (precio fijo del paquete de N noches por habitación) o
--     `discount` (porcentaje sobre la estadía).
--   - Fechas `starts_on` / `ends_on` (vacías = sin límite; sin `ends_on` es
--     permanente). Según `date_basis` cuentan por la fecha de ingreso de la
--     estadía (`stay`, por defecto, A-53) o por el día en que se reserva
--     (`booking`). Al vencer vuelve la tarifa normal sola.
--   - Noches de más sobre un paquete (`extra_nights`): `extra_at_rate` (por
--     defecto: paquete + noches extra a tarifa normal), `repeat_package`
--     (paquetes enteros + resto a tarifa) o `exact_only` (solo si la estadía
--     dura exactamente el paquete).
--   - `priority`: si dos promos aplican a la vez gana la de más prioridad (a
--     igual prioridad, la más nueva). `min_nights`: la promo solo aplica desde
--     esa cantidad de noches.
--   - Alcance: tarifas elegidas (`promo_rates`); sin ninguna, todas. Una
--     habitación con precio propio solo recibe promos para todas las tarifas.
-- * Estadía mínima: por tarifa (`rates.min_nights`), por promo (arriba) y por
--   rango de fechas especiales (`stay_restrictions`, vale si alguna noche cae
--   en el rango). Se valida en `validate_booking_rules`, que usan las reservas
--   del panel y de la web y mover reservas.
-- * El precio sale de `room_stay_quote` (noche por noche + promo);
--   `room_stay_price` queda como atajo. Las líneas guardan `promo_id` como
--   referencia; las reservas hechas conservan su precio.
-- * Compatible con el código publicado: sin promos ni mínimos cargados, los
--   precios y las reglas son los mismos que hoy.

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------
alter table public.rates
  add column min_nights integer check (min_nights is null or (min_nights between 1 and 60));

comment on column public.rates.min_nights is 'Estadía mínima de la tarifa (null = sin mínimo propio).';

create table public.promos (
  id                   uuid primary key default gen_random_uuid(),
  hotel_id             uuid not null references public.hotels (id) on delete cascade,
  name                 text not null check (char_length(trim(name)) between 2 and 80),
  kind                 text not null check (kind in ('package', 'discount')),
  package_nights       integer check (package_nights is null or package_nights between 1 and 60),
  package_price_cents  integer check (package_price_cents is null or package_price_cents >= 0),
  extra_nights         text not null default 'extra_at_rate'
                         check (extra_nights in ('extra_at_rate', 'repeat_package', 'exact_only')),
  discount_percent     integer check (discount_percent is null or discount_percent between 1 and 100),
  date_basis           text not null default 'stay' check (date_basis in ('stay', 'booking')),
  starts_on            date,
  ends_on              date,
  priority             integer not null default 0 check (priority between -1000 and 1000),
  min_nights           integer check (min_nights is null or min_nights between 1 and 60),
  archived_at          timestamptz,
  created_by           uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint promos_id_hotel_unique unique (id, hotel_id),
  constraint promos_dates check (starts_on is null or ends_on is null or ends_on >= starts_on),
  constraint promos_kind_fields check (
    (kind = 'package' and package_nights is not null and package_price_cents is not null)
    or (kind = 'discount' and discount_percent is not null)
  )
);

comment on table public.promos is
  'Promos y combos sobre la tarifa normal (D-199, E.131). Baja lógica con archived_at.';

create index promos_hotel_idx on public.promos (hotel_id) where archived_at is null;

create table public.promo_rates (
  promo_id  uuid not null,
  rate_id   uuid not null,
  hotel_id  uuid not null,
  primary key (promo_id, rate_id),
  foreign key (promo_id, hotel_id) references public.promos (id, hotel_id) on delete cascade,
  foreign key (rate_id, hotel_id) references public.rates (id, hotel_id)
);

comment on table public.promo_rates is 'Tarifas a las que aplica una promo (sin filas = todas).';

create table public.stay_restrictions (
  id          uuid primary key default gen_random_uuid(),
  hotel_id    uuid not null references public.hotels (id) on delete cascade,
  name        text not null check (char_length(trim(name)) between 2 and 80),
  starts_on   date not null,
  ends_on     date not null,
  min_nights  integer not null check (min_nights between 1 and 60),
  archived_at timestamptz,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint stay_restrictions_dates check (ends_on >= starts_on)
);

comment on table public.stay_restrictions is
  'Fechas especiales con estadía mínima (D-199): vale si alguna noche de la estadía cae entre starts_on y ends_on (inclusive).';

create index stay_restrictions_hotel_idx on public.stay_restrictions (hotel_id) where archived_at is null;

alter table public.booking_rooms
  add column promo_id uuid references public.promos (id) on delete set null;

comment on column public.booking_rooms.promo_id is 'Promo con la que se calculó el precio (referencia).';

alter table public.promos enable row level security;
alter table public.promo_rates enable row level security;
alter table public.stay_restrictions enable row level security;
grant select on public.promos, public.promo_rates, public.stay_restrictions to authenticated;

create policy promos_select on public.promos
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rates', 'view'));
create policy promo_rates_select on public.promo_rates
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rates', 'view'));
create policy stay_restrictions_select on public.stay_restrictions
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rates', 'view'));

-- ---------------------------------------------------------------------------
-- Cotización de una estadía: noche por noche (0118) + promo que gana
-- ---------------------------------------------------------------------------
create or replace function public.room_stay_quote(
  p_room_id   uuid,
  p_check_in  date,
  p_check_out date,
  p_adults    integer default null,
  p_booked_on date default null
)
returns table (total_cents integer, normal_cents integer, promo_id uuid, promo_name text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v          record;
  v_n        integer := p_check_out - p_check_in;
  v_weekend  integer;
  v_day      date;
  v_is_we    boolean;
  v_night    integer;
  v_extra    integer;
  v_room_amt integer[] := '{}';
  v_xtra_amt integer[] := '{}';
  v_normal   bigint := 0;
  v_hotel    uuid;
  v_rate     uuid;
  v_own      boolean;
  v_booked   date;
  v_promo    record;
  v_k        integer;
  v_covered  integer;
  v_total    bigint;
  v_i        integer;
begin
  if p_check_in is null or p_check_out is null or v_n <= 0 then
    return query select 0, 0, null::uuid, null::text;
    return;
  end if;
  select * into v from public.room_night_prices(p_room_id);
  if not found then
    return query select 0, 0, null::uuid, null::text;
    return;
  end if;

  select count(*) into v_weekend
  from generate_series(p_check_in, p_check_out - 1, interval '1 day') g
  where extract(isodow from g)::smallint = any(v.weekend_nights);

  for v_day in
    select g::date from generate_series(p_check_in, p_check_out - 1, interval '1 day') g
  loop
    v_is_we := extract(isodow from v_day)::smallint = any(v.weekend_nights);
    if v_weekend > 0 and v_weekend < v_n then
      if v.mixed_stay_rule = 'all_weekday' then
        v_is_we := false;
      elsif v.mixed_stay_rule = 'all_weekend' then
        v_is_we := true;
      end if;
    end if;
    v_night := case when v_is_we then v.weekend_night_cents else v.weekday_night_cents end;
    v_extra := case when v_is_we then v.weekend_extra_cents else v.weekday_extra_cents end;
    v_room_amt := v_room_amt || v_night;
    v_xtra_amt := v_xtra_amt || case when p_adults is null then 0
                                     else coalesce(nullif(v_extra, 0), v_night) * greatest(0, p_adults - 1) end;
    v_normal := v_normal + v_room_amt[array_length(v_room_amt, 1)] + v_xtra_amt[array_length(v_xtra_amt, 1)];
  end loop;

  select r.hotel_id, coalesce(r.rate_id, c.rate_id), r.base_price_cents is not null,
         coalesce(p_booked_on, (now() at time zone h.timezone)::date)
    into v_hotel, v_rate, v_own, v_booked
  from public.rooms r
  join public.hotels h on h.id = r.hotel_id
  left join public.room_categories c on c.id = r.category_id
  where r.id = p_room_id;

  for v_promo in
    select pr.*
    from public.promos pr
    where pr.hotel_id = v_hotel
      and pr.archived_at is null
      and (pr.min_nights is null or v_n >= pr.min_nights)
      and (case when pr.date_basis = 'stay' then p_check_in else v_booked end)
          between coalesce(pr.starts_on, '-infinity'::date) and coalesce(pr.ends_on, 'infinity'::date)
      and (
        not exists (select 1 from public.promo_rates x where x.promo_id = pr.id)
        or (not v_own and exists (
              select 1 from public.promo_rates x where x.promo_id = pr.id and x.rate_id = v_rate))
      )
    order by pr.priority desc, pr.created_at desc
  loop
    if v_promo.kind = 'discount' then
      v_total := v_normal - round(v_normal * v_promo.discount_percent / 100.0);
      return query select v_total::integer, v_normal::integer, v_promo.id, v_promo.name;
      return;
    end if;

    -- Paquete: precio fijo por N noches de la habitación; la persona extra se
    -- cobra aparte noche por noche, como siempre.
    if v_n < v_promo.package_nights then
      continue;
    end if;
    if v_promo.extra_nights = 'exact_only' and v_n <> v_promo.package_nights then
      continue;
    end if;
    v_k := case when v_promo.extra_nights = 'repeat_package' then v_n / v_promo.package_nights else 1 end;
    v_covered := v_k * v_promo.package_nights;
    v_total := v_k::bigint * v_promo.package_price_cents;
    for v_i in 1 .. v_n loop
      v_total := v_total + v_xtra_amt[v_i];
      if v_i > v_covered then
        v_total := v_total + v_room_amt[v_i];
      end if;
    end loop;
    return query select v_total::integer, v_normal::integer, v_promo.id, v_promo.name;
    return;
  end loop;

  return query select v_normal::integer, v_normal::integer, null::uuid, null::text;
end;
$$;

comment on function public.room_stay_quote(uuid, date, date, integer, date) is
  'Precio de una estadía con fin de semana y la promo que gana (D-199). p_booked_on null = hoy en la zona del hotel. Uso interno.';

revoke all on function public.room_stay_quote(uuid, date, date, integer, date) from public, anon, authenticated;

create or replace function public.room_stay_price(
  p_room_id   uuid,
  p_check_in  date,
  p_check_out date,
  p_adults    integer default null
)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select q.total_cents from public.room_stay_quote(p_room_id, p_check_in, p_check_out, p_adults, null) q;
$$;

-- Web pública: estimación por categoría (la habitación más barata) para 0 a N
-- personas; 0 = sin persona extra (listado). Solo precios y nombre de la promo.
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
    where r.category_id = c.id and r.status = 'active'
    order by sq.total_cents asc
    limit 1
  ) q
  where c.hotel_id = p_hotel_id
    and c.status = 'active'
    and p_check_out > p_check_in
    and p_check_out - p_check_in <= 60;
$$;

revoke all on function public.public_category_quotes(uuid, date, date, integer) from public;
grant execute on function public.public_category_quotes(uuid, date, date, integer) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Gestión (rates.edit; auditada)
-- ---------------------------------------------------------------------------
create or replace function public.save_promo(
  p_hotel_id            uuid,
  p_promo_id            uuid,
  p_name                text,
  p_kind                text,
  p_package_nights      integer,
  p_package_price_cents integer,
  p_extra_nights        text,
  p_discount_percent    integer,
  p_date_basis          text,
  p_starts_on           date,
  p_ends_on             date,
  p_priority            integer,
  p_min_nights          integer,
  p_rate_ids            uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id     uuid := p_promo_id;
  v_before jsonb;
  v_after  jsonb;
  v_name   text := trim(coalesce(p_name, ''));
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'El nombre de la promo debe tener entre 2 y 80 caracteres' using errcode = 'check_violation';
  end if;
  if p_kind = 'package' and (p_package_nights is null or p_package_nights < 1 or p_package_price_cents is null or p_package_price_cents < 0) then
    raise exception 'Un paquete necesita cantidad de noches y precio' using errcode = 'check_violation';
  end if;
  if p_kind = 'discount' and (p_discount_percent is null or p_discount_percent not between 1 and 100) then
    raise exception 'El descuento tiene que ser de 1 a 100 %%' using errcode = 'check_violation';
  end if;
  if p_kind not in ('package', 'discount') then
    raise exception 'Tipo de promo inválido' using errcode = 'check_violation';
  end if;
  if p_starts_on is not null and p_ends_on is not null and p_ends_on < p_starts_on then
    raise exception 'La promo termina antes de empezar' using errcode = 'check_violation';
  end if;
  if exists (select 1 from unnest(coalesce(p_rate_ids, '{}')) x
             where not exists (select 1 from public.rates r
                               where r.id = x and r.hotel_id = p_hotel_id and r.archived_at is null)) then
    raise exception 'Una o más tarifas no pertenecen al hotel' using errcode = 'check_violation';
  end if;

  if v_id is not null then
    select to_jsonb(p) || jsonb_build_object('rate_ids',
             (select coalesce(jsonb_agg(rate_id), '[]') from public.promo_rates where promo_id = p.id))
      into v_before
    from public.promos p
    where p.id = v_id and p.hotel_id = p_hotel_id and p.archived_at is null
    for update;
    if v_before is null then
      raise exception 'Promo no encontrada' using errcode = 'no_data_found';
    end if;
    update public.promos
    set name = v_name, kind = p_kind,
        package_nights = case when p_kind = 'package' then p_package_nights end,
        package_price_cents = case when p_kind = 'package' then p_package_price_cents end,
        extra_nights = coalesce(p_extra_nights, 'extra_at_rate'),
        discount_percent = case when p_kind = 'discount' then p_discount_percent end,
        date_basis = coalesce(p_date_basis, 'stay'),
        starts_on = p_starts_on, ends_on = p_ends_on,
        priority = coalesce(p_priority, 0), min_nights = p_min_nights,
        updated_at = now()
    where id = v_id;
    delete from public.promo_rates where promo_id = v_id;
  else
    insert into public.promos
      (hotel_id, name, kind, package_nights, package_price_cents, extra_nights, discount_percent,
       date_basis, starts_on, ends_on, priority, min_nights, created_by)
    values
      (p_hotel_id, v_name, p_kind,
       case when p_kind = 'package' then p_package_nights end,
       case when p_kind = 'package' then p_package_price_cents end,
       coalesce(p_extra_nights, 'extra_at_rate'),
       case when p_kind = 'discount' then p_discount_percent end,
       coalesce(p_date_basis, 'stay'), p_starts_on, p_ends_on, coalesce(p_priority, 0), p_min_nights,
       auth.uid())
    returning id into v_id;
  end if;

  insert into public.promo_rates (promo_id, rate_id, hotel_id)
  select v_id, x, p_hotel_id from (select distinct unnest(coalesce(p_rate_ids, '{}')) x) s;

  select to_jsonb(p) || jsonb_build_object('rate_ids', coalesce(to_jsonb(p_rate_ids), '[]'))
    into v_after from public.promos p where p.id = v_id;

  perform public.log_audit(p_hotel_id, case when p_promo_id is null then 'create' else 'update' end,
    'promo', v_id::text, jsonb_build_object('before', v_before, 'after', v_after));
  return v_id;
end;
$$;

revoke all on function public.save_promo(uuid, uuid, text, text, integer, integer, text, integer, text, date, date, integer, integer, uuid[]) from public, anon;
grant execute on function public.save_promo(uuid, uuid, text, text, integer, integer, text, integer, text, date, date, integer, integer, uuid[]) to authenticated;

create or replace function public.archive_promo(p_promo_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_promo public.promos;
begin
  select * into v_promo from public.promos where id = p_promo_id for update;
  if v_promo.id is null or v_promo.archived_at is not null then
    raise exception 'Promo no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_platform_admin() or public.has_permission(v_promo.hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  update public.promos set archived_at = now(), updated_at = now() where id = v_promo.id;
  perform public.log_audit(v_promo.hotel_id, 'archive', 'promo', v_promo.id::text,
    jsonb_build_object('name', v_promo.name));
end;
$$;

revoke all on function public.archive_promo(uuid) from public, anon;
grant execute on function public.archive_promo(uuid) to authenticated;

create or replace function public.set_rate_min_nights(p_rate_id uuid, p_min_nights integer)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rate public.rates;
begin
  select * into v_rate from public.rates where id = p_rate_id for update;
  if v_rate.id is null or v_rate.archived_at is not null then
    raise exception 'Tarifa no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_platform_admin() or public.has_permission(v_rate.hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  if p_min_nights is not null and p_min_nights not between 1 and 60 then
    raise exception 'La estadía mínima tiene que ser de 1 a 60 noches' using errcode = 'check_violation';
  end if;
  update public.rates set min_nights = p_min_nights, updated_at = now() where id = v_rate.id;
  perform public.log_audit(v_rate.hotel_id, 'update', 'rate', v_rate.id::text,
    jsonb_build_object('before', jsonb_build_object('min_nights', v_rate.min_nights),
                       'after', jsonb_build_object('min_nights', p_min_nights)));
end;
$$;

revoke all on function public.set_rate_min_nights(uuid, integer) from public, anon;
grant execute on function public.set_rate_min_nights(uuid, integer) to authenticated;

create or replace function public.create_stay_restriction(
  p_hotel_id   uuid,
  p_name       text,
  p_starts_on  date,
  p_ends_on    date,
  p_min_nights integer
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
    raise exception 'Poné un nombre de 2 a 80 caracteres' using errcode = 'check_violation';
  end if;
  if p_starts_on is null or p_ends_on is null or p_ends_on < p_starts_on then
    raise exception 'Revisá las fechas: la última noche tiene que ser igual o posterior a la primera' using errcode = 'check_violation';
  end if;
  if p_min_nights is null or p_min_nights not between 1 and 60 then
    raise exception 'La estadía mínima tiene que ser de 1 a 60 noches' using errcode = 'check_violation';
  end if;
  insert into public.stay_restrictions (hotel_id, name, starts_on, ends_on, min_nights, created_by)
  values (p_hotel_id, v_name, p_starts_on, p_ends_on, p_min_nights, auth.uid())
  returning id into v_id;
  perform public.log_audit(p_hotel_id, 'create', 'stay_restriction', v_id::text,
    jsonb_build_object('name', v_name, 'starts_on', p_starts_on, 'ends_on', p_ends_on, 'min_nights', p_min_nights));
  return v_id;
end;
$$;

revoke all on function public.create_stay_restriction(uuid, text, date, date, integer) from public, anon;
grant execute on function public.create_stay_restriction(uuid, text, date, date, integer) to authenticated;

create or replace function public.archive_stay_restriction(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.stay_restrictions;
begin
  select * into v_row from public.stay_restrictions where id = p_id for update;
  if v_row.id is null or v_row.archived_at is not null then
    raise exception 'Fecha especial no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_platform_admin() or public.has_permission(v_row.hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  update public.stay_restrictions set archived_at = now() where id = v_row.id;
  perform public.log_audit(v_row.hotel_id, 'archive', 'stay_restriction', v_row.id::text,
    jsonb_build_object('name', v_row.name));
end;
$$;

revoke all on function public.archive_stay_restriction(uuid) from public, anon;
grant execute on function public.archive_stay_restriction(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Reglas y funciones que cobran: definiciones vigentes (0017, 0118) con la
-- estadía mínima nueva y la cotización con promo.
-- ---------------------------------------------------------------------------

create or replace function public.validate_booking_rules(
  p_hotel_id   uuid,
  p_check_in   date,
  p_check_out  date,
  p_room_ids   uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_nights        integer;
  v_settings      jsonb;
  v_room          record;
  v_min_stay      integer;
  v_max_stay      integer;
  v_checkin_days  smallint[];
  v_checkout_days smallint[];
  v_checkin_dow   integer;
  v_checkout_dow  integer;
  v_special       record;
  v_rate_min      integer;
begin
  v_nights := p_check_out - p_check_in;

  -- Fechas especiales con estadía mínima (E.131): vale si alguna noche cae en el rango.
  select name, min_nights into v_special
  from public.stay_restrictions
  where hotel_id = p_hotel_id and archived_at is null
    and starts_on <= p_check_out - 1 and ends_on >= p_check_in
    and min_nights > v_nights
  order by min_nights desc
  limit 1;
  if v_special.min_nights is not null then
    raise exception 'En esas fechas (%) la estadía mínima es de % noches', v_special.name, v_special.min_nights
      using errcode = 'check_violation';
  end if;

  select settings into v_settings from public.hotels where id = p_hotel_id;

  for v_room in
    select r.id, c.min_stay, c.max_stay, c.checkin_days, c.checkout_days
    from public.rooms r
    left join public.room_categories c on c.id = r.category_id
    where r.id = any(p_room_ids) and r.hotel_id = p_hotel_id
  loop
    -- Resolver cada regla: categoría, y si es NULL hereda del hotel.
    v_min_stay := v_room.min_stay;
    if v_min_stay is null then
      v_min_stay := (v_settings->>'min_stay')::integer;
    end if;

    v_max_stay := v_room.max_stay;
    if v_max_stay is null then
      v_max_stay := (v_settings->>'max_stay')::integer;
    end if;

    v_checkin_days := v_room.checkin_days;
    if v_checkin_days is null and jsonb_typeof(v_settings->'checkin_days') = 'array' then
      select array_agg(x::smallint) into v_checkin_days
      from jsonb_array_elements_text(v_settings->'checkin_days') as x;
    end if;

    v_checkout_days := v_room.checkout_days;
    if v_checkout_days is null and jsonb_typeof(v_settings->'checkout_days') = 'array' then
      select array_agg(x::smallint) into v_checkout_days
      from jsonb_array_elements_text(v_settings->'checkout_days') as x;
    end if;

    if v_min_stay is not null and v_nights < v_min_stay then
      raise exception 'La estadía mínima es de % noches', v_min_stay
        using errcode = 'check_violation';
    end if;

    -- Estadía mínima de la tarifa de la habitación (E.131).
    select rt.min_nights into v_rate_min
    from public.rooms r2
    left join public.room_categories c2 on c2.id = r2.category_id
    join public.rates rt on rt.id = coalesce(r2.rate_id, c2.rate_id)
    where r2.id = v_room.id;
    if v_rate_min is not null and v_nights < v_rate_min then
      raise exception 'La estadía mínima de esta tarifa es de % noches', v_rate_min
        using errcode = 'check_violation';
    end if;

    if v_max_stay is not null and v_nights > v_max_stay then
      raise exception 'La estadía máxima es de % noches', v_max_stay
        using errcode = 'check_violation';
    end if;

    v_checkin_dow := extract(isodow from p_check_in)::integer;
    if v_checkin_days is not null
       and cardinality(v_checkin_days) > 0
       and not (v_checkin_dow = any(v_checkin_days)) then
      raise exception 'El ingreso no está permitido en ese día de la semana'
        using errcode = 'check_violation';
    end if;

    v_checkout_dow := extract(isodow from p_check_out)::integer;
    if v_checkout_days is not null
       and cardinality(v_checkout_days) > 0
       and not (v_checkout_dow = any(v_checkout_days)) then
      raise exception 'La salida no está permitida en ese día de la semana'
        using errcode = 'check_violation';
    end if;
  end loop;
end;
$$;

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
  v_promo_id   uuid;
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

    select q.total_cents, q.promo_id into v_price, v_promo_id
      from public.room_stay_quote(v_room.id, p_check_in, p_check_out, null, null) q;
    v_total := v_total + v_price;
    v_inserted := v_inserted + 1;

    insert into public.booking_rooms
      (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status, rate_id, promo_id)
    values
      (v_booking_id, p_hotel_id, v_room.id, p_check_in, p_check_out, v_price, p_status, v_room.rate_id, v_promo_id);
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
  v_promo_id  uuid;
  v_booked_on date;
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
  select (b.created_at at time zone h.timezone)::date into v_booked_on
  from public.bookings b join public.hotels h on h.id = b.hotel_id
  where b.id = v_line.booking_id;
  select q.total_cents, q.promo_id into v_new_price, v_promo_id
  from public.room_stay_quote(
    v_room.id, p_new_check_in, p_new_check_out,
    case when v_line.b_origin = 'web' then coalesce(v_line.b_adults, 1) else null end,
    v_booked_on) q;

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
        rate_id = v_rate_id,
        promo_id = v_promo_id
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
