-- 0127 — Tarifas por cantidad de personas y niños por edad (Paquete 23, E.155, D-227).
--
-- * Cada tarifa elige cómo cobra (`rates.pricing_mode`):
--   - `extra_person` (por defecto, lo de siempre): noche + persona extra;
--   - `by_occupancy`: precio por noche según la cantidad de personas, por
--     tramos (`rate_occupancy_prices`), con columna de fin de semana opcional.
--   Los tramos de una tarifa empiezan en 1 persona, no se superponen y no dejan
--   huecos. Una cantidad sin tramo no tiene precio: la reserva se rechaza.
-- * Niños por edad (`child_age_bands`, por hotel): cada tramo de edad es
--   gratis, un monto fijo por noche o cuenta como adulto. Sin tramos cargados,
--   los niños no cambian el precio (lo de siempre). Valores a confirmar por el
--   hotel (supuesto configurable, A-73): no se precarga nada.
-- * Un solo cálculo: `room_stay_quote_people` (noche por noche, fin de semana,
--   personas, niños y promo). `room_stay_quote` y `room_stay_price` quedan como
--   atajos con el mismo resultado de siempre para las tarifas por persona extra.
-- * El Panel cobra por personas igual que la web cuando la reserva es de una
--   sola habitación (`bookings.priced_by_guests`). Las reservas hechas
--   conservan su precio: al moverlas se sigue la regla con que se cobraron.
-- * Cambiar las personas de una reserva (`set_booking_guests`) recalcula con
--   confirmación y no toca los pagos.
-- * Permisos: configurar tarifas y niños pide `rates.edit`; todo se audita.

-- ---------------------------------------------------------------------------
-- Tablas y columnas
-- ---------------------------------------------------------------------------
alter table public.rates
  add column pricing_mode text not null default 'extra_person'
    check (pricing_mode in ('extra_person', 'by_occupancy'));

comment on column public.rates.pricing_mode is
  'Cómo cobra la tarifa: extra_person (noche + persona extra) o by_occupancy (precio por cantidad de personas, rate_occupancy_prices).';

create table public.rate_occupancy_prices (
  id                  uuid primary key default gen_random_uuid(),
  hotel_id            uuid not null references public.hotels (id) on delete cascade,
  rate_id             uuid not null,
  min_guests          smallint not null check (min_guests between 1 and 20),
  max_guests          smallint not null check (max_guests between 1 and 20),
  night_cents         integer not null check (night_cents >= 0),
  weekend_night_cents integer check (weekend_night_cents is null or weekend_night_cents >= 0),
  archived_at         timestamptz,
  created_by          uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  constraint rate_occupancy_range check (max_guests >= min_guests),
  constraint rate_occupancy_same_hotel
    foreign key (rate_id, hotel_id) references public.rates (id, hotel_id) on delete cascade,
  constraint rate_occupancy_no_overlap
    exclude using gist (rate_id with =, int4range(min_guests, max_guests, '[]') with &&)
    where (archived_at is null)
);

comment on table public.rate_occupancy_prices is
  'Precio por noche según la cantidad de personas de una tarifa by_occupancy (Paquete 23). weekend_night_cents null = igual que entre semana. Baja lógica: al cambiar los tramos se archivan los anteriores.';

create index rate_occupancy_prices_rate_idx on public.rate_occupancy_prices (rate_id) where archived_at is null;
create index rate_occupancy_prices_hotel_idx on public.rate_occupancy_prices (hotel_id);

alter table public.rate_occupancy_prices enable row level security;
grant select on public.rate_occupancy_prices to authenticated;

create policy rate_occupancy_prices_select on public.rate_occupancy_prices
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rates', 'view'));

create table public.child_age_bands (
  id          uuid primary key default gen_random_uuid(),
  hotel_id    uuid not null references public.hotels (id) on delete cascade,
  min_age     smallint not null check (min_age between 0 and 17),
  max_age     smallint not null check (max_age between 0 and 17),
  charge      text not null check (charge in ('free', 'fixed', 'as_adult')),
  night_cents integer check (night_cents is null or night_cents >= 0),
  archived_at timestamptz,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint child_age_range check (max_age >= min_age),
  constraint child_age_fixed_amount check ((charge = 'fixed') = (night_cents is not null)),
  constraint child_age_no_overlap
    exclude using gist (hotel_id with =, int4range(min_age, max_age, '[]') with &&)
    where (archived_at is null)
);

