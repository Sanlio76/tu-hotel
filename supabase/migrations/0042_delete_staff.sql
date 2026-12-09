-- 0042 · Baja definitiva de usuarios
-- El borrado de la identidad (auth.users) se hace con la Admin API (clave de
-- servicio) desde el servidor. Estas funciones cubren la parte de dominio con
-- verificación en la base y auditoría:
--   · global: el admin global puede eliminar cuentas (no la suya, no la de otro admin global).
--   · hotel:  un admin de hotel elimina la membresía de SU hotel; si el usuario
--             queda sin membresías, el servidor borra también la identidad.
-- Las reservas, huéspedes y auditoría se conservan (created_by/actor_user_id a null).

create or replace function public.hotel_remove_staff_membership(
  p_hotel_id uuid,
  p_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_is_platform boolean;
  v_remaining   integer;
begin
  if not (
    public.is_platform_admin()
    or public.has_permission(p_hotel_id, 'staff', 'manage')
  ) then
    raise exception 'Permiso insuficiente para gestionar el equipo'
      using errcode = 'insufficient_privilege';
  end if;

  if p_user_id = auth.uid() then
    raise exception 'No podés eliminar tu propia cuenta' using errcode = '22023';
  end if;

  select coalesce(pr.is_platform_admin, false) into v_is_platform
  from public.profiles pr
  where pr.id = p_user_id;

  if coalesce(v_is_platform, false) then
    raise exception 'No se puede eliminar una cuenta de administrador global'
      using errcode = 'insufficient_privilege';
  end if;

  delete from public.memberships
  where hotel_id = p_hotel_id and user_id = p_user_id;

  if not found then
    raise exception 'El usuario no pertenece a este hotel' using errcode = '22023';
  end if;

  insert into public.audit_log (hotel_id, actor_user_id, action, entity, entity_id, detail)
  values (
    p_hotel_id,
    auth.uid(),
    'staff.membership_removed',
    'membership',
    p_user_id::text,
    jsonb_build_object('user_id', p_user_id)
  );

  select count(*) into v_remaining
  from public.memberships
  where user_id = p_user_id;

  return (v_remaining = 0);
end;
$$;

comment on function public.hotel_remove_staff_membership(uuid, uuid) is
  'Elimina la membresía de un usuario en SU hotel. Devuelve true si queda sin membresías.';

revoke all on function public.hotel_remove_staff_membership(uuid, uuid) from public, anon;
grant execute on function public.hotel_remove_staff_membership(uuid, uuid) to authenticated;
