-- 0011 · Huéspedes (Etapa 2, tarea 2.3)
-- Ficha básica. El CRM completo (documentos, notas, historial) es Etapa 6.

create table public.guests (
  id         uuid primary key default gen_random_uuid(),
  hotel_id   uuid not null references public.hotels (id) on delete cascade,
  full_name  text not null check (char_length(full_name) between 2 and 120),
  email      text,
  phone      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.guests is
  'Ficha básica de huésped. Una reserva referencia un huésped.';

create index guests_hotel_idx on public.guests (hotel_id);

create trigger guests_set_updated_at
  before update on public.guests
  for each row execute function public.set_updated_at();

alter table public.guests enable row level security;

grant select, insert, update on public.guests to authenticated;

create policy guests_select on public.guests
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'guests', 'view'));

create policy guests_insert on public.guests
  for insert to authenticated
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'guests', 'create'));

create policy guests_update on public.guests
  for update to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'guests', 'edit'))
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'guests', 'edit'));
