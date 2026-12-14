-- 0125 · Foto por habitación (E.136, Paquete 20)
-- Cada habitación puede tener su propia foto, opcional, con la misma regla que
-- la foto del tipo (0052): URL http/https de hasta 500 caracteres. Se carga en
-- el panel de la habitación (subir archivo al bucket público `website` o pegar
-- un enlace). Solo agrega una columna que admite vacío: no cambia datos ni
-- permisos (se edita con la misma política de update de `rooms`, rooms.edit).

alter table public.rooms
  add column if not exists photo_url text;

alter table public.rooms
  drop constraint if exists rooms_photo_url_check;

alter table public.rooms
  add constraint rooms_photo_url_check
  check (photo_url is null or (photo_url ~* '^https?://' and char_length(photo_url) <= 500));

comment on column public.rooms.photo_url is
  'URL pública de la foto de la habitación (http/https, hasta 500 caracteres). NULL = sin foto propia.';
