-- 0075 · Paquete 11: portal del huésped, reseña, indicadores del dueño y seña online
-- 1) Portal /mi-estadia: RPC por token (mismo del check-in) con datos de la
--    reserva, wifi solo durante la estadía, consumos y saldo. Vence a los 7
--    días del check-out. Sin documentos ni datos de otros huéspedes.
-- 2) Reseña: settings.review_url, bookings.review_requested_at y preparación
--    del email automático (RPC de pendientes; el envío queda apagado hasta
--    tener Resend). guests.do_not_contact para no contactar.
-- 3) Indicadores del dueño en SQL (owner_metrics) con comparación anual.
-- 4) Seña web: settings.deposit_percent/deposit_min_cents, foto del monto en
--    bookings.deposit_cents al crear la reserva web y validación en el webhook
--    contra la seña esperada (no contra el total).

alter table public.guests
  add column if not exists do_not_contact boolean not null default false;

alter table public.bookings
  add column if not exists deposit_cents integer check (deposit_cents is null or deposit_cents >= 0),
  add column if not exists review_requested_at timestamptz,
  add column if not exists review_email_sent_at timestamptz;

comment on column public.guests.do_not_contact is
  'El huésped pidió no recibir mensajes (reseñas/contactos).';
comment on column public.bookings.deposit_cents is
  'Seña esperada del pago web, calculada al crear la reserva (foto de la configuración vigente).';
comment on column public.bookings.review_requested_at is
  'Cuándo se pidió la reseña por WhatsApp; no repetir.';

-- Configuración del portal y la reseña (settings.manage; audita sin secretos).
create or replace function public.set_hotel_guest_portal_config(
  p_hotel_id             uuid,
  p_wifi_ssid            text,
  p_wifi_password        text,
  p_arrival_instructions text,
  p_review_url           text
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

  if char_length(trim(coalesce(p_wifi_ssid, ''))) > 80
     or char_length(trim(coalesce(p_wifi_password, ''))) > 120
     or char_length(trim(coalesce(p_arrival_instructions, ''))) > 2000
     or char_length(trim(coalesce(p_review_url, ''))) > 500 then
    raise exception 'Datos demasiado largos' using errcode = 'check_violation';
  end if;

  update public.hotels
  set settings = coalesce(settings, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
    'wifi_ssid', nullif(trim(coalesce(p_wifi_ssid, '')), ''),
    'wifi_password', nullif(trim(coalesce(p_wifi_password, '')), ''),
    'arrival_instructions', nullif(trim(coalesce(p_arrival_instructions, '')), ''),
    'review_url', nullif(trim(coalesce(p_review_url, '')), '')
  ))
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'settings', p_hotel_id::text,
    jsonb_build_object(
      'wifi_set', coalesce(trim(p_wifi_password), '') <> '',
      'arrival_instructions_set', coalesce(trim(p_arrival_instructions), '') <> '',
      'review_url_set', coalesce(trim(p_review_url), '') <> ''
    )
  );
end;
$$;

comment on function public.set_hotel_guest_portal_config(uuid, text, text, text, text) is
  'Guarda wifi, indicaciones de llegada y enlace de reseña del portal. settings.manage. Audita sin secretos.';

revoke all on function public.set_hotel_guest_portal_config(uuid, text, text, text, text) from public, anon;
grant execute on function public.set_hotel_guest_portal_config(uuid, text, text, text, text) to authenticated;

-- Seña online (settings.manage): porcentaje 1..99 o null = total; mínimo opcional.
create or replace function public.set_hotel_deposit_config(
  p_hotel_id      uuid,
  p_percent       integer,
  p_min_cents     integer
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

  if p_percent is not null and (p_percent < 1 or p_percent > 99) then
    raise exception 'El porcentaje de seña debe estar entre 1 y 99' using errcode = 'check_violation';
  end if;
  if p_min_cents is not null and p_min_cents < 0 then
    raise exception 'El mínimo de seña no puede ser negativo' using errcode = 'check_violation';
  end if;

  update public.hotels
  set settings = coalesce(settings, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
    'deposit_percent', p_percent,
    'deposit_min_cents', case when coalesce(p_min_cents, 0) > 0 then p_min_cents else null end
  ))
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'settings', p_hotel_id::text,
    jsonb_build_object('deposit_percent', p_percent, 'deposit_min_cents', p_min_cents)
  );
