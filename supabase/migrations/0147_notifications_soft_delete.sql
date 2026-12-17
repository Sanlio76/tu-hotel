-- 0147 · Baja lógica de notificaciones («poder borrar las notificaciones»).
--
-- Hoy el panel solo puede marcar leída una notificación (0023): no hay forma
-- de quitarla de la lista y la pantalla se llena de avisos viejos. Esta
-- migración suma `deleted_at` (baja lógica, como el resto de entidades con
-- historial): la fila queda en la base pero deja de salir en la lista y en
-- el contador de no leídas, porque las dos lecturas del panel filtran
-- `deleted_at is null`.
--
-- Sin cambios de permisos: se escribe con el mismo UPDATE que usa «marcar
-- leída» (grant update + policy notifications_update, solo miembros del
-- hotel vía is_hotel_member, ver 0023). Borrar «una» pone deleted_at en esa
-- fila; borrar «leídas» lo pone en las del hotel con read = true.

alter table public.notifications
  add column if not exists deleted_at timestamptz;

comment on column public.notifications.deleted_at is
  'Baja lógica: la notificación no se muestra en la lista ni cuenta como no leída.';

create index if not exists notifications_visible_idx
  on public.notifications (hotel_id, created_at desc)
  where deleted_at is null;
