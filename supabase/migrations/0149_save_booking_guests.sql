-- 0149 — Guardar las personas de una reserva desde Recepción por RPC.
--
-- Problema: `saveBookingGuests` escribía en `booking_guests` con el cliente
-- admin/service-role (la RLS de la tabla no permite INSERT directo desde la
-- sesión): verificaba sesión, membresía, permiso y pertenencia en la acción,
-- pero (a) la escritura salteaba la base como barrera, (b) no chequeaba el
-- estado de la reserva (aceptaba canceladas/vencidas/no-show/finalizadas) y
-- (c) no dejaba auditoría de quién cambió datos personales.
--
-- Solución: una sola RPC `save_booking_guests(hotel, reserva, personas jsonb)`
-- security definer que valida sesión, membresía activa, permiso
-- `reception.operate`, módulo de Recepción habilitado (has_permission no lo
-- verifica; en la app lo cubre requirePermission/isModuleEnabled),
-- pertenencia de la reserva al hotel y su estado; valida
-- el payload completo (cantidad, posiciones, largos alineados al check-in web:
-- nombre <= 120, documento <= 40) ANTES de escribir y aplica todo en UNA
-- transacción (la función corre en una sola transacción: ante cualquier error
-- no queda nada a medias). Conserva el comportamiento actual de la acción:
-- insert o update por posición, `document_type='dni'` al insertar, conservar
-- nombre/documento previos si lo enviado no alcanza (nombre < 2 o sin
-- documento), y al insertar sin nombre válido la posición 1 toma el titular de
-- la ficha y el resto "Persona N" (así el control de llegadas existe siempre).
-- Audita actor/hotel/reserva/posiciones tocadas (solo si escribió algo),
-- SIN nombres ni documentos. Documento corto: sin rechazo nuevo (regla
-- original de la acción); solo se explicita el tope de largo en 40.
--
-- Solo admite reservas `confirmed` o `checked_in` (las mismas que
-- `set_booking_guest_arrival`, 0053). Rechaza `pending`, `cancelled`,
-- `expired`, `no_show` y `checked_out` con mensaje claro en español.