end;
$$;

comment on function public.set_hotel_deposit_config(uuid, integer, integer) is
  'Configura la seña web: porcentaje (null = total) y mínimo en centavos. settings.manage.';

revoke all on function public.set_hotel_deposit_config(uuid, integer, integer) from public, anon;
grant execute on function public.set_hotel_deposit_config(uuid, integer, integer) to authenticated;

-- Portal del huésped por token (check-in web). Vence a los 7 días del check-out.
create or replace function public.guest_portal_info(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_today   date;
  v_in_stay boolean;
  v_charges jsonb;
begin
  select b.id, b.hotel_id, b.code, b.check_in, b.check_out, b.adults, b.children,
         b.status, b.total_cents, b.deposit_cents, h.name as hotel_name,
         h.slug as hotel_slug, h.timezone, h.settings, h.contact
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.checkin_token = p_token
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

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'description', c.description,
      'amount_cents', c.amount_cents,
      'source', c.source,
      'created_at', c.created_at
    ) order by c.created_at
  ), '[]'::jsonb)
  into v_charges
  from public.booking_charges c
  where c.booking_id = v_booking.id and c.voided_at is null;

  return jsonb_build_object(
    'ok', true,
    'hotel', jsonb_build_object(
      'id', v_booking.hotel_id,
      'name', v_booking.hotel_name,
      'slug', v_booking.hotel_slug,
      'timezone', v_booking.timezone,
      'address', nullif(v_booking.settings->>'legal_address', ''),
      'whatsapp', nullif(v_booking.contact->>'whatsapp', ''),
      'email', nullif(v_booking.contact->>'email', ''),
      'arrival_instructions', nullif(v_booking.settings->>'arrival_instructions', ''),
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
      'total_cents', v_booking.total_cents,
      'deposit_cents', v_booking.deposit_cents,
      'paid_cents', coalesce((
        select sum(amount_cents) from public.payments where booking_id = v_booking.id
      ), 0),
      'balance_cents', v_booking.total_cents
        + coalesce((select sum(amount_cents) from public.booking_charges where booking_id = v_booking.id and voided_at is null), 0)
        - coalesce((select sum(amount_cents) from public.payments where booking_id = v_booking.id), 0),
      'room_codes', coalesce((
        select jsonb_agg(r.code order by r.sort_order, r.code)
        from public.booking_rooms br
        join public.rooms r on r.id = br.room_id
        where br.booking_id = v_booking.id
      ), '[]'::jsonb)
    ),
    'charges', v_charges
  );
end;
$$;

comment on function public.guest_portal_info(uuid) is
  'Portal del huésped por token: reserva, wifi solo en estadía, consumos y saldo. Vence 7 días tras el check-out.';

revoke all on function public.guest_portal_info(uuid) from public;
grant execute on function public.guest_portal_info(uuid) to anon, authenticated;

