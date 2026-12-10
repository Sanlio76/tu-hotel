-- 0053 · Check-in web: huéspedes declarados, token y llegadas
-- 1) Cada reserva recibe un token no adivinable para el formulario público de
--    check-in (los códigos RG-000123 son secuenciales y no sirven como secreto).
-- 2) `booking_guests` guarda las personas que van a llegar (nombre y documento)
--    y si ya se presentaron. El documento es opcional salvo que el hotel lo pida.
-- 3) Funciones públicas (por token) y de recepción (permiso reception.operate).

alter table public.bookings
  add column if not exists checkin_token uuid not null default gen_random_uuid(),
  add column if not exists checkin_completed_at timestamptz;

create unique index if not exists bookings_checkin_token_key
  on public.bookings (checkin_token);

comment on column public.bookings.checkin_token is
  'Token público (no adivinable) para que el huésped complete los datos de check-in.';
comment on column public.bookings.checkin_completed_at is
  'Momento en que el huésped envió por primera vez los datos de los acompañantes.';

create table if not exists public.booking_guests (
  id              uuid primary key default gen_random_uuid(),
  hotel_id        uuid not null references public.hotels (id) on delete cascade,
  booking_id      uuid not null references public.bookings (id) on delete cascade,
  position        smallint not null check (position between 1 and 20),
  full_name       text not null check (char_length(full_name) between 2 and 120),
  document_type   text check (document_type in ('dni', 'passport', 'other')),
  document_number text check (document_number is null or char_length(document_number) between 3 and 40),
  arrived_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint booking_guests_position_unique unique (booking_id, position)
);

comment on table public.booking_guests is
  'Personas declaradas para una reserva. `arrived_at` registra la llegada individual en recepción.';

create index if not exists booking_guests_booking_idx on public.booking_guests (booking_id);
create index if not exists booking_guests_hotel_idx on public.booking_guests (hotel_id);

drop trigger if exists booking_guests_set_updated_at on public.booking_guests;
create trigger booking_guests_set_updated_at
  before update on public.booking_guests
  for each row execute function public.set_updated_at();

alter table public.booking_guests enable row level security;

-- Lectura para el personal del hotel. La escritura pasa solo por funciones.
grant select on public.booking_guests to authenticated;

drop policy if exists booking_guests_select on public.booking_guests;
create policy booking_guests_select on public.booking_guests
  for select to authenticated
  using (
    public.is_hotel_member(hotel_id)
    and (
      public.has_permission(hotel_id, 'reception', 'view')
      or public.has_permission(hotel_id, 'guests', 'view')
    )
  );

-- Datos para la página pública de check-in (token). No expone nada sin token.
create or replace function public.web_checkin_info(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_guests  jsonb;
begin
  select b.id, b.hotel_id, b.code, b.check_in, b.check_out, b.adults, b.children,
         b.status, b.total_cents, b.checkin_completed_at,
         h.name as hotel_name, h.slug as hotel_slug, h.settings
  into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.checkin_token = p_token
    and h.status = 'active'
    and h.published = true;

  if v_booking.id is null then
    return jsonb_build_object('ok', false);
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'position', g.position,
        'full_name', g.full_name,
        'document_type', g.document_type,
        'document_number', g.document_number,
        'arrived', g.arrived_at is not null
      ) order by g.position
    ),
    '[]'::jsonb
  )
  into v_guests
  from public.booking_guests g
  where g.booking_id = v_booking.id;

  return jsonb_build_object(
    'ok', true,
    'hotel', jsonb_build_object(
      'id', v_booking.hotel_id,
      'name', v_booking.hotel_name,
      'slug', v_booking.hotel_slug
    ),
    'booking', jsonb_build_object(
      'code', v_booking.code,
      'check_in', v_booking.check_in,
      'check_out', v_booking.check_out,
      'adults', v_booking.adults,
      'children', v_booking.children,
      'status', v_booking.status,
      'total_cents', v_booking.total_cents,
      'completed', v_booking.checkin_completed_at is not null
    ),
    'document', jsonb_build_object(
      'required', coalesce((v_booking.settings->>'checkin_document_required')::boolean, false),
      'label', coalesce(nullif(v_booking.settings->>'checkin_document_label', ''), 'DNI')
    ),
    'guests', v_guests
  );
end;
$$;

revoke all on function public.web_checkin_info(uuid) from public;
grant execute on function public.web_checkin_info(uuid) to anon, authenticated;

