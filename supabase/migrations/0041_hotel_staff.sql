-- 0041 · Equipo por hotel
-- Permite que el administrador de un hotel gestione SOLO los usuarios de su hotel.
-- El admin global mantiene /admin (funciones admin_*). Estas funciones:
--   · verifican has_permission(p_hotel_id, 'staff', 'manage') o is_platform_admin();
--   · limitan la membresía al hotel recibido (nunca a otro);
--   · protegen las cuentas de administrador global (no se pueden tocar desde un hotel);
--   · impiden que el propio usuario se quite el rol o el acceso;
--   · registran auditoría.

create or replace function public.hotel_list_staff(p_hotel_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not (
    public.is_platform_admin()
    or public.has_permission(p_hotel_id, 'staff', 'manage')
  ) then
    raise exception 'Permiso insuficiente para ver el equipo'
      using errcode = 'insufficient_privilege';
  end if;

  return (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'user_id', u.id,
          'email', u.email,
          'full_name', coalesce(p.full_name, ''),
          'is_platform_admin', coalesce(p.is_platform_admin, false),
          'membership_id', m.id,
          'role_code', r.code,
          'role_name', r.name,
          'status', m.status
        ) order by u.email
      ),
      '[]'::jsonb
    )
    from public.memberships m
    join public.roles r on r.id = m.role_id
    join auth.users u on u.id = m.user_id
    left join public.profiles p on p.id = m.user_id
    where m.hotel_id = p_hotel_id
  );
end;
$$;

comment on function public.hotel_list_staff(uuid) is
  'Equipo de un hotel (solo ese hotel). Requiere staff.manage en el hotel o admin global.';

create or replace function public.hotel_upsert_staff_membership(
  p_hotel_id uuid,
  p_user_id uuid,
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
  v_is_platform   boolean;
begin
  if not (
    public.is_platform_admin()
    or public.has_permission(p_hotel_id, 'staff', 'manage')
  ) then
    raise exception 'Permiso insuficiente para gestionar el equipo'
      using errcode = 'insufficient_privilege';
  end if;

  if p_user_id is null or p_hotel_id is null then
    raise exception 'Faltan datos del usuario o del hotel' using errcode = '22023';
  end if;

  select coalesce(pr.is_platform_admin, false) into v_is_platform
  from public.profiles pr
  where pr.id = p_user_id;

  if coalesce(v_is_platform, false) then
    raise exception 'No se puede modificar una cuenta de administrador global'
      using errcode = 'insufficient_privilege';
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

comment on function public.hotel_upsert_staff_membership(uuid, uuid, text, text) is
  'Crea o actualiza la membresía de un usuario SOLO en el hotel indicado. Requiere staff.manage.';

create or replace function public.hotel_set_staff_membership(
  p_hotel_id uuid,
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
  v_hotel_id     uuid;
  v_user_id      uuid;
  v_role_id      uuid;
  v_current_role text;
  v_is_platform  boolean;
begin
  if not (
    public.is_platform_admin()
    or public.has_permission(p_hotel_id, 'staff', 'manage')
  ) then
    raise exception 'Permiso insuficiente para gestionar el equipo'
      using errcode = 'insufficient_privilege';
  end if;

  select m.hotel_id, m.user_id into v_hotel_id, v_user_id
  from public.memberships m
  where m.id = p_membership_id;

  if v_hotel_id is null or v_hotel_id <> p_hotel_id then
    raise exception 'La membresía no pertenece a este hotel' using errcode = '22023';
  end if;

  select coalesce(pr.is_platform_admin, false) into v_is_platform
  from public.profiles pr
  where pr.id = v_user_id;

  if coalesce(v_is_platform, false) then
    raise exception 'No se puede modificar una cuenta de administrador global'
      using errcode = 'insufficient_privilege';
  end if;

  if v_user_id = auth.uid() then
    select r.code into v_current_role
    from public.roles r
    join public.memberships m on m.role_id = r.id
    where m.id = p_membership_id;

    if p_status = 'disabled'
       or (p_role_code is not null and p_role_code <> v_current_role) then
      raise exception 'No podés cambiar tu propio rol ni desactivar tu acceso'
        using errcode = '22023';
    end if;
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

comment on function public.hotel_set_staff_membership(uuid, uuid, text, text) is
  'Cambia rol/estado de una membresía del hotel. No permite tocarse a sí mismo ni cuentas globales.';

-- Verificación previa al restablecer contraseña desde un hotel.
create or replace function public.assert_hotel_staff_target(
  p_hotel_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_is_member   boolean;
  v_is_platform boolean;
begin
  if not (
    public.is_platform_admin()
    or public.has_permission(p_hotel_id, 'staff', 'manage')
  ) then
    raise exception 'Permiso insuficiente para gestionar el equipo'
      using errcode = 'insufficient_privilege';
  end if;

  select exists (
    select 1 from public.memberships m
    where m.hotel_id = p_hotel_id and m.user_id = p_user_id
  ) into v_is_member;

  if not v_is_member then
    raise exception 'El usuario no pertenece a este hotel' using errcode = '22023';
  end if;

  select coalesce(pr.is_platform_admin, false) into v_is_platform
  from public.profiles pr
  where pr.id = p_user_id;

  if coalesce(v_is_platform, false) then
    raise exception 'No se puede modificar una cuenta de administrador global'
      using errcode = 'insufficient_privilege';
  end if;
end;
$$;

comment on function public.assert_hotel_staff_target(uuid, uuid) is
  'Valida que el objetivo sea miembro del hotel y no sea admin global, antes de tocar su contraseña.';

revoke all on function public.hotel_list_staff(uuid) from public, anon;
revoke all on function public.hotel_upsert_staff_membership(uuid, uuid, text, text) from public, anon;
revoke all on function public.hotel_set_staff_membership(uuid, uuid, text, text) from public, anon;
revoke all on function public.assert_hotel_staff_target(uuid, uuid) from public, anon;

grant execute on function public.hotel_list_staff(uuid) to authenticated;
grant execute on function public.hotel_upsert_staff_membership(uuid, uuid, text, text) to authenticated;
grant execute on function public.hotel_set_staff_membership(uuid, uuid, text, text) to authenticated;
grant execute on function public.assert_hotel_staff_target(uuid, uuid) to authenticated;
