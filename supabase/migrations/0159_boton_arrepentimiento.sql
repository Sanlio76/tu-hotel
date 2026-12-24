-- 0159 · Botón de arrepentimiento (Disposición 954/2025 arts. 1, 2c, 3 y 5;
-- Disposición 3/2026 art. 1): registro de pedidos de revocación del consumidor
-- desde el sitio público, sin cuenta ni registración previa.
--
-- Diseño:
--  · La RPC que registra el pedido es SOLO service_role (la llama el servidor,
--    que valida el hotel/sitio y manda la IP como HMAC-SHA256, como en 0154).
--    Nunca anon ni authenticated: un cliente público no puede sondear ni
--    insertar pedidos.
--  · Límite ATÓMICO con el patrón de `consume_public_attempt` (0154): upsert
--    sobre PK (clave, ventana), 10 intentos por hora por IP+hotel. No se
--    cuentan filas y el código de reserva NO se bloquea por sí solo (un
--    tercero no puede cerrarle el botón a un huésped enumerando su código).
--  · Todo pedido válido queda registrado y llega al hotel, coincida o no con
--    una reserva. Si no coincide, la fila guarda el código escrito y el hotel
--    lo ve con «No encontramos la reserva: revisalo».
--  · La RPC devuelve SOLO el código de registro (ARR-… aleatorio, no
--    correlativo): la respuesta es siempre igual exista o no la reserva, así
--    un extraño no puede confirmar si una reserva existe (verificación de
--    identidad razonable, Disp. 3/2026 art. 1).
--  · El hotel NO edita la tabla: solo lee (RLS por hotel) y resuelve con
--    `resolve_withdrawal_request` (permiso + auditoría; solo cambia estado y
--    nota). Sin borrado. Esto no cancela la reserva ni devuelve dinero:
--    resuelve el hotel con sus funciones existentes.
--  · Tabla revocada para public/anon/authenticated/service_role; la única
--    puerta de escritura es la RPC security definer (como 0154).
--  · Avisos al panel agrupados en `notifications`: a lo sumo uno vigente por
--    reserva (coincidente) o uno de «sin coincidencia» por hotel en 24 h, para
--    que un ataque de volumen no inunde la bandeja. Solo panel, sin emails.
-- Preparada en rama sin aplicar (autorización aparte para aplicar).

create table public.withdrawal_requests (
  id                uuid primary key default gen_random_uuid(),
  hotel_id          uuid not null references public.hotels (id) on delete cascade,
  registration_code text not null
                      default 'ARR-' || upper(substr(md5(gen_random_uuid()::text), 1, 10)),
  booking_id        uuid references public.bookings (id) on delete set null,
  matched           boolean not null default false,
  entered_code      text not null,
  contact_kind      text not null check (contact_kind in ('email', 'phone')),
  contact_value     text not null,
  ip_key            text not null,
  status            text not null default 'received'
                      check (status in ('received', 'in_review', 'resolved', 'rejected')),
  resolution_note   text,
  resolved_by       uuid references auth.users (id) on delete set null,
  resolved_at       timestamptz,
  created_at        timestamptz not null default now(),
  constraint withdrawal_requests_code_unique unique (registration_code),
  constraint withdrawal_requests_entered_code_len check (char_length(entered_code) between 4 and 20),
  constraint withdrawal_requests_contact_len check (char_length(contact_value) between 5 and 254),
  constraint withdrawal_requests_ip_key_len check (char_length(ip_key) between 1 and 320)
);

comment on table public.withdrawal_requests is
  'Pedidos del Botón de arrepentimiento (0159): cada intento válido del formulario público (coincida la reserva o no) con código ARR aleatorio. Solo lectura RLS para el hotel; escritura solo vía submit/resolve (security definer).';

create index withdrawal_requests_hotel_created_idx
  on public.withdrawal_requests (hotel_id, created_at desc);

alter table public.withdrawal_requests enable row level security;

revoke all on table public.withdrawal_requests from public, anon, authenticated, service_role;
grant select (id, hotel_id, registration_code, booking_id, matched, entered_code,
              contact_kind, contact_value, status, resolution_note, resolved_by,
              resolved_at, created_at)
  on table public.withdrawal_requests to authenticated;

create policy withdrawal_requests_select on public.withdrawal_requests
  for select to authenticated
  using (public.is_platform_admin() or public.has_permission(hotel_id, 'bookings', 'view'));

-- ===========================================================================
-- Contador atómico de intentos (patrón 0154, solo por IP+hotel)
-- ===========================================================================
create table public.withdrawal_attempt_counters (
  counter_key  text not null,
  window_start timestamptz not null,
  attempts     integer not null default 0 check (attempts >= 1),
  updated_at   timestamptz not null default now(),
  primary key (counter_key, window_start)
);