comment on table public.child_age_bands is
  'Cobro de menores por edad (Paquete 23): free, fixed (monto por noche) o as_adult. Sin tramos activos los menores no cambian el precio. Baja lógica.';

create index child_age_bands_hotel_idx on public.child_age_bands (hotel_id) where archived_at is null;

alter table public.child_age_bands enable row level security;
grant select on public.child_age_bands to authenticated;

-- Lo leen los miembros del hotel: lo necesitan las pantallas de reservas.
create policy child_age_bands_select on public.child_age_bands
  for select to authenticated
  using (public.is_hotel_member(hotel_id));

alter table public.bookings
  add column children_ages smallint[]
    check (children_ages is null or (0 <= all (children_ages) and 17 >= all (children_ages))),
  add column priced_by_guests boolean not null default false;

comment on column public.bookings.children_ages is 'Edad de cada menor (0 a 17), si se indicó.';
comment on column public.bookings.priced_by_guests is
  'El precio se calculó con la cantidad de personas (web siempre; Panel desde la 0127 con una sola habitación). Mover la reserva sigue la misma regla.';

-- Las reservas web ya se cobraban por personas: mover una sigue igual que antes.
update public.bookings set priced_by_guests = true where origin = 'web';

-- ---------------------------------------------------------------------------
-- Menores: cuántos cuentan como adulto y cuánto suman por noche (uso interno)
-- ---------------------------------------------------------------------------
create or replace function public._child_price_effects(p_hotel_id uuid, p_ages smallint[])
returns table (as_adult integer, fixed_cents integer)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_age   smallint;
  v_band  record;
  v_adult integer := 0;
  v_fixed integer := 0;
begin
  if p_ages is null or cardinality(p_ages) = 0 then
    return query select 0, 0;
    return;
  end if;
  foreach v_age in array p_ages loop
    if v_age is null or v_age < 0 or v_age > 17 then
      raise exception 'La edad de cada menor tiene que estar entre 0 y 17 años' using errcode = 'check_violation';
    end if;
  end loop;
  if not exists (select 1 from public.child_age_bands
                 where hotel_id = p_hotel_id and archived_at is null) then
    return query select 0, 0;
    return;
  end if;
  foreach v_age in array p_ages loop
    select * into v_band from public.child_age_bands
    where hotel_id = p_hotel_id and archived_at is null and v_age between min_age and max_age;
    if v_band.id is null then
      raise exception 'No hay precio cargado para menores de % años', v_age using errcode = 'check_violation';
    end if;
    if v_band.charge = 'as_adult' then
      v_adult := v_adult + 1;
    elsif v_band.charge = 'fixed' then
      v_fixed := v_fixed + v_band.night_cents;
    end if;
  end loop;
  return query select v_adult, v_fixed;
end;
$$;

