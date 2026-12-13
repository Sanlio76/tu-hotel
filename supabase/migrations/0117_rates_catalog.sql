-- 0117 — Tarifas, etapa 1 (D-199, H26, E.129): catálogo de tarifas por hotel.
--
-- Diseño aprobado por el responsable el 13/12/2026:
-- * `rates`: tarifas del hotel (nombre, precio por noche, persona extra, moneda),
--   con baja lógica. Se asignan a una categoría (`room_categories.rate_id`) o a
--   una o varias habitaciones (`rooms.rate_id`, «grupo de habitaciones»).
-- * Precio de una habitación, campo por campo: precio propio (excepción, 0090)
--   → tarifa de la habitación → tarifa de su categoría. Lo decide una sola
--   función, `room_effective_price`, que usan las reservas del panel, las web,
--   mover reservas y el asistente de alta; las pantallas leen el mismo cálculo
--   con `hotel_room_prices` (panel) y `public_category_prices` (web).
-- * Pasaje: cada categoría recibe una tarifa automática con sus precios
--   actuales; los precios propios de habitaciones no cambian. Nada de lo que se
--   cobra cambia, y las reservas hechas conservan su precio (`booking_rooms`
--   suma `rate_id` solo como referencia).
-- * Permisos: módulo nuevo `rates` (view, edit, manage). Lo recibe todo rol que
--   hoy tenga el mismo nivel en `rooms`, así nadie pierde acceso. Cambiar precios
--   (también el propio de una habitación) pide `rates.edit`. Todo se audita.
-- * Convivencia con el código publicado: las columnas de precio de las
--   categorías siguen; si se cambian (pantalla vieja o asistente), un trigger
--   actualiza su tarifa automática.

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------
insert into public.permissions (module, action, description) values
  ('rates', 'view',   'Consultar tarifas'),
  ('rates', 'edit',   'Crear, cambiar y asignar tarifas y precios'),
  ('rates', 'manage', 'Administrar el módulo de tarifas')
on conflict (module, action) do nothing;

insert into public.role_permissions (role_id, permission_id)
select distinct rp.role_id, np.id
from public.role_permissions rp
join public.permissions p on p.id = rp.permission_id
join public.permissions np on np.module = 'rates' and np.action = p.action
where p.module = 'rooms' and p.action in ('view', 'edit', 'manage')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Tabla de tarifas
-- ---------------------------------------------------------------------------
create table public.rates (
  id                 uuid primary key default gen_random_uuid(),
  hotel_id           uuid not null references public.hotels (id) on delete cascade,
  name               text not null check (char_length(trim(name)) between 2 and 80),
  night_cents        integer not null check (night_cents >= 0),
  extra_guest_cents  integer not null default 0 check (extra_guest_cents >= 0),
  currency           char(3) not null,
  is_auto            boolean not null default false,
  auto_category_id   uuid references public.room_categories (id) on delete set null,
  archived_at        timestamptz,
  created_by         uuid references auth.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint rates_id_hotel_unique unique (id, hotel_id)
);

comment on table public.rates is
  'Tarifas del hotel (D-199). extra_guest_cents 0 = cada persona extra paga lo mismo que la noche (reservas web). Baja lógica con archived_at.';

create unique index rates_hotel_name_active
  on public.rates (hotel_id, lower(name)) where archived_at is null;
create index rates_hotel_idx on public.rates (hotel_id);

alter table public.rates enable row level security;
grant select on public.rates to authenticated;

-- Lectura: miembros con rates.view. Las escrituras van solo por las funciones.
create policy rates_select on public.rates
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rates', 'view'));

-- Asignación, siempre dentro del mismo hotel (FK compuesta).
alter table public.room_categories
  add column rate_id uuid,
  add constraint room_categories_rate_same_hotel
    foreign key (rate_id, hotel_id) references public.rates (id, hotel_id);
alter table public.rooms
  add column rate_id uuid,
  add constraint rooms_rate_same_hotel
    foreign key (rate_id, hotel_id) references public.rates (id, hotel_id);
alter table public.booking_rooms
  add column rate_id uuid references public.rates (id) on delete set null;

comment on column public.room_categories.rate_id is 'Tarifa de la categoría (D-199).';
comment on column public.rooms.rate_id is
  'Tarifa propia de la habitación (grupo de habitaciones); null = la de su categoría.';
comment on column public.booking_rooms.rate_id is
  'Tarifa con la que se calculó el precio (referencia; el precio cobrado es price_cents).';

create index room_categories_rate_idx on public.room_categories (rate_id);
create index rooms_rate_idx on public.rooms (rate_id);

