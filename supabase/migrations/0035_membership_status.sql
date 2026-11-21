-- 0035 · Baja inmediata de membresías — pendiente P-04
-- Desactivar una membresía bloquea el acceso al instante (is_hotel_member y RLS
-- leen memberships.status). Se audita. La revocación del token de Supabase Auth
-- (signOut global) es una llamada a nivel de aplicación, documentada aparte.

create or replace function public.set_membership_status(
  p_hotel_id uuid,
  p_user_id  uuid,
  p_status   text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.has_permission(p_hotel_id, 'staff', 'manage') then
    raise exception 'Permiso insuficiente para administrar el personal'
      using errcode = 'insufficient_privilege';
  end if;

  if p_status not in ('active', 'disabled') then
    raise exception 'Estado inválido' using errcode = 'check_violation';
  end if;

  update public.memberships
  set status = p_status, updated_at = now()
  where hotel_id = p_hotel_id and user_id = p_user_id;

  if not found then
    raise exception 'Membresía no encontrada' using errcode = 'check_violation';
  end if;

  perform public.log_audit(
    p_hotel_id, 'update', 'membership', p_user_id::text,
    jsonb_build_object('status', p_status)
  );
end;
$$;

revoke all on function public.set_membership_status(uuid, uuid, text) from public;
grant execute on function public.set_membership_status(uuid, uuid, text) to authenticated;
