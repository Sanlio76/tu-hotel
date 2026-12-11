-- 0063 · Quitar la FK simple redundante pos_sales.point_id -> pos_points(id)
-- En 0060 quedaron dos FK a pos_points (simple por columna + compuesta
-- (point_id, hotel_id)), lo que vuelve ambiguos los embeds de PostgREST.
-- La compuesta alcanza para integridad y aislamiento por hotel.

alter table public.pos_sales
  drop constraint if exists pos_sales_point_id_fkey;
