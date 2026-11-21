-- 0002 · Funciones de autorización y auditoría
-- Todas las funciones de autorización son SECURITY DEFINER para poder leer
-- memberships / roles sin recursión de RLS, y fijan search_path.

-- ---------------------------------------------------------------------------
-- Aislamiento y permisos
-- ---------------------------------------------------------------------------

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select p.is_platform_admin from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

comment on function public.is_platform_admin() is
  'True solo para administradores globales activos. No concede acceso a datos de huéspedes.';

create or replace function public.is_hotel_member(target_hotel_id uuid)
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
    where m.user_id = auth.uid()
      and m.hotel_id = target_hotel_id
      and m.status = 'active'
      and h.status = 'active'
  );
$$;

comment on function public.is_hotel_member(uuid) is
  'Barrera de aislamiento: el usuario pertenece y el hotel está activo.';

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
    join public.role_permissions rp on rp.role_id = m.role_id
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
  'Permiso por módulo y acción. La acción manage implica todas las del módulo.';

-- ---------------------------------------------------------------------------
-- Auditoría
-- ---------------------------------------------------------------------------

create or replace function public.log_audit(
  p_hotel_id uuid,
  p_action text,
  p_entity text,
  p_entity_id text,
  p_detail jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.audit_log (hotel_id, actor_user_id, action, entity, entity_id, detail)
  values (p_hotel_id, auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_detail, '{}'::jsonb));
$$;

revoke all on function public.log_audit(uuid, text, text, text, jsonb) from public;

create or replace function public.audit_membership_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.audit_log (hotel_id, actor_user_id, action, entity, entity_id, detail)
  values (
    coalesce(new.hotel_id, old.hotel_id),
    auth.uid(),
    lower(tg_op),
    'membership',
    coalesce(new.id, old.id)::text,
    jsonb_build_object(
      'user_id', coalesce(new.user_id, old.user_id),
      'role_id', coalesce(new.role_id, old.role_id),
      'status',  coalesce(new.status, old.status)
    )
  );
  return coalesce(new, old);
end;
$$;

create trigger memberships_audit
  after insert or update or delete on public.memberships
  for each row execute function public.audit_membership_change();

create or replace function public.audit_role_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.audit_log (hotel_id, actor_user_id, action, entity, entity_id, detail)
  values (
    coalesce(new.hotel_id, old.hotel_id),
    auth.uid(),
    lower(tg_op),
    'role',
    coalesce(new.id, old.id)::text,
    jsonb_build_object('code', coalesce(new.code, old.code))
  );
  return coalesce(new, old);
end;
$$;

create trigger roles_audit
  after insert or update or delete on public.roles
  for each row execute function public.audit_role_change();

-- ---------------------------------------------------------------------------
-- Inmutabilidad de la auditoría
-- ---------------------------------------------------------------------------

create or replace function public.block_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_log es inmutable: no se permite % ', tg_op
    using errcode = 'restrict_violation';
end;
$$;

create trigger audit_log_no_update
  before update on public.audit_log
  for each row execute function public.block_audit_mutation();

create trigger audit_log_no_delete
  before delete on public.audit_log
  for each row execute function public.block_audit_mutation();

revoke update, delete, truncate on public.audit_log from public;
