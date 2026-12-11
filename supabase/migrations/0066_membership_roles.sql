-- 0066 · Membresías multi-rol (un usuario puede tener varios roles por hotel)
-- memberships conserva role_id como rol PRIMARIO (compatibilidad de listados);
-- la asignación completa vive en membership_roles. has_permission y el
-- contexto de sesión usan la UNIÓN de roles asignados (con fallback al rol
-- primario si la membresía todavía no tiene filas en la tabla nueva).

create table public.membership_roles (
  membership_id uuid not null references public.memberships (id) on delete cascade,
  hotel_id      uuid not null references public.hotels (id) on delete cascade,
  user_id       uuid not null,
  role_id       uuid not null references public.roles (id) on delete cascade,
  primary key (membership_id, role_id)
);

comment on table public.membership_roles is
  'Roles asignados a una membresía (multi-rol). memberships.role_id es el primario.';

create index membership_roles_hotel_user_idx
  on public.membership_roles (hotel_id, user_id);
create index membership_roles_role_idx on public.membership_roles (role_id);

alter table public.membership_roles enable row level security;

grant select on public.membership_roles to authenticated;
revoke insert, update, delete on public.membership_roles from authenticated;

create policy membership_roles_select on public.membership_roles
  for select to authenticated
  using (
    public.is_platform_admin()
    or user_id = auth.uid()
    or (
      public.is_hotel_member(hotel_id)
      and public.has_permission(hotel_id, 'staff', 'view')
    )
  );

-- Backfill desde el rol primario actual.
insert into public.membership_roles (membership_id, hotel_id, user_id, role_id)
select id, hotel_id, user_id, role_id
from public.memberships
on conflict do nothing;

-- Al crear una membresía (RPCs de alta existentes), sembrar su rol primario.
create or replace function public.sync_membership_primary_role()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.membership_roles (membership_id, hotel_id, user_id, role_id)
  values (new.id, new.hotel_id, new.user_id, new.role_id)
  on conflict do nothing;
  return new;
end;
$$;

create trigger memberships_seed_role
  after insert on public.memberships
  for each row execute function public.sync_membership_primary_role();

-- Nuevo set_membership_roles: reemplaza la asignación (auditado).
create or replace function public.set_membership_roles(
  p_membership_id uuid,
  p_role_codes    text[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_membership record;
  v_roles     text[];
begin
  select * into v_membership from public.memberships where id = p_membership_id for update;

  if v_membership.id is null then
    raise exception 'Membresía no encontrada' using errcode = 'no_data_found';
  end if;

  if not (
    public.is_platform_admin()
    or public.has_permission(v_membership.hotel_id, 'staff', 'manage')
  ) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if auth.uid() = v_membership.user_id and not public.is_platform_admin() then
    raise exception 'No podés cambiar tus propios roles' using errcode = 'insufficient_privilege';
  end if;

  if array_length(coalesce(p_role_codes, array[]::text[]), 1) is null
     or coalesce(array_length(p_role_codes, 1), 0) = 0 then
    raise exception 'Asigná al menos un rol' using errcode = 'check_violation';
  end if;

  -- Valida que todos los códigos existan como roles de este hotel.
  if exists (
    select 1
    from unnest(p_role_codes) as requested(code)
    where not exists (
      select 1 from public.roles r
      where r.hotel_id = v_membership.hotel_id and r.code = requested.code
    )
  ) then
    raise exception 'Rol desconocido para este hotel' using errcode = 'check_violation';
  end if;

  select coalesce(array_agg(distinct code), array[]::text[]) into v_roles
  from unnest(p_role_codes) as code;

  delete from public.membership_roles where membership_id = p_membership_id;

  insert into public.membership_roles (membership_id, hotel_id, user_id, role_id)
  select p_membership_id, v_membership.hotel_id, v_membership.user_id, r.id
  from public.roles r
  where r.hotel_id = v_membership.hotel_id and r.code = any (v_roles);

  -- El primario queda como el primero de la lista (compatibilidad de listados).
  update public.memberships
  set role_id = (
    select r.id from public.roles r
    where r.hotel_id = v_membership.hotel_id and r.code = v_roles[1]
  )
  where id = p_membership_id;

  perform public.log_audit(
    v_membership.hotel_id, 'update', 'membership_roles', p_membership_id::text,
    jsonb_build_object('user_id', v_membership.user_id, 'roles', to_jsonb(v_roles))
  );
end;
$$;

comment on function public.set_membership_roles(uuid, text[]) is
  'Reemplaza los roles de una membresía (multi-rol). Staff.manage del hotel o admin global; no a uno mismo. Audita.';

revoke all on function public.set_membership_roles(uuid, text[]) from public, anon;
grant execute on function public.set_membership_roles(uuid, text[]) to authenticated;

-- has_permission: unión de roles asignados (fallback al primario).
create or replace function public.has_permission(
  target_hotel_id uuid,
  target_module text,
  target_action text
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.memberships m
    join public.hotels h on h.id = m.hotel_id
    join lateral (
      select role_id from public.membership_roles mr where mr.membership_id = m.id
      union all
      select m.role_id
      where not exists (
        select 1 from public.membership_roles mr2 where mr2.membership_id = m.id
      )
    ) er on true
    join public.role_permissions rp on rp.role_id = er.role_id
    join public.permissions p on p.id = rp.permission_id
    where m.user_id = auth.uid()
      and m.hotel_id = target_hotel_id
      and m.status = 'active'
      and h.status = 'active'
      and p.module = target_module
      and (p.action = target_action or p.action = 'manage')
  );
$$;

comment on function public.has_permission(uuid, text, text) is
  'Permiso por módulo y acción sobre la unión de roles asignados. manage implica todas las del módulo.';

-- get_session_context: suma 'roles' (todos) y permisos por unión.
create or replace function public.get_session_context()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'full_name',
      (select p.full_name from public.profiles p where p.id = auth.uid()),
    'is_platform_admin',
      coalesce((select p.is_platform_admin from public.profiles p where p.id = auth.uid()), false),
    'hotels',
      coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'hotel_id', m.hotel_id,
            'hotel_name', h.name,
            'hotel_slug', h.slug,
            'timezone', h.timezone,
            'role_code', r.code,
            'role_name', r.name,
            'roles', coalesce((
              select jsonb_agg(jsonb_build_object('code', rr.code, 'name', rr.name)
                               order by rr.code)
              from public.membership_roles mr
              join public.roles rr on rr.id = mr.role_id
              where mr.membership_id = m.id
            ), jsonb_build_array(jsonb_build_object('code', r.code, 'name', r.name))),
            'enabled_modules', h.enabled_modules,
            'modules_configured', coalesce((h.settings->>'modules_configured')::boolean, false),
            'permissions', coalesce((
              select jsonb_agg(distinct jsonb_build_object('module', pm.module, 'action', pm.action))
              from public.role_permissions rp
              join public.permissions pm on pm.id = rp.permission_id
              where rp.role_id in (
                select er.role_id
                from (
                  select role_id from public.membership_roles mr3
                  where mr3.membership_id = m.id
                  union all
                  select m.role_id
                  where not exists (
                    select 1 from public.membership_roles mr4
                    where mr4.membership_id = m.id
                  )
                ) er
              )
            ), '[]'::jsonb)
          )
          order by h.name
        )
        from public.memberships m
        join public.roles r on r.id = m.role_id
        join public.hotels h on h.id = m.hotel_id
        where m.user_id = auth.uid()
          and m.status = 'active'
          and h.status = 'active'
      ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_session_context() from public;
grant execute on function public.get_session_context() to authenticated;
