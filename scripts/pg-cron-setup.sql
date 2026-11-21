-- ============================================================================
-- pg_cron · Vencimiento automático de reservas pendientes (P-05)
-- ============================================================================
-- NO es una migración: se ejecuta UNA VEZ, a mano, en el SQL Editor de Supabase,
-- DESPUÉS de habilitar la extensión `pg_cron` (Dashboard → Database → Extensions).
--
-- La función `public.expire_pending_bookings()` ya existe (migración 0016) y
-- también se ejecuta bajo demanda desde el panel. Este cron la automatiza.
--
-- Hasta habilitar pg_cron, el vencimiento bajo demanda cubre la demo.

-- 1) Habilitar la extensión (solo en Supabase; requiere el rol postgres):
--    create extension if not exists pg_cron;

-- 2) Programar la tarea: cada minuto, expira y libera las pendientes vencidas.
select cron.schedule(
  'expire-pending-bookings',            -- nombre único de la tarea
  '*/1 * * * *',                        -- cada minuto (UTC)
  $$ select public.expire_pending_bookings(); $$
);

-- Verificación:
-- select jobid, schedule, command, active from cron.job where jobname = 'expire-pending-bookings';

-- Para quitarla:
-- select cron.unschedule('expire-pending-bookings');
