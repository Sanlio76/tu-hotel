-- 0137 — Extras de tarifa (M5, E.191): servicios por estadía o por noche.
--
-- * Un extra cuelga de una tarifa: nombre, importe en centavos + moneda (la de
--   la tarifa, foto al crear), modo `per_stay` (una vez por estadía) o
--   `per_night` (por cada noche), baja lógica con archived_at.
-- * La cotización única (`room_stay_quote_people`) suma los extras como
--   renglones aparte: columnas nuevas `extras_per_stay_cents` y
--   `extras_per_night_cents` (este último ya multiplicado por las noches) al
--   final de su resultado; `total_cents` los incluye y `normal_cents` sigue
--   siendo el total nocturno sin promo ni extras (las promos no descuentan
--   extras). `room_stay_extras_quote` devuelve el detalle por extra.
-- * Sin extras cargados, todo cotiza igual que antes. Las reservas hechas
--   conservan su precio guardado (no se recalcula nada existente).
-- * Permisos: configurar extras pide `rates.edit`; lectura `rates.view`.

create table public.rate_extras (
  id           uuid primary key default gen_random_uuid(),
  hotel_id     uuid not null references public.hotels (id) on delete cascade,
  rate_id      uuid not null,
  name         text not null check (char_length(trim(name)) between 2 and 80),
  amount_cents integer not null check (amount_cents >= 0),
  currency     char(3) not null,
  mode         text not null check (mode in ('per_stay', 'per_night')),
  archived_at  timestamptz,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint rate_extras_same_hotel
    foreign key (rate_id, hotel_id) references public.rates (id, hotel_id) on delete cascade
);

comment on table public.rate_extras is
  'Extras de una tarifa (M5): servicios por estadía (per_stay, una vez) o por noche (per_night). Importe en centavos + moneda de la tarifa. Baja lógica con archived_at.';

create unique index rate_extras_rate_name_active
  on public.rate_extras (rate_id, lower(name)) where archived_at is null;
create index rate_extras_rate_idx
  on public.rate_extras (rate_id) where archived_at is null;
create index rate_extras_hotel_idx on public.rate_extras (hotel_id);

alter table public.rate_extras enable row level security;
grant select on public.rate_extras to authenticated;

-- Lectura: miembros con rates.view (mismo criterio que rates). Escrituras solo por RPC.
create policy rate_extras_select on public.rate_extras
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rates', 'view'));

-- ---------------------------------------------------------------------------
-- Alta / edición / baja de extras (rates.edit; auditadas)
-- ---------------------------------------------------------------------------
create or replace function public.create_rate_extra(
  p_rate_id      uuid,
  p_name         text,
  p_amount_cents integer,
  p_mode         text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rate public.rates;
  v_id   uuid;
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
    raise exception 'El nombre del extra debe tener entre 2 y 80 caracteres' using errcode = 'check_violation';
  end if;
  if p_amount_cents is null or p_amount_cents < 0 then
    raise exception 'El importe no puede ser negativo' using errcode = 'check_violation';
  end if;
  if p_mode not in ('per_stay', 'per_night') then
    raise exception 'Modo de extra inválido' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.rate_extras
             where rate_id = v_rate.id and archived_at is null and lower(name) = lower(v_name)) then
    raise exception 'Ya hay un extra con ese nombre en esta tarifa' using errcode = 'unique_violation';
  end if;

  insert into public.rate_extras (hotel_id, rate_id, name, amount_cents, currency, mode, created_by)
  values (v_rate.hotel_id, v_rate.id, v_name, p_amount_cents, v_rate.currency, p_mode, auth.uid())
  returning id into v_id;

  perform public.log_audit(v_rate.hotel_id, 'create', 'rate_extra', v_id::text,
    jsonb_build_object('rate_id', v_rate.id, 'name', v_name,
                       'amount_cents', p_amount_cents, 'currency', v_rate.currency, 'mode', p_mode));
  return v_id;
end;
$$;

