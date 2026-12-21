-- 0153 — Nunca quedarse sin administrador global + estado 2FA para /admin/usuarios.
--
-- Problema: `is_platform_admin` solo se escribía por seed scripts o a mano en
-- el panel (no hay acción en la app). Un UPDATE directo podía degradar al
-- último global y dejar la plataforma sin administración. Esta migración:
-- 1) Triggers BEFORE UPDATE y BEFORE DELETE: impiden degradar/borrar al
--    último global (aplica también a service_role), serializando con un
--    advisory lock de transacción para degradaciones concurrentes. El conteo
--    ve la fila vieja todavía en true. Promover y tocar otras columnas no se
--    toca. El DELETE cubre además el borrado en cascada desde auth.users.
-- 2) `admin_user_2fa_status()`: para la pantalla de usuarios — solo para
--    administradores globales devuelve, por usuario, si tiene TOTP verificado
--    (sí/no, sin otros datos). Sin EXECUTE para anon/PUBLIC.

create or replace function public.guard_last_platform_admin()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Lock de transacción con clave fija propia: serializa las degradaciones/
  -- borrados concurrentes para que dos transacciones no dejen cero globales
  -- (la segunda espera, cuenta de nuevo y rechaza si ya quedó uno).
  if tg_op = 'DELETE' then
    if not old.is_platform_admin then
      return old;
    end if;
    perform pg_advisory_xact_lock(hashtext('tuhotel.guard_last_platform_admin'));
    if (select count(*) from public.profiles p where p.is_platform_admin) <= 1 then
      raise exception 'No se puede quitar al último administrador global'
        using errcode = 'check_violation';
    end if;
    return old;
  end if;

  if old.is_platform_admin and not new.is_platform_admin then
    perform pg_advisory_xact_lock(hashtext('tuhotel.guard_last_platform_admin'));
    if (select count(*) from public.profiles p where p.is_platform_admin) <= 1 then
      raise exception 'No se puede quitar al último administrador global'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_last_platform_admin on public.profiles;
create trigger profiles_guard_last_platform_admin
  before update of is_platform_admin on public.profiles
  for each row execute function public.guard_last_platform_admin();

-- Mismo guard sobre DELETE: borrar la fila del último global también lo
-- dejaría sin administrador (incluye el borrado en cascada desde auth.users,
-- que borra primero la fila de auth y cascada a profiles).
drop trigger if exists profiles_guard_last_platform_admin_delete on public.profiles;
create trigger profiles_guard_last_platform_admin_delete
  before delete on public.profiles
  for each row execute function public.guard_last_platform_admin();

comment on function public.guard_last_platform_admin() is
  'Impide degradar al último administrador global (también vía service_role).';

revoke all on function public.guard_last_platform_admin() from public, anon;
grant execute on function public.guard_last_platform_admin() to authenticated;

create or replace function public.admin_user_2fa_status()
returns table (user_id uuid, has_verified_totp boolean)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_platform_admin() then
    return;
  end if;
  return query
  select p.id,
         exists (
           select 1 from auth.mfa_factors f
           where f.user_id = p.id and f.factor_type = 'totp' and f.status = 'verified'
         )
  from public.profiles p;
end;
$$;

comment on function public.admin_user_2fa_status() is
  'Para /admin/usuarios: por usuario, si tiene TOTP verificado. Solo administradores globales (sin filas para el resto).';

revoke all on function public.admin_user_2fa_status() from public, anon;
grant execute on function public.admin_user_2fa_status() to authenticated;