comment on table public.withdrawal_attempt_counters is
  'Contadores atómicos del Botón de arrepentimiento (0159): clave hotel:HMAC(IP), ventana fija de 1 h, tope 10. Sin IP en claro. Solo vía consume_withdrawal_attempt (service_role).';

alter table public.withdrawal_attempt_counters enable row level security;

revoke all on table public.withdrawal_attempt_counters from public, anon, authenticated, service_role;

create or replace function public.consume_withdrawal_attempt(
  p_ip_key         text,
  p_limit          integer default 10,
  p_window_seconds integer default 3600,
  p_now            timestamptz default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now          timestamptz := coalesce(p_now, clock_timestamp());
  v_window_start timestamptz;
  v_attempts     integer;
begin
  if p_ip_key is null or char_length(p_ip_key) < 1 or char_length(p_ip_key) > 320 then
    raise exception 'Clave de IP inválida' using errcode = 'check_violation';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Tope fuera de rango' using errcode = 'check_violation';
  end if;
  if p_window_seconds is null or p_window_seconds < 60 or p_window_seconds > 3600 then
    raise exception 'Ventana fuera de rango' using errcode = 'check_violation';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
  );

  insert into public.withdrawal_attempt_counters
    (counter_key, window_start, attempts, updated_at)
  values
    (p_ip_key, v_window_start, 1, v_now)
  on conflict (counter_key, window_start)
  do update set attempts = public.withdrawal_attempt_counters.attempts + 1,
                updated_at = excluded.updated_at
  returning attempts into v_attempts;

  delete from public.withdrawal_attempt_counters
  where counter_key = p_ip_key
    and window_start < v_window_start;

  return v_attempts <= p_limit;
end;
$$;

comment on function public.consume_withdrawal_attempt(text, integer, integer, timestamptz) is
  'Consume atómicamente un intento del Botón de arrepentimiento por IP+hotel (0159, patrón 0154). Solo service_role.';

