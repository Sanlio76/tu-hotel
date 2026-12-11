-- 0089 · Puntos de venta por usuario: cada hotel puede limitar a un vendedor
-- aakar ciertos puntos (todos, algunos o uno). Alcance SOLO venta
-- (create_pos_sale + selector de la pantalla); la gestión de productos no
-- cambia. Sin restricción = todos los puntos (compatibilidad). El
-- Administrador del hotel y el admin global: siempre todos.

alter table public.memberships
  add column pos_points_restricted boolean not null default false;

comment on column public.memberships.pos_points_restricted is
  'Si es true, el usuario solo vende desde los puntos de membership_pos_points.';

create table public.membership_pos_points (
  membership_id uuid not null references public.memberships (id) on delete cascade,
  hotel_id      uuid not null references public.hotels (id) on delete restrict,
  point_id      uuid not null references public.pos_points (id) on delete cascade,
  primary key (membership_id, point_id)
);

comment on table public.membership_pos_points is
  'Puntos de venta asignados a una membresía cuando está restringida (pos_points_restricted).';

create index membership_pos_points_hotel_idx
  on public.membership_pos_points (hotel_id, point_id);

alter table public.membership_pos_points enable row level security;

grant select on public.membership_pos_points to authenticated;
revoke insert, update, delete on public.membership_pos_points from authenticated;

create policy membership_pos_points_select on public.membership_pos_points
  for select to authenticated
  using (
    public.is_platform_admin()
    or exists (
      select 1 from public.memberships m
      where m.id = membership_id and m.user_id = auth.uid()
    )
    or (
      public.is_hotel_member(hotel_id)
      and public.has_permission(hotel_id, 'staff', 'view')
    )
  );

