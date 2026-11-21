-- 0024 · Contenido del sitio (borrador + publicado) — Etapa 4, tarea 4.1
-- Una fila por hotel con dos versiones del contenido: `published` (lo que ve el
-- público) y `draft` (lo que edita el hotel). La web solo lee `published`.

create table public.website_content (
  hotel_id   uuid primary key references public.hotels (id) on delete cascade,
  published  jsonb not null default '{"tagline": "", "description": "", "contact": {}, "services": [], "gallery": []}'::jsonb,
  draft      jsonb not null default '{"tagline": "", "description": "", "contact": {}, "services": [], "gallery": []}'::jsonb,
  updated_at timestamptz not null default now()
);

comment on table public.website_content is
  'Contenido del sitio público por hotel, con borrador (draft) y versión publicada (published).';

create trigger website_content_set_updated_at
  before update on public.website_content
  for each row execute function public.set_updated_at();

alter table public.website_content enable row level security;

-- Migración de datos: el contenido actual vive en hotels.settings->'website'.
insert into public.website_content (hotel_id, published, draft)
select
  id,
  coalesce(settings->'website', '{}'::jsonb),
  coalesce(settings->'website', '{}'::jsonb)
from public.hotels
on conflict (hotel_id) do nothing;

-- Privilegios. anon solo lee la versión publicada (columnas puntuales);
-- authenticated lee y edita (RLS por hotel y permiso).
revoke all on public.website_content from anon;
grant select (hotel_id, published) on public.website_content to anon;
grant select, update on public.website_content to authenticated;

-- Lectura: cualquier miembro con website.view.
create policy website_content_select on public.website_content
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'website', 'view'));

-- Edición del borrador: website.edit.
create policy website_content_update on public.website_content
  for update to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'website', 'edit'))
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'website', 'edit'));

-- Lectura anónima: solo hoteles publicados y activos (y solo la columna published).
create policy website_content_select_anon on public.website_content
  for select to anon
  using (
    exists (
      select 1 from public.hotels h
      where h.id = website_content.hotel_id
        and h.status = 'active'
        and h.published = true
    )
  );
