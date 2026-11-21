-- 0003 · Row Level Security
-- Doble barrera: RLS en la base + verificación en servidor (capa de aplicación).
-- Los roles de Postgres son los de Supabase: `authenticated` para usuarios con sesión.

-- ---------------------------------------------------------------------------
-- Privilegios base
-- ---------------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles,
  public.hotels,
  public.roles,
  public.permissions,
  public.role_permissions,
  public.memberships
to authenticated;

-- La auditoría solo se lee. Se escribe únicamente desde funciones SECURITY DEFINER.
revoke insert, update, delete on public.audit_log from authenticated;
grant select on public.audit_log to authenticated;

grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.is_hotel_member(uuid) to authenticated;
grant execute on function public.has_permission(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;

create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_platform_admin());

-- Sin política de UPDATE: la edición de perfil se habilita en una etapa posterior
-- con campos explícitos, para no permitir auto-escalada de privilegios.

-- ---------------------------------------------------------------------------
-- hotels
-- ---------------------------------------------------------------------------
alter table public.hotels enable row level security;

create policy hotels_select on public.hotels
  for select to authenticated
  using (public.is_platform_admin() or public.is_hotel_member(id));

create policy hotels_admin_all on public.hotels
  for all to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- roles
-- ---------------------------------------------------------------------------
alter table public.roles enable row level security;

create policy roles_select on public.roles
  for select to authenticated
  using (hotel_id is null or public.is_platform_admin() or public.is_hotel_member(hotel_id));

create policy roles_write on public.roles
  for all to authenticated
  using (public.is_platform_admin() or public.has_permission(hotel_id, 'staff', 'manage'))
  with check (public.is_platform_admin() or public.has_permission(hotel_id, 'staff', 'manage'));

-- ---------------------------------------------------------------------------
-- permissions (catálogo de solo lectura para hoteles)
-- ---------------------------------------------------------------------------
alter table public.permissions enable row level security;

create policy permissions_select on public.permissions
  for select to authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- role_permissions
-- ---------------------------------------------------------------------------
alter table public.role_permissions enable row level security;

create policy role_permissions_select on public.role_permissions
  for select to authenticated
  using (
    exists (
      select 1 from public.roles r
      where r.id = role_permissions.role_id
        and (r.hotel_id is null or public.is_platform_admin() or public.is_hotel_member(r.hotel_id))
    )
  );

create policy role_permissions_write on public.role_permissions
  for all to authenticated
  using (
    exists (
      select 1 from public.roles r
      where r.id = role_permissions.role_id
        and (public.is_platform_admin() or public.has_permission(r.hotel_id, 'staff', 'manage'))
    )
  )
  with check (
    exists (
      select 1 from public.roles r
      where r.id = role_permissions.role_id
        and (public.is_platform_admin() or public.has_permission(r.hotel_id, 'staff', 'manage'))
    )
  );

-- ---------------------------------------------------------------------------
-- memberships
-- ---------------------------------------------------------------------------
alter table public.memberships enable row level security;

create policy memberships_select on public.memberships
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_platform_admin()
    or public.is_hotel_member(hotel_id)
  );

create policy memberships_write on public.memberships
  for all to authenticated
  using (public.is_platform_admin() or public.has_permission(hotel_id, 'staff', 'manage'))
  with check (public.is_platform_admin() or public.has_permission(hotel_id, 'staff', 'manage'));

-- ---------------------------------------------------------------------------
-- audit_log
-- ---------------------------------------------------------------------------
alter table public.audit_log enable row level security;

create policy audit_log_select on public.audit_log
  for select to authenticated
  using (
    public.is_platform_admin()
    or (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'audit', 'read'))
  );
