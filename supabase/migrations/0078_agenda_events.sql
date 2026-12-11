-- 0078 · Paquete 13 (Parte B): modelo de datos y flujo de eventos de agenda
-- Los eventos son de la CIUDAD (no del hotel): organizers/editors en 0077,
-- acá events/occurrences/images/highlights/stats + RPCs de gestión.
-- Municipal publica directo; privado va a revisión del admin global y
-- recién después de aprobado paga (Parte D). Editar lo publicado de un
-- privado vuelve a revisión salvo cambios menores (links/fotos/alt).

-- ---------------------------------------------------------------------------
-- Ciudad del hotel (normalizada), editable solo por el admin global
-- ---------------------------------------------------------------------------

alter table public.hotels
  add column city text
    check (city is null or city ~ '^[a-z0-9][a-z0-9-]*$');

comment on column public.hotels.city is
  'Ciudad normalizada (minúsculas, sin espacios ni acentos) para la agenda pública. Solo admin global.';

-- Backfill del demo de staging.
update public.hotels set city = 'chascomus' where slug = 'demo-giraldilla' and city is null;

create or replace function public.normalize_agenda_city(p_city text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v text := lower(trim(coalesce(p_city, '')));
begin
  v := translate(v, 'áéíóúüñ', 'aeiouun');
  v := regexp_replace(v, '[^a-z0-9]+', '-', 'g');
  v := regexp_replace(v, '^-+|-+$', '', 'g');
  if char_length(v) not between 2 and 60 then
    raise exception 'Ciudad inválida' using errcode = 'check_violation';
  end if;
  return v;
end;
$$;

revoke all on function public.normalize_agenda_city(text) from public;
grant execute on function public.normalize_agenda_city(text) to authenticated;

create or replace function public.set_hotel_city(p_hotel_id uuid, p_city text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if not exists (select 1 from public.hotels where id = p_hotel_id) then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  update public.hotels
  set city = case
    when trim(coalesce(p_city, '')) = '' then null
    else public.normalize_agenda_city(p_city)
  end
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'hotel_city', p_hotel_id::text,
    jsonb_build_object('city', p_city)
  );
end;
$$;

comment on function public.set_hotel_city(uuid, text) is
  'Fija la ciudad normalizada del hotel (vacío = sin ciudad). Solo admin global. Audita.';

revoke all on function public.set_hotel_city(uuid, text) from public, anon;
grant execute on function public.set_hotel_city(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Eventos
-- ---------------------------------------------------------------------------

create table public.agenda_events (
  id               uuid primary key default gen_random_uuid(),
  organizer_id     uuid not null references public.agenda_organizers (id) on delete restrict,
  city             text not null check (city ~ '^[a-z0-9][a-z0-9-]*$'),
  title            text not null check (char_length(trim(title)) between 2 and 200),
  summary          text not null check (char_length(trim(summary)) between 2 and 500),
  description      text not null check (char_length(trim(description)) between 2 and 20000),
  category         text not null default 'otro'
                     check (category in ('musica', 'gastronomia', 'deporte', 'cultura', 'familia', 'feria', 'otro')),
  venue_name       text not null check (char_length(trim(venue_name)) between 2 and 160),
  address          text,
  latitude         double precision check (latitude is null or latitude between -90 and 90),
  longitude        double precision check (longitude is null or longitude between -180 and 180),
  is_free          boolean not null default false,
  price_text       text,
  ticket_url       text,
  social_links     jsonb not null default '{}'::jsonb,
  title_en         text,
  summary_en       text,
  description_en   text,
  status           text not null default 'draft'
                     check (status in ('draft', 'in_review', 'approved_unpaid', 'published', 'rejected', 'archived')),
  rejection_reason text,
  created_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  published_at     timestamptz
);

comment on table public.agenda_events is
  'Eventos de la ciudad publicados por organizadores (municipal directo; privado con revisión y pago).';

create index agenda_events_city_status_idx
  on public.agenda_events (city, status);
create index agenda_events_organizer_status_idx
  on public.agenda_events (organizer_id, status);

create trigger agenda_events_set_updated_at
  before update on public.agenda_events
  for each row execute function public.set_updated_at();

create table public.agenda_event_occurrences (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.agenda_events (id) on delete cascade,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null check (ends_at > starts_at),
  note       text,
  created_at timestamptz not null default now()
);

comment on table public.agenda_event_occurrences is
  'Fechas/funciones de un evento (mínimo una para publicar).';

create index agenda_occurrences_event_starts_idx
  on public.agenda_event_occurrences (event_id, starts_at);

create table public.agenda_event_images (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.agenda_events (id) on delete cascade,
  storage_path text not null,
  alt_text     text not null default '',
  sort_order   int not null default 0,
  created_at   timestamptz not null default now()
);

comment on table public.agenda_event_images is
  'Fotos del evento (máx. 6), bucket público agenda.';

create index agenda_images_event_idx
  on public.agenda_event_images (event_id, sort_order);

-- Destacados de un hotel en su agenda (gratis, lo marca el hotel).
create table public.agenda_hotel_highlights (
  hotel_id uuid not null references public.hotels (id) on delete cascade,
  event_id uuid not null references public.agenda_events (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (hotel_id, event_id)
);

comment on table public.agenda_hotel_highlights is
  'Destacados propios de cada hotel en la agenda de su ciudad.';

-- Estadísticas agregadas por día (sin datos personales ni cookies).
create table public.agenda_event_stats (
  event_id      uuid not null references public.agenda_events (id) on delete cascade,
  hotel_id      uuid references public.hotels (id) on delete cascade,
  day           date not null,
  views         int not null default 0 check (views >= 0),
  detail_opens  int not null default 0 check (detail_opens >= 0),
  calendar_adds int not null default 0 check (calendar_adds >= 0),
  shares        int not null default 0 check (shares >= 0),
  kiosk_views   int not null default 0 check (kiosk_views >= 0),
  primary key (event_id, hotel_id, day)
);

comment on table public.agenda_event_stats is
  'Contadores agregados de agenda por evento/hotel/día. Sin datos personales.';

-- ---------------------------------------------------------------------------
-- Helpers de visibilidad (security definer para las políticas)
-- ---------------------------------------------------------------------------

create or replace function public.agenda_city_has_published_hotel(p_city text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.hotels
    where city = p_city and published and status = 'active'
  );
$$;

create or replace function public.agenda_user_member_city(p_city text)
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
      and m.status = 'active'
      and h.status = 'active'
      and h.city = p_city
  );
$$;

revoke all on function public.agenda_city_has_published_hotel(text) from public;
revoke all on function public.agenda_user_member_city(text) from public;
grant execute on function public.agenda_city_has_published_hotel(text) to authenticated, anon;
grant execute on function public.agenda_user_member_city(text) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.agenda_events enable row level security;
alter table public.agenda_event_occurrences enable row level security;
alter table public.agenda_event_images enable row level security;
alter table public.agenda_hotel_highlights enable row level security;
alter table public.agenda_event_stats enable row level security;

grant select on public.agenda_events, public.agenda_event_occurrences,
  public.agenda_event_images to authenticated, anon;
grant select on public.agenda_hotel_highlights, public.agenda_event_stats to authenticated;
revoke insert, update, delete on public.agenda_events, public.agenda_event_occurrences,
  public.agenda_event_images, public.agenda_hotel_highlights, public.agenda_event_stats
  from authenticated, anon;

create policy agenda_events_select_authenticated on public.agenda_events
  for select to authenticated
  using (
    public.is_platform_admin()
    or organizer_id = public.agenda_organizer_id()
    or (status = 'published' and public.agenda_user_member_city(city))
  );

create policy agenda_events_select_public on public.agenda_events
  for select to anon
  using (
    status = 'published'
    and public.agenda_city_has_published_hotel(city)
  );

create policy agenda_occurrences_select_authenticated on public.agenda_event_occurrences
  for select to authenticated
  using (
    exists (
      select 1 from public.agenda_events e
      where e.id = event_id
        and (
          public.is_platform_admin()
          or e.organizer_id = public.agenda_organizer_id()
          or (e.status = 'published' and public.agenda_user_member_city(e.city))
        )
    )
  );

create policy agenda_occurrences_select_public on public.agenda_event_occurrences
  for select to anon
  using (
    exists (
      select 1 from public.agenda_events e
      where e.id = event_id
        and e.status = 'published'
        and public.agenda_city_has_published_hotel(e.city)
    )
  );

create policy agenda_images_select_authenticated on public.agenda_event_images
  for select to authenticated
  using (
    exists (
      select 1 from public.agenda_events e
      where e.id = event_id
        and (
          public.is_platform_admin()
          or e.organizer_id = public.agenda_organizer_id()
          or (e.status = 'published' and public.agenda_user_member_city(e.city))
        )
    )
  );

create policy agenda_images_select_public on public.agenda_event_images
  for select to anon
  using (
    exists (
      select 1 from public.agenda_events e
      where e.id = event_id
        and e.status = 'published'
        and public.agenda_city_has_published_hotel(e.city)
    )
  );

create policy agenda_highlights_select on public.agenda_hotel_highlights
  for select to authenticated
  using (
    public.is_platform_admin()
    or public.is_hotel_member(hotel_id)
  );

create policy agenda_stats_select on public.agenda_event_stats
  for select to authenticated
  using (
    public.is_platform_admin()
    or (
      hotel_id is not null
      and public.is_hotel_member(hotel_id)
      and public.has_permission(hotel_id, 'agenda', 'view')
    )
  );

-- ---------------------------------------------------------------------------
-- Permisos del módulo Agenda (panel del hotel; se usa en la Parte C)
-- ---------------------------------------------------------------------------

insert into public.permissions (module, action, description) values
  ('agenda', 'view', 'Ver la agenda de eventos en el panel'),
  ('agenda', 'highlight', 'Destacar eventos en la agenda del hotel')
on conflict (module, action) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p
  on p.module = 'agenda' and p.action in ('view', 'highlight')
where r.code in ('reception', 'hotel_admin')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Organizadores: gestión solo admin global
-- ---------------------------------------------------------------------------

create or replace function public.upsert_agenda_organizer(
  p_id            uuid,
  p_name          text,
  p_kind          text,
  p_city          text,
  p_contact_name  text default null,
  p_contact_email text default null,
  p_contact_phone text default null,
  p_status        text default 'pending'
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_city text := public.normalize_agenda_city(p_city);
begin
  if not public.is_platform_admin() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if coalesce(p_kind, '') not in ('municipal', 'private') then
    raise exception 'Tipo de organizador inválido' using errcode = 'check_violation';
  end if;

  if coalesce(p_status, 'pending') not in ('active', 'pending', 'suspended') then
    raise exception 'Estado inválido' using errcode = 'check_violation';
  end if;

  if p_id is null then
    insert into public.agenda_organizers (name, kind, city, contact_name, contact_email, contact_phone, status)
    values (trim(p_name), p_kind, v_city, nullif(trim(coalesce(p_contact_name, '')), ''),
            nullif(trim(coalesce(p_contact_email, '')), ''),
            nullif(trim(coalesce(p_contact_phone, '')), ''), p_status)
    returning id into v_id;
  else
    update public.agenda_organizers
    set name = trim(p_name), kind = p_kind, city = v_city,
        contact_name = nullif(trim(coalesce(p_contact_name, '')), ''),
        contact_email = nullif(trim(coalesce(p_contact_email, '')), ''),
        contact_phone = nullif(trim(coalesce(p_contact_phone, '')), ''),
        status = p_status
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Organizador no encontrado' using errcode = 'no_data_found';
    end if;
  end if;

  perform public.log_audit(
    null, 'update', 'agenda_organizer', v_id::text,
    jsonb_build_object('kind', p_kind, 'city', v_city, 'status', p_status)
  );

  return v_id;
end;
$$;

comment on function public.upsert_agenda_organizer(uuid, text, text, text, text, text, text, text) is
  'Alta/edición de organizador de agenda. Solo admin global. Audita.';

revoke all on function public.upsert_agenda_organizer(uuid, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.upsert_agenda_organizer(uuid, text, text, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Seguridad de escritura de eventos (editor propio u organizador / admin)
-- ---------------------------------------------------------------------------

create or replace function public.agenda_assert_event_writable(p_event_id uuid)
returns public.agenda_events
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
  v_org record;
begin
  select * into v_event from public.agenda_events where id = p_event_id for update;
  if v_event.id is null then
    raise exception 'Evento no encontrado' using errcode = 'no_data_found';
  end if;

  select kind, status into v_org
  from public.agenda_organizers where id = v_event.organizer_id;

  if public.is_platform_admin() then
    return v_event;
  end if;

  if v_event.organizer_id <> public.agenda_organizer_id() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_org.status <> 'active' then
    raise exception 'La organización no está activa' using errcode = 'insufficient_privilege';
  end if;

  return v_event;
end;
$$;

revoke all on function public.agenda_assert_event_writable(uuid) from public, anon;

create or replace function public.agenda_require_editable(p_status text)
returns void
language plpgsql
immutable
set search_path = public, pg_temp
as $$
begin
  if p_status in ('in_review', 'approved_unpaid', 'archived') then
    raise exception 'Este evento no se puede editar en su estado actual'
      using errcode = 'check_violation';
  end if;
end;
$$;

revoke all on function public.agenda_require_editable(text) from public, anon;

-- Alta (editor de su organizador). Nace en draft; la ciudad es la del organizador.
create or replace function public.create_agenda_event(
  p_title            text,
  p_summary          text,
  p_description      text,
  p_category         text,
  p_venue_name       text,
  p_address          text,
  p_latitude         double precision,
  p_longitude        double precision,
  p_is_free          boolean,
  p_price_text       text,
  p_ticket_url       text,
  p_social_links     jsonb,
  p_title_en         text,
  p_summary_en       text,
  p_description_en   text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_organizer_id uuid := public.agenda_organizer_id();
  v_city text;
  v_id uuid;
begin
  if v_organizer_id is null then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select city into v_city from public.agenda_organizers
  where id = v_organizer_id and status = 'active';
  if v_city is null then
    raise exception 'La organización no está activa' using errcode = 'insufficient_privilege';
  end if;

  insert into public.agenda_events (
    organizer_id, city, title, summary, description, category, venue_name, address,
    latitude, longitude, is_free, price_text, ticket_url, social_links,
    title_en, summary_en, description_en, status, created_by
  ) values (
    v_organizer_id, v_city, trim(p_title), trim(p_summary), trim(p_description),
    coalesce(nullif(trim(coalesce(p_category, '')), ''), 'otro'),
    trim(p_venue_name), nullif(trim(coalesce(p_address, '')), ''),
    p_latitude, p_longitude, coalesce(p_is_free, false),
    nullif(trim(coalesce(p_price_text, '')), ''),
    nullif(trim(coalesce(p_ticket_url, '')), ''),
    coalesce(p_social_links, '{}'::jsonb),
    nullif(trim(coalesce(p_title_en, '')), ''),
    nullif(trim(coalesce(p_summary_en, '')), ''),
    nullif(trim(coalesce(p_description_en, '')), ''),
    'draft', auth.uid()
  )
  returning id into v_id;

  perform public.log_audit(
    null, 'create', 'agenda_event', v_id::text,
    jsonb_build_object('city', v_city, 'category', p_category)
  );

  return v_id;
end;
$$;

comment on function public.create_agenda_event(text, text, text, text, text, text, double precision, double precision, boolean, text, text, jsonb, text, text, text) is
  'Crea un evento en borrador del organizador del editor actual. Audita.';

revoke all on function public.create_agenda_event(text, text, text, text, text, text, double precision, double precision, boolean, text, text, jsonb, text, text, text) from public, anon;
grant execute on function public.create_agenda_event(text, text, text, text, text, text, double precision, double precision, boolean, text, text, jsonb, text, text, text) to authenticated;

-- Edición de campos centrales. En un privado publicado, un cambio mayor
-- vuelve el evento a revisión; los menores van por set_agenda_event_links.
create or replace function public.update_agenda_event(
  p_event_id         uuid,
  p_title            text,
  p_summary          text,
  p_description      text,
  p_category         text,
  p_venue_name       text,
  p_address          text,
  p_latitude         double precision,
  p_longitude        double precision,
  p_is_free          boolean,
  p_price_text       text,
  p_title_en         text,
  p_summary_en       text,
  p_description_en   text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
  v_kind text;
  v_major boolean;
begin
  v_event := public.agenda_assert_event_writable(p_event_id);
  select kind into v_kind from public.agenda_organizers where id = v_event.organizer_id;

  if not public.is_platform_admin() then
    perform public.agenda_require_editable(v_event.status);
  end if;

  v_major :=
    trim(p_title) is distinct from v_event.title
    or trim(p_summary) is distinct from v_event.summary
    or trim(p_description) is distinct from v_event.description
    or coalesce(p_category, 'otro') is distinct from v_event.category
    or trim(p_venue_name) is distinct from v_event.venue_name
    or nullif(trim(coalesce(p_address, '')), '') is distinct from v_event.address
    or p_latitude is distinct from v_event.latitude
    or p_longitude is distinct from v_event.longitude
    or coalesce(p_is_free, false) is distinct from v_event.is_free
    or nullif(trim(coalesce(p_price_text, '')), '') is distinct from v_event.price_text
    or nullif(trim(coalesce(p_title_en, '')), '') is distinct from v_event.title_en
    or nullif(trim(coalesce(p_summary_en, '')), '') is distinct from v_event.summary_en
    or nullif(trim(coalesce(p_description_en, '')), '') is distinct from v_event.description_en;

  update public.agenda_events
  set title = trim(p_title),
      summary = trim(p_summary),
      description = trim(p_description),
      category = coalesce(nullif(trim(coalesce(p_category, '')), ''), 'otro'),
      venue_name = trim(p_venue_name),
      address = nullif(trim(coalesce(p_address, '')), ''),
      latitude = p_latitude,
      longitude = p_longitude,
      is_free = coalesce(p_is_free, false),
      price_text = nullif(trim(coalesce(p_price_text, '')), ''),
      title_en = nullif(trim(coalesce(p_title_en, '')), ''),
      summary_en = nullif(trim(coalesce(p_summary_en, '')), ''),
      description_en = nullif(trim(coalesce(p_description_en, '')), ''),
      status = case
        when v_event.status = 'published' and v_kind = 'private' and v_major
          then 'in_review'
        else status
      end,
      rejection_reason = case
        when v_event.status = 'rejected' then null
        else rejection_reason
      end,
      published_at = case
        when v_event.status = 'published' and v_kind = 'private' and v_major then null
        else published_at
      end
  where id = p_event_id;

  perform public.log_audit(
    null, 'update', 'agenda_event', p_event_id::text,
    jsonb_build_object('major_change', v_major, 'sent_to_review', v_major and v_kind = 'private' and v_event.status = 'published')
  );
end;
$$;

comment on function public.update_agenda_event(uuid, text, text, text, text, text, text, double precision, double precision, boolean, text, text, text, text) is
  'Edita campos centrales del evento. Cambio mayor en privado publicado vuelve a revisión. Audita.';

revoke all on function public.update_agenda_event(uuid, text, text, text, text, text, text, double precision, double precision, boolean, text, text, text, text) from public, anon;
grant execute on function public.update_agenda_event(uuid, text, text, text, text, text, text, double precision, double precision, boolean, text, text, text, text) to authenticated;

-- Cambios menores: link de entradas y redes (no requieren re-revisión).
create or replace function public.set_agenda_event_links(
  p_event_id     uuid,
  p_ticket_url   text,
  p_social_links jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
begin
  v_event := public.agenda_assert_event_writable(p_event_id);
  if not public.is_platform_admin() then
    perform public.agenda_require_editable(v_event.status);
  end if;

  update public.agenda_events
  set ticket_url = nullif(trim(coalesce(p_ticket_url, '')), ''),
      social_links = coalesce(p_social_links, '{}'::jsonb)
  where id = p_event_id;

  perform public.log_audit(
    null, 'update', 'agenda_event_links', p_event_id::text,
    jsonb_build_object()
  );
end;
$$;

comment on function public.set_agenda_event_links(uuid, text, jsonb) is
  'Actualiza link de entradas y redes (cambio menor: no vuelve a revisión). Audita.';

revoke all on function public.set_agenda_event_links(uuid, text, jsonb) from public, anon;
grant execute on function public.set_agenda_event_links(uuid, text, jsonb) to authenticated;

-- Ocurrencias
create or replace function public.add_agenda_occurrence(
  p_event_id  uuid,
  p_starts_at timestamptz,
  p_ends_at   timestamptz,
  p_note      text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
  v_kind text;
  v_id uuid;
begin
  v_event := public.agenda_assert_event_writable(p_event_id);
  select kind into v_kind from public.agenda_organizers where id = v_event.organizer_id;
  if not public.is_platform_admin() then
    perform public.agenda_require_editable(v_event.status);
  end if;

  if p_ends_at <= p_starts_at then
    raise exception 'La fecha de fin debe ser posterior a la de inicio' using errcode = 'check_violation';
  end if;

  insert into public.agenda_event_occurrences (event_id, starts_at, ends_at, note)
  values (p_event_id, p_starts_at, p_ends_at, nullif(trim(coalesce(p_note, '')), ''))
  returning id into v_id;

  if v_event.status = 'published' and v_kind = 'private' then
    update public.agenda_events
    set status = 'in_review', published_at = null
    where id = p_event_id;
  end if;

  perform public.log_audit(
    null, 'create', 'agenda_event_occurrence', v_id::text,
    jsonb_build_object('event_id', p_event_id)
  );

  return v_id;
end;
$$;

comment on function public.add_agenda_occurrence(uuid, timestamptz, timestamptz, text) is
  'Agrega una fecha/función al evento. En privado publicado vuelve a revisión. Audita.';

revoke all on function public.add_agenda_occurrence(uuid, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.add_agenda_occurrence(uuid, timestamptz, timestamptz, text) to authenticated;

create or replace function public.delete_agenda_occurrence(p_occurrence_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
  v_kind text;
begin
  select e.* into v_event
  from public.agenda_events e
  join public.agenda_event_occurrences o on o.event_id = e.id
  where o.id = p_occurrence_id
  for update of e;

  if v_event.id is null then
    raise exception 'Fecha no encontrada' using errcode = 'no_data_found';
  end if;

  v_event := public.agenda_assert_event_writable(v_event.id);
  select kind into v_kind from public.agenda_organizers where id = v_event.organizer_id;
  if not public.is_platform_admin() then
    perform public.agenda_require_editable(v_event.status);
  end if;

  delete from public.agenda_event_occurrences where id = p_occurrence_id;

  if v_event.status = 'published' and v_kind = 'private' then
    update public.agenda_events
    set status = 'in_review', published_at = null
    where id = v_event.id;
  end if;

  perform public.log_audit(
    null, 'delete', 'agenda_event_occurrence', p_occurrence_id::text,
    jsonb_build_object('event_id', v_event.id)
  );
end;
$$;

comment on function public.delete_agenda_occurrence(uuid) is
  'Borra una fecha/función del evento. En privado publicado vuelve a revisión. Audita.';

revoke all on function public.delete_agenda_occurrence(uuid) from public, anon;
grant execute on function public.delete_agenda_occurrence(uuid) to authenticated;

-- Fotos (máx. 6; cambio menor)
create or replace function public.add_agenda_event_image(
  p_event_id     uuid,
  p_storage_path text,
  p_alt_text     text default '',
  p_sort_order   int default 0
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
  v_id uuid;
begin
  v_event := public.agenda_assert_event_writable(p_event_id);
  if not public.is_platform_admin() then
    perform public.agenda_require_editable(v_event.status);
  end if;

  if char_length(trim(coalesce(p_storage_path, ''))) < 1 then
    raise exception 'Falta la foto' using errcode = 'check_violation';
  end if;

  if (select count(*) from public.agenda_event_images where event_id = p_event_id) >= 6 then
    raise exception 'Un evento puede tener como máximo 6 fotos' using errcode = 'check_violation';
  end if;

  insert into public.agenda_event_images (event_id, storage_path, alt_text, sort_order)
  values (p_event_id, trim(p_storage_path), coalesce(trim(p_alt_text), ''), coalesce(p_sort_order, 0))
  returning id into v_id;

  perform public.log_audit(
    null, 'create', 'agenda_event_image', v_id::text,
    jsonb_build_object('event_id', p_event_id)
  );

  return v_id;
end;
$$;

comment on function public.add_agenda_event_image(uuid, text, text, int) is
  'Agrega una foto al evento (máx. 6). Cambio menor. Audita.';

revoke all on function public.add_agenda_event_image(uuid, text, text, int) from public, anon;
grant execute on function public.add_agenda_event_image(uuid, text, text, int) to authenticated;

create or replace function public.delete_agenda_event_image(p_image_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event_id uuid;
begin
  select event_id into v_event_id
  from public.agenda_event_images where id = p_image_id;

  if v_event_id is null then
    raise exception 'Foto no encontrada' using errcode = 'no_data_found';
  end if;

  perform public.agenda_assert_event_writable(v_event_id);

  delete from public.agenda_event_images where id = p_image_id;

  perform public.log_audit(
    null, 'delete', 'agenda_event_image', p_image_id::text,
    jsonb_build_object('event_id', v_event_id)
  );
end;
$$;

comment on function public.delete_agenda_event_image(uuid) is
  'Borra una foto del evento. Audita.';

revoke all on function public.delete_agenda_event_image(uuid) from public, anon;
grant execute on function public.delete_agenda_event_image(uuid) to authenticated;

-- Flujo: enviar a revisión (privado) / publicar directo (municipal)
create or replace function public.submit_agenda_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
  v_kind text;
begin
  v_event := public.agenda_assert_event_writable(p_event_id);
  select kind into v_kind from public.agenda_organizers where id = v_event.organizer_id;

  if v_event.status not in ('draft', 'rejected') then
    raise exception 'Solo se puede enviar un borrador o un evento rechazado' using errcode = 'check_violation';
  end if;

  if not exists (select 1 from public.agenda_event_occurrences where event_id = p_event_id) then
    raise exception 'El evento necesita al menos una fecha' using errcode = 'check_violation';
  end if;

  if v_kind = 'municipal' then
    update public.agenda_events
    set status = 'published', published_at = now(), rejection_reason = null
    where id = p_event_id;
    perform public.log_audit(null, 'publish', 'agenda_event', p_event_id::text, jsonb_build_object('kind', v_kind));
  else
    update public.agenda_events
    set status = 'in_review', rejection_reason = null
    where id = p_event_id;
    perform public.log_audit(null, 'submit', 'agenda_event', p_event_id::text, jsonb_build_object('kind', v_kind));
  end if;
end;
$$;

comment on function public.submit_agenda_event(uuid) is
  'Municipal: publica directo. Privado: pasa a revisión del admin global. Exige al menos una fecha. Audita.';

revoke all on function public.submit_agenda_event(uuid) from public, anon;
grant execute on function public.submit_agenda_event(uuid) to authenticated;

-- Duplicar (copia en borrador con fechas y fotos)
create or replace function public.duplicate_agenda_event(p_event_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
  v_new_id uuid;
begin
  v_event := public.agenda_assert_event_writable(p_event_id);

  insert into public.agenda_events (
    organizer_id, city, title, summary, description, category, venue_name, address,
    latitude, longitude, is_free, price_text, ticket_url, social_links,
    title_en, summary_en, description_en, status, created_by
  ) values (
    v_event.organizer_id, v_event.city, v_event.title || ' (copia)', v_event.summary,
    v_event.description, v_event.category, v_event.venue_name, v_event.address,
    v_event.latitude, v_event.longitude, v_event.is_free, v_event.price_text,
    v_event.ticket_url, v_event.social_links,
    v_event.title_en, v_event.summary_en, v_event.description_en,
    'draft', auth.uid()
  )
  returning id into v_new_id;

  insert into public.agenda_event_occurrences (event_id, starts_at, ends_at, note)
  select v_new_id, starts_at, ends_at, note
  from public.agenda_event_occurrences where event_id = p_event_id;

  insert into public.agenda_event_images (event_id, storage_path, alt_text, sort_order)
  select v_new_id, storage_path, alt_text, sort_order
  from public.agenda_event_images where event_id = p_event_id;

  perform public.log_audit(
    null, 'create', 'agenda_event', v_new_id::text,
    jsonb_build_object('duplicated_from', p_event_id)
  );

  return v_new_id;
end;
$$;

comment on function public.duplicate_agenda_event(uuid) is
  'Duplica un evento propio (copia en borrador con fechas y fotos). Audita.';

revoke all on function public.duplicate_agenda_event(uuid) from public, anon;
grant execute on function public.duplicate_agenda_event(uuid) to authenticated;

-- Archivar (editor propio o admin global)
create or replace function public.archive_agenda_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
begin
  v_event := public.agenda_assert_event_writable(p_event_id);

  update public.agenda_events set status = 'archived' where id = p_event_id;

  perform public.log_audit(null, 'archive', 'agenda_event', p_event_id::text, jsonb_build_object());
end;
$$;

comment on function public.archive_agenda_event(uuid) is
  'Archiva un evento (deja de mostrarse). Audita.';

revoke all on function public.archive_agenda_event(uuid) from public, anon;
grant execute on function public.archive_agenda_event(uuid) to authenticated;

-- Revisión del admin global
create or replace function public.approve_agenda_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
begin
  if not public.is_platform_admin() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_event from public.agenda_events where id = p_event_id for update;
  if v_event.id is null then
    raise exception 'Evento no encontrado' using errcode = 'no_data_found';
  end if;
  if v_event.status <> 'in_review' then
    raise exception 'Solo se puede aprobar un evento en revisión' using errcode = 'check_violation';
  end if;

  update public.agenda_events
  set status = 'approved_unpaid', rejection_reason = null
  where id = p_event_id;

  perform public.log_audit(null, 'approve', 'agenda_event', p_event_id::text, jsonb_build_object());
end;
$$;

comment on function public.approve_agenda_event(uuid) is
  'Admin global: aprueba un evento en revisión (queda approved_unpaid hasta el pago). Audita.';

revoke all on function public.approve_agenda_event(uuid) from public, anon;
grant execute on function public.approve_agenda_event(uuid) to authenticated;

create or replace function public.reject_agenda_event(p_event_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
begin
  if not public.is_platform_admin() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if char_length(trim(coalesce(p_reason, ''))) < 2 then
    raise exception 'Indicá el motivo del rechazo' using errcode = 'check_violation';
  end if;

  select * into v_event from public.agenda_events where id = p_event_id for update;
  if v_event.id is null then
    raise exception 'Evento no encontrado' using errcode = 'no_data_found';
  end if;
  if v_event.status <> 'in_review' then
    raise exception 'Solo se puede rechazar un evento en revisión' using errcode = 'check_violation';
  end if;

  update public.agenda_events
  set status = 'rejected', rejection_reason = trim(p_reason)
  where id = p_event_id;

  perform public.log_audit(
    null, 'reject', 'agenda_event', p_event_id::text,
    jsonb_build_object('reason', trim(p_reason))
  );
end;
$$;

comment on function public.reject_agenda_event(uuid, text) is
  'Admin global: rechaza un evento en revisión con motivo visible para el editor. Audita.';

revoke all on function public.reject_agenda_event(uuid, text) from public, anon;
grant execute on function public.reject_agenda_event(uuid, text) to authenticated;

-- Publicar (admin global o, vía pago Parte D, el webhook con clave de servicio).
create or replace function public.publish_agenda_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
begin
  if not public.is_platform_admin() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_event from public.agenda_events where id = p_event_id for update;
  if v_event.id is null then
    raise exception 'Evento no encontrado' using errcode = 'no_data_found';
  end if;
  if v_event.status not in ('approved_unpaid', 'draft') then
    raise exception 'El evento no está en condiciones de publicarse' using errcode = 'check_violation';
  end if;

  update public.agenda_events
  set status = 'published', published_at = coalesce(published_at, now()), rejection_reason = null
  where id = p_event_id;

  perform public.log_audit(null, 'publish', 'agenda_event', p_event_id::text, jsonb_build_object());
end;
$$;

comment on function public.publish_agenda_event(uuid) is
  'Admin global: publica un evento aprobado. Audita.';

revoke all on function public.publish_agenda_event(uuid) from public, anon;
grant execute on function public.publish_agenda_event(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Módulo "agenda" apagado por defecto (como comercio): sin configurar no
-- habilita; solo si el admin global lo activa para el hotel.
-- ---------------------------------------------------------------------------

-- (La lógica vive en isModuleEnabled del lado app; acá solo queda registrado
-- el permiso. El panel responde 404 con el módulo apagado vía requirePermission.)