revoke all on function public._child_price_effects(uuid, smallint[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Cálculo único de una estadía: noche por noche + personas + niños + promo
-- ---------------------------------------------------------------------------
-- p_adults null = sin personas (listado web «desde» y reservas de varias
-- habitaciones): tarifa por persona extra = solo la noche; por cantidad de
-- personas = el primer tramo. Una cantidad sin tramo devuelve total null.
create or replace function public.room_stay_quote_people(
  p_room_id       uuid,
  p_check_in      date,
  p_check_out     date,
  p_adults        integer,
  p_booked_on     date,
  p_children_ages smallint[]
)
returns table (total_cents integer, normal_cents integer, promo_id uuid, promo_name text)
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
        return query select null::integer, null::integer, null::uuid, null::text;
        return;
      end if;
    end if;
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
      return query select v_total::integer, v_normal::integer, v_promo.id, v_promo.name;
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
    return query select v_total::integer, v_normal::integer, v_promo.id, v_promo.name;
    return;
  end loop;

  return query select v_normal::integer, v_normal::integer, null::uuid, null::text;
end;
$$;

comment on function public.room_stay_quote_people(uuid, date, date, integer, date, smallint[]) is
  'Precio de una estadía: fin de semana, modo de la tarifa (persona extra o por cantidad de personas), menores por edad y promo (Paquete 23). total null = la tarifa no tiene precio para esa cantidad de personas. Uso interno.';

revoke all on function public.room_stay_quote_people(uuid, date, date, integer, date, smallint[]) from public, anon, authenticated;

-- Atajos de siempre, ahora sobre el cálculo único (mismo resultado sin menores).
create or replace function public.room_stay_quote(
  p_room_id   uuid,
  p_check_in  date,
  p_check_out date,
  p_adults    integer default null,
  p_booked_on date default null
)
returns table (total_cents integer, normal_cents integer, promo_id uuid, promo_name text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select q.* from public.room_stay_quote_people(p_room_id, p_check_in, p_check_out, p_adults, p_booked_on, null) q;
$$;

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
  select q.total_cents from public.room_stay_quote_people(p_room_id, p_check_in, p_check_out, p_adults, null, null) q;
$$;

-- ---------------------------------------------------------------------------
-- Configuración (rates.edit; auditada)
-- ---------------------------------------------------------------------------
-- Modo de cobro y tramos de una tarifa. p_tiers: [{min_guests, max_guests,
-- night_cents, weekend_night_cents}]. Con tramos, la noche de la tarifa queda
-- igual al primer tramo (para «desde» y los listados).
create or replace function public.set_rate_pricing(
  p_rate_id uuid,
  p_mode    text,
  p_tiers   jsonb default '[]'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rate   public.rates;
  v_before jsonb;
  v_after  jsonb;
  v_tier   record;
  v_prev   integer := 0;
  v_count  integer := 0;
  v_first  record;
begin
  select * into v_rate from public.rates where id = p_rate_id for update;
  if v_rate.id is null or v_rate.archived_at is not null then
    raise exception 'Tarifa no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_platform_admin() or public.has_permission(v_rate.hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  if p_mode not in ('extra_person', 'by_occupancy') then
    raise exception 'Modo de cobro inválido' using errcode = 'check_violation';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'min_guests', min_guests, 'max_guests', max_guests,
           'night_cents', night_cents, 'weekend_night_cents', weekend_night_cents)
           order by min_guests), '[]'::jsonb)
    into v_before
  from public.rate_occupancy_prices where rate_id = v_rate.id and archived_at is null;

  if p_mode = 'by_occupancy' then
    if p_tiers is null or jsonb_typeof(p_tiers) <> 'array' or jsonb_array_length(p_tiers) = 0 then
      raise exception 'Cargá al menos un tramo de personas' using errcode = 'check_violation';
    end if;
    for v_tier in
      select (t->>'min_guests')::integer as min_g, (t->>'max_guests')::integer as max_g,
             (t->>'night_cents')::integer as night, nullif(t->>'weekend_night_cents', '')::integer as weekend
      from jsonb_array_elements(p_tiers) t
      order by (t->>'min_guests')::integer
    loop
      if v_tier.min_g is null or v_tier.max_g is null or v_tier.min_g < 1 or v_tier.max_g > 20
         or v_tier.max_g < v_tier.min_g then
        raise exception 'Cada tramo va de 1 a 20 personas, con el «hasta» mayor o igual al «desde»'
          using errcode = 'check_violation';
      end if;
      if v_tier.night is null or v_tier.night < 0 or coalesce(v_tier.weekend, 0) < 0 then
        raise exception 'Los precios no pueden ser negativos' using errcode = 'check_violation';
      end if;
      if v_tier.min_g <= v_prev then
        raise exception 'Los tramos se superponen en % personas', v_tier.min_g using errcode = 'check_violation';
      end if;
      if v_tier.min_g > v_prev + 1 then
        raise exception 'Falta un tramo para % personas', v_prev + 1 using errcode = 'check_violation';
      end if;
      v_prev := v_tier.max_g;
      v_count := v_count + 1;
    end loop;

    update public.rate_occupancy_prices set archived_at = now()
    where rate_id = v_rate.id and archived_at is null;
    insert into public.rate_occupancy_prices
      (hotel_id, rate_id, min_guests, max_guests, night_cents, weekend_night_cents, created_by)
    select v_rate.hotel_id, v_rate.id, (t->>'min_guests')::smallint, (t->>'max_guests')::smallint,
           (t->>'night_cents')::integer, nullif(t->>'weekend_night_cents', '')::integer, auth.uid()
    from jsonb_array_elements(p_tiers) t;

    select * into v_first from public.rate_occupancy_prices
    where rate_id = v_rate.id and archived_at is null order by min_guests limit 1;
    update public.rates
    set pricing_mode = 'by_occupancy',
        night_cents = v_first.night_cents,
        weekend_night_cents = v_first.weekend_night_cents,
        extra_guest_cents = 0,
        weekend_extra_guest_cents = null,
        updated_at = now()
    where id = v_rate.id;
    if v_rate.is_auto and v_rate.auto_category_id is not null then
      update public.room_categories
      set base_price_cents = v_first.night_cents, extra_guest_cents = 0
      where id = v_rate.auto_category_id and rate_id = v_rate.id;
    end if;
  else
    -- Vuelve a noche + persona extra; los tramos quedan guardados por si se
    -- vuelve a usar el modo por personas.
    update public.rates set pricing_mode = 'extra_person', updated_at = now() where id = v_rate.id;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'min_guests', min_guests, 'max_guests', max_guests,
           'night_cents', night_cents, 'weekend_night_cents', weekend_night_cents)
           order by min_guests), '[]'::jsonb)
    into v_after
  from public.rate_occupancy_prices where rate_id = v_rate.id and archived_at is null;

  if v_rate.pricing_mode is distinct from p_mode or v_before is distinct from v_after then
    perform public.log_audit(v_rate.hotel_id, 'update', 'rate_pricing', v_rate.id::text,
      jsonb_build_object(
        'before', jsonb_build_object('pricing_mode', v_rate.pricing_mode, 'tiers', v_before),
        'after', jsonb_build_object('pricing_mode', p_mode, 'tiers', v_after)));
  end if;
