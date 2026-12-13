-- 0109 · Pase de check-in condicionado y «paga en el hotel» (D-186, C1, D, H1, H6; paso 5)
--
-- El QR del pase se habilita solo si la reserva está confirmada (o en casa) y:
--   * tiene acreditada la seña guardada en la reserva (deposit_cents, reservas web), o
--   * no tiene seña guardada (reservas manuales) y hay al menos un pago registrado
--     (PROVISORIO hasta el módulo de tarifas, A-47), o
--   * el hotel permite pagar en el hotel (settings.pay_at_hotel_allowed), o
--   * un encargado (bookings.authorize) marcó la reserva «paga en el hotel», con motivo.
-- Se calcula en la base y lo leen el pase público y el panel. Cancelada, vencida,
-- no-show o finalizada: el pase no vale (Recepción tampoco la encuentra por código).

alter table public.bookings
  add column pay_at_hotel boolean not null default false,
  add column pay_at_hotel_reason text check (pay_at_hotel_reason is null or char_length(pay_at_hotel_reason) <= 200),
  add column pay_at_hotel_set_by uuid,
  add column pay_at_hotel_set_at timestamptz;

comment on column public.bookings.pay_at_hotel is
  'Excepción auditada: la reserva paga en el hotel y su pase se habilita sin seña. Solo set_booking_pay_at_hotel.';

grant select (pay_at_hotel, pay_at_hotel_reason, pay_at_hotel_set_by, pay_at_hotel_set_at)
  on public.bookings to authenticated;

