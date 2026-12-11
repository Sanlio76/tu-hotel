-- 0077 · Paquete 13 (Parte A): tipos de cuenta y aislamiento de editores
-- Tres tipos de usuario: admin global (profiles.is_platform_admin), personal
-- de hotel (memberships) y EDITOR DE AGENDA (agenda_editors). Un editor NO
-- tiene membresías de hotel y viceversa (validado en la base con triggers +
-- RPCs); solo el admin global crea/asigna/desactiva editores. El editor solo
-- lee/escribe filas de SU organizador (agenda_organizers/agenda_editors hoy;
-- los eventos llegan en la Parte B).

-- ---------------------------------------------------------------------------
-- Tablas de plataforma (los eventos serán de la ciudad, no del hotel)
-- ---------------------------------------------------------------------------

create table public.agenda_organizers (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(trim(name)) between 2 and 160),
  kind          text not null check (kind in ('municipal', 'private')),
  city          text not null check (char_length(trim(city)) between 2 and 80),
  contact_name  text,
  contact_email text,
  contact_phone text,
  status        text not null default 'pending'
                  check (status in ('active', 'pending', 'suspended')),
  created_at    timestamptz not null default now()
);

comment on table public.agenda_organizers is
  'Organizadores de eventos de la ciudad (municipales o privados). Nivel plataforma.';

create table public.agenda_editors (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  organizer_id uuid not null references public.agenda_organizers (id) on delete cascade,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

comment on table public.agenda_editors is
  'Editores de agenda: un usuario editor pertenece a un organizador y NO tiene membresías de hotel.';

create index agenda_editors_organizer_idx
  on public.agenda_editors (organizer_id, active);

-- ---------------------------------------------------------------------------
-- Helpers de sesión
-- ---------------------------------------------------------------------------

create or replace function public.is_agenda_editor()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.agenda_editors
    where user_id = auth.uid() and active
  );
$$;

comment on function public.is_agenda_editor() is
  'True si el usuario actual es editor de agenda activo.';

create or replace function public.agenda_organizer_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select organizer_id from public.agenda_editors
  where user_id = auth.uid() and active;
$$;

comment on function public.agenda_organizer_id() is
  'Organizador del editor actual (null si no es editor activo).';

revoke all on function public.is_agenda_editor() from public;
revoke all on function public.agenda_organizer_id() from public;
grant execute on function public.is_agenda_editor() to authenticated;
grant execute on function public.agenda_organizer_id() to authenticated;

-- ---------------------------------------------------------------------------
-- Exclusión mutua en la base: editor XOR membresía de hotel
-- (si algún día se necesita lo contrario, será una decisión explícita en
-- DECISIONS.md; D-151).
-- ---------------------------------------------------------------------------

create or replace function public.guard_agenda_editor_exclusion()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
begin
  v_user_id := coalesce(new.user_id, old.user_id);

  if tg_table_name = 'memberships' then
    if exists (select 1 from public.agenda_editors where user_id = v_user_id) then
      raise exception 'Un editor de agenda no puede tener membresías de hotel'
        using errcode = '23514';
    end if;
  elsif tg_table_name = 'agenda_editors' then
    if exists (select 1 from public.memberships where user_id = v_user_id) then
      raise exception 'Un usuario con membresías de hotel no puede ser editor de agenda'
        using errcode = '23514';
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

create trigger memberships_guard_editor_exclusion
  before insert or update of user_id on public.memberships
  for each row execute function public.guard_agenda_editor_exclusion();

create trigger agenda_editors_guard_editor_exclusion
  before insert or update of user_id on public.agenda_editors
  for each row execute function public.guard_agenda_editor_exclusion();

-- ---------------------------------------------------------------------------
-- RLS: el editor solo ve su organizador y su propio registro; el admin global
-- ve todo. Nadie más (personal de hotel sin membresía en el organizador no
-- aplica: los organizadores son de plataforma).
-- ---------------------------------------------------------------------------

alter table public.agenda_organizers enable row level security;
alter table public.agenda_editors enable row level security;

grant select on public.agenda_organizers, public.agenda_editors to authenticated;
revoke insert, update, delete on public.agenda_organizers, public.agenda_editors from authenticated;

create policy agenda_organizers_select on public.agenda_organizers
  for select to authenticated
  using (
    public.is_platform_admin()
    or id = public.agenda_organizer_id()
  );

create policy agenda_editors_select on public.agenda_editors
  for select to authenticated
  using (
    public.is_platform_admin()
    or user_id = auth.uid()
    or (
      public.is_agenda_editor()
      and organizer_id = public.agenda_organizer_id()
    )
  );

-- ---------------------------------------------------------------------------
-- Gestión de editores: SOLO admin global (crear/asignar/desactivar).
-- ---------------------------------------------------------------------------

create or replace function public.set_agenda_editor(
  p_user_id      uuid,
  p_organizer_id uuid,
  p_active       boolean default true
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Usuario no encontrado' using errcode = 'no_data_found';
  end if;

  if not exists (select 1 from public.agenda_organizers where id = p_organizer_id) then
    raise exception 'Organizador no encontrado' using errcode = 'no_data_found';
  end if;

  if exists (select 1 from public.memberships where user_id = p_user_id) then
    raise exception 'Un usuario con membresías de hotel no puede ser editor de agenda'
      using errcode = '23514';
  end if;

  insert into public.agenda_editors (user_id, organizer_id, active)
  values (p_user_id, p_organizer_id, coalesce(p_active, true))
  on conflict (user_id) do update
    set organizer_id = excluded.organizer_id,
        active = excluded.active;

  perform public.log_audit(
    null, 'update', 'agenda_editor', p_user_id::text,
    jsonb_build_object('organizer_id', p_organizer_id, 'active', coalesce(p_active, true))
  );
end;
$$;

comment on function public.set_agenda_editor(uuid, uuid, boolean) is
  'Asigna/actualiza/desactiva un editor de agenda. Solo admin global; un usuario con membresías no puede ser editor. Audita (hotel_id null).';

revoke all on function public.set_agenda_editor(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_agenda_editor(uuid, uuid, boolean) to authenticated;

create or replace function public.remove_agenda_editor(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  delete from public.agenda_editors where user_id = p_user_id;

  perform public.log_audit(
    null, 'delete', 'agenda_editor', p_user_id::text,
    jsonb_build_object()
  );
end;
$$;

comment on function public.remove_agenda_editor(uuid) is
  'Quita el registro de editor de agenda. Solo admin global. Audita.';

revoke all on function public.remove_agenda_editor(uuid) from public, anon;
grant execute on function public.remove_agenda_editor(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- get_session_context: suma 'agenda_editor' (null o {organizer_id, active}).
-- ---------------------------------------------------------------------------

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
