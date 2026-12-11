-- 0065 · Categorías predefinidas de productos POS (por hotel)
-- Tabla chica administrable con pos.manage; los productos guardan el nombre
-- de la categoría (texto), pero el alta elige de esta lista para no duplicar
-- variantes por errores de tipeo. Se siembran las categorías ya en uso.

create table public.pos_categories (
  id         uuid primary key default gen_random_uuid(),
  hotel_id   uuid not null references public.hotels (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 60),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint pos_categories_hotel_name_unique unique (hotel_id, name)
);

comment on table public.pos_categories is
  'Categorías predefinidas de productos del POS (por hotel). Los productos guardan el nombre.';

create index pos_categories_hotel_idx on public.pos_categories (hotel_id, sort_order, name);

alter table public.pos_categories enable row level security;

grant select, insert, update, delete on public.pos_categories to authenticated;

create policy pos_categories_select on public.pos_categories
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'pos', 'view'));

create policy pos_categories_write on public.pos_categories
  for all to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'pos', 'manage'))
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'pos', 'manage'));

-- Siembra desde las categorías ya usadas por productos existentes.
insert into public.pos_categories (hotel_id, name, sort_order)
select distinct hotel_id, category, 0
from public.pos_products
on conflict (hotel_id, name) do nothing;
