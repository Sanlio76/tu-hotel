-- 0132 · Paquete 26, paso M1: layout por bloques del portal «Mi estadía»
-- El hotel guarda su layout (páginas y bloques) en
-- hotels.settings.guest_portal_layout, con el mismo patrón de 0129:
-- settings.manage, miembro del hotel y auditoría SIN guardar el contenido.
-- guest_portal_info suma el layout al objeto del hotel (jsonb crudo o null).
--
-- IMPORTANTE: migración preparada el 15/12/2026 y todavía NO aplicada en
-- ningún entorno remoto. Aplicarla requiere aviso/autorización del responsable.

create or replace function public.set_hotel_guest_portal_layout(
  p_hotel_id uuid,
  p_layout   jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id  uuid;
  v_pages     integer;
  v_blocks    integer;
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

  if octet_length(coalesce(p_layout::text, '')) > 61440 then
    raise exception 'Datos demasiado largos' using errcode = 'check_violation';
  end if;

  if p_layout is null
     or jsonb_typeof(p_layout) <> 'object'
     or (p_layout ->> 'v') is distinct from '1'
     or jsonb_typeof(p_layout -> 'pages') <> 'array' then
    raise exception 'Formato de layout inválido (se espera {v:1, pages:[...]})'
      using errcode = 'check_violation';
  end if;

  v_pages := jsonb_array_length(p_layout -> 'pages');
  if v_pages < 1 or v_pages > 5 then
    raise exception 'El layout debe tener entre 1 y 5 páginas' using errcode = 'check_violation';
  end if;

  select coalesce(sum(case when jsonb_typeof(pg -> 'blocks') = 'array'
                           then jsonb_array_length(pg -> 'blocks') else 0 end), 0)::integer
    into v_blocks
    from jsonb_array_elements(p_layout -> 'pages') pg;

  update public.hotels
  set settings = coalesce(settings, '{}'::jsonb)
    || jsonb_build_object('guest_portal_layout', p_layout)
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'settings', p_hotel_id::text,
    jsonb_build_object(
      'guest_portal_pages', v_pages,
      'guest_portal_blocks', v_blocks
    )
  );
end;
$$;

comment on function public.set_hotel_guest_portal_layout(uuid, jsonb) is
  'Guarda el layout por bloques del portal «Mi estadía» (máx. 60 KB). settings.manage. Audita sin guardar el contenido.';

revoke all on function public.set_hotel_guest_portal_layout(uuid, jsonb) from public, anon;
grant execute on function public.set_hotel_guest_portal_layout(uuid, jsonb) to authenticated;

-- Portal del huésped: suma guest_portal_layout al hotel (0129/0130/0131 igual).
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
      'guest_portal_layout', v_booking.settings -> 'guest_portal_layout',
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
  'Portal del huésped por token: reserva (incl. has_charge_pin y guest_portal_layout), wifi solo en estadía, consumos y saldo. Vence 7 días tras el check-out.';

revoke all on function public.guest_portal_info(uuid) from public;
grant execute on function public.guest_portal_info(uuid) to anon, authenticated;