end;
$$;

revoke all on function public.set_rate_pricing(uuid, text, jsonb) from public, anon;
grant execute on function public.set_rate_pricing(uuid, text, jsonb) to authenticated;

-- Tramos de edad de menores del hotel. p_bands: [{min_age, max_age, charge,
-- night_cents}]. Vacío = los menores no cambian el precio. Con tramos, tienen
-- que cubrir de 0 a 17 años sin huecos ni superposiciones.
create or replace function public.set_child_age_bands(p_hotel_id uuid, p_bands jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_band   record;
  v_prev   integer := -1;
  v_before jsonb;
  v_after  jsonb;
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.hotels where id = p_hotel_id) then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;
  if p_bands is null or jsonb_typeof(p_bands) <> 'array' then
    raise exception 'Tramos de edad inválidos' using errcode = 'check_violation';
  end if;

  for v_band in
    select (b->>'min_age')::integer as min_a, (b->>'max_age')::integer as max_a,
           b->>'charge' as charge, nullif(b->>'night_cents', '')::integer as night
    from jsonb_array_elements(p_bands) b
    order by (b->>'min_age')::integer
  loop
    if v_band.min_a is null or v_band.max_a is null or v_band.min_a < 0 or v_band.max_a > 17
       or v_band.max_a < v_band.min_a then
      raise exception 'Cada tramo de edad va de 0 a 17 años, con el «hasta» mayor o igual al «desde»'
        using errcode = 'check_violation';
    end if;
    if v_band.charge is null or v_band.charge not in ('free', 'fixed', 'as_adult') then
      raise exception 'Elegí cómo cobra cada tramo de edad' using errcode = 'check_violation';
    end if;
    if v_band.charge = 'fixed' and (v_band.night is null or v_band.night < 0) then
      raise exception 'Poné el monto por noche del tramo de % a % años', v_band.min_a, v_band.max_a
        using errcode = 'check_violation';
    end if;
    if v_band.min_a <= v_prev then
      raise exception 'Los tramos de edad se superponen en % años', v_band.min_a using errcode = 'check_violation';
    end if;
    if v_band.min_a > v_prev + 1 then
      raise exception 'Falta un tramo para menores de % años', v_prev + 1 using errcode = 'check_violation';
    end if;
    v_prev := v_band.max_a;
  end loop;
  if jsonb_array_length(p_bands) > 0 and v_prev < 17 then
    raise exception 'Falta un tramo para menores de % años', v_prev + 1 using errcode = 'check_violation';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('min_age', min_age, 'max_age', max_age,
                                               'charge', charge, 'night_cents', night_cents)
                            order by min_age), '[]'::jsonb)
    into v_before
  from public.child_age_bands where hotel_id = p_hotel_id and archived_at is null;

  update public.child_age_bands set archived_at = now()
  where hotel_id = p_hotel_id and archived_at is null;
  insert into public.child_age_bands (hotel_id, min_age, max_age, charge, night_cents, created_by)
  select p_hotel_id, (b->>'min_age')::smallint, (b->>'max_age')::smallint, b->>'charge',
         case when b->>'charge' = 'fixed' then nullif(b->>'night_cents', '')::integer end, auth.uid()
  from jsonb_array_elements(p_bands) b;

  select coalesce(jsonb_agg(jsonb_build_object('min_age', min_age, 'max_age', max_age,
                                               'charge', charge, 'night_cents', night_cents)
                            order by min_age), '[]'::jsonb)
    into v_after
  from public.child_age_bands where hotel_id = p_hotel_id and archived_at is null;

  perform public.log_audit(p_hotel_id, 'update', 'child_age_bands', p_hotel_id::text,
    jsonb_build_object('before', v_before, 'after', v_after));