create or replace function public.save_booking_guests(
  p_hotel_id   uuid,
  p_booking_id uuid,
  p_guests     jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking    record;
  v_titular    text;
  v_expected   integer;
  v_count      integer;
  v_item       jsonb;
  v_pos_text   text;
  v_pos        integer;
  v_name       text;
  v_doc        text;
  v_positions  integer[] := '{}';
  v_names      text[] := '{}';
  v_docs       text[] := '{}';
  v_seen       integer[] := '{}';
  v_existing   record;
  v_touched    integer[] := '{}';
  i            integer;
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión para guardar las personas' using errcode = 'insufficient_privilege';
  end if;

  if p_hotel_id is null or not public.is_hotel_member(p_hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(p_hotel_id, 'reception', 'operate') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  -- Módulo habilitado: `has_permission` no lo verifica (en la app lo hace
  -- `requirePermission` con `isModuleEnabled`): si el hotel está configurado
  -- (`modules_configured`), el módulo `reception` debe figurar en
  -- `enabled_modules`; sin configurar, todos están habilitados.
  if coalesce((select (h.settings->>'modules_configured')::boolean
               from public.hotels h where h.id = p_hotel_id), false)
     and not exists (
       select 1 from public.hotels h
       where h.id = p_hotel_id and 'reception' = any (h.enabled_modules)
     ) then
    raise exception 'El módulo de Recepción no está habilitado para este hotel'
      using errcode = 'insufficient_privilege';
  end if;

  if p_booking_id is null then
    raise exception 'Reserva inválida' using errcode = 'check_violation';
  end if;

  if p_guests is null or jsonb_typeof(p_guests) <> 'array' then
    raise exception 'Datos de personas inválidos' using errcode = 'check_violation';
  end if;

  select b.id, b.code, b.hotel_id, b.status, b.adults, b.children, b.guest_id
    into v_booking
  from public.bookings b
  where b.id = p_booking_id
    and b.hotel_id = p_hotel_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if v_booking.status not in ('confirmed', 'checked_in') then
    raise exception 'La reserva está % y no admite cambios de personas', case v_booking.status
        when 'pending' then 'pendiente de pago'
        when 'cancelled' then 'cancelada'
        when 'expired' then 'vencida'
        when 'no_show' then 'marcada como no-show'
        when 'checked_out' then 'finalizada'
        else v_booking.status
      end
      using errcode = 'check_violation';
  end if;

  v_expected := least(
    20,
    greatest(1, coalesce(v_booking.adults, 1) + coalesce(v_booking.children, 0))
  );

  v_count := jsonb_array_length(p_guests);
  if v_count < 1 or v_count > v_expected then
    raise exception 'La reserva es para % personas: enviá entre 1 y % posiciones',
      v_expected, v_expected using errcode = 'check_violation';
  end if;

  select trim(g.full_name) into v_titular
  from public.guests g
  where g.id = v_booking.guest_id;

  -- Validación completa del payload antes de escribir nada (atomicidad).
  for v_item in select * from jsonb_array_elements(p_guests) loop
    v_pos_text := trim(coalesce(v_item->>'position', ''));

    if v_pos_text !~ '^-?[0-9]{1,3}$' then
      raise exception 'Posición de persona inválida' using errcode = 'check_violation';
    end if;
    v_pos := v_pos_text::integer;

    if v_pos < 1 or v_pos > v_expected then
      raise exception 'La reserva es para % personas: posición % inválida',
        v_expected, v_pos using errcode = 'check_violation';
    end if;

    if v_pos = any (v_seen) then
      raise exception 'Posición duplicada: %', v_pos using errcode = 'check_violation';
    end if;
    v_seen := array_append(v_seen, v_pos);

    v_name := trim(coalesce(v_item->>'full_name', ''));
    if char_length(v_name) > 120 then
      raise exception 'El nombre de la persona % es demasiado largo', v_pos
        using errcode = 'check_violation';
    end if;

    v_doc := nullif(trim(coalesce(v_item->>'document_number', '')), '');
    -- Sin rechazo nuevo por documento corto: se copia la regla original de la
    -- acción (todo documento no vacío se intentaba guardar). El único tope
    -- explícito es el largo máximo (40, como el check-in web); el mínimo de
    -- la tabla (3..40, 0053) sigue siendo la barrera final, igual que antes.
    if v_doc is not null and char_length(v_doc) > 40 then
      raise exception 'El documento de la persona % es demasiado largo', v_pos
        using errcode = 'check_violation';
    end if;

    v_positions := array_append(v_positions, v_pos);
    v_names := array_append(v_names, v_name);
    v_docs := array_append(v_docs, v_doc);
  end loop;

  -- Aplicación por posición (todo en la misma transacción).
  for i in 1 .. coalesce(cardinality(v_positions), 0) loop
    v_pos := v_positions[i];
    v_name := v_names[i];
    v_doc := v_docs[i];

    select g.id, g.full_name, g.document_number
      into v_existing
    from public.booking_guests g
    where g.booking_id = v_booking.id
      and g.position = v_pos;

    if v_existing.id is not null then
      -- Con fila previa: solo se escribe si llega nombre válido o documento;
      -- lo que no alcanza conserva el valor actual (comportamiento actual).
      if char_length(v_name) >= 2 or v_doc is not null then
        update public.booking_guests
        set full_name       = case when char_length(v_name) >= 2 then v_name else v_existing.full_name end,
            document_number = coalesce(v_doc, v_existing.document_number)
        where id = v_existing.id;
        v_touched := array_append(v_touched, v_pos);
      end if;
    else
      insert into public.booking_guests
        (hotel_id, booking_id, position, full_name, document_type, document_number)
      values (
        v_booking.hotel_id,
        v_booking.id,
        v_pos,
        case
          when char_length(v_name) >= 2 then v_name
          when v_pos = 1 and v_titular is not null and char_length(v_titular) >= 2 then v_titular
          else 'Persona ' || v_pos
        end,
        'dni',
        v_doc
      );
      v_touched := array_append(v_touched, v_pos);
    end if;
  end loop;

  -- Auditoría sin datos personales: actor (auth.uid()), hotel, reserva,
  -- código y posiciones efectivamente escritas. Sin escritura, sin auditoría.
  if coalesce(cardinality(v_touched), 0) > 0 then
    perform public.log_audit(
      p_hotel_id, 'booking_guests_updated', 'booking', p_booking_id::text,
      jsonb_build_object(
        'code', v_booking.code,
        'positions', to_jsonb(v_touched),
        'count', cardinality(v_touched)
      )
    );
  end if;
end;
$$;

comment on function public.save_booking_guests(uuid, uuid, jsonb) is
  'Guarda las personas de una reserva desde Recepción (reemplaza la escritura con service-role de la acción). Valida sesión, membresía, permiso reception.operate y estado; audita sin datos personales.';

revoke all on function public.save_booking_guests(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_booking_guests(uuid, uuid, jsonb) to authenticated;
