-- 0029 · Incidencias de mantenimiento — Etapa 6, tarea 6.4

create table public.maintenance_tickets (
  id          uuid primary key default gen_random_uuid(),
  hotel_id    uuid not null references public.hotels (id) on delete cascade,
  room_id     uuid references public.rooms (id) on delete set null,
  description text not null check (char_length(description) between 1 and 500),
  status      text not null default 'open'
                check (status in ('open', 'in_progress', 'done')),
  priority    text not null default 'normal'
                check (priority in ('low', 'normal', 'high')),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);

comment on table public.maintenance_tickets is
  'Incidencias de mantenimiento. Se cierran (done), no se borran.';

create index maintenance_hotel_idx
  on public.maintenance_tickets (hotel_id, status, created_at desc);

alter table public.maintenance_tickets enable row level security;

revoke all on public.maintenance_tickets from anon;
grant select, insert, update on public.maintenance_tickets to authenticated;

create policy maintenance_select on public.maintenance_tickets
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'maintenance', 'view'));

create policy maintenance_insert on public.maintenance_tickets
  for insert to authenticated
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'maintenance', 'create'));

create policy maintenance_update on public.maintenance_tickets
  for update to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'maintenance', 'manage'))
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'maintenance', 'manage'));
