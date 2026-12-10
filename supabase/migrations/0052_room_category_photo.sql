-- 0052 · Foto por categoría de habitación
-- Cada hotel puede cargar una foto por categoría (habitación). Se usa en la
-- página de reserva; si está vacía, se mantiene la foto ficticia de placeholder.
-- La subida reutiliza el bucket público `website` (endpoint /api/upload).

alter table public.room_categories
  add column if not exists photo_url text;

alter table public.room_categories
  drop constraint if exists room_categories_photo_url_check;

alter table public.room_categories
  add constraint room_categories_photo_url_check
  check (photo_url is null or (photo_url ~* '^https?://' and char_length(photo_url) <= 500));

comment on column public.room_categories.photo_url is
  'URL pública de la foto de la categoría (http/https, hasta 500 caracteres). NULL = placeholder.';
