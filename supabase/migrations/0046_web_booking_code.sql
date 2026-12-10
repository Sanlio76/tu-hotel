-- 0046 · Código de la reserva web (para mostrárselo al huésped)
-- `create_web_booking` devuelve el id; esta función da el código (RG-XXXXXX)
-- solo para reservas de origen web, para confirmárselo al huésped.

create or replace function public.web_booking_code(p_booking_id uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select b.code
  from public.bookings b
  where b.id = p_booking_id
    and b.origin = 'web';
$$;

comment on function public.web_booking_code(uuid) is
  'Código de una reserva de origen web. NULL si no existe o no es web.';

revoke all on function public.web_booking_code(uuid) from public;
grant execute on function public.web_booking_code(uuid) to anon, authenticated;
