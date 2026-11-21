-- 0005 · Prototipo de restricción de exclusión (tarea 1.12)
-- Objetivo: demostrar que la base rechaza dos estadías superpuestas para la misma
-- habitación del mismo hotel, aunque se pidan en el mismo instante.
--
-- Esta tabla es un PROTOTIPO de la Etapa 1. En la Etapa 2 se reemplaza por
-- `rooms` + `booking_rooms` con la misma restricción. Se mantiene separada para
-- no condicionar el modelo definitivo de reservas.

create table public.booking_room_holds (
  id         uuid primary key default gen_random_uuid(),
  hotel_id   uuid not null references public.hotels (id) on delete cascade,
  room_ref   text not null check (char_length(room_ref) between 1 and 40),
  stay       daterange not null,
  status     text not null default 'pending'
               check (status in ('pending', 'confirmed', 'cancelled', 'expired')),
  created_at timestamptz not null default now(),
  constraint booking_room_holds_stay_half_open
    check (lower_inc(stay) and not upper_inc(stay)),
  constraint booking_room_holds_no_overlap
    exclude using gist (
      hotel_id with =,
      room_ref with =,
      stay with &&
    ) where (status in ('pending', 'confirmed'))
);

comment on table public.booking_room_holds is
  'Prototipo Etapa 1: prueba la restricción de exclusión por hotel + habitación + fechas.';

create index booking_room_holds_hotel_idx on public.booking_room_holds (hotel_id, room_ref);

alter table public.booking_room_holds enable row level security;

grant select, insert, update, delete on public.booking_room_holds to authenticated;

create policy booking_room_holds_select on public.booking_room_holds
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'bookings', 'view'));

create policy booking_room_holds_write on public.booking_room_holds
  for all to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'bookings', 'create'))
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'bookings', 'create'));