-- ---------------------------------------------------------------------------
-- Pasaje: una tarifa automática por categoría con sus precios actuales
-- ---------------------------------------------------------------------------
insert into public.rates
  (hotel_id, name, night_cents, extra_guest_cents, currency, is_auto, auto_category_id)
select c.hotel_id,
       left(case when count(*) over (partition by c.hotel_id, lower(c.name)) > 1
                 then 'Tarifa ' || c.name || ' (' || c.code || ')'
                 else 'Tarifa ' || c.name end, 80),
       coalesce(c.base_price_cents, 0),
       coalesce(c.extra_guest_cents, 0),
       h.currency,
       true,
       c.id
from public.room_categories c
join public.hotels h on h.id = c.hotel_id;

update public.room_categories c
set rate_id = r.id
from public.rates r
where r.auto_category_id = c.id;

-- ---------------------------------------------------------------------------
-- Precio efectivo de una habitación (única fuente de verdad)
-- ---------------------------------------------------------------------------
create or replace function public.room_effective_price(p_room_id uuid)
returns table (night_cents integer, extra_guest_cents integer, rate_id uuid, source text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    coalesce(r.base_price_cents, rr.night_cents, cr.night_cents, 0)::integer,
    coalesce(r.extra_guest_cents, rr.extra_guest_cents, cr.extra_guest_cents, 0)::integer,
    case when r.base_price_cents is not null then null else coalesce(rr.id, cr.id) end,
    case
      when r.base_price_cents is not null or r.extra_guest_cents is not null then 'room'
      when rr.id is not null then 'room_rate'
      when cr.id is not null then 'category_rate'
      else 'none'
    end
  from public.rooms r
  left join public.room_categories c on c.id = r.category_id
  left join public.rates rr on rr.id = r.rate_id
  left join public.rates cr on cr.id = c.rate_id
  where r.id = p_room_id;
$$;

comment on function public.room_effective_price(uuid) is
  'Precio por noche y por persona extra de una habitación: propio → tarifa de la habitación → tarifa de la categoría (D-199). Uso interno.';

revoke all on function public.room_effective_price(uuid) from public, anon, authenticated;

-- Panel: precio de cada habitación del hotel, con su origen.
create or replace function public.hotel_room_prices(p_hotel_id uuid)
returns table (
  room_id uuid,
  night_cents integer,
  extra_guest_cents integer,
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
           coalesce(r.rate_id, c.rate_id), rt.name, ep.source
    from public.rooms r
    left join public.room_categories c on c.id = r.category_id
    left join public.rates rt on rt.id = coalesce(r.rate_id, c.rate_id)
    cross join lateral public.room_effective_price(r.id) ep
    where r.hotel_id = p_hotel_id;
end;
$$;

revoke all on function public.hotel_room_prices(uuid) from public, anon;
grant execute on function public.hotel_room_prices(uuid) to authenticated;

-- Web pública: por categoría activa, su tarifa y el menor precio de sus
-- habitaciones activas («desde»). Solo precios, que ya son públicos en el sitio.
create or replace function public.public_category_prices(p_hotel_id uuid)
returns table (
  category_id uuid,
  night_cents integer,
  extra_guest_cents integer,
  from_night_cents integer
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
           (select min(ep.night_cents)
              from public.rooms r
              cross join lateral public.room_effective_price(r.id) ep
             where r.category_id = c.id and r.status = 'active'),
           rt.night_cents, 0)::integer
  from public.room_categories c
  join public.hotels h on h.id = c.hotel_id and h.status = 'active'
  left join public.rates rt on rt.id = c.rate_id
  where c.hotel_id = p_hotel_id and c.status = 'active';
$$;

revoke all on function public.public_category_prices(uuid) from public;
grant execute on function public.public_category_prices(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Convivencia: categorías nuevas y precios de categoría cambiados por pantallas
-- que todavía editan las columnas viejas.
-- ---------------------------------------------------------------------------
create or replace function public.room_categories_rate_sync()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rate     uuid;
  v_name     text;
  v_currency char(3);
  v_before   record;
begin
  if tg_op = 'INSERT' then
    if new.rate_id is null then
      select currency into v_currency from public.hotels where id = new.hotel_id;
      v_name := left('Tarifa ' || new.name, 80);
      if exists (
        select 1 from public.rates
        where hotel_id = new.hotel_id and archived_at is null and lower(name) = lower(v_name)
      ) then
        v_name := left('Tarifa ' || new.name || ' (' || new.code || ')', 80);
      end if;
      insert into public.rates
        (hotel_id, name, night_cents, extra_guest_cents, currency, is_auto, auto_category_id, created_by)
      values
        (new.hotel_id, v_name, coalesce(new.base_price_cents, 0), coalesce(new.extra_guest_cents, 0),
         v_currency, true, new.id, auth.uid())
      returning id into v_rate;
      -- Sin auditoría propia: es parte del alta de la categoría.
      update public.room_categories set rate_id = v_rate where id = new.id;
    end if;
    return null;
  end if;

  select id, night_cents, extra_guest_cents into v_before
  from public.rates
  where id = new.rate_id and is_auto and auto_category_id = new.id;

  if v_before.id is not null
     and (v_before.night_cents, v_before.extra_guest_cents)
         is distinct from (coalesce(new.base_price_cents, 0), coalesce(new.extra_guest_cents, 0)) then
    update public.rates
    set night_cents = coalesce(new.base_price_cents, 0),
        extra_guest_cents = coalesce(new.extra_guest_cents, 0),
        updated_at = now()
    where id = v_before.id;
    perform public.log_audit(new.hotel_id, 'update', 'rate', v_before.id::text,
      jsonb_build_object(
        'before', jsonb_build_object('night_cents', v_before.night_cents, 'extra_guest_cents', v_before.extra_guest_cents),
        'after', jsonb_build_object('night_cents', coalesce(new.base_price_cents, 0), 'extra_guest_cents', coalesce(new.extra_guest_cents, 0)),
        'via', 'category'));
  end if;
  return null;
end;
$$;

revoke all on function public.room_categories_rate_sync() from public, anon, authenticated;

create trigger room_categories_rate_sync
  after insert or update of base_price_cents, extra_guest_cents on public.room_categories
  for each row execute function public.room_categories_rate_sync();

-- ---------------------------------------------------------------------------
-- Funciones de tarifas (rates.edit; auditadas)
-- ---------------------------------------------------------------------------
create or replace function public.create_rate(
  p_hotel_id          uuid,
  p_name              text,
  p_night_cents       integer,
  p_extra_guest_cents integer default 0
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
  if p_night_cents is null or p_night_cents < 0 or coalesce(p_extra_guest_cents, 0) < 0 then
    raise exception 'Los precios no pueden ser negativos' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.rates
             where hotel_id = p_hotel_id and archived_at is null and lower(name) = lower(v_name)) then
    raise exception 'Ya hay una tarifa con ese nombre' using errcode = 'unique_violation';
  end if;

  insert into public.rates (hotel_id, name, night_cents, extra_guest_cents, currency, created_by)
  select p_hotel_id, v_name, p_night_cents, coalesce(p_extra_guest_cents, 0), h.currency, auth.uid()
  from public.hotels h where h.id = p_hotel_id
  returning id into v_id;

  if v_id is null then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  perform public.log_audit(p_hotel_id, 'create', 'rate', v_id::text,
    jsonb_build_object('name', v_name, 'night_cents', p_night_cents,
                       'extra_guest_cents', coalesce(p_extra_guest_cents, 0)));
  return v_id;
end;
$$;

revoke all on function public.create_rate(uuid, text, integer, integer) from public, anon;
grant execute on function public.create_rate(uuid, text, integer, integer) to authenticated;

create or replace function public.update_rate(
  p_rate_id           uuid,
  p_name              text,
  p_night_cents       integer,
  p_extra_guest_cents integer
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
  if p_night_cents is null or p_night_cents < 0 or coalesce(p_extra_guest_cents, 0) < 0 then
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
                                   'extra_guest_cents', v_rate.extra_guest_cents),
      'after', jsonb_build_object('name', v_name, 'night_cents', p_night_cents,
                                  'extra_guest_cents', coalesce(p_extra_guest_cents, 0))));
end;
$$;

revoke all on function public.update_rate(uuid, text, integer, integer) from public, anon;
grant execute on function public.update_rate(uuid, text, integer, integer) to authenticated;

create or replace function public.archive_rate(p_rate_id uuid)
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
  if exists (select 1 from public.room_categories where rate_id = v_rate.id)
     or exists (select 1 from public.rooms where rate_id = v_rate.id) then
    raise exception 'La tarifa está en uso: asigná otra a sus categorías y habitaciones antes de archivarla'
      using errcode = 'check_violation';
  end if;

  update public.rates set archived_at = now(), updated_at = now() where id = v_rate.id;
  perform public.log_audit(v_rate.hotel_id, 'archive', 'rate', v_rate.id::text,
    jsonb_build_object('name', v_rate.name));
end;
$$;

revoke all on function public.archive_rate(uuid) from public, anon;
grant execute on function public.archive_rate(uuid) to authenticated;

-- Asigna una tarifa a categorías y/o habitaciones del hotel. p_rate_id null
-- quita la tarifa propia de las habitaciones (vuelven a la de su categoría);
-- una categoría siempre tiene tarifa.
create or replace function public.assign_rate(
  p_hotel_id     uuid,
  p_rate_id      uuid,
  p_category_ids uuid[] default '{}',
  p_room_ids     uuid[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_categories jsonb;
  v_rooms      jsonb;
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  if p_rate_id is not null and not exists (
    select 1 from public.rates where id = p_rate_id and hotel_id = p_hotel_id and archived_at is null
  ) then
    raise exception 'Tarifa no encontrada' using errcode = 'no_data_found';
  end if;
  if p_rate_id is null and coalesce(array_length(p_category_ids, 1), 0) > 0 then
    raise exception 'Una categoría siempre tiene tarifa: elegí cuál' using errcode = 'check_violation';
  end if;
  if coalesce(array_length(p_category_ids, 1), 0) = 0 and coalesce(array_length(p_room_ids, 1), 0) = 0 then
    raise exception 'Elegí al menos una categoría o habitación' using errcode = 'check_violation';
  end if;
  if exists (select 1 from unnest(coalesce(p_category_ids, '{}')) x
             where not exists (select 1 from public.room_categories c where c.id = x and c.hotel_id = p_hotel_id))
     or exists (select 1 from unnest(coalesce(p_room_ids, '{}')) x
             where not exists (select 1 from public.rooms r where r.id = x and r.hotel_id = p_hotel_id)) then
    raise exception 'Una o más categorías o habitaciones no pertenecen al hotel' using errcode = 'check_violation';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'code', c.code, 'previous_rate_id', c.rate_id)), '[]')
    into v_categories
    from public.room_categories c where c.id = any(coalesce(p_category_ids, '{}'));
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'code', r.code, 'previous_rate_id', r.rate_id)), '[]')
    into v_rooms
    from public.rooms r where r.id = any(coalesce(p_room_ids, '{}'));

  update public.room_categories set rate_id = p_rate_id where id = any(coalesce(p_category_ids, '{}'));
  update public.rooms set rate_id = p_rate_id where id = any(coalesce(p_room_ids, '{}'));

  perform public.log_audit(p_hotel_id, 'assign', 'rate', coalesce(p_rate_id::text, 'ninguna'),
    jsonb_build_object('rate_id', p_rate_id, 'categories', v_categories, 'rooms', v_rooms));
