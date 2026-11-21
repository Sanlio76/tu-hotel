-- 0013 · Líneas de reserva (habitación × fechas) — Etapa 2, tarea 2.3
-- Reemplaza la tabla prototipo booking_room_holds de la Etapa 1.
-- La restricción de exclusión impide la sobreventa a nivel de base de datos.

drop table if exists public.booking_room_holds;

create unique index bookings_id_hotel_id_unique on public.bookings (id, hotel_id);

create table public.booking_rooms (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid not null,
  hotel_id    uuid not null,
  room_id     uuid not null,
  check_in    date not null,
  check_out   date not null,
  price_cents integer not null default 0 check (price_cents >= 0),
  status      text not null default 'confirmed'
                check (status in ('pending', 'confirmed', 'cancelled')),
  constraint booking_rooms_half_open check (check_in < check_out),
  constraint booking_rooms_booking_belongs_hotel
    foreign key (booking_id, hotel_id) references public.bookings (id, hotel_id) on delete cascade,
  constraint booking_rooms_room_belongs_hotel
    foreign key (hotel_id, room_id) references public.rooms (hotel_id, id),
  constraint booking_rooms_no_overlap
    exclude using gist (
      hotel_id with =,
      room_id   with =,
      daterange(check_in, check_out, '[)') with &&
    ) where (status in ('pending', 'confirmed'))
);

comment on table public.booking_rooms is
  'Línea de reserva: una habitación concreta en un rango de fechas. hotel_id está desnormalizado
   para que el índice de exclusión aísle por hotel sin JOIN.';

create index booking_rooms_booking_idx on public.booking_rooms (booking_id);
create index booking_rooms_room_idx on public.booking_rooms (room_id);

alter table public.booking_rooms enable row level security;

grant select on public.booking_rooms to authenticated;

create policy booking_rooms_select on public.booking_rooms
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'bookings', 'view'));