-- Preparación del email de reseña (apagado hasta tener Resend): pendientes de envío.
create or replace function public.pending_review_email_bookings()
returns table (
  booking_id uuid,
  code       text,
  email      text,
  review_url text,
  hotel_id   uuid
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  return query
  select b.id, b.code, g.email,
         nullif(h.settings->>'review_url', '') ,
         b.hotel_id
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  join public.guests g on g.id = b.guest_id
  where b.status = 'checked_out'
    and b.review_email_sent_at is null
    and coalesce(g.do_not_contact, false) = false
    and coalesce(nullif(h.settings->>'review_url', ''), '') <> ''
    and coalesce(nullif(g.email, ''), '') <> ''
    and (now() at time zone h.timezone)::date >= b.check_out + 1
  order by b.check_out asc;
end;
$$;

comment on function public.pending_review_email_bookings() is
  'Base preparada para el email de reseña a 1 día del check-out (sin Resend todavía no se envía).';

revoke all on function public.pending_review_email_bookings() from public, anon;
grant execute on function public.pending_review_email_bookings() to authenticated, service_role;

-- ===========================================================================
-- Indicadores del dueño (SQL, comparación con el año anterior)
-- ===========================================================================
create or replace function public.owner_metrics_period(
  p_hotel_id uuid,
  p_from     date,
  p_to       date
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_days integer := (p_to - p_from) + 1;
  v_rooms integer;
  v_result jsonb;
begin
  if v_days < 1 or v_days > 3660 then
    raise exception 'Rango de fechas inválido' using errcode = 'check_violation';
  end if;

  select count(*)::integer into v_rooms
  from public.rooms
  where hotel_id = p_hotel_id and status = 'active';

  with sold_bookings as (
    select b.id, b.code, b.origin, b.total_cents,
           (b.check_out - b.check_in) as total_nights,
           least(b.check_out, p_to + 1) - greatest(b.check_in, p_from) as overlap_nights
    from public.bookings b
    where b.hotel_id = p_hotel_id
      and b.status in ('confirmed', 'checked_in', 'checked_out')
      and b.check_in < p_to + 1
      and b.check_out > p_from
  ),
  booking_revenue as (
    select id, origin, overlap_nights, total_nights,
           case when total_nights > 0
             then round(total_cents::numeric * overlap_nights / total_nights)
             else 0 end as revenue_cents
    from sold_bookings
  ),
  line_nights as (
    select br.room_id, b.origin,
           least(br.check_out, p_to + 1) - greatest(br.check_in, p_from) as overlap_nights,
           b.total_cents, (br.check_out - br.check_in) as total_nights
    from public.booking_rooms br
    join public.bookings b on b.id = br.booking_id
    where b.hotel_id = p_hotel_id
      and b.status in ('confirmed', 'checked_in', 'checked_out')
      and br.check_in < p_to + 1
      and br.check_out > p_from
  ),
  agg as (
    select
      coalesce(sum(revenue_cents), 0)::bigint as revenue_cents,
      coalesce(sum(overlap_nights), 0)::integer as booking_nights,
      count(*)::integer as bookings_count,
      coalesce(round(avg(total_nights)::numeric, 2), 0) as avg_stay
    from booking_revenue
  ),
  room_nights as (
    select coalesce(sum(overlap_nights), 0)::integer as nights
    from line_nights
  ),
  cancellations as (
    select count(*)::integer as n
    from public.bookings b
    where b.hotel_id = p_hotel_id
      and b.status = 'cancelled'
      and b.check_in >= p_from and b.check_in <= p_to
  ),
  by_origin as (
    select origin,
           count(distinct b.id) as bookings_count,
           sum(least(br.check_out, p_to + 1) - greatest(br.check_in, p_from)) as nights,
           sum(case when (b.check_out - b.check_in) > 0
                 then round(b.total_cents::numeric
                      * (least(b.check_out, p_to + 1) - greatest(b.check_in, p_from))
                      / (b.check_out - b.check_in))
                 else 0 end) as revenue_cents
    from public.booking_rooms br
    join public.bookings b on b.id = br.booking_id
    where b.hotel_id = p_hotel_id
      and b.status in ('confirmed', 'checked_in', 'checked_out')
      and br.check_in < p_to + 1
      and br.check_out > p_from
    group by origin
  ),
  daily as (
    select d::date as day,
           coalesce(count(distinct br.room_id), 0)::integer as occupied
    from generate_series(p_from, p_to, interval '1 day') d
    left join public.booking_rooms br
      on br.hotel_id = p_hotel_id
     and br.check_in <= d::date
     and br.check_out > d::date
     and exists (
       select 1 from public.bookings b
       where b.id = br.booking_id
         and b.status in ('confirmed', 'checked_in', 'checked_out')
     )
    group by d::date
  )
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'days', v_days,
    'rooms', v_rooms,
    'available_room_nights', v_rooms * v_days,
    'revenue_cents', agg.revenue_cents,
    'nights_sold', room_nights.nights,
    'bookings_count', agg.bookings_count,
    'occupancy_pct', case when v_rooms * v_days > 0
                           then round(room_nights.nights::numeric * 100 / (v_rooms * v_days), 2)
                           else 0 end,
    'adr_cents', case when room_nights.nights > 0
                       then round(agg.revenue_cents::numeric / room_nights.nights)
                       else 0 end,
    'revpar_cents', case when v_rooms * v_days > 0
                          then round(agg.revenue_cents::numeric / (v_rooms * v_days))
                          else 0 end,
    'cancellations', cancellations.n,
    'avg_stay_nights', agg.avg_stay,
    'by_origin', coalesce((
      select jsonb_agg(jsonb_build_object(
        'origin', origin,
        'bookings', bookings_count,
        'nights', nights,
        'revenue_cents', revenue_cents
      ) order by revenue_cents desc)
      from by_origin
    ), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', day,
        'occupied', occupied,
        'total', v_rooms,
        'occupancy_pct', case when v_rooms > 0
                               then round(occupied::numeric * 100 / v_rooms, 2)
                               else 0 end
      ) order by day)
      from daily
    ), '[]'::jsonb)
  ) into v_result
  from agg, room_nights, cancellations;

  return v_result;
