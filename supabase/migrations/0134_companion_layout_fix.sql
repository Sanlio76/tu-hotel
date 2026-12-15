-- 0134 · Corrección del layout del acompañante (hallazgo del paso M2)
-- Todo igual que la 0133, pero el layout reconstruido devolvía `v` como
-- texto ("1") y `name_en` en null cuando la página no tenía nombre en
-- inglés; el esquema del portal rechazaba ese layout y caía al de por
-- defecto, perdiendo los bloques del hotel para quien acompaña.
-- Ahora `v` va numérico y la página pasa por jsonb_strip_nulls.
-- La tolerancia equivalente quedó además en resolveGuestPortalLayout.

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
      'v', case when v_layout ->> 'v' ~ '^[0-9]+$' then (v_layout ->> 'v')::integer else 1 end,
      'pages', coalesce((
        select jsonb_agg(
          jsonb_strip_nulls(jsonb_build_object(
            'id', pg ->> 'id',
            'name_es', pg ->> 'name_es',
            'name_en', pg ->> 'name_en',
            'blocks', coalesce((
              select jsonb_agg(b)
              from jsonb_array_elements(coalesce(pg -> 'blocks', '[]'::jsonb)) b
              where coalesce((b ->> 'for_companions')::boolean, true)
                and b ->> 'type' <> 'pin'
            ), '[]'::jsonb)))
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
