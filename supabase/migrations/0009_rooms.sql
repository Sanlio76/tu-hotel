-- 0009 · Habitaciones físicas (Etapa 2, tarea 2.1)
-- Una habitación pertenece a un hotel y, opcionalmente, a una categoría.
-- El número (code) es único dentro del hotel. Baja lógica por status.

create table public.rooms (
  id          uuid primary key default gen_random_uuid(),
  hotel_id    uuid not null references public.hotels (id) on delete cascade,
  category_id uuid references public.room_categories (id) on delete set null,
  code        text not null check (char_length(code) between 1 and 40),
  floor       text,
  sort_order  integer not null default 0,
  status      text not null default 'active'
                check (status in ('active', 'inactive', 'maintenance')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint rooms_hotel_code_unique unique nulls not distinct (hotel_id, code)
);

comment on table public.rooms is
  'Habitación física. status maintenance marca indisponibilidad temporal por estado.';

create index rooms_hotel_idx on public.rooms (hotel_id, sort_order);
create index rooms_category_idx on public.rooms (hotel_id, category_id);

create trigger rooms_set_updated_at
  before update on public.rooms
  for each row execute function public.set_updated_at();

alter table public.rooms enable row level security;

grant select, insert, update on public.rooms to authenticated;

-- Lectura: rooms.view.
create policy rooms_select on public.rooms
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rooms', 'view'));

-- Creación: rooms.create.
create policy rooms_insert on public.rooms
  for insert to authenticated
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rooms', 'create'));

-- Edición (incluye dar de baja por status): rooms.edit.
create policy rooms_update on public.rooms
  for update to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rooms', 'edit'))
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rooms', 'edit'));