-- Estado del pase. Interna: la usan web_checkin_info y booking_pass_status.
create or replace function public._booking_pass_status(p_booking_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_booking record;
  v_paid integer;
  v_required integer;
  v_hotel_allows boolean;
  v_status_ok boolean;
  v_paid_ok boolean;
  v_reason text;
begin
  select b.id, b.status, b.deposit_cents, b.pay_at_hotel, h.settings
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.id = p_booking_id;
  if not found then
    return jsonb_build_object('ready', false, 'reason', 'not_found');
  end if;

  v_paid := coalesce((select sum(p.amount_cents) from public.payments p where p.booking_id = p_booking_id), 0)::integer;
  v_required := case when coalesce(v_booking.deposit_cents, 0) > 0 then v_booking.deposit_cents else 1 end;
  v_hotel_allows := coalesce(v_booking.settings->>'pay_at_hotel_allowed', 'false') = 'true';
  v_status_ok := v_booking.status in ('confirmed', 'checked_in');
  v_paid_ok := v_booking.pay_at_hotel or v_hotel_allows or v_paid >= v_required;

  v_reason := case
    when v_booking.status in ('cancelled', 'expired', 'no_show') then 'closed'
    when v_booking.status = 'checked_out' then 'finished'
    when v_booking.status = 'pending' then 'pending_confirmation'
    when not v_paid_ok then 'payment_missing'
    else null
  end;

  return jsonb_build_object(
    'ready', v_status_ok and v_paid_ok,
    'reason', v_reason,
    'paid_cents', v_paid,
    'deposit_cents', v_booking.deposit_cents,
    'pay_at_hotel', v_booking.pay_at_hotel,
    'hotel_pay_at_hotel', v_hotel_allows
  );
end;
$$;

revoke all on function public._booking_pass_status(uuid) from public, anon, authenticated;

-- Para el panel: miembros con bookings.view.
create or replace function public.booking_pass_status(p_booking_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hotel_id uuid;
begin
  select hotel_id into v_hotel_id from public.bookings where id = p_booking_id;
  if v_hotel_id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_hotel_member(v_hotel_id) and public.has_permission(v_hotel_id, 'bookings', 'view')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  return public._booking_pass_status(p_booking_id);
end;
$$;

revoke all on function public.booking_pass_status(uuid) from public, anon;
grant execute on function public.booking_pass_status(uuid) to authenticated;

-- Excepción por reserva: la marca o la quita un encargado, siempre con motivo.
create or replace function public.set_booking_pay_at_hotel(p_booking_id uuid, p_enabled boolean, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking record;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select id, hotel_id, status, pay_at_hotel into v_booking
  from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_hotel_member(v_booking.hotel_id)
          and public.has_permission(v_booking.hotel_id, 'bookings', 'authorize')) then
    raise exception 'Solo un encargado puede marcar «paga en el hotel»' using errcode = 'insufficient_privilege';
  end if;
  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 200 then
    raise exception 'Indicá el motivo (entre 3 y 200 caracteres)' using errcode = 'check_violation';
  end if;
  if v_booking.status not in ('pending', 'confirmed', 'checked_in') then
    raise exception 'La reserva ya no admite cambios' using errcode = 'check_violation';
  end if;
  if v_booking.pay_at_hotel = coalesce(p_enabled, false) then
    return public._booking_pass_status(p_booking_id);
  end if;

  update public.bookings
     set pay_at_hotel = coalesce(p_enabled, false),
         pay_at_hotel_reason = v_reason,
         pay_at_hotel_set_by = auth.uid(),
         pay_at_hotel_set_at = now()
   where id = p_booking_id;

  perform public.log_audit(
    v_booking.hotel_id,
    case when coalesce(p_enabled, false) then 'pay_at_hotel_on' else 'pay_at_hotel_off' end,
    'booking', p_booking_id::text,
    jsonb_build_object('reason', v_reason)
  );
  return public._booking_pass_status(p_booking_id);
end;
$$;

revoke all on function public.set_booking_pay_at_hotel(uuid, boolean, text) from public, anon;
grant execute on function public.set_booking_pay_at_hotel(uuid, boolean, text) to authenticated;

-- Opción del hotel (Configuración y paso 3 del asistente).
create or replace function public.set_hotel_pay_at_hotel(p_hotel_id uuid, p_allowed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.hotels where id = p_hotel_id) then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;
  if not (public.is_hotel_member(p_hotel_id) and public.has_permission(p_hotel_id, 'settings', 'manage')) then
    raise exception 'Permiso insuficiente para administrar la configuración' using errcode = 'insufficient_privilege';
  end if;
  update public.hotels
     set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('pay_at_hotel_allowed', coalesce(p_allowed, false))
   where id = p_hotel_id;
  perform public.log_audit(p_hotel_id, 'update', 'hotel_pay_at_hotel', p_hotel_id::text,
                           jsonb_build_object('allowed', coalesce(p_allowed, false)));
end;
$$;

revoke all on function public.set_hotel_pay_at_hotel(uuid, boolean) from public, anon;
grant execute on function public.set_hotel_pay_at_hotel(uuid, boolean) to authenticated;

-- Envío del pase: email (simulado sin proveedor) o WhatsApp manual (wa.me). Queda auditado con el canal.
create or replace function public.record_pass_delivery(p_booking_id uuid, p_channel text, p_simulated boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hotel_id uuid;
begin
  select hotel_id into v_hotel_id from public.bookings where id = p_booking_id;
  if v_hotel_id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_hotel_member(v_hotel_id) and public.has_permission(v_hotel_id, 'bookings', 'view')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  if p_channel not in ('email', 'whatsapp') then
    raise exception 'Canal inválido' using errcode = 'check_violation';
  end if;
  perform public.log_audit(v_hotel_id, 'pass_sent', 'booking', p_booking_id::text,
                           jsonb_build_object('channel', p_channel, 'simulated', coalesce(p_simulated, true)));
end;
$$;

revoke all on function public.record_pass_delivery(uuid, text, boolean) from public, anon;
grant execute on function public.record_pass_delivery(uuid, text, boolean) to authenticated;

-- Pase público: suma el estado del pase y la seña esperada.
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
         b.status, b.total_cents, b.checkin_completed_at, b.deposit_cents,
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
      'deposit_cents', v_booking.deposit_cents,
      'completed', v_booking.checkin_completed_at is not null
    ),
    'document', jsonb_build_object(
      'required', coalesce((v_booking.settings->>'checkin_document_required')::boolean, false),
      'label', coalesce(nullif(v_booking.settings->>'checkin_document_label', ''), 'DNI')
    ),
    'guests', v_guests,
    -- Pase (D-186): el QR solo se muestra si la base lo habilita.
    'pass', public._booking_pass_status(v_booking.id)
  );
end;
$$;

revoke all on function public.web_checkin_info(uuid) from public;
grant execute on function public.web_checkin_info(uuid) to anon, authenticated;
