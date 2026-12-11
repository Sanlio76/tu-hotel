-- 0087 · Coordenadas del hotel para marcarlo en el mapa de la agenda
-- (kiosco y detalle público). Opcionales; el admin global las carga en el
-- detalle del hotel.

alter table public.hotels
  add column latitude double precision check (latitude is null or latitude between -90 and 90),
  add column longitude double precision check (longitude is null or longitude between -180 and 180);

comment on column public.hotels.latitude is
  'Latitud del hotel (opcional), se marca en el mapa de la agenda.';
comment on column public.hotels.longitude is
  'Longitud del hotel (opcional), se marca en el mapa de la agenda.';

-- Backfill del demo de staging (centro de Chascomús).
update public.hotels
set latitude = -35.5750, longitude = -58.4320
where slug = 'demo-giraldilla' and latitude is null;
