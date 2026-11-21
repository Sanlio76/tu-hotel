-- 0006 · Operaciones del ADMIN global (versión mínima)
-- Funciones atómicas: crear un hotel con sus roles y suspender/reactivar.
-- Solo el ADMIN global puede ejecutarlas; la comprobación vive en la base.

create or replace function public.create_hotel(
  p_slug text,
  p_name text,
  p_timezone text default 'America/Argentina/Buenos_Aires',
  p_currency char(3) default 'ARS'
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id uuid;
  v_template  record;
  v_role_id   uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Solo el administrador global puede crear hoteles'
      using errcode = 'insufficient_privilege';
  end if;

  insert into public.hotels (slug, name, timezone, currency)
  values (p_slug, p_name, p_timezone, p_currency)
  returning id into v_hotel_id;

  for v_template in
    select * from public.roles where hotel_id is null and is_system order by code
  loop
    insert into public.roles (hotel_id, code, name, is_system)
    values (v_hotel_id, v_template.code, v_template.name, true)
    returning id into v_role_id;

    insert into public.role_permissions (role_id, permission_id)
    select v_role_id, rp.permission_id
    from public.role_permissions rp
    where rp.role_id = v_template.id;
  end loop;

  perform public.log_audit(
    v_hotel_id, 'create', 'hotel', v_hotel_id::text,
    jsonb_build_object('slug', p_slug, 'name', p_name)
  );

  return v_hotel_id;
end;
$$;

revoke all on function public.create_hotel(text, text, text, char(3)) from public;
grant execute on function public.create_hotel(text, text, text, char(3)) to authenticated;

create or replace function public.set_hotel_status(p_hotel_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Solo el administrador global puede cambiar el estado de un hotel'
      using errcode = 'insufficient_privilege';
  end if;

  if p_status not in ('active', 'suspended') then
    raise exception 'Estado inválido: %', p_status using errcode = 'check_violation';
  end if;

  update public.hotels set status = p_status where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'status_change', 'hotel', p_hotel_id::text,
    jsonb_build_object('status', p_status)
  );
end;
$$;

revoke all on function public.set_hotel_status(uuid, text) from public;
grant execute on function public.set_hotel_status(uuid, text) to authenticated;
