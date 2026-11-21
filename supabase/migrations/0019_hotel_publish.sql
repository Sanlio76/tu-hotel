-- 0019 · Publicación y lectura pública anónima — Etapa 3, tarea 3.1
-- Un hotel publicado y activo es legible sin login. `anon` sigue sin poder
-- escribir nada (0007) y solo obtiene SELECT sobre estas tres tablas, filtrado
-- por RLS a hoteles publicados y activos.

alter table public.hotels add column published boolean not null default false;

comment on column public.hotels.published is
  'Si es true y el hotel está activo, su sitio público es visible sin login.';

grant select on public.hotels, public.room_categories, public.rooms to anon;

create policy hotels_select_anon on public.hotels
  for select to anon
  using (status = 'active' and published = true);

create policy room_categories_select_anon on public.room_categories
  for select to anon
  using (
    status = 'active'
    and exists (
      select 1 from public.hotels h
      where h.id = room_categories.hotel_id
        and h.status = 'active'
        and h.published = true
    )
  );

create policy rooms_select_anon on public.rooms
  for select to anon
  using (
    status = 'active'
    and exists (
      select 1 from public.hotels h
      where h.id = rooms.hotel_id
        and h.status = 'active'
        and h.published = true
    )
  );
