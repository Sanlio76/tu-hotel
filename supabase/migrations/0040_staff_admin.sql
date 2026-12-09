-- 0040 · Administración de usuarios desde el panel global
-- El alta de la identidad (auth.users) y el cambio de contraseña usan la Admin
-- API con la clave de servicio. Estas funciones cubren la parte de dominio
-- (perfil, membresía, rol, estado) con verificación de permisos en la base y
-- registro de auditoría, para no depender solo del chequeo del servidor.

create or replace function public.admin_list_staff()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when public.is_platform_admin() then (
      select coalesce(jsonb_agg(row_json order by email), '[]'::jsonb)
      from (
        select
          jsonb_build_object(
            'user_id', u.id,
            'email', u.email,
            'full_name', coalesce(p.full_name, ''),
            'is_platform_admin', coalesce(p.is_platform_admin, false),
            'memberships', coalesce((
              select jsonb_agg(
                jsonb_build_object(
                  'id', m.id,
                  'hotel_id', m.hotel_id,
                  'hotel_name', h.name,
                  'hotel_slug', h.slug,
                  'role_code', r.code,
                  'role_name', r.name,
                  'status', m.status
                ) order by h.name
              )
              from public.memberships m
              join public.hotels h on h.id = m.hotel_id
              join public.roles r on r.id = m.role_id
              where m.user_id = u.id
            ), '[]'::jsonb)
          ) as row_json,
          u.email
        from auth.users u
        left join public.profiles p on p.id = u.id
      ) t
    )
    else '[]'::jsonb
  end
$$;

comment on function public.admin_list_staff() is
  'Lista usuarios con email, perfil y membresías. Solo el admin global recibe datos; el resto, [].';

create or replace function public.admin_upsert_staff_membership(
  p_user_id uuid,
  p_hotel_id uuid,
  p_role_code text,
  p_full_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role_id       uuid;
  v_membership_id uuid;
  v_name          text;
begin
  if not public.is_platform_admin() then
    raise exception 'Solo el administrador global puede gestionar usuarios'
      using errcode = 'insufficient_privilege';
  end if;

  if p_user_id is null or p_hotel_id is null then
    raise exception 'Faltan datos del usuario o del hotel' using errcode = '22023';
  end if;

  v_name := nullif(btrim(coalesce(p_full_name, '')), '');

  select r.id into v_role_id
  from public.roles r
  where r.hotel_id = p_hotel_id and r.code = p_role_code;

  if v_role_id is null then
    raise exception 'El rol % no existe en ese hotel', p_role_code
      using errcode = '22023';
  end if;

  insert into public.profiles (id, full_name, is_platform_admin)
  values (p_user_id, coalesce(v_name, 'Usuario'), false)
  on conflict (id) do update
    set full_name = coalesce(v_name, public.profiles.full_name),
        updated_at = now();

  insert into public.memberships (hotel_id, user_id, role_id, status)
  values (p_hotel_id, p_user_id, v_role_id, 'active')
  on conflict (hotel_id, user_id) do update
    set role_id = excluded.role_id,
        status = 'active',
        updated_at = now()
  returning id into v_membership_id;

  insert into public.audit_log (hotel_id, actor_user_id, action, entity, entity_id, detail)
  values (
    p_hotel_id,
    auth.uid(),
    'staff.membership_upsert',
    'membership',
    v_membership_id::text,
    jsonb_build_object('user_id', p_user_id, 'role_code', p_role_code)
  );

  return v_membership_id;
end;
$$;

comment on function public.admin_upsert_staff_membership(uuid, uuid, text, text) is
  'Crea o actualiza la membresía (y el perfil) de un usuario en un hotel. Solo admin global.';

create or replace function public.admin_set_staff_membership(
  p_membership_id uuid,
  p_status text default null,
  p_role_code text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id uuid;
  v_role_id  uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Solo el administrador global puede gestionar usuarios'
      using errcode = 'insufficient_privilege';
  end if;

  select m.hotel_id into v_hotel_id
  from public.memberships m
  where m.id = p_membership_id;

  if v_hotel_id is null then
    raise exception 'La membresía no existe' using errcode = '22023';
  end if;

  if p_status is not null and p_status not in ('active', 'disabled') then
    raise exception 'Estado inválido' using errcode = '22023';
  end if;

  if p_role_code is not null then
    select r.id into v_role_id
    from public.roles r
    where r.hotel_id = v_hotel_id and r.code = p_role_code;

    if v_role_id is null then
      raise exception 'El rol % no existe en ese hotel', p_role_code
        using errcode = '22023';
    end if;
  end if;

  update public.memberships
  set status = coalesce(p_status, status),
      role_id = coalesce(v_role_id, role_id),
      updated_at = now()
  where id = p_membership_id;

  insert into public.audit_log (hotel_id, actor_user_id, action, entity, entity_id, detail)
  values (
    v_hotel_id,
    auth.uid(),
    'staff.membership_update',
    'membership',
    p_membership_id::text,
    jsonb_build_object('status', p_status, 'role_code', p_role_code)
  );
end;
$$;

comment on function public.admin_set_staff_membership(uuid, text, text) is
  'Cambia rol y/o estado de una membresía. Solo admin global.';

revoke all on function public.admin_list_staff() from public, anon;
revoke all on function public.admin_upsert_staff_membership(uuid, uuid, text, text) from public, anon;
revoke all on function public.admin_set_staff_membership(uuid, text, text) from public, anon;

grant execute on function public.admin_list_staff() to authenticated;
grant execute on function public.admin_upsert_staff_membership(uuid, uuid, text, text) to authenticated;
grant execute on function public.admin_set_staff_membership(uuid, text, text) to authenticated;
