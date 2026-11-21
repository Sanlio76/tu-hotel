-- 0008 · Categorías comerciales de habitaciones (Etapa 2, tarea 2.1)
-- Cada categoría pertenece a un hotel. Las reglas de estadía se definen por
-- categoría y, si quedan NULL, heredan el valor por defecto del hotel.

create table public.room_categories (
  id                uuid primary key default gen_random_uuid(),
  hotel_id          uuid not null references public.hotels (id) on delete cascade,
  name              text not null check (char_length(name) between 2 and 120),
  code              text not null check (code ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  description       text,
  base_price_cents  integer not null default 0 check (base_price_cents >= 0),
  default_occupancy integer not null default 1 check (default_occupancy >= 1),
  max_occupancy     integer not null default 2 check (max_occupancy >= 1),
  min_stay          integer check (min_stay >= 1),
  max_stay          integer check (max_stay >= 1),
  checkin_days      smallint[] check (
                      checkin_days is null
                      or (cardinality(checkin_days) > 0
                          and 1 <= all(checkin_days)
                          and 7 >= all(checkin_days))
                    ),
  checkout_days     smallint[] check (
                      checkout_days is null
                      or (cardinality(checkout_days) > 0
                          and 1 <= all(checkout_days)
                          and 7 >= all(checkout_days))
                    ),
  sort_order        integer not null default 0,
  status            text not null default 'active'
                      check (status in ('active', 'inactive')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint room_categories_hotel_code_unique unique nulls not distinct (hotel_id, code),
  constraint room_categories_occupancy_consistency
    check (max_occupancy >= default_occupancy),
  constraint room_categories_stay_consistency
    check (min_stay is null or max_stay is null or min_stay <= max_stay)
);

comment on table public.room_categories is
  'Categorías comerciales de habitación (Doble, Triple, Suite…). Baja lógica por status.';

create index room_categories_hotel_idx on public.room_categories (hotel_id, sort_order);

create trigger room_categories_set_updated_at
  before update on public.room_categories
  for each row execute function public.set_updated_at();

alter table public.room_categories enable row level security;

grant select, insert, update on public.room_categories to authenticated;

-- Lectura: cualquier miembro con rooms.view.
create policy room_categories_select on public.room_categories
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rooms', 'view'));

-- Creación: rooms.create (o manage).
create policy room_categories_insert on public.room_categories
  for insert to authenticated
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rooms', 'create'));

-- Edición: rooms.edit (o manage).
create policy room_categories_update on public.room_categories
  for update to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rooms', 'edit'))
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rooms', 'edit'));
