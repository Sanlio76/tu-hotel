-- 0105 · Reservas web: se cierra la función pública vieja (D-185, E.118)
--
-- Desde la 0104 el sitio crea las reservas web con create_web_booking_server
-- (solo service_role, con la IP verificada). La función vieja create_web_booking
-- se podía ejecutar con la clave pública por anon y authenticated, sin límite
-- por IP. Se aplica después de publicar el código que usa la nueva.
--
-- No se borra: queda solo para postgres, por compatibilidad con scripts viejos.

revoke all on function public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, integer)
  from public, anon, authenticated, service_role;

comment on function public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, integer) is
  'Obsoleta (0105): usar create_web_booking_server. Sin permiso para anon, authenticated ni service_role.';
