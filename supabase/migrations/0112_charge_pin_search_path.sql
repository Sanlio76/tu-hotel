-- 0112 · Corrige 0111: issue_charge_pin se recreó con search_path = public, pg_temp
-- y perdió el ajuste de 0073 (pgcrypto vive en el schema extensions en Supabase),
-- por lo que gen_random_bytes no resolvía y el check-in fallaba. Lo mismo aplica a
-- _new_charge_pin. Se vuelve a sumar extensions al search_path de ambas.

alter function public.issue_charge_pin(uuid)
  set search_path = public, extensions, pg_temp;

alter function public._new_charge_pin()
  set search_path = public, extensions, pg_temp;
