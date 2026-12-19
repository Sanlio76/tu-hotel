-- 0148 · Endurecer la renovación del PIN de cargo por el huésped (M15).
--
-- La renovación de 0146 no tenía tope ni interruptor por hotel. Esta
-- migración suma:
--   1) Contador y hora de la última renovación en `bookings`
--      (guest_pin_renewals_count / guest_pin_last_renewed_at), con backfill
--      desde la auditoría existente (action='guest_renew_charge_pin').
--   2) Tope de 5 renovaciones por estadía en guest_renew_charge_pin (la
--      espera de 60 s se mantiene, ahora contra la columna de última
--      renovación bajo el mismo lock de fila). Al llegar al tope la función
--      devuelve el texto amable del límite. La reemisión de recepción
--      (reissue_charge_pin) reinicia contador y hora a 0/null.
--   3) Interruptor por hotel `guest_pin_renewal_enabled` en
--      `hotels.settings` (settings.manage, RPC
--      set_hotel_guest_pin_renewal_config que fusiona la clave sin pisar
--      las demás). ENCENDIDO por defecto: clave ausente o settings null =
--      renovar permitido (`coalesce(nullif(...,'')::boolean, true)`).
--   4) guest_portal_info expone el contador, la última renovación y el
--      interruptor para que Mi Estadía pinte botón/hora/límite.
--
-- Privilegios (condición de M15): authenticated/anon no pueden UPDATE directo
-- de las columnas nuevas. Se resuelve con un trigger BEFORE UPDATE (abajo,
-- después del backfill): rechaza el cambio de esas columnas cuando
-- current_user es authenticated o anon; las RPC security definer corren como
-- dueño (postgres) y pasan. No se tocan los grants de la tabla. SELECT de las
-- columnas nuevas solo para authenticated (panel).
--
-- Auditoría: la renovación suma `renewal_number` al detalle existente;
-- nunca se guarda el PIN ni datos personales.

alter table public.bookings
  add column guest_pin_renewals_count integer not null default 0
    check (guest_pin_renewals_count between 0 and 5),
  add column guest_pin_last_renewed_at timestamptz;

comment on column public.bookings.guest_pin_renewals_count is
  'Renovaciones del PIN hechas por el huésped desde Mi Estadía (tope 5). No editable por authenticated/anon: solo vía guest_renew_charge_pin (definer) y se reinicia al reemitir recepción.';
comment on column public.bookings.guest_pin_last_renewed_at is
  'Hora de la última renovación del PIN por el huésped (cooldown 60s y marca en Recepción/Cuenta). No editable por authenticated/anon.';

-- Backfill desde la auditoría de 0146 (las renovaciones ya hechas cuentan).
update public.bookings b
   set guest_pin_renewals_count = least(sub.cnt, 5),
       guest_pin_last_renewed_at = sub.last_at
  from (
    select entity_id::uuid as booking_id, count(*)::int as cnt, max(created_at) as last_at
      from public.audit_log
     where action = 'guest_renew_charge_pin'
       and entity_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
     group by entity_id
  ) sub
 where sub.booking_id = b.id;

-- Guardia (después del backfill): authenticated/anon no pueden cambiar las
-- columnas de renovación por UPDATE directo; las security definer sí.
create or replace function public.guard_guest_pin_renewal_columns()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.guest_pin_renewals_count is distinct from old.guest_pin_renewals_count
       or new.guest_pin_last_renewed_at is distinct from old.guest_pin_last_renewed_at) then
    raise exception 'Las renovaciones del PIN solo se cambian renovando desde Mi Estadía o reemitiendo en recepción'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_guard_guest_pin_renewal_columns on public.bookings;

create trigger bookings_guard_guest_pin_renewal_columns
  before update on public.bookings
  for each row execute function public.guard_guest_pin_renewal_columns();

revoke all on function public.guard_guest_pin_renewal_columns() from public;
grant execute on function public.guard_guest_pin_renewal_columns() to authenticated, anon;

