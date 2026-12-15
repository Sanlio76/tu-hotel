-- 0131 · Paquete 24, Paso 2: el PIN inicial también queda pendiente de ver
-- en «Mi estadía» (una sola vez, con vencimiento), y el portal sabe si la
-- reserva tiene código de cargo para explicarle al huésped cómo reemitirlo.
--
-- Hoy issue_charge_pin (primera emisión, en el check-in) solo guardaba el
-- hash y devolvía el PIN a recepción; charge_pin_pending solo se seteaba en
-- reissue_charge_pin (0111). Ahora la primera emisión también deja el PIN
-- pendiente de ver (en claro solo hasta que el huésped lo ve o vence a las
-- 48 h; la columna nunca fue legible por authenticated/anon y el hash sigue
-- siendo la verificación permanente, con el bloqueo por intentos de 0072).
--
-- IMPORTANTE: migración preparada el 14/12/2026 y todavía NO aplicada en
-- ningún entorno remoto. Aplicarla requiere aviso/autorización del responsable.

-- Primera emisión: hash + pendiente de ver una vez en el portal.
create or replace function public.issue_charge_pin(p_booking_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_booking record;
  v_pin     text;
begin
  select id, hotel_id, code, status, charge_pin_hash
    into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;
  if not public.is_hotel_member(v_booking.hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;
  if not (public.is_platform_admin() or public.has_permission(v_booking.hotel_id, 'reception', 'operate')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  if v_booking.status not in ('confirmed', 'checked_in') then
    raise exception 'La reserva no admite código de cargo en este estado' using errcode = 'check_violation';
  end if;
  if v_booking.charge_pin_hash is not null then
    raise exception 'Esta reserva ya tiene código de cargo: reemitilo con motivo' using errcode = 'check_violation';
  end if;

  v_pin := public._new_charge_pin();
  update public.bookings
     set charge_pin_hash = encode(sha256(convert_to(v_booking.id::text || ':' || v_pin, 'UTF8')), 'hex'),
         charge_pin_failed_attempts = 0,
         charge_pin_locked_at = null,
         charge_pin_pending = v_pin,
         charge_pin_pending_at = now()
   where id = v_booking.id;

  perform public.log_audit(
    v_booking.hotel_id, 'issue_charge_pin', 'booking', v_booking.id::text,
    jsonb_build_object('code', v_booking.code, 'reissued', false, 'delivery', 'mi_estadia')
  );
  return v_pin;
end;
$$;

comment on function public.issue_charge_pin(uuid) is
  'Primera emisión del PIN de cargo: guarda el hash y deja el código pendiente de ver una vez en Mi estadía (vence a las 48 h). recepción.operate.';

revoke all on function public.issue_charge_pin(uuid) from public, anon;
grant execute on function public.issue_charge_pin(uuid) to authenticated;

-- «Mi estadía»: hay un PIN para ver solo si todavía no venció (48 h).
create or replace function public.stay_pin_pending(p_token uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.bookings b
    join public.hotels h on h.id = b.hotel_id
    where b.checkin_token = p_token
      and b.status = 'checked_in'
      and b.charge_pin_pending is not null
      and b.charge_pin_pending_at > now() - interval '48 hours'
      and h.status = 'active'
  )
$$;

revoke all on function public.stay_pin_pending(uuid) from public;
grant execute on function public.stay_pin_pending(uuid) to anon, authenticated;

-- «Mi estadía»: muestra el PIN una sola vez y lo borra; si venció, lo limpia sin mostrarlo.
create or replace function public.reveal_stay_pin(p_token uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking record;
begin
  select b.id, b.hotel_id, b.code, b.charge_pin_pending, b.charge_pin_pending_at
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.checkin_token = p_token
    and b.status = 'checked_in'
    and h.status = 'active'
  for update of b;

  if v_booking.id is null or v_booking.charge_pin_pending is null then
    return null;
  end if;

  if v_booking.charge_pin_pending_at is null
     or v_booking.charge_pin_pending_at <= now() - interval '48 hours' then
    update public.bookings
       set charge_pin_pending = null, charge_pin_pending_at = null
     where id = v_booking.id;
    perform public.log_audit(v_booking.hotel_id, 'charge_pin_pending_expired', 'booking', v_booking.id::text,
                             jsonb_build_object('code', v_booking.code));
    return null;
  end if;

  update public.bookings
     set charge_pin_pending = null, charge_pin_pending_at = null
   where id = v_booking.id;
  perform public.log_audit(v_booking.hotel_id, 'charge_pin_revealed', 'booking', v_booking.id::text,
                           jsonb_build_object('code', v_booking.code));
  return v_booking.charge_pin_pending;
end;
$$;

revoke all on function public.reveal_stay_pin(uuid) from public;
grant execute on function public.reveal_stay_pin(uuid) to anon, authenticated;

-- Portal del huésped: se suma has_charge_pin (sin exponer el hash) para que
-- la página explique cómo pedir una reemisión si el código ya se mostró.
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
         b.status, b.total_cents, b.deposit_cents, b.charge_pin_hash, h.name as hotel_name,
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
      'has_charge_pin', v_booking.charge_pin_hash is not null,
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
  'Portal del huésped por token: reserva (incl. has_charge_pin), wifi solo en estadía, consumos y saldo. Vence 7 días tras el check-out.';

revoke all on function public.guest_portal_info(uuid) from public;
grant execute on function public.guest_portal_info(uuid) to anon, authenticated;
