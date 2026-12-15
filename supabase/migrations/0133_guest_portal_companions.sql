-- 0133 · Paquete 26, paso M6: enlaces de acompañante para «Mi estadía»
-- El titular comparte un enlace de solo lectura informativa + pase QR:
-- sin PIN, sin datos personales del check-in y sin cuenta/cargos.
-- Tabla con RLS sin acceso directo; todo pasa por funciones SECURITY DEFINER
-- que validan el token en el servidor. El tope de enlaces activos por reserva
-- se configura en hotels.settings.guest_companions_max (0 = apagado, máx. 10,
-- por defecto 6) y cada enlace vence 3 días después del check-out.
--
-- IMPORTANTE: migración preparada el 15/12/2026. Aplicarla en el entorno
-- compartido fue autorizada por el responsable para correr la E2E del paso.

create table if not exists public.guest_portal_companions (
  id          uuid primary key default gen_random_uuid(),
  hotel_id    uuid not null references public.hotels (id) on delete cascade,
  booking_id  uuid not null references public.bookings (id) on delete cascade,
  label       text check (label is null or char_length(label) <= 60),
  token       text not null unique,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  revoked_at  timestamptz
);

comment on table public.guest_portal_companions is
  'Enlaces de acompañante del portal «Mi estadía» (solo lectura informativa + pase QR). El token solo se lee vía funciones SECURITY DEFINER.';

create index if not exists guest_portal_companions_booking_idx
  on public.guest_portal_companions (booking_id, created_at);

alter table public.guest_portal_companions enable row level security;
revoke all on public.guest_portal_companions from public, anon, authenticated;

-- Intentos fallidos de token de acompañante (límite por IP contra adivinación).
create table if not exists public.guest_portal_companion_attempts (
  ip           text not null,
  attempted_at timestamptz not null default now()
);

comment on table public.guest_portal_companion_attempts is
  'Contador de tokens de acompañante inexistentes por IP (límite de intentos, 0133).';

alter table public.guest_portal_companion_attempts enable row level security;
revoke all on public.guest_portal_companion_attempts from public, anon, authenticated;