-- Guarda los datos de las personas (por token). Debe venir exactamente la
-- cantidad de personas de la reserva; se puede corregir mientras no haya salida.
create or replace function public.submit_web_checkin(p_token uuid, p_guests jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking      record;
  v_expected     integer;
  v_count        integer;
  v_item         jsonb;
  v_pos          integer := 0;
  v_name         text;
  v_doc_type     text;
  v_doc_number   text;
  v_doc_required boolean;
begin
  select b.id, b.hotel_id, b.code, b.status, b.adults, b.children,
         h.settings, h.name as hotel_name
  into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.checkin_token = p_token
    and h.status = 'active'
    and h.published = true
  for update of b;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if v_booking.status not in ('pending', 'confirmed', 'checked_in') then
    raise exception 'La reserva no admite cambios de huéspedes' using errcode = 'check_violation';
  end if;

  v_expected := least(
    20,
    greatest(1, coalesce(v_booking.adults, 1) + coalesce(v_booking.children, 0))
  );

  if p_guests is null or jsonb_typeof(p_guests) <> 'array' then
    raise exception 'Datos de huéspedes inválidos' using errcode = 'check_violation';
  end if;

  v_count := jsonb_array_length(p_guests);
  if v_count <> v_expected then
    raise exception 'La reserva es para % personas: completá exactamente esa cantidad', v_expected
      using errcode = 'check_violation';
  end if;

  v_doc_required := coalesce((v_booking.settings->>'checkin_document_required')::boolean, false);

  for v_item in select * from jsonb_array_elements(p_guests) loop
    v_pos := v_pos + 1;
    v_name := trim(coalesce(v_item->>'full_name', ''));
    v_doc_type := nullif(trim(coalesce(v_item->>'document_type', '')), '');
    v_doc_number := nullif(trim(coalesce(v_item->>'document_number', '')), '');

    if char_length(v_name) < 2 then
      raise exception 'Falta el nombre de la persona %', v_pos using errcode = 'check_violation';
    end if;

    if v_doc_type is not null and v_doc_type not in ('dni', 'passport', 'other') then
      raise exception 'Tipo de documento inválido' using errcode = 'check_violation';
    end if;

    if v_doc_number is not null and char_length(v_doc_number) > 40 then
      raise exception 'El documento de la persona % es demasiado largo', v_pos
        using errcode = 'check_violation';
    end if;

    if v_doc_required and (v_doc_number is null or char_length(v_doc_number) < 3) then
      raise exception 'Falta el documento de la persona %', v_pos using errcode = 'check_violation';
    end if;

    insert into public.booking_guests
      (hotel_id, booking_id, position, full_name, document_type, document_number)
    values
      (v_booking.hotel_id, v_booking.id, v_pos, v_name, v_doc_type, v_doc_number)
    on conflict (booking_id, position) do update
      set full_name = excluded.full_name,
          document_type = excluded.document_type,
          document_number = excluded.document_number;
  end loop;

  delete from public.booking_guests
  where booking_id = v_booking.id and position > v_expected;

  update public.bookings
  set checkin_completed_at = coalesce(checkin_completed_at, now())
  where id = v_booking.id;

  perform public.log_audit(
    v_booking.hotel_id, 'update', 'booking_guests', v_booking.id::text,
    jsonb_build_object('code', v_booking.code, 'guests', v_expected)
  );
end;
$$;

revoke all on function public.submit_web_checkin(uuid, jsonb) from public;
grant execute on function public.submit_web_checkin(uuid, jsonb) to anon, authenticated;

-- Recepción: marca la llegada de una persona. La primera llegada pasa la
-- reserva a checked_in (si estaba confirmada).
create or replace function public.set_booking_guest_arrival(
  p_guest_id uuid,
  p_arrived  boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_guest   record;
  v_booking record;
begin
  select id, hotel_id, booking_id, full_name, arrived_at
  into v_guest
  from public.booking_guests
  where id = p_guest_id
  for update;

  if v_guest.id is null then
    raise exception 'Huésped no encontrado' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(v_guest.hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(v_guest.hotel_id, 'reception', 'operate') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select id, code, status into v_booking
  from public.bookings
  where id = v_guest.booking_id
  for update;

  if v_booking.status not in ('confirmed', 'checked_in') then
    raise exception 'La reserva no está confirmada' using errcode = 'check_violation';
  end if;

  update public.booking_guests
  set arrived_at = case
    when p_arrived then coalesce(arrived_at, now())
    else null
  end
  where id = p_guest_id;

  if p_arrived and v_booking.status = 'confirmed' then
    update public.bookings set status = 'checked_in' where id = v_booking.id;
    perform public.log_audit(
      v_guest.hotel_id, 'check_in', 'booking', v_booking.id::text,
      jsonb_build_object('code', v_booking.code, 'from', 'confirmed', 'to', 'checked_in',
                         'guest', v_guest.full_name)
    );
  end if;

  perform public.log_audit(
    v_guest.hotel_id, 'update', 'booking_guest', p_guest_id::text,
    jsonb_build_object('booking', v_booking.code, 'arrived', p_arrived,
                       'guest', v_guest.full_name)
  );
end;
$$;

revoke all on function public.set_booking_guest_arrival(uuid, boolean) from public, anon;
grant execute on function public.set_booking_guest_arrival(uuid, boolean) to authenticated;

-- Configuración del hotel: ¿pide documento en el check-in? ¿Con qué etiqueta?
create or replace function public.set_hotel_checkin_config(
  p_hotel_id          uuid,
  p_document_required boolean,
  p_document_label    text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_label text;
begin
  if not public.is_hotel_member(p_hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(p_hotel_id, 'settings', 'manage') then
    raise exception 'Permiso insuficiente para administrar la configuración'
      using errcode = 'insufficient_privilege';
  end if;

  v_label := trim(coalesce(p_document_label, ''));
  if v_label = '' then
    v_label := 'DNI';
  end if;
  if char_length(v_label) > 40 then
    raise exception 'La etiqueta del documento es demasiado larga' using errcode = 'check_violation';
  end if;

  update public.hotels
  set settings = settings || jsonb_build_object(
    'checkin_document_required', coalesce(p_document_required, false),
    'checkin_document_label', v_label
  )
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'settings', p_hotel_id::text,
    jsonb_build_object(
      'checkin_document_required', coalesce(p_document_required, false),
      'checkin_document_label', v_label
    )
  );
end;
$$;

revoke all on function public.set_hotel_checkin_config(uuid, boolean, text) from public, anon;
grant execute on function public.set_hotel_checkin_config(uuid, boolean, text) to authenticated;
