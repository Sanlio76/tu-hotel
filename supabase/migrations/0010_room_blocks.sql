-- 0010 · Bloqueos de disponibilidad (Etapa 2, tarea 2.2)
-- room_id NULL = bloquea todo el hotel. Un bloqueo resta disponibilidad en el
-- calendario. Se valida contra las reservas cuando estas existan (tarea 2.3+).

-- Índice único compuesto para poder referenciar (hotel_id, id) de rooms y
-- garantizar que un bloqueo nunca apunte a una habitación de otro hotel.
create unique index rooms_hotel_id_id_unique on public.rooms (hotel_id, id);

create table public.room_blocks (
  id         uuid primary key default gen_random_uuid(),
  hotel_id   uuid not null references public.hotels (id) on delete cascade,
  room_id    uuid,
  reason     text not null check (char_length(reason) between 1 and 200),
  check_in   date not null,
  check_out  date not null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint room_blocks_half_open check (check_in < check_out),
  constraint room_blocks_room_belongs_hotel
    foreign key (hotel_id, room_id) references public.rooms (hotel_id, id)
);

comment on table public.room_blocks is
  'Indisponibilidad de habitación (mantenimiento, uso propio…). room_id NULL bloquea todo el hotel.';

create index room_blocks_hotel_range_idx on public.room_blocks (hotel_id, check_in, check_out);
create index room_blocks_room_idx on public.room_blocks (room_id);

alter table public.room_blocks enable row level security;

grant select, insert, update, delete on public.room_blocks to authenticated;

-- Lectura: rooms.view.
create policy room_blocks_select on public.room_blocks
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rooms', 'view'));

-- Escritura (alta, baja y modificación): rooms.edit.
create policy room_blocks_insert on public.room_blocks
  for insert to authenticated
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rooms', 'edit'));

create policy room_blocks_update on public.room_blocks
  for update to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rooms', 'edit'))
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rooms', 'edit'));

create policy room_blocks_delete on public.room_blocks
  for delete to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'rooms', 'edit'));