end;
$$;

comment on function public.owner_metrics_period(uuid, date, date) is
  'Indicadores del dueño de un período (ocupación, ADR, RevPAR, noches, cancelaciones, estadía, origen, diario).';

-- Solo la usa owner_metrics (security definer): sin acceso directo, para que
-- el chequeo de reports.view de owner_metrics no se pueda saltear.
revoke all on function public.owner_metrics_period(uuid, date, date) from public, anon, authenticated;

create or replace function public.owner_metrics(
  p_hotel_id uuid,
  p_from     date,
  p_to       date
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_current jsonb;
  v_previous jsonb;
begin
  if not public.is_hotel_member(p_hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(p_hotel_id, 'reports', 'view') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  v_current := public.owner_metrics_period(p_hotel_id, p_from, p_to);
  v_previous := public.owner_metrics_period(
    p_hotel_id,
    (p_from - interval '1 year')::date,
    (p_to - interval '1 year')::date
  );

  return v_current || jsonb_build_object(
    'previous', jsonb_build_object(
      'from', v_previous->'from',
      'to', v_previous->'to',
      'revenue_cents', v_previous->'revenue_cents',
      'nights_sold', v_previous->'nights_sold',
      'bookings_count', v_previous->'bookings_count',
      'occupancy_pct', v_previous->'occupancy_pct',
      'adr_cents', v_previous->'adr_cents',
      'revpar_cents', v_previous->'revpar_cents',
      'cancellations', v_previous->'cancellations',
      'avg_stay_nights', v_previous->'avg_stay_nights'
    )
  );
end;
$$;

comment on function public.owner_metrics(uuid, date, date) is
  'Indicadores del dueño con comparación al mismo período del año anterior. reports.view.';

revoke all on function public.owner_metrics(uuid, date, date) from public, anon;
grant execute on function public.owner_metrics(uuid, date, date) to authenticated;

-- ===========================================================================
-- create_web_booking con foto de la seña (definición 0067 + deposit_cents)
-- ===========================================================================
drop function if exists public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, integer);

create function public.create_web_booking(
  p_hotel_id    uuid,
  p_check_in    date,
  p_check_out   date,
  p_category_id uuid,
  p_rooms       integer,
  p_guest_name  text,
  p_guest_email text,
  p_guest_phone text,
  p_notes       text default null,
  p_adults      integer default 1
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel       record;
  v_guest_id    uuid;
  v_guest_reused boolean := false;
  v_booking_id  uuid;
  v_code        text;
  v_room        record;
  v_room_ids    uuid[];
  v_nights      integer;
  v_price       integer;
  v_total       integer := 0;
  v_ttl_hours   integer;
  v_expires_at  timestamptz;
  v_inserted    integer := 0;
  v_ip          text := public.trusted_ip_from_headers();
  v_deposit_percent integer;
  v_deposit_min integer;
  v_deposit_cents integer;
begin
  select id, settings into v_hotel from public.hotels
  where id = p_hotel_id and status = 'active' and published = true;
  if v_hotel.id is null then
    raise exception 'Hotel no disponible' using errcode = 'insufficient_privilege';
  end if;

  if p_check_in is null or p_check_out is null or p_check_in >= p_check_out then
    raise exception 'Fechas inválidas' using errcode = 'check_violation';
  end if;

  if not exists (
    select 1 from public.room_categories c
    where c.id = p_category_id and c.hotel_id = p_hotel_id and c.status = 'active'
  ) then
    raise exception 'Categoría no disponible' using errcode = 'check_violation';
  end if;

  if p_rooms is null or p_rooms < 1 or p_rooms > 10 then
    raise exception 'Cantidad de habitaciones inválida' using errcode = 'check_violation';
  end if;

  if p_adults is null or p_adults < 1 or p_adults > 20 then
    raise exception 'Cantidad de personas inválida' using errcode = 'check_violation';
  end if;

  if p_guest_name is null or char_length(trim(p_guest_name)) < 2 then
    raise exception 'Falta el nombre' using errcode = 'check_violation';
  end if;

  if p_guest_email is null
     or p_guest_email !~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
    raise exception 'Email inválido' using errcode = 'check_violation';
  end if;

  -- Antiabuso por IP: máximo 5 solicitudes web pendientes por IP en 1 hora.
  if v_ip is not null and (
    select count(*)
    from public.bookings b
    where b.hotel_id = p_hotel_id
      and b.origin = 'web'
      and b.status = 'pending'
      and b.ip_address = v_ip
      and b.created_at > now() - interval '1 hour'
  ) >= 5 then
    raise exception 'Demasiadas solicitudes desde tu dirección' using errcode = 'check_violation';
  end if;

  select array_agg(id) into v_room_ids
  from (
    select r.id
    from public.rooms r
    where r.hotel_id = p_hotel_id
      and r.category_id = p_category_id
      and r.status = 'active'
      and not exists (
        select 1 from public.booking_rooms br
        where br.room_id = r.id
          and br.status in ('pending', 'confirmed')
          and br.check_in < p_check_out and br.check_out > p_check_in
      )
      and not exists (
        select 1 from public.room_blocks rb
        where rb.hotel_id = p_hotel_id
          and (rb.room_id = r.id or rb.room_id is null)
          and rb.check_in < p_check_out and rb.check_out > p_check_in
      )
    order by r.sort_order, r.code
    limit p_rooms
  ) free;

  if v_room_ids is null or array_length(v_room_ids, 1) < p_rooms then
    raise exception 'No hay suficientes habitaciones libres en esas fechas'
      using errcode = 'exclusion_violation';
  end if;

  perform public.validate_booking_rules(p_hotel_id, p_check_in, p_check_out, v_room_ids);

  v_nights := p_check_out - p_check_in;
  v_ttl_hours := coalesce((v_hotel.settings->>'web_booking_ttl_hours')::integer, 24);
  v_expires_at := now() + make_interval(hours => v_ttl_hours);
  v_code := public.next_booking_code();

  -- Huésped: reutilizar la ficha del hotel con este email (sin pisar sus datos
  -- desde el formulario público); crear solo si no existe.
  select id into v_guest_id
  from public.guests
  where hotel_id = p_hotel_id
    and lower(trim(coalesce(email, ''))) = lower(trim(p_guest_email))
  order by created_at asc
  limit 1;
  v_guest_reused := v_guest_id is not null;

  if v_guest_id is null then
    insert into public.guests (hotel_id, full_name, email, phone)
    values (p_hotel_id, trim(p_guest_name), lower(trim(p_guest_email)), nullif(p_guest_phone, ''))
    returning id into v_guest_id;
  end if;

  insert into public.bookings
    (hotel_id, code, guest_id, check_in, check_out, adults, children, origin, status, notes, expires_at, ip_address)
  values
    (p_hotel_id, v_code, v_guest_id, p_check_in, p_check_out,
     p_adults, 0, 'web', 'pending', p_notes, v_expires_at, v_ip)
  returning id into v_booking_id;

  for v_room in
    select r.id,
           coalesce(c.base_price_cents, 0) as base_price_cents,
           coalesce(c.extra_guest_cents, 0) as extra_guest_cents
    from public.rooms r
    left join public.room_categories c on c.id = r.category_id
    where r.id = any(v_room_ids)
  loop
    -- Persona extra: si extra_guest_cents > 0 se usa ese valor; si no, igual a la noche.
    v_price := (v_room.base_price_cents
      + coalesce(nullif(v_room.extra_guest_cents, 0), v_room.base_price_cents)
        * greatest(0, p_adults - 1)) * v_nights;
    v_total := v_total + v_price;
    v_inserted := v_inserted + 1;

    insert into public.booking_rooms
      (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
    values
      (v_booking_id, p_hotel_id, v_room.id, p_check_in, p_check_out, v_price, 'pending');
  end loop;

  if v_inserted < p_rooms then
    raise exception 'No hay suficientes habitaciones libres en esas fechas'
      using errcode = 'exclusion_violation';
  end if;

  -- Seña esperada según la configuración vigente al crear la reserva.
  v_deposit_percent := nullif(v_hotel.settings->>'deposit_percent', '')::integer;
  v_deposit_min := nullif(v_hotel.settings->>'deposit_min_cents', '')::integer;
  if v_deposit_percent is not null and v_deposit_percent between 1 and 99 then
    v_deposit_cents := least(
      v_total,
      greatest(round(v_total::numeric * v_deposit_percent / 100)::integer, coalesce(v_deposit_min, 0))
    );
  else
    v_deposit_cents := v_total;
  end if;

  update public.bookings set total_cents = v_total, deposit_cents = v_deposit_cents
  where id = v_booking_id;

  perform public.log_audit(
    p_hotel_id, 'create', 'booking', v_booking_id::text,
    jsonb_build_object('code', v_code, 'status', 'pending', 'origin', 'web', 'total_cents', v_total, 'deposit_cents', v_deposit_cents, 'adults', p_adults, 'guest_reused', v_guest_reused)
  );

  return v_booking_id;
end;
$$;

comment on function public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, integer) is
  'Reserva web anónima con foto de la seña esperada (deposit_cents) según settings.deposit_percent/min.';

revoke all on function public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, integer) from public;
grant execute on function public.create_web_booking(uuid, date, date, uuid, integer, text, text, text, text, integer) to anon;

-- ===========================================================================
-- confirm_web_payment: valida contra la seña esperada, no contra el total
-- ===========================================================================
create or replace function public.confirm_web_payment(
  p_booking_id   uuid,
  p_amount_cents integer,
  p_payment_id   text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_expected integer;
begin
  select id, hotel_id, code, status, total_cents, deposit_cents into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if v_booking.status <> 'pending' then
    -- Idempotencia: un reintento del webhook no duplica el pago.
    return;
  end if;

  v_expected := coalesce(v_booking.deposit_cents, v_booking.total_cents);
  if p_amount_cents is null or p_amount_cents < v_expected then
    raise exception 'El pago no cubre la seña esperada de la reserva'
      using errcode = 'check_violation';
  end if;

  insert into public.payments
    (hotel_id, booking_id, amount_cents, currency, method, type, note, created_by)
  values
    (v_booking.hotel_id, v_booking.id, p_amount_cents, 'ARS', 'other',
     case when p_amount_cents >= v_booking.total_cents then 'full' else 'deposit' end,
     'Mercado Pago ' || p_payment_id, null);

  update public.bookings set status = 'confirmed', expires_at = null
  where id = v_booking.id;

  update public.booking_rooms set status = 'confirmed'
  where booking_id = v_booking.id and status = 'pending';

  perform public.log_audit(v_booking.hotel_id, 'confirm', 'booking', v_booking.id::text,
    jsonb_build_object('code', v_booking.code, 'via', 'mercadopago', 'payment_id', p_payment_id,
                       'amount_cents', p_amount_cents, 'deposit_cents', v_expected,
                       'total_cents', v_booking.total_cents));
end;
$$;

comment on function public.confirm_web_payment(uuid, integer, text) is
  'Confirma una reserva web validando el pago contra la seña esperada. El resto queda como saldo. Idempotente.';

revoke all on function public.confirm_web_payment(uuid, integer, text) from public, anon;
grant execute on function public.confirm_web_payment(uuid, integer, text) to authenticated;
grant execute on function public.confirm_web_payment(uuid, integer, text) to service_role;
