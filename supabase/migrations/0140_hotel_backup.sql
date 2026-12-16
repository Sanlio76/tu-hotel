-- 0140 — Respaldo de datos del hotel desde la app (M11, E.199).
--
-- * Permiso PROPIO nuevo `backup.download` (no se reusa `settings.manage`):
--   solo el rol dueño/administrador del hotel (`hotel_admin`, plantilla y
--   copias por hotel). El espejo en /admin va por `is_platform_admin()`.
-- * `request_hotel_backup`: puerta de la descarga en la base — verifica el
--   permiso (o admin global) y deja auditoría del acto (quién y cuándo,
--   sin contenido) ANTES de que el servidor arme el JSON. La ruta la llama
--   con la sesión del usuario, así `auth.uid()` es el actor real.

insert into public.permissions (module, action, description) values
  ('backup', 'download', 'Descargar el respaldo completo de los datos del hotel (JSON con datos personales de huéspedes)')
on conflict (module, action) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.module = 'backup' and p.action = 'download'
where r.code = 'hotel_admin'
on conflict do nothing;

create or replace function public.request_hotel_backup(p_hotel_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'backup', 'download')) then
    raise exception 'Permiso insuficiente para descargar el respaldo del hotel' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.hotels where id = p_hotel_id) then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  perform public.log_audit(p_hotel_id, 'export', 'hotel_backup', p_hotel_id::text,
    jsonb_build_object('format', 'json', 'version', 1));
end;
$$;

revoke all on function public.request_hotel_backup(uuid) from public, anon;
grant execute on function public.request_hotel_backup(uuid) to authenticated;
