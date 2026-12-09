-- 0043 · Dominios por hotel (Fase C1)
-- Cada hotel puede publicar su sitio en un dominio propio:
--   · kind = 'subdomain' → subdominio que brinda La Giraldilla (ej. hotelx.lagiraldilla.site);
--   · kind = 'custom'    → dominio propio del hotel (ej. www.hotelx.com.ar), pendiente de verificación.
-- El ruteo por Host se resuelve en el borde con resolve_hotel_slug_by_domain().

create table public.hotel_domains (
  id          uuid primary key default gen_random_uuid(),
  hotel_id    uuid not null references public.hotels(id) on delete cascade,
  domain      text not null unique,
  kind        text not null check (kind in ('subdomain', 'custom')),
  is_primary  boolean not null default false,
  verified    boolean not null default false,
  verification jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.hotel_domains is
  'Dominios donde se publica el sitio de un hotel (subdominio propio o dominio del hotel).';

alter table public.hotel_domains enable row level security;

-- anon lee dominios verificados (para resolver Host → hotel en el borde).
create policy hotel_domains_anon_select on public.hotel_domains
  for select to anon
  using (verified = true);

-- El hotel ve sus propios dominios; el admin global, todos.
create policy hotel_domains_member_select on public.hotel_domains
  for select to authenticated
  using (public.is_platform_admin() or public.is_hotel_member(hotel_id));

-- Escritura: admin global o administrador del hotel (staff.manage).
-- Los admins de hotel solo pueden crear subdominios (kind='subdomain'); los
-- dominios propios (custom) y su verificación quedan para el admin global.
create policy hotel_domains_write on public.hotel_domains
  for all to authenticated
  using (public.is_platform_admin() or public.has_permission(hotel_id, 'staff', 'manage'))
  with check (
    public.is_platform_admin()
    or (public.has_permission(hotel_id, 'staff', 'manage') and kind = 'subdomain')
  );

-- Normaliza un dominio (minúsculas, sin puerto, sin www. ni barra).
create or replace function public.normalize_domain(p_domain text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select lower(btrim(regexp_replace(
    nullif(btrim(coalesce(p_domain, '')), ''),
    '^(https?://)?(www\.)?([^/]+).*$', '\3'
  )));
$$;

-- Resolución: dominio → slug del hotel (para el borde). Solo dominios verificados
-- de hoteles activos y publicados.
create or replace function public.resolve_hotel_slug_by_domain(p_domain text)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select h.slug
  from public.hotel_domains d
  join public.hotels h on h.id = d.hotel_id
  where d.domain = public.normalize_domain(p_domain)
    and d.verified = true
    and h.status = 'active'
    and h.published = true
  limit 1;
$$;

comment on function public.resolve_hotel_slug_by_domain(text) is
  'Devuelve el slug del hotel cuyo dominio (verificado) coincide con el Host. NULL si no hay.';

revoke all on function public.normalize_domain(text) from public, anon;
revoke all on function public.resolve_hotel_slug_by_domain(text) from public, anon;

grant execute on function public.normalize_domain(text) to authenticated;
grant execute on function public.resolve_hotel_slug_by_domain(text) to anon, authenticated;