-- ¿Puede el usuario actual vender desde este punto?
create or replace function public.user_can_sell_at_point(
  p_hotel_id uuid,
  p_point_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_membership record;
begin
  if public.is_platform_admin() then
    return true;
  end if;

  select * into v_membership
  from public.memberships
  where hotel_id = p_hotel_id and user_id = auth.uid() and status = 'active';
  if v_membership.id is null then
    return false;
  end if;

  -- El Administrador del hotel siempre puede vender en todos los puntos.
  if exists (
    select 1
    from public.membership_roles mr
    join public.roles r on r.id = mr.role_id
    where mr.membership_id = v_membership.id and r.code = 'hotel_admin'
  ) or exists (
    select 1 from public.roles r
    where r.id = v_membership.role_id and r.code = 'hotel_admin'
  ) then
    return true;
  end if;

  if not v_membership.pos_points_restricted then
    return true;
  end if;

  return exists (
    select 1 from public.membership_pos_points
    where membership_id = v_membership.id and point_id = p_point_id
  );
end;
$$;

comment on function public.user_can_sell_at_point(uuid, uuid) is
  'True si el usuario puede vender en el punto: admin global, Administrador del hotel, sin restricción, o punto asignado.';

revoke all on function public.user_can_sell_at_point(uuid, uuid) from public;
grant execute on function public.user_can_sell_at_point(uuid, uuid) to authenticated;

-- Asignar puntos de venta a una membresía (auditado). Solo admin global o
-- staff.manage del hotel (y para tocar a un Administrador del hotel hace
-- falta ser admin global o Administrador del hotel, como en los roles).
create or replace function public.set_membership_pos_points(
  p_membership_id uuid,
  p_restricted    boolean,
  p_point_ids     uuid[] default array[]::uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_membership record;
  v_caller_is_admin boolean;
  v_target_is_admin boolean;
begin
  select * into v_membership from public.memberships where id = p_membership_id for update;
  if v_membership.id is null then
    raise exception 'Membresía no encontrada' using errcode = 'no_data_found';
  end if;

  v_caller_is_admin := public.is_platform_admin() or exists (
    select 1
    from public.memberships m
    join public.membership_roles mr on mr.membership_id = m.id
    join public.roles r on r.id = mr.role_id and r.code = 'hotel_admin'
    where m.hotel_id = v_membership.hotel_id and m.user_id = auth.uid() and m.status = 'active'
  ) or exists (
    select 1
    from public.memberships m
    join public.roles r2 on r2.id = m.role_id and r2.code = 'hotel_admin'
    where m.hotel_id = v_membership.hotel_id and m.user_id = auth.uid() and m.status = 'active'
  );

  v_target_is_admin := exists (
    select 1
    from public.membership_roles mr
    join public.roles r on r.id = mr.role_id
    where mr.membership_id = v_membership.id and r.code = 'hotel_admin'
  ) or exists (
    select 1 from public.roles r
    where r.id = v_membership.role_id and r.code = 'hotel_admin'
  );

  if not (
    public.is_platform_admin()
    or public.has_permission(v_membership.hotel_id, 'staff', 'manage')
  ) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_target_is_admin and not v_caller_is_admin then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if auth.uid() = v_membership.user_id and not public.is_platform_admin() then
    raise exception 'No podés cambiar tus propios puntos de venta' using errcode = 'insufficient_privilege';
  end if;

  if exists (
    select 1 from unnest(coalesce(p_point_ids, array[]::uuid[])) as pid
    where not exists (
      select 1 from public.pos_points
      where id = pid and hotel_id = v_membership.hotel_id
    )
  ) then
    raise exception 'Punto de venta no encontrado en este hotel' using errcode = 'check_violation';
  end if;

  update public.memberships
  set pos_points_restricted = coalesce(p_restricted, false)
  where id = p_membership_id;

  delete from public.membership_pos_points where membership_id = p_membership_id;

  if coalesce(p_restricted, false) then
    insert into public.membership_pos_points (membership_id, hotel_id, point_id)
    select distinct p_membership_id, v_membership.hotel_id, pid
    from unnest(coalesce(p_point_ids, array[]::uuid[])) as pid;
  end if;

  perform public.log_audit(
    v_membership.hotel_id, 'update', 'membership_pos_points', p_membership_id::text,
    jsonb_build_object(
      'user_id', v_membership.user_id,
      'restricted', coalesce(p_restricted, false),
      'point_ids', to_jsonb(coalesce(p_point_ids, array[]::uuid[]))
    )
  );
end;
$$;

comment on function public.set_membership_pos_points(uuid, boolean, uuid[]) is
  'Restringe (o libera) los puntos de venta para vender de una membresía. Staff.manage o admin global. Audita.';

revoke all on function public.set_membership_pos_points(uuid, boolean, uuid[]) from public, anon;
grant execute on function public.set_membership_pos_points(uuid, boolean, uuid[]) to authenticated;

-- Guarda en la única puerta de entrada de ventas: toda venta insertada (la
-- RPC create_pos_sale incluida) exige punto asignado al vendedor. Sin
-- sesión de usuario (service_role/superuser) no se aplica.
create or replace function public.guard_pos_sale_point()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null
     and not public.user_can_sell_at_point(new.hotel_id, new.point_id) then
    raise exception 'No tenés asignado este punto de venta' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger pos_sales_guard_point
  before insert on public.pos_sales
  for each row execute function public.guard_pos_sale_point();

-- get_session_context: suma restricción de puntos por hotel.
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
    'agenda_editor',
      coalesce((
        select jsonb_build_object(
          'organizer_id', e.organizer_id,
          'active', e.active
        )
        from public.agenda_editors e
        where e.user_id = auth.uid()
      ), 'null'::jsonb),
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
            'pos_restricted', coalesce(m.pos_points_restricted, false),
            'pos_point_ids', case
              when coalesce(m.pos_points_restricted, false) then coalesce((
                select jsonb_agg(mp.point_id)
                from public.membership_pos_points mp
                where mp.membership_id = m.id
              ), '[]'::jsonb)
              else 'null'::jsonb
            end,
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