-- Tope de enlaces activos por reserva (0 = función apagada, máx. 10).
create or replace function public.set_hotel_guest_companions_limit(
  p_hotel_id uuid,
  p_max      integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id uuid;
begin
  select id into v_hotel_id from public.hotels where id = p_hotel_id for update;
  if v_hotel_id is null then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(p_hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(p_hotel_id, 'settings', 'manage') then
    raise exception 'Permiso insuficiente para administrar la configuración'
      using errcode = 'insufficient_privilege';
  end if;

  if p_max is null or p_max < 0 or p_max > 10 then
    raise exception 'El tope de enlaces debe estar entre 0 y 10' using errcode = 'check_violation';
  end if;

  update public.hotels
  set settings = coalesce(settings, '{}'::jsonb)
    || jsonb_build_object('guest_companions_max', p_max)
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'settings', p_hotel_id::text,
    jsonb_build_object('guest_companions_max', p_max)
  );
end;
$$;

comment on function public.set_hotel_guest_companions_limit(uuid, integer) is
  'Tope de enlaces de acompañante activos por reserva (0 = apagado, máx. 10). settings.manage.';

revoke all on function public.set_hotel_guest_companions_limit(uuid, integer) from public, anon;
grant execute on function public.set_hotel_guest_companions_limit(uuid, integer) to authenticated;

-- Reserva del titular válida para el portal (mismo criterio que guest_portal_info).
-- Devuelve la fila o vacío: los llamadores deciden el error.

-- Crear enlace de acompañante desde el token del titular.
create or replace function public.create_portal_companion(
  p_titular_token uuid,
  p_label         text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_booking record;
  v_today   date;
  v_label   text := nullif(btrim(coalesce(p_label, '')), '');
  v_max     integer;
  v_activos integer;
  v_token   text;
  v_expires timestamptz;
begin
  select b.id, b.hotel_id, b.code, b.check_in, b.check_out, b.status,
         h.timezone, h.settings
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.checkin_token = p_titular_token
    and h.status = 'active'
    and h.published = true
  for update of b;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  v_today := (now() at time zone v_booking.timezone)::date;
  if v_today > v_booking.check_out + 7 then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if v_booking.status not in ('pending', 'confirmed', 'checked_in') then
    raise exception 'Esa reserva no admite enlaces de acompañante' using errcode = 'check_violation';
  end if;

  if char_length(coalesce(v_label, '')) > 60 then
    raise exception 'Datos demasiado largos' using errcode = 'check_violation';
  end if;

  v_max := case
    when v_booking.settings ->> 'guest_companions_max' ~ '^-?[0-9]+$'
      then least(10, greatest(0, (v_booking.settings ->> 'guest_companions_max')::integer))
    else 6
  end;
  if v_max = 0 then
    raise exception 'Los enlaces para acompañantes están apagados en este hotel'
      using errcode = 'check_violation';
  end if;

  -- Vence 3 días después del check-out (al terminar ese día, hora del hotel).
  v_expires := ((v_booking.check_out + 4)::timestamp) at time zone v_booking.timezone;
  if v_expires <= now() then
    raise exception 'Esta reserva ya venció para crear enlaces' using errcode = 'check_violation';
  end if;

  select count(*) into v_activos
  from public.guest_portal_companions c
  where c.booking_id = v_booking.id and c.revoked_at is null and c.expires_at > now();

  if v_activos >= v_max then
    raise exception 'Tope de enlaces de acompañante alcanzado (% de %): revocá uno para crear otro', v_activos, v_max
      using errcode = 'check_violation';
  end if;

  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.guest_portal_companions (hotel_id, booking_id, label, token, expires_at)
  values (v_booking.hotel_id, v_booking.id, v_label, v_token, v_expires);

  perform public.log_audit(
    v_booking.hotel_id, 'create', 'guest_portal_companion', v_booking.id::text,
    jsonb_build_object(
      'booking_code', v_booking.code,
      'label_set', v_label is not null
    )
  );

  return jsonb_build_object(
    'id', (select c.id from public.guest_portal_companions c
            where c.booking_id = v_booking.id and c.token = v_token),
    'label', v_label,
    'token', v_token,
    'expires_at', v_expires,
    'created_at', now()
  );
end;
$$;

comment on function public.create_portal_companion(uuid, text) is
  'Crea un enlace de acompañante (solo lectura + pase QR) desde el token del titular. Respeta el tope del hotel y vence 3 días tras el check-out.';

revoke all on function public.create_portal_companion(uuid, text) from public, anon;
grant execute on function public.create_portal_companion(uuid, text) to anon, authenticated;

-- Revocar un enlace propio (del titular, por su token).
create or replace function public.revoke_portal_companion(
  p_titular_token uuid,
  p_companion_id  uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_ok      boolean := false;
begin
  select b.id, b.hotel_id, b.code
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.checkin_token = p_titular_token
    and h.status = 'active'
    and h.published = true
  for update of b;

  if v_booking.id is null then
    return jsonb_build_object('revoked', false);
  end if;

  update public.guest_portal_companions
     set revoked_at = now()
   where id = p_companion_id
     and booking_id = v_booking.id
     and revoked_at is null
  returning true into v_ok;

  if coalesce(v_ok, false) then
    perform public.log_audit(
      v_booking.hotel_id, 'revoke', 'guest_portal_companion', v_booking.id::text,
      jsonb_build_object('booking_code', v_booking.code)
    );
  end if;

  return jsonb_build_object('revoked', coalesce(v_ok, false));
end;
$$;

comment on function public.revoke_portal_companion(uuid, uuid) is
  'Revoca un enlace de acompañante de la reserva del titular. Devuelve {revoked:boolean}.';

revoke all on function public.revoke_portal_companion(uuid, uuid) from public, anon;
grant execute on function public.revoke_portal_companion(uuid, uuid) to anon, authenticated;

-- Enlaces activos del titular (para compartir de nuevo desde su portal).
create or replace function public.list_portal_companions(p_titular_token uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_today   date;
begin
  select b.id, b.check_out, h.timezone
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.checkin_token = p_titular_token
    and h.status = 'active'
    and h.published = true;

  if v_booking.id is null then
    return '[]'::jsonb;
  end if;

  v_today := (now() at time zone v_booking.timezone)::date;
  if v_today > v_booking.check_out + 7 then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'label', c.label,
        'token', c.token,
        'expires_at', c.expires_at,
        'created_at', c.created_at
      ) order by c.created_at
    )
    from public.guest_portal_companions c
    where c.booking_id = v_booking.id and c.revoked_at is null and c.expires_at > now()
  ), '[]'::jsonb);
end;
$$;

comment on function public.list_portal_companions(uuid) is
  'Enlaces de acompañante activos de la reserva del titular (solo quien tenga su token).';

revoke all on function public.list_portal_companions(uuid) from public;
grant execute on function public.list_portal_companions(uuid) to anon, authenticated;