revoke all on function public.consume_withdrawal_attempt(text, integer, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.consume_withdrawal_attempt(text, integer, integer, timestamptz)
  to service_role;

-- ===========================================================================
-- Registro del pedido (solo el servidor, vía service_role)
-- ===========================================================================
create or replace function public.submit_withdrawal_request(
  p_hotel_id      uuid,
  p_booking_code  text,
  p_contact_kind  text,
  p_contact_value text,
  p_ip_key        text
)
returns table (registration_code text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_code    text := upper(trim(coalesce(p_booking_code, '')));
  v_contact text := case when p_contact_kind = 'email'
                         then lower(trim(coalesce(p_contact_value, '')))
                         else regexp_replace(coalesce(p_contact_value, ''), '\D', '', 'g') end;
  v_booking record;
  v_matched boolean := false;
  v_allowed boolean;
  v_tries   integer := 0;
begin
  -- El hotel existe y su sitio está publicado (activo + published).
  if not exists (
    select 1 from public.hotels h
    where h.id = p_hotel_id and h.status = 'active' and h.published is true
  ) then
    raise exception 'Hotel no encontrado o sitio no publicado' using errcode = '23514';
  end if;

  if p_contact_kind not in ('email', 'phone')
     or char_length(v_code) not between 4 and 20
     or char_length(v_contact) not between 5 and 254
     or (p_contact_kind = 'email' and position('@' in v_contact) < 2)
     or (p_contact_kind = 'phone' and char_length(v_contact) < 8)
     or p_ip_key is null or char_length(p_ip_key) < 1 or char_length(p_ip_key) > 320 then
    raise exception 'Datos inválidos' using errcode = 'check_violation';
  end if;

  -- Límite atómico por IP+hotel (10/h). El código no se bloquea por sí solo.
  v_allowed := public.consume_withdrawal_attempt(p_ip_key, 10, 3600);
  if not v_allowed then
    raise exception 'rate_limited' using errcode = '53400';
  end if;

  -- Coincidencia interna (jamás se devuelve tal cual al consumidor).
  select b.id, g.email as guest_email, g.phone as guest_phone
    into v_booking
  from public.bookings b
  join public.guests g on g.id = b.guest_id
  where b.hotel_id = p_hotel_id and upper(b.code) = v_code;

  if found then
    v_matched := case
      when p_contact_kind = 'email'
        then lower(coalesce(v_booking.guest_email, '')) = v_contact
      else right(v_contact, 10) <> ''
             and right(regexp_replace(coalesce(v_booking.guest_phone, ''), '\D', '', 'g'), 10)
                   = right(v_contact, 10)
    end;
  end if;

  -- Registro de todo pedido válido, coincida o no. Código aleatorio (no
  -- correlativo): ante una colisión improbable se reintenta con otro.
  loop
    v_tries := v_tries + 1;
    begin
      insert into public.withdrawal_requests
        (hotel_id, registration_code, booking_id, matched,
         entered_code, contact_kind, contact_value, ip_key)
      values
        (p_hotel_id,
         'ARR-' || upper(substr(md5(gen_random_uuid()::text), 1, 10)),
         case when v_matched then v_booking.id else null end,
         v_matched, v_code, p_contact_kind, v_contact, p_ip_key)
      returning withdrawal_requests.registration_code into registration_code;
      exit;
    exception when unique_violation then
      if v_tries >= 5 then raise; end if;
    end;
  end loop;

  if v_matched then
    perform public.log_audit(
      p_hotel_id, 'create', 'withdrawal_request', registration_code,
      jsonb_build_object('booking_code', v_code));

    -- Aviso al panel agrupado: a lo sumo uno vigente por reserva en 24 h.
    if not exists (
      select 1 from public.notifications n
      where n.hotel_id = p_hotel_id
        and n.type = 'withdrawal'
        and n.read is false
        and n.created_at > now() - interval '24 hours'
        and n.body like '%' || v_code || '%'
    ) then
      insert into public.notifications (hotel_id, type, title, body)
      values (
        p_hotel_id,
        'withdrawal',
        'Solicitud de arrepentimiento (' || v_code || ')',
        'Código ' || registration_code || ' · Reserva ' || v_code ||
        ' · Revisalo en Arrepentimientos.'
      );
    end if;
  else
    -- Sin coincidencia: también llega al hotel, agrupado (uno por hotel en
    -- 24 h sin leer) para que el volumen no inunde la bandeja.
    if not exists (
      select 1 from public.notifications n
      where n.hotel_id = p_hotel_id
        and n.type = 'withdrawal'
        and n.read is false
        and n.created_at > now() - interval '24 hours'
        and n.body like 'Sin coincidencia%'
    ) then
      insert into public.notifications (hotel_id, type, title, body)
      values (
        p_hotel_id,
        'withdrawal',
        'Pedidos de arrepentimiento sin coincidencia',
        'Sin coincidencia: hay pedidos para revisar en Arrepentimientos.'
      );
    end if;
  end if;

  return next;
end;
$$;

comment on function public.submit_withdrawal_request(uuid, text, text, text, text) is
  'Registra un pedido del Botón de arrepentimiento (0159): valida hotel publicado, aplica el límite atómico por IP, registra siempre (coincida o no) y devuelve solo el código ARR. Solo service_role (la llama el servidor con la IP en HMAC).';

revoke all on function public.submit_withdrawal_request(uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_withdrawal_request(uuid, text, text, text, text)
  to service_role;

-- ===========================================================================
-- Resolución por el hotel (solo estado y nota, con permiso y auditoría)
-- ===========================================================================
create or replace function public.resolve_withdrawal_request(
  p_request_id uuid,
  p_status     text,
  p_note       text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id uuid;
  v_note     text := left(trim(coalesce(p_note, '')), 1000);
begin
  select hotel_id into v_hotel_id
  from public.withdrawal_requests
  where id = p_request_id;

  if v_hotel_id is null then
    raise exception 'Pedido no encontrado' using errcode = '23514';
  end if;

  if not (public.is_platform_admin() or public.has_permission(v_hotel_id, 'bookings', 'manage')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if p_status not in ('received', 'in_review', 'resolved', 'rejected') then
    raise exception 'Estado inválido' using errcode = 'check_violation';
  end if;

  update public.withdrawal_requests
  set status = p_status,
      resolution_note = nullif(v_note, ''),
      resolved_by = case when p_status in ('resolved', 'rejected') then auth.uid() else null end,
      resolved_at = case when p_status in ('resolved', 'rejected') then now() else null end
  where id = p_request_id;

  perform public.log_audit(
    v_hotel_id, 'update', 'withdrawal_request', p_request_id::text,
    jsonb_build_object('status', p_status, 'has_note', v_note <> ''));
end;
$$;

comment on function public.resolve_withdrawal_request(uuid, text, text) is
  'Resuelve un pedido del Botón de arrepentimiento (0159): bookings.manage o admin global; solo cambia estado y nota, con auditoría. Nunca borra ni toca la reserva.';

revoke all on function public.resolve_withdrawal_request(uuid, text, text)
  from public, anon, service_role;
grant execute on function public.resolve_withdrawal_request(uuid, text, text)
  to authenticated;
