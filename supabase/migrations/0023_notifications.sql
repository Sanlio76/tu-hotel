-- 0023 · Notificaciones simuladas — Etapa 3, tarea 3.5
-- Cuando llega una solicitud web (booking pending con origin 'web'), se crea
-- una notificación para el hotel. Sin envíos reales: solo un aviso en el panel.

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  hotel_id   uuid not null references public.hotels (id) on delete cascade,
  type       text not null default 'info',
  title      text not null,
  body       text,
  read       boolean not null default false,
  created_at timestamptz not null default now()
);

create index notifications_hotel_idx
  on public.notifications (hotel_id, read, created_at desc);

alter table public.notifications enable row level security;

grant select, update on public.notifications to authenticated;

create policy notifications_select on public.notifications
  for select to authenticated
  using (public.is_hotel_member(hotel_id));

create policy notifications_update on public.notifications
  for update to authenticated
  using (public.is_hotel_member(hotel_id))
  with check (public.is_hotel_member(hotel_id));

-- Trigger: nueva solicitud web -> notificación.
create or replace function public.notify_web_booking()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.origin = 'web' and new.status = 'pending' then
    insert into public.notifications (hotel_id, type, title, body)
    values (
      new.hotel_id,
      'web_booking',
      'Nueva solicitud de reserva',
      'Solicitud ' || new.code || ' recibida desde la web.'
    );
  end if;
  return new;
end;
$$;

create trigger bookings_notify_web
  after insert on public.bookings
  for each row execute function public.notify_web_booking();
