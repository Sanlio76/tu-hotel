-- 0001 · Esquema base de la Fundación
-- Etapa 1. Multi-hotel, perfiles, roles y permisos como datos, auditoría.
-- Convenciones: snake_case, timestamptz, baja lógica por `status`, UUID como clave.

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- ---------------------------------------------------------------------------
-- Perfiles (1:1 con auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  full_name         text not null check (char_length(full_name) between 2 and 120),
  is_platform_admin boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

comment on table public.profiles is
  'Datos de aplicación del usuario. La identidad y la contraseña viven en auth.users.';

-- ---------------------------------------------------------------------------
-- Hoteles (tenant raíz)
-- ---------------------------------------------------------------------------
create table public.hotels (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique
                    check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name            text not null check (char_length(name) between 2 and 120),
  status          text not null default 'active'
                    check (status in ('active', 'suspended')),
  timezone        text not null default 'America/Argentina/Buenos_Aires',
  currency        char(3) not null default 'ARS',
  enabled_modules text[] not null default '{}',
  settings        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.hotels is
  'Cada fila es un establecimiento. Toda tabla de negocio referencia esta tabla.';

-- ---------------------------------------------------------------------------
-- Roles y permisos como datos (no escritos en el código)
-- ---------------------------------------------------------------------------
create table public.roles (
  id         uuid primary key default gen_random_uuid(),
  hotel_id   uuid references public.hotels (id) on delete cascade,
  code       text not null check (code ~ '^[a-z][a-z0-9_]{1,40}$'),
  name       text not null,
  is_system  boolean not null default false,
  created_at timestamptz not null default now(),
  constraint roles_hotel_code_unique unique nulls not distinct (hotel_id, code)
);

comment on table public.roles is
  'hotel_id NULL = plantilla de plataforma. Cada hotel puede crear sus propios roles.';

create table public.permissions (
  id          uuid primary key default gen_random_uuid(),
  module      text not null check (module ~ '^[a-z][a-z0-9_]{1,40}$'),
  action      text not null check (action ~ '^[a-z][a-z0-9_]{1,40}$'),
  description text,
  constraint permissions_module_action_unique unique (module, action)
);

create table public.role_permissions (
  role_id       uuid not null references public.roles (id) on delete cascade,
  permission_id uuid not null references public.permissions (id) on delete cascade,
  primary key (role_id, permission_id)
);

-- ---------------------------------------------------------------------------
-- Membresías: qué usuario pertenece a qué hotel y con qué rol
-- ---------------------------------------------------------------------------
create table public.memberships (
  id         uuid primary key default gen_random_uuid(),
  hotel_id   uuid not null references public.hotels (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role_id    uuid not null references public.roles (id),
  status     text not null default 'active'
               check (status in ('active', 'disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint memberships_hotel_user_unique unique (hotel_id, user_id)
);

create index memberships_user_idx on public.memberships (user_id) where status = 'active';
create index memberships_hotel_idx on public.memberships (hotel_id) where status = 'active';

comment on table public.memberships is
  'Un rol por membresía en la Etapa 1. Multi-rol se evalúa si el hotel lo necesita.';

-- ---------------------------------------------------------------------------
-- Auditoría de acciones sensibles (inmutable)
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id            bigint generated always as identity primary key,
  hotel_id      uuid references public.hotels (id) on delete restrict,
  actor_user_id uuid references auth.users (id) on delete set null,
  action        text not null,
  entity        text not null,
  entity_id     text,
  detail        jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create index audit_log_hotel_created_idx on public.audit_log (hotel_id, created_at desc);
create index audit_log_actor_idx on public.audit_log (actor_user_id, created_at desc);

comment on table public.audit_log is
  'Registro inmutable. No se permite UPDATE ni DELETE, ni siquiera al propietario de la tabla.';

-- ---------------------------------------------------------------------------
-- updated_at automático
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger hotels_set_updated_at
  before update on public.hotels
  for each row execute function public.set_updated_at();

create trigger memberships_set_updated_at
  before update on public.memberships
  for each row execute function public.set_updated_at();
