-- 0073 · Corrección 10 (ajuste): pgcrypto vive en el schema extensions en
-- Supabase; issue_charge_pin quedaba sin resolver gen_random_bytes con
-- search_path = public, pg_temp. Se suma extensions al search_path de la
-- función (en otros entornos el schema puede no existir y se ignora).

alter function public.issue_charge_pin(uuid)
  set search_path = public, extensions, pg_temp;
