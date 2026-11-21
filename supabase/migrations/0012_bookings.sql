-- 0012 · Reservas (cabecera) — Etapa 2, tarea 2.3
-- Una reserva agrupa una o más líneas (booking_rooms). Baja lógica: no se borra,
-- se cancela. La escritura se hace solo por funciones transaccionales (0014);
-- la lectura queda expuesta con RLS.

create table public.bookings (
  id          uuid primary key default gen_random_uuid(),
  hotel_id    uuid not null references public.hotels (id) on delete cascade,
  code        text not null,
  guest_id    uuid references public.guests (id) on delete restrict,
  check_in    date not null,
  check_out   date not null,
  adults      integer not null default 1 check (adults >= 1),
  children    integer not null default 0 check (children >= 0),
  origin      text not null default 'phone'
                check (origin in ('phone', 'whatsapp', 'walk_in', 'web', 'email', 'ota')),
  status      text not null default 'confirmed'
                check (status in ('pending', 'confirmed', 'cancelled', 'expired',
                                  'checked_in', 'checked_out', 'no_show')),
  total_cents integer not null default 0 check (total_cents >= 0),
  notes       text,
  expires_at  timestamptz,
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint bookings_hotel_code_unique unique nulls not distinct (hotel_id, code),
  constraint bookings_half_open check (check_in < check_out)
);

comment on table public.bookings is
  'Cabecera de reserva. Los movimientos de estado son funciones transaccionales y dejan auditoría.';

create index bookings_hotel_range_idx on public.bookings (hotel_id, check_in, check_out);
create index bookings_guest_idx on public.bookings (guest_id);

create trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

alter table public.bookings enable row level security;

-- Solo lectura directa: la escritura va por create_booking y las transiciones.
grant select on public.bookings to authenticated;

create policy bookings_select on public.bookings
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'bookings', 'view'));