-- Lectura para el panel (Recepción/Cuenta) solo authenticated.
grant select (guest_pin_renewals_count, guest_pin_last_renewed_at)
  on public.bookings to authenticated;

-- ===========================================================================
-- Interruptor por hotel: ¿el huésped puede renovar su PIN desde Mi Estadía?
-- (settings.manage, auditado; fusiona la clave sin tocar las demás.)
-- ===========================================================================
create or replace function public.set_hotel_guest_pin_renewal_config(
  p_hotel_id uuid,
  p_enabled  boolean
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

  update public.hotels
  set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object(
    'guest_pin_renewal_enabled', coalesce(p_enabled, true)
  )
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'settings', p_hotel_id::text,
    jsonb_build_object(
      'guest_pin_renewal_enabled', coalesce(p_enabled, true)
    )
  );
end;
$$;

comment on function public.set_hotel_guest_pin_renewal_config(uuid, boolean) is
  'Guarda si el huésped puede renovar su PIN de cargo desde Mi Estadía (default true si la clave falta). settings.manage. Audita.';

revoke all on function public.set_hotel_guest_pin_renewal_config(uuid, boolean) from public, anon;
grant execute on function public.set_hotel_guest_pin_renewal_config(uuid, boolean) to authenticated;

-- ===========================================================================
-- Renovación del PIN por el huésped (0146 + tope 5 + interruptor + contador)
-- ===========================================================================
create or replace function public.guest_renew_charge_pin(p_token uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_pin     text;
begin
  select b.id, b.hotel_id, b.code, b.status, b.charge_pin_hash,
         b.guest_pin_renewals_count, b.guest_pin_last_renewed_at,
         h.settings
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.checkin_token = p_token
    and b.status = 'checked_in'
    and h.status = 'active'
  for update of b;
  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;
  if v_booking.charge_pin_hash is null then
    raise exception 'La estadía todavía no tiene código de cargo' using errcode = 'check_violation';
  end if;
  if not coalesce(nullif(v_booking.settings->>'guest_pin_renewal_enabled', '')::boolean, true) then
    raise exception 'Este hotel no permite renovar el código desde Mi estadía' using errcode = 'check_violation';
  end if;
  if v_booking.guest_pin_renewals_count >= 5 then
    raise exception 'Llegaste al límite de renovaciones. Pedí un código nuevo en recepción.' using errcode = 'check_violation';
  end if;
  if v_booking.guest_pin_last_renewed_at is not null
     and v_booking.guest_pin_last_renewed_at > now() - interval '60 seconds' then
    raise exception 'Esperá un minuto para renovar de nuevo' using errcode = 'check_violation';
  end if;

  v_pin := public._new_charge_pin();
  update public.bookings
     set charge_pin_hash = encode(sha256(convert_to(v_booking.id::text || ':' || v_pin, 'UTF8')), 'hex'),
         charge_pin_failed_attempts = 0,
         charge_pin_locked_at = null,
         charge_pin_pending = null,
         charge_pin_pending_at = null,
         guest_pin_renewals_count = v_booking.guest_pin_renewals_count + 1,
         guest_pin_last_renewed_at = now()
   where id = v_booking.id;

  perform public.log_audit(v_booking.hotel_id, 'guest_renew_charge_pin', 'booking', v_booking.id::text,
    jsonb_build_object('code', v_booking.code, 'delivery', 'guest_renewal',
                       'renewal_number', v_booking.guest_pin_renewals_count + 1));

  return v_pin;
end;
$$;

comment on function public.guest_renew_charge_pin(uuid) is
  'Renovación del PIN de cargo por el huésped (token de Mi estadía): rota el código y lo devuelve para mostrarlo una sola vez. Tope 5, cooldown 60s, interruptor por hotel (default on).';

revoke all on function public.guest_renew_charge_pin(uuid) from public, anon;
grant execute on function public.guest_renew_charge_pin(uuid) to anon, authenticated;

-- ===========================================================================
-- Reemisión de recepción (0111): al reemitir, el contador del huésped vuelve
-- a 0 y se limpia la última renovación.
-- ===========================================================================
create or replace function public.reissue_charge_pin(p_booking_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_pin     text;
  v_reason  text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select id, hotel_id, code, status into v_booking
  from public.bookings where id = p_booking_id for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_hotel_member(v_booking.hotel_id)
          and public.has_permission(v_booking.hotel_id, 'reception', 'operate')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  if v_booking.status <> 'checked_in' then
    raise exception 'El código se reemite solo con huéspedes en casa' using errcode = 'check_violation';
  end if;
  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 200 then
    raise exception 'Indicá el motivo de la reemisión (entre 3 y 200 caracteres)' using errcode = 'check_violation';
  end if;

  v_pin := public._new_charge_pin();
  update public.bookings
     set charge_pin_hash = encode(sha256(convert_to(v_booking.id::text || ':' || v_pin, 'UTF8')), 'hex'),
         charge_pin_failed_attempts = 0,
         charge_pin_locked_at = null,
         charge_pin_pending = v_pin,
         charge_pin_pending_at = now(),
         guest_pin_renewals_count = 0,
         guest_pin_last_renewed_at = null
   where id = v_booking.id;

  perform public.log_audit(
    v_booking.hotel_id, 'issue_charge_pin', 'booking', v_booking.id::text,
    jsonb_build_object('code', v_booking.code, 'reissued', true, 'reason', v_reason, 'delivery', 'mi_estadia')
  );
end;
$$;

comment on function public.reissue_charge_pin(uuid, text) is
  'Reemisión del PIN de cargo con motivo (solo checked_in, reception.operate). El PIN no vuelve al empleado; recepción lo ve una vez en Mi Estadía del huésped. Reinicia el contador de renovaciones del huésped.';

revoke all on function public.reissue_charge_pin(uuid, text) from public, anon;
grant execute on function public.reissue_charge_pin(uuid, text) to authenticated;

-- ===========================================================================
-- Portal del huésped (0135 + datos de renovación para pintar la pantalla)
-- ===========================================================================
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
         b.status, b.total_cents, b.deposit_cents, b.charge_pin_hash,
         b.guest_pin_renewals_count, b.guest_pin_last_renewed_at,
         h.name as hotel_name, h.slug as hotel_slug, h.timezone, h.settings, h.contact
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
      'created_at', c.created_at,
       'one_time_code_id', c.one_time_code_id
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
      'guest_portal_layout', v_booking.settings -> 'guest_portal_layout',
      'one_time_charge_codes_enabled', coalesce(nullif(v_booking.settings->>'one_time_charge_codes_enabled', '')::boolean, false),
      'one_time_charge_code_ttl_minutes', case when v_booking.settings->>'one_time_charge_code_ttl_minutes' ~ '^[0-9]+$' then (v_booking.settings->>'one_time_charge_code_ttl_minutes')::integer else 120 end,
      'one_time_charge_code_max_cents', case when v_booking.settings->>'one_time_charge_code_max_cents' ~ '^[0-9]+$' then (v_booking.settings->>'one_time_charge_code_max_cents')::integer else null end,
      'guest_pin_renewal_enabled', coalesce(nullif(v_booking.settings->>'guest_pin_renewal_enabled', '')::boolean, true),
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
      'guest_pin_renewals_count', v_booking.guest_pin_renewals_count,
      'guest_pin_last_renewed_at', v_booking.guest_pin_last_renewed_at,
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
  'Portal del huésped por token: reserva (incl. has_charge_pin, renovaciones del PIN y guest_portal_layout), wifi solo en estadía, consumos y saldo. Vence 7 días tras el check-out.';

revoke all on function public.guest_portal_info(uuid) from public;
grant execute on function public.guest_portal_info(uuid) to anon, authenticated;