-- Portal del acompañante: informativo + pase QR, sin PIN ni cuenta ni datos
-- personales, y solo con los bloques for_companions (el PIN nunca pasa).
create or replace function public.guest_portal_info_companion(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_companion record;
  v_booking   record;
  v_today     date;
  v_in_stay   boolean;
  v_ip        text := public.trusted_ip_from_headers();
  v_intentos  integer;
  v_layout    jsonb;
  v_pass      jsonb;
begin
  -- Límite de intentos por IP ante tokens inexistentes (anticipación de fuerza bruta).
  if v_ip is not null then
    delete from public.guest_portal_companion_attempts where attempted_at < now() - interval '1 day';
    select count(*) into v_intentos
    from public.guest_portal_companion_attempts
    where ip = v_ip and attempted_at > now() - interval '1 hour';
    if v_intentos >= 20 then
      return jsonb_build_object('ok', false, 'limited', true);
    end if;
  end if;

  select c.id, c.booking_id, c.label, c.expires_at, c.revoked_at
    into v_companion
  from public.guest_portal_companions c
  where c.token = p_token;

  if v_companion.id is null then
    if v_ip is not null then
      insert into public.guest_portal_companion_attempts (ip) values (v_ip);
    end if;
    return jsonb_build_object('ok', false);
  end if;

  if v_companion.revoked_at is not null or v_companion.expires_at <= now() then
    return jsonb_build_object('ok', false);
  end if;

  select b.id, b.hotel_id, b.code, b.check_in, b.check_out, b.adults, b.children,
         b.status, b.checkin_completed_at, h.name as hotel_name,
         h.slug as hotel_slug, h.timezone, h.settings, h.contact
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.id = v_companion.booking_id
    and h.status = 'active'
    and h.published = true;

  if v_booking.id is null then
    return jsonb_build_object('ok', false);
  end if;

  v_today := (now() at time zone v_booking.timezone)::date;
  if v_today > v_booking.check_out + 7 then
    return jsonb_build_object('ok', false);
  end if;

  v_in_stay := v_today >= v_booking.check_in and v_today <= v_booking.check_out;

  -- Layout filtrado en servidor: solo bloques para acompañantes y nunca el PIN.
  v_layout := v_booking.settings -> 'guest_portal_layout';
  if jsonb_typeof(v_layout) = 'object' and jsonb_typeof(v_layout -> 'pages') = 'array' then
    select jsonb_build_object(
      'v', coalesce(v_layout ->> 'v', '1'),
      'pages', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', pg ->> 'id',
            'name_es', pg ->> 'name_es',
            'name_en', pg ->> 'name_en',
            'blocks', coalesce((
              select jsonb_agg(b)
              from jsonb_array_elements(coalesce(pg -> 'blocks', '[]'::jsonb)) b
              where coalesce((b ->> 'for_companions')::boolean, true)
                and b ->> 'type' <> 'pin'
            ), '[]'::jsonb)
          )
        )
        from jsonb_array_elements(v_layout -> 'pages') pg
      ), '[]'::jsonb)
    ) into v_layout;
  elsif jsonb_typeof(v_layout) <> 'object' then
    v_layout := null;
  end if;

  v_pass := public._booking_pass_status(v_booking.id);

  return jsonb_build_object(
    'ok', true,
    'role', 'companion',
    'companion', jsonb_build_object('label', v_companion.label),
    'hotel', jsonb_build_object(
      'id', v_booking.hotel_id,
      'name', v_booking.hotel_name,
      'slug', v_booking.hotel_slug,
      'timezone', v_booking.timezone,
      'address', nullif(v_booking.settings->>'legal_address', ''),
      'whatsapp', nullif(v_booking.contact->>'whatsapp', ''),
      'email', nullif(v_booking.contact->>'email', ''),
      'arrival_instructions', nullif(v_booking.settings->>'arrival_instructions', ''),
      'guest_portal_layout', v_layout,
      'wifi_ssid', case when v_in_stay then nullif(v_booking.settings->>'wifi_ssid', '') else null end,
      'wifi_password', case when v_in_stay then nullif(v_booking.settings->>'wifi_password', '') else null end
    ),
    'booking', jsonb_build_object(
      'code', v_booking.code,
      'check_in', v_booking.check_in,
      'check_out', v_booking.check_out,
      'adults', v_booking.adults,
      'children', v_booking.children,
      'status', v_booking.status,
      'room_codes', coalesce((
        select jsonb_agg(r.code order by r.sort_order, r.code)
        from public.booking_rooms br
        join public.rooms r on r.id = br.room_id
        where br.booking_id = v_booking.id
      ), '[]'::jsonb)
    ),
    'pass', jsonb_build_object(
      'ready', coalesce((v_pass ->> 'ready')::boolean, false),
      'reason', v_pass ->> 'reason',
      'completed', v_booking.checkin_completed_at is not null
    )
  );
end;
$$;

comment on function public.guest_portal_info_companion(text) is
  'Portal del acompañante por su token: informativo + pase QR, sin PIN, sin datos personales del check-in y sin cuenta. Solo bloques for_companions.';

revoke all on function public.guest_portal_info_companion(text) from public;
grant execute on function public.guest_portal_info_companion(text) to anon, authenticated;