end;
$$;

revoke all on function public.set_child_age_bands(uuid, jsonb) from public, anon;
grant execute on function public.set_child_age_bands(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Cotizaciones para pantallas (lo que se muestra es lo que se cobra)
-- ---------------------------------------------------------------------------
-- Panel, «Nueva reserva»: precio de cada habitación elegida. Con una sola
-- habitación se cobra por personas; con varias, sin personas (A-74).
create or replace function public.panel_booking_quote(
  p_hotel_id      uuid,
  p_room_ids      uuid[],
  p_check_in      date,
  p_check_out     date,
  p_adults        integer,
  p_children_ages smallint[] default null
)
returns table (room_id uuid, room_code text, total_cents integer, normal_cents integer,
               promo_name text, by_guests boolean)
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
    select r.id, r.code, q.total_cents, q.normal_cents, q.promo_name, v_by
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

-- Web pública: precio exacto de un tipo para adultos + menores, de la
-- habitación que se asignaría (la más barata libre; D-204).
create or replace function public.public_category_quote(
  p_hotel_id      uuid,
  p_category_id   uuid,
  p_check_in      date,
  p_check_out     date,
  p_adults        integer,
  p_children_ages smallint[] default null
)
returns table (total_cents integer, normal_cents integer, promo_name text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select sq.total_cents, sq.normal_cents, sq.promo_name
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

-- Lecturas de precios para pantallas: suman modo de cobro y tramos.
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
  source text,
  pricing_mode text,
  occupancy jsonb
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
           coalesce(r.rate_id, c.rate_id), rt.name, ep.source,
           case when r.base_price_cents is null then coalesce(rt.pricing_mode, 'extra_person')
                else 'extra_person' end,
           case when r.base_price_cents is null and rt.pricing_mode = 'by_occupancy' then
             (select jsonb_agg(jsonb_build_object(
                       'min_guests', o.min_guests, 'max_guests', o.max_guests,
                       'night_cents', o.night_cents, 'weekend_night_cents', o.weekend_night_cents)
                     order by o.min_guests)
              from public.rate_occupancy_prices o
              where o.rate_id = rt.id and o.archived_at is null)
           end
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

-- Web: tramos de la tarifa de cada tipo (precios públicos, para mostrarlos).
create or replace function public.public_category_occupancy(p_hotel_id uuid)
returns table (category_id uuid, min_guests integer, max_guests integer,
               night_cents integer, weekend_night_cents integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.id, o.min_guests::integer, o.max_guests::integer, o.night_cents, o.weekend_night_cents
  from public.room_categories c
  join public.hotels h on h.id = c.hotel_id and h.status = 'active'
  join public.rates rt on rt.id = c.rate_id and rt.pricing_mode = 'by_occupancy'
  join public.rate_occupancy_prices o on o.rate_id = rt.id and o.archived_at is null
  where c.hotel_id = p_hotel_id and c.status = 'active'
  order by c.id, o.min_guests;
$$;

revoke all on function public.public_category_occupancy(uuid) from public;
grant execute on function public.public_category_occupancy(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Cambiar las personas de una reserva (bookings.edit; auditada)
-- ---------------------------------------------------------------------------
-- Con una sola habitación recalcula el precio por personas; con varias solo
-- guarda la cantidad. Si el total cambia hay que confirmarlo. Los pagos no se
-- tocan: el saldo sale del nuevo total menos lo pagado.
create or replace function public.booking_guests_quote(
  p_booking_id    uuid,
  p_adults        integer,
  p_children_ages smallint[] default null
)
returns table (old_total_cents integer, new_total_cents integer, repriced boolean)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_b     record;
  v_line  record;
  v_lines integer;
  v_price integer;
begin
  select b.*, (b.created_at at time zone h.timezone)::date as booked_on into v_b
  from public.bookings b join public.hotels h on h.id = b.hotel_id
  where b.id = p_booking_id;
  if v_b.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_platform_admin() or public.has_permission(v_b.hotel_id, 'bookings', 'edit')) then
    raise exception 'Permiso insuficiente para modificar reservas' using errcode = 'insufficient_privilege';
  end if;
  select count(*) into v_lines from public.booking_rooms
  where booking_id = p_booking_id and status in ('pending', 'confirmed');
  if v_lines <> 1 then
    return query select v_b.total_cents, v_b.total_cents, false;
    return;
  end if;
  select * into v_line from public.booking_rooms
  where booking_id = p_booking_id and status in ('pending', 'confirmed');
  select q.total_cents into v_price
  from public.room_stay_quote_people(v_line.room_id, v_line.check_in, v_line.check_out,
                                     greatest(coalesce(p_adults, 1), 1), v_b.booked_on, p_children_ages) q;
  return query
    select v_b.total_cents,
           case when v_price is null then null::integer
                else (select coalesce(sum(price_cents), 0)::integer from public.booking_rooms
                      where booking_id = p_booking_id and id <> v_line.id) + v_price end,
           true;
end;
$$;

revoke all on function public.booking_guests_quote(uuid, integer, smallint[]) from public, anon;
grant execute on function public.booking_guests_quote(uuid, integer, smallint[]) to authenticated;

create or replace function public.set_booking_guests(
  p_booking_id          uuid,
  p_adults              integer,
  p_children_ages       smallint[] default null,
  p_accept_price_change boolean default false
)
returns table (old_total_cents integer, new_total_cents integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_b        record;
  v_line     record;
  v_lines    integer;
  v_ages     smallint[] := coalesce(p_children_ages, '{}');
  v_price    integer;
  v_promo_id uuid;
  v_total    integer;
  v_payments integer;
  v_reprice  boolean;
  v_deposit_percent integer;
  v_deposit_min integer;
  v_deposit  integer;
begin
  select b.*, (b.created_at at time zone h.timezone)::date as booked_on, h.settings as h_settings
    into v_b
  from public.bookings b join public.hotels h on h.id = b.hotel_id
  where b.id = p_booking_id
  for update of b;
  if v_b.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_platform_admin() or public.has_permission(v_b.hotel_id, 'bookings', 'edit')) then
    raise exception 'Permiso insuficiente para modificar reservas' using errcode = 'insufficient_privilege';
  end if;
  if v_b.status not in ('pending', 'confirmed') then
    raise exception 'Esta reserva ya no se puede cambiar (estado %)', v_b.status using errcode = 'check_violation';
  end if;
  if p_adults is null or p_adults < 1 or p_adults > 20 then
    raise exception 'Cantidad de adultos inválida' using errcode = 'check_violation';
  end if;
  if cardinality(v_ages) > 20 then
    raise exception 'Demasiados menores' using errcode = 'check_violation';
  end if;
  -- Valida las edades aunque no haya recálculo.
  perform public._child_price_effects(v_b.hotel_id, v_ages);

  select count(*) into v_lines from public.booking_rooms
  where booking_id = p_booking_id and status in ('pending', 'confirmed');
  v_reprice := v_lines = 1;
  v_total := v_b.total_cents;

  if v_reprice then
    select * into v_line from public.booking_rooms
    where booking_id = p_booking_id and status in ('pending', 'confirmed')
    for update;
    select q.total_cents, q.promo_id into v_price, v_promo_id
    from public.room_stay_quote_people(v_line.room_id, v_line.check_in, v_line.check_out,
                                       p_adults, v_b.booked_on, v_ages) q;
    if v_price is null then
      raise exception 'La tarifa de esta habitación no tiene precio para esa cantidad de personas'
        using errcode = 'check_violation';
    end if;
    if v_price is distinct from v_line.price_cents and not coalesce(p_accept_price_change, false) then
      raise exception 'El precio de esta reserva cambia: confirmá el cambio para continuar'
        using errcode = 'check_violation';
    end if;
    update public.booking_rooms set price_cents = v_price, promo_id = v_promo_id where id = v_line.id;
    select coalesce(sum(price_cents), 0)::integer into v_total
    from public.booking_rooms where booking_id = p_booking_id;
  end if;

  update public.bookings
  set adults = p_adults,
      children = cardinality(v_ages),
      children_ages = case when cardinality(v_ages) = 0 then null else v_ages end,
      priced_by_guests = priced_by_guests or v_reprice,
      total_cents = v_total
  where id = p_booking_id;

  select coalesce(sum(amount_cents), 0)::integer into v_payments
  from public.payments where booking_id = p_booking_id;
  if v_reprice and v_b.origin = 'web' and v_b.status = 'pending' and v_payments = 0 then
    v_deposit_percent := nullif(v_b.h_settings->>'deposit_percent', '')::integer;
    v_deposit_min := nullif(v_b.h_settings->>'deposit_min_cents', '')::integer;
    if v_deposit_percent is not null and v_deposit_percent between 1 and 99 then
      v_deposit := least(v_total,
        greatest(round(v_total::numeric * v_deposit_percent / 100)::integer, coalesce(v_deposit_min, 0)));
    else
      v_deposit := v_total;
    end if;
    update public.bookings set deposit_cents = v_deposit where id = p_booking_id;
  end if;

  perform public.log_audit(v_b.hotel_id, 'update_guests', 'booking', p_booking_id::text,
    jsonb_build_object(
      'booking_code', v_b.code,
      'before', jsonb_build_object('adults', v_b.adults, 'children', v_b.children,
                                   'children_ages', v_b.children_ages, 'total_cents', v_b.total_cents),
      'after', jsonb_build_object('adults', p_adults, 'children', cardinality(v_ages),
                                  'children_ages', v_ages, 'total_cents', v_total),
      'repriced', v_reprice));

  return query select v_b.total_cents, v_total;
end;
$$;

revoke all on function public.set_booking_guests(uuid, integer, smallint[], boolean) from public, anon;
grant execute on function public.set_booking_guests(uuid, integer, smallint[], boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Funciones que cobran: mismas definiciones (0119, 0122) con personas y menores
-- ---------------------------------------------------------------------------

drop function public.create_booking(uuid, date, date, uuid[], uuid, text, text, text, integer, integer, text, text, text, timestamptz);

create function public.create_booking(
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
  p_expires_at  timestamptz default null,
  p_children_ages smallint[] default null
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
  v_by_guests  boolean;
  v_ages       smallint[];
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

  -- Personas (Paquete 23): con una sola habitación el precio suma personas y
  -- menores, igual que la web; con varias, sin personas (A-74).
  if coalesce(p_adults, 1) < 1 or coalesce(p_adults, 1) > 20 then
    raise exception 'Cantidad de adultos inválida' using errcode = 'check_violation';
  end if;
  v_ages := case when cardinality(p_children_ages) > 0 then p_children_ages else null end;
  if v_ages is not null and cardinality(v_ages) <> coalesce(p_children, 0) then
    raise exception 'Indicá la edad de cada menor' using errcode = 'check_violation';
  end if;
  if v_ages is null and coalesce(p_children, 0) > 0
     and exists (select 1 from public.child_age_bands where hotel_id = p_hotel_id and archived_at is null) then
    raise exception 'Indicá la edad de cada menor' using errcode = 'check_violation';
  end if;
  perform public._child_price_effects(p_hotel_id, v_ages);
  v_by_guests := array_length(v_room_ids, 1) = 1;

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
    (hotel_id, code, guest_id, check_in, check_out, adults, children, children_ages, priced_by_guests,
     origin, status, notes, expires_at)
  values
    (p_hotel_id, v_code, v_guest_id, p_check_in, p_check_out,
     coalesce(p_adults, 1), coalesce(p_children, 0), v_ages, v_by_guests, p_origin, p_status, p_notes,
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
      from public.room_stay_quote_people(
        v_room.id, p_check_in, p_check_out,
        case when v_by_guests then coalesce(p_adults, 1) else null end, null,
        case when v_by_guests then v_ages else null end) q;
    if v_price is null then
      raise exception 'La tarifa de la habitación % no tiene precio para esa cantidad de personas', v_room.code
        using errcode = 'check_violation';
    end if;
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
      'adults', coalesce(p_adults, 1),
      'children_ages', v_ages,
      'priced_by_guests', v_by_guests,
      'guest_reused', v_guest_reused
    )
  );

  return v_booking_id;
end;
$$;


revoke all on function public.create_booking(uuid, date, date, uuid[], uuid, text, text, text, integer, integer, text, text, text, timestamptz, smallint[]) from public, anon;
grant execute on function public.create_booking(uuid, date, date, uuid[], uuid, text, text, text, integer, integer, text, text, text, timestamptz, smallint[]) to authenticated;

drop function public.create_web_booking_server(uuid, date, date, uuid, integer, text, text, text, text, integer, text);

create function public.create_web_booking_server(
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
  p_ip          text default null,
  p_children_ages smallint[] default null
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
  v_ages        smallint[] := case when cardinality(p_children_ages) > 0 then p_children_ages end;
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

  if coalesce(cardinality(v_ages), 0) > 20 then
    raise exception 'Cantidad de menores inválida' using errcode = 'check_violation';
  end if;
  -- Valida las edades de los menores (Paquete 23).
  perform public._child_price_effects(p_hotel_id, v_ages);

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
              from public.room_stay_quote_people(r.id, p_check_in, p_check_out, p_adults, null, v_ages) q) nulls last,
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
    (hotel_id, code, guest_id, check_in, check_out, adults, children, children_ages, priced_by_guests,
     origin, status, notes, expires_at, ip_address)
  values
    (p_hotel_id, v_code, v_guest_id, p_check_in, p_check_out,
     p_adults, coalesce(cardinality(v_ages), 0), v_ages, true, 'web', 'pending', p_notes, v_expires_at, v_ip)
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
      from public.room_stay_quote_people(v_room.id, p_check_in, p_check_out, p_adults, null, v_ages) q;
    if v_price is null then
      raise exception 'No hay precio para esa cantidad de personas en esta habitación'
        using errcode = 'check_violation';
    end if;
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
    jsonb_build_object('code', v_code, 'status', 'pending', 'origin', 'web', 'total_cents', v_total, 'deposit_cents', v_deposit_cents, 'adults', p_adults, 'children_ages', v_ages, 'guest_reused', v_guest_reused)
  );

  return v_booking_id;
end;
$$;


comment on function public.create_web_booking_server(uuid, date, date, uuid, integer, text, text, text, text, integer, text, smallint[]) is
  'Reserva web (solo servidor, con IP verificada). Precio por personas y menores (Paquete 23).';

revoke all on function public.create_web_booking_server(uuid, date, date, uuid, integer, text, text, text, text, integer, text, smallint[]) from public, anon, authenticated;
grant execute on function public.create_web_booking_server(uuid, date, date, uuid, integer, text, text, text, text, integer, text, smallint[]) to service_role;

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
         b.origin as b_origin, b.adults as b_adults, b.total_cents as b_total,
         b.priced_by_guests as b_by_guests, b.children_ages as b_ages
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
  -- Personas según cómo se cobró la reserva (web siempre; Panel desde el
  -- Paquete 23 con una habitación): las reservas hechas siguen su regla.
  select (b.created_at at time zone h.timezone)::date into v_booked_on
  from public.bookings b join public.hotels h on h.id = b.hotel_id
  where b.id = v_line.booking_id;
  select q.total_cents, q.promo_id into v_new_price, v_promo_id
  from public.room_stay_quote_people(
    v_room.id, p_new_check_in, p_new_check_out,
    case when v_line.b_by_guests then coalesce(v_line.b_adults, 1) else null end,
    v_booked_on,
    case when v_line.b_by_guests then v_line.b_ages else null end) q;
  if v_new_price is null then
    raise exception 'La tarifa de la habitación % no tiene precio para esa cantidad de personas', v_room.code
      using errcode = 'check_violation';
  end if;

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