end;
$$;

revoke all on function public.assign_rate(uuid, uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.assign_rate(uuid, uuid, uuid[], uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Funciones que calculan precios: mismas definiciones vigentes (0102, 0107,
-- 0116), ahora con room_effective_price. set_room_prices pide rates.edit.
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

    v_price := v_room.base_price_cents * v_nights;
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
    v_price := (v_room.base_price_cents
      + coalesce(nullif(v_room.extra_guest_cents, 0), v_room.base_price_cents)
        * greatest(0, p_adults - 1)) * v_nights;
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
  if v_line.b_origin = 'web' then
    v_new_price := (v_eff_base
      + coalesce(nullif(v_eff_extra, 0), v_eff_base) * greatest(0, coalesce(v_line.b_adults, 1) - 1)) * v_nights;
  else
    v_new_price := v_eff_base * v_nights;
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
    cross join lateral public.room_effective_price(r.id) ep
    where r.hotel_id = p_hotel_id
      and r.status = 'active'
      and ep.night_cents > 0
  ) then
    raise exception 'Cargá al menos una habitación activa con precio' using errcode = 'check_violation';
  end if;

  return public._onboarding_mark_step(p_hotel_id, p_step);
end;
$$;

create or replace function public.set_room_prices(
  p_room_id        uuid,
  p_base_cents     integer,
  p_extra_cents    integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_room record;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if v_room.id is null then
    raise exception 'Habitación no encontrada' using errcode = 'no_data_found';
  end if;

  if not (public.is_platform_admin() or public.has_permission(v_room.hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if (p_base_cents is not null and p_base_cents < 0)
     or (p_extra_cents is not null and p_extra_cents < 0) then
    raise exception 'Los precios no pueden ser negativos' using errcode = 'check_violation';
  end if;

  update public.rooms
  set base_price_cents = p_base_cents,
      extra_guest_cents = p_extra_cents
  where id = p_room_id;

  perform public.log_audit(
    v_room.hotel_id, 'update', 'room_prices', p_room_id::text,
    jsonb_build_object(
      'code', v_room.code,
      'base_price_cents', p_base_cents,
      'extra_guest_cents', p_extra_cents,
      'previous_base_cents', v_room.base_price_cents,
      'previous_extra_cents', v_room.extra_guest_cents
    )
  );
end;
$$;
