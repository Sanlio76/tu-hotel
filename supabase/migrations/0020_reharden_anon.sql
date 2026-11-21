-- 0020 · Re-endurecimiento de `anon` (cubre tablas creadas después de 0007)
-- Supabase otorga por defecto privilegios a `anon`/`authenticated` sobre tablas
-- nuevas. La revocación de 0007 solo afectó a las tablas existentes entonces.
-- Acá se revoca `anon` sobre todo y se restauran únicamente las lecturas
-- públicas de la Etapa 3. RLS sigue siendo la barrera, pero el principio de
-- mínimo privilegio exige que `anon` no tenga ni siquiera el GRANT de escritura.

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;

-- Restaurar solo lo público (lectura de hoteles publicados y activos):
grant select on public.hotels, public.room_categories, public.rooms to anon;
