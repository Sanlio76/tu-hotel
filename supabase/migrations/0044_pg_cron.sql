-- 0044 · Vencimiento automático de reservas pendientes (pg_cron)
-- Automatiza expire_pending_bookings() cada minuto (UTC). Idempotente.

create extension if not exists pg_cron;

select cron.unschedule('expire-pending-bookings')
where exists (select 1 from cron.job where jobname = 'expire-pending-bookings');

select cron.schedule(
  'expire-pending-bookings',
  '*/1 * * * *',
  $$ select public.expire_pending_bookings(); $$
);