revoke all on function public.create_rate_extra(uuid, text, integer, text) from public, anon;
grant execute on function public.create_rate_extra(uuid, text, integer, text) to authenticated;

create or replace function public.update_rate_extra(
  p_extra_id     uuid,
  p_name         text,
  p_amount_cents integer,
  p_mode         text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_extra public.rate_extras;
  v_name  text := trim(coalesce(p_name, ''));
begin
  select * into v_extra from public.rate_extras where id = p_extra_id for update;
  if v_extra.id is null or v_extra.archived_at is not null then
    raise exception 'Extra no encontrado' using errcode = 'no_data_found';
  end if;
  if not (public.is_platform_admin() or public.has_permission(v_extra.hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'El nombre del extra debe tener entre 2 y 80 caracteres' using errcode = 'check_violation';
  end if;
  if p_amount_cents is null or p_amount_cents < 0 then
    raise exception 'El importe no puede ser negativo' using errcode = 'check_violation';
  end if;
  if p_mode not in ('per_stay', 'per_night') then
    raise exception 'Modo de extra inválido' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.rate_extras
             where rate_id = v_extra.rate_id and archived_at is null
               and lower(name) = lower(v_name) and id <> v_extra.id) then
    raise exception 'Ya hay un extra con ese nombre en esta tarifa' using errcode = 'unique_violation';
  end if;

  update public.rate_extras
  set name = v_name, amount_cents = p_amount_cents, mode = p_mode, updated_at = now()
  where id = v_extra.id;

  perform public.log_audit(v_extra.hotel_id, 'update', 'rate_extra', v_extra.id::text,
    jsonb_build_object(
      'before', jsonb_build_object('rate_id', v_extra.rate_id, 'name', v_extra.name,
                                   'amount_cents', v_extra.amount_cents, 'mode', v_extra.mode),
      'after', jsonb_build_object('rate_id', v_extra.rate_id, 'name', v_name,
                                  'amount_cents', p_amount_cents, 'mode', p_mode)));
end;
$$;

revoke all on function public.update_rate_extra(uuid, text, integer, text) from public, anon;
grant execute on function public.update_rate_extra(uuid, text, integer, text) to authenticated;

create or replace function public.archive_rate_extra(p_extra_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_extra public.rate_extras;
begin
  select * into v_extra from public.rate_extras where id = p_extra_id for update;
  if v_extra.id is null or v_extra.archived_at is not null then
    raise exception 'Extra no encontrado' using errcode = 'no_data_found';
  end if;
  if not (public.is_platform_admin() or public.has_permission(v_extra.hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;

  update public.rate_extras set archived_at = now(), updated_at = now() where id = v_extra.id;
  perform public.log_audit(v_extra.hotel_id, 'archive', 'rate_extra', v_extra.id::text,
    jsonb_build_object('rate_id', v_extra.rate_id, 'name', v_extra.name));
end;
$$;

revoke all on function public.archive_rate_extra(uuid) from public, anon;
grant execute on function public.archive_rate_extra(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Renglones de extras de una estadía (detalle único para cotizar y mostrar)
-- ---------------------------------------------------------------------------
-- Una fila por extra activo de la tarifa efectiva de la habitación (la propia
-- o la de su tipo; una habitación con precio propio no tiene tarifa ni extras).
-- `per_stay` suma una vez; `per_night`, el importe por cada noche.
create or replace function public.room_stay_extras_quote(
  p_room_id   uuid,
  p_check_in  date,
  p_check_out date
)
returns table (rate_extra_id uuid, name text, mode text, amount_cents integer,
               currency char(3), nights integer, total_cents integer)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_nights integer := p_check_out - p_check_in;
  v_rate   uuid;
begin
  if p_check_in is null or p_check_out is null or v_nights <= 0 then
    return;
  end if;
  select case when r.base_price_cents is not null then null
              else coalesce(r.rate_id, c.rate_id) end
    into v_rate
  from public.rooms r
  left join public.room_categories c on c.id = r.category_id
  where r.id = p_room_id;
  if v_rate is null then
    return;
  end if;
  return query
    select e.id, e.name, e.mode, e.amount_cents, e.currency, v_nights,
           case when e.mode = 'per_stay' then e.amount_cents
                else e.amount_cents * v_nights end
    from public.rate_extras e
    join public.rates rt on rt.id = e.rate_id and rt.archived_at is null
    where e.rate_id = v_rate and e.archived_at is null
    order by e.created_at, e.name;
end;
$$;

comment on function public.room_stay_extras_quote(uuid, date, date) is
  'Renglones de extras de una estadía en una habitación (tarifa efectiva): por estadía una vez, por noche multiplicado. Fuente única para el detalle y para room_stay_quote_people.';

-- Sin EXECUTE para anon/authenticated: solo la invoca room_stay_quote_people
-- (security definer, corre como owner). El detalle visible lo lee el servidor
-- a través de las funciones de cotización, no llamando a esta directo.
revoke all on function public.room_stay_extras_quote(uuid, date, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Cotización única con extras (recreación; solo cambian las columnas nuevas)
-- ---------------------------------------------------------------------------
drop function public.public_category_quote(uuid, uuid, date, date, integer, smallint[]);
drop function public.panel_booking_quote(uuid, uuid[], date, date, integer, smallint[]);
drop function public.room_stay_price(uuid, date, date, integer);
drop function public.room_stay_quote(uuid, date, date, integer, date);
drop function public.room_stay_quote_people(uuid, date, date, integer, date, smallint[]);

-- Idéntica a la 0127, con dos columnas nuevas al final del resultado:
-- extras_per_stay_cents (una vez por estadía) y extras_per_night_cents (ya
-- multiplicado por las noches). Van en total_cents pero NO en normal_cents:
-- la promo descuenta solo el precio nocturno, los extras van enteros.
create function public.room_stay_quote_people(
  p_room_id       uuid,
  p_check_in      date,
  p_check_out     date,
  p_adults        integer,
  p_booked_on     date,
  p_children_ages smallint[]
)
returns table (total_cents integer, normal_cents integer, promo_id uuid, promo_name text,
               extras_per_stay_cents integer, extras_per_night_cents integer)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v           record;
  v_n         integer := p_check_out - p_check_in;
  v_weekend   integer;
  v_day       date;
  v_is_we     boolean;
  v_night     integer;
  v_full      integer;
  v_extra     integer;
  v_room_amt  integer[] := '{}';
  v_xtra_amt  integer[] := '{}';
  v_normal    bigint := 0;
  v_hotel     uuid;
  v_rate      uuid;
  v_own       boolean;
  v_booked    date;
  v_mode      text := 'extra_person';
  v_kids      record;
  v_guests    integer;
  v_child_fix integer := 0;
  v_base      record;
  v_tier      record;
  v_promo     record;
  v_k         integer;
  v_covered   integer;
  v_total     bigint;
  v_i         integer;
  v_extras_stay  bigint := 0;
  v_extras_night bigint := 0;
begin
  if p_check_in is null or p_check_out is null or v_n <= 0 then
    return query select 0, 0, null::uuid, null::text, 0, 0;
    return;
  end if;
  select * into v from public.room_night_prices(p_room_id);
  if not found then
    return query select 0, 0, null::uuid, null::text, 0, 0;
    return;
  end if;

  select r.hotel_id, coalesce(r.rate_id, c.rate_id), r.base_price_cents is not null,
         coalesce(p_booked_on, (now() at time zone h.timezone)::date)
    into v_hotel, v_rate, v_own, v_booked
  from public.rooms r
  join public.hotels h on h.id = r.hotel_id
  left join public.room_categories c on c.id = r.category_id
  where r.id = p_room_id;

  -- Una habitación con precio propio cobra siempre noche + persona extra.
  if not v_own and v_rate is not null then
    select coalesce(rt.pricing_mode, 'extra_person') into v_mode from public.rates rt where rt.id = v_rate;
  end if;

  if p_adults is not null then
    select * into v_kids from public._child_price_effects(v_hotel, p_children_ages);
    v_guests := p_adults + v_kids.as_adult;
    v_child_fix := v_kids.fixed_cents;
  end if;

  if v_mode = 'by_occupancy' then
    select * into v_base from public.rate_occupancy_prices
    where rate_id = v_rate and archived_at is null
    order by min_guests limit 1;
    if v_base.id is null then
      v_mode := 'extra_person';
    elsif v_guests is null then
      v_tier := v_base;
    else
      select * into v_tier from public.rate_occupancy_prices
      where rate_id = v_rate and archived_at is null and v_guests between min_guests and max_guests;
      if v_tier.id is null then
        return query select null::integer, null::integer, null::uuid, null::text, null::integer, null::integer;
        return;
      end if;
    end if;
  end if;

  -- Extras de la tarifa efectiva (renglones aparte; ver room_stay_extras_quote).
  select coalesce(sum(case when x.mode = 'per_stay' then x.total_cents else 0 end), 0),
         coalesce(sum(case when x.mode = 'per_night' then x.total_cents else 0 end), 0)
    into v_extras_stay, v_extras_night
  from public.room_stay_extras_quote(p_room_id, p_check_in, p_check_out) x;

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
    if v_mode = 'by_occupancy' then
      -- La habitación vale el primer tramo; la diferencia hasta el tramo de la
      -- cantidad de personas se cobra aparte (también con paquetes).
      v_night := case when v_is_we then coalesce(v_base.weekend_night_cents, v_base.night_cents)
                      else v_base.night_cents end;
      v_full := case when v_is_we then coalesce(v_tier.weekend_night_cents, v_tier.night_cents)
                     else v_tier.night_cents end;
      v_room_amt := v_room_amt || v_night;
      v_xtra_amt := v_xtra_amt || (v_full - v_night + v_child_fix);
    else
      v_night := case when v_is_we then v.weekend_night_cents else v.weekday_night_cents end;
      v_extra := case when v_is_we then v.weekend_extra_cents else v.weekday_extra_cents end;
      v_room_amt := v_room_amt || v_night;
      v_xtra_amt := v_xtra_amt || case when v_guests is null then 0
                                       else coalesce(nullif(v_extra, 0), v_night) * greatest(0, v_guests - 1)
                                            + v_child_fix end;
    end if;
    v_normal := v_normal + v_room_amt[array_length(v_room_amt, 1)] + v_xtra_amt[array_length(v_xtra_amt, 1)];
  end loop;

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
      return query select (v_total + v_extras_stay + v_extras_night)::integer, v_normal::integer,
                          v_promo.id, v_promo.name,
                          v_extras_stay::integer, v_extras_night::integer;
      return;
    end if;

    -- Paquete: precio fijo por N noches de la habitación; personas y menores
    -- se cobran aparte noche por noche, como siempre.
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
    return query select (v_total + v_extras_stay + v_extras_night)::integer, v_normal::integer,
                        v_promo.id, v_promo.name,
                        v_extras_stay::integer, v_extras_night::integer;
    return;
  end loop;

  return query select (v_normal + v_extras_stay + v_extras_night)::integer, v_normal::integer,
                      null::uuid, null::text,
                      v_extras_stay::integer, v_extras_night::integer;
end;
$$;

comment on function public.room_stay_quote_people(uuid, date, date, integer, date, smallint[]) is
  'Precio de una estadía: fin de semana, modo de la tarifa, menores, promo y extras de la tarifa (renglones aparte en extras_*_cents; la promo no los descuenta). total null = la tarifa no tiene precio para esa cantidad de personas. Uso interno.';

revoke all on function public.room_stay_quote_people(uuid, date, date, integer, date, smallint[]) from public, anon, authenticated;

-- Atajos de siempre, ahora sobre el cálculo único (mismo resultado sin menores ni extras).
create function public.room_stay_quote(
  p_room_id   uuid,
  p_check_in  date,
  p_check_out date,
  p_adults    integer default null,
  p_booked_on date default null
)
returns table (total_cents integer, normal_cents integer, promo_id uuid, promo_name text,
               extras_per_stay_cents integer, extras_per_night_cents integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select q.* from public.room_stay_quote_people(p_room_id, p_check_in, p_check_out, p_adults, p_booked_on, null) q;
$$;

revoke all on function public.room_stay_quote(uuid, date, date, integer, date) from public, anon, authenticated;

create function public.room_stay_price(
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
  select q.total_cents from public.room_stay_quote_people(p_room_id, p_check_in, p_check_out, p_adults, null, null) q;
$$;

revoke all on function public.room_stay_price(uuid, date, date, integer) from public, anon, authenticated;

-- Panel, «Nueva reserva»: precio de cada habitación elegida (con sus extras).
create function public.panel_booking_quote(
  p_hotel_id      uuid,
  p_room_ids      uuid[],
  p_check_in      date,
  p_check_out     date,
  p_adults        integer,
  p_children_ages smallint[] default null
)
returns table (room_id uuid, room_code text, total_cents integer, normal_cents integer,
               promo_name text, by_guests boolean,
               extras_per_stay_cents integer, extras_per_night_cents integer)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_ids uuid[];
  v_by  boolean;
begin
  if not (public.is_platform_admin()
          or (public.is_hotel_member(p_hotel_id) and public.has_permission(p_hotel_id, 'bookings', 'create'))) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(coalesce(p_room_ids, '{}')) x;
  v_by := cardinality(v_ids) = 1;
  return query
    select r.id, r.code, q.total_cents, q.normal_cents, q.promo_name, v_by,
           q.extras_per_stay_cents, q.extras_per_night_cents
    from public.rooms r
    cross join lateral public.room_stay_quote_people(
      r.id, p_check_in, p_check_out,
      case when v_by then greatest(coalesce(p_adults, 1), 1) else null end,
      null,
      case when v_by then p_children_ages else null end) q
    where r.id = any(v_ids) and r.hotel_id = p_hotel_id
    order by r.sort_order, r.code;
end;
$$;

revoke all on function public.panel_booking_quote(uuid, uuid[], date, date, integer, smallint[]) from public, anon;
grant execute on function public.panel_booking_quote(uuid, uuid[], date, date, integer, smallint[]) to authenticated;

-- Web pública: precio exacto de un tipo para adultos + menores, con extras.
create function public.public_category_quote(
  p_hotel_id      uuid,
  p_category_id   uuid,
  p_check_in      date,
  p_check_out     date,
  p_adults        integer,
  p_children_ages smallint[] default null
)
returns table (total_cents integer, normal_cents integer, promo_name text,
               extras_per_stay_cents integer, extras_per_night_cents integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select sq.total_cents, sq.normal_cents, sq.promo_name,
         sq.extras_per_stay_cents, sq.extras_per_night_cents
  from public.room_categories c
  join public.hotels h on h.id = c.hotel_id and h.status = 'active'
  join public.rooms r on r.category_id = c.id and r.status = 'active'
  cross join lateral public.room_stay_quote_people(
    r.id, p_check_in, p_check_out, least(greatest(coalesce(p_adults, 1), 1), 20), null, p_children_ages) sq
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
  where c.id = p_category_id
    and c.hotel_id = p_hotel_id
    and c.status = 'active'
    and p_check_out > p_check_in
    and p_check_out - p_check_in <= 60
    and coalesce(cardinality(p_children_ages), 0) <= 20
  order by f.is_free desc, sq.total_cents asc nulls last, r.sort_order, r.code
  limit 1;
$$;

revoke all on function public.public_category_quote(uuid, uuid, date, date, integer, smallint[]) from public;
grant execute on function public.public_category_quote(uuid, uuid, date, date, integer, smallint[]) to anon, authenticated, service_role;
