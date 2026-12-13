-- 0113 · Recepción: no-show con motivo y deshacer, check-out «Por limpiar» y
-- cargo por daño posterior al check-out (D-190; H20; paso 8 del plan 12/12).
--
-- Compatible con el código ya publicado (lección del paso 7): mark_no_show(uuid)
-- y check_out_booking(uuid, text) conservan su firma; las pantallas nuevas usan
-- funciones nuevas. El no-show de un clic se retira cuando se publique este paso
-- (BACKLOG).
--
-- 1) mark_no_show_with_reason(reserva, motivo): confirmada → no-show, con motivo.
-- 2) undo_no_show(reserva, motivo): vuelve a confirmada si sus habitaciones siguen
--    libres (sin otra reserva ni bloqueo) y la salida no pasó.
-- 3) check_out_booking deja «Por limpiar» la habitación del último tramo, salvo
--    que el hotel lo desactive (settings.checkout_marks_dirty = false).
-- 4) add_post_checkout_charge: cargo por daño a una cuenta finalizada, dentro de
--    settings.post_checkout_charge_days días (7 por defecto), con permiso de
--    encargado (charges.authorize), motivo e incidencia de una habitación de la
--    reserva.

-- ===========================================================================
-- 1) No-show con motivo
-- ===========================================================================
create or replace function public.mark_no_show_with_reason(p_booking_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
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
  if v_booking.status <> 'confirmed' then
    raise exception 'Solo se puede marcar no-show una reserva confirmada' using errcode = 'check_violation';
  end if;
  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 300 then
    raise exception 'Indicá el motivo del no-show (entre 3 y 300 caracteres)' using errcode = 'check_violation';
  end if;

  update public.bookings set status = 'no_show' where id = p_booking_id;
  update public.booking_rooms set status = 'cancelled' where booking_id = p_booking_id;

  perform public.log_audit(v_booking.hotel_id, 'no_show', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'from', v_booking.status, 'to', 'no_show',
                       'reason', v_reason));
end;
$$;

revoke all on function public.mark_no_show_with_reason(uuid, text) from public, anon;
grant execute on function public.mark_no_show_with_reason(uuid, text) to authenticated;

-- ===========================================================================
-- 2) Deshacer no-show
-- ===========================================================================
create or replace function public.undo_no_show(p_booking_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_reason  text := nullif(btrim(coalesce(p_reason, '')), '');
  v_today   date;
  v_taken   text;
begin
  select id, hotel_id, code, status, check_out into v_booking
  from public.bookings where id = p_booking_id for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_hotel_member(v_booking.hotel_id)
          and public.has_permission(v_booking.hotel_id, 'reception', 'operate')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  if v_booking.status <> 'no_show' then
    raise exception 'Solo se puede deshacer una reserva marcada como no-show' using errcode = 'check_violation';
  end if;
  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 300 then
    raise exception 'Indicá el motivo para deshacer el no-show (entre 3 y 300 caracteres)' using errcode = 'check_violation';
  end if;

  v_today := public._hotel_today(v_booking.hotel_id);
  if v_booking.check_out <= v_today then
    raise exception 'La estadía ya terminó: no se puede deshacer el no-show' using errcode = 'check_violation';
  end if;

  -- ¿Alguna de sus habitaciones se volvió a vender o se bloqueó en esas fechas?
  select string_agg(distinct r.code, ', ') into v_taken
  from public.booking_rooms br
  join public.rooms r on r.id = br.room_id
  where br.booking_id = p_booking_id
    and (
      exists (
        select 1 from public.booking_rooms o
        where o.room_id = br.room_id
          and o.booking_id <> p_booking_id
          and o.status <> 'cancelled'
          and o.check_in < br.check_out and br.check_in < o.check_out
      )
      or exists (
        select 1 from public.room_blocks b
        where b.room_id = br.room_id
          and b.check_in < br.check_out and br.check_in < b.check_out
      )
    );
  if v_taken is not null then
    raise exception 'No se puede deshacer: la habitación % ya se volvió a vender o está bloqueada en esas fechas', v_taken
      using errcode = 'check_violation';
  end if;

  update public.booking_rooms set status = 'confirmed' where booking_id = p_booking_id;
  update public.bookings set status = 'confirmed' where id = p_booking_id;

  perform public.log_audit(v_booking.hotel_id, 'undo_no_show', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'from', 'no_show', 'to', 'confirmed', 'reason', v_reason));
end;
$$;

revoke all on function public.undo_no_show(uuid, text) from public, anon;
grant execute on function public.undo_no_show(uuid, text) to authenticated;

-- ===========================================================================
-- 3) Check-out: la habitación queda «Por limpiar» (configurable)
-- ===========================================================================
create or replace function public.check_out_booking(
  p_booking_id     uuid,
  p_balance_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_balance integer;
  v_today   date;
  v_dirty   boolean;
begin
  select b.id, b.hotel_id, b.code, b.status, h.settings into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.id = p_booking_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(v_booking.hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(v_booking.hotel_id, 'reception', 'operate') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_booking.status <> 'checked_in' then
    raise exception 'Solo se puede hacer check-out de una reserva en curso'
      using errcode = 'check_violation';
  end if;

  v_balance := public.booking_balance(p_booking_id);
  if v_balance > 0 and char_length(trim(coalesce(p_balance_reason, ''))) < 2 then
    raise exception 'Queda un saldo pendiente. Escribí el motivo para continuar igual con el check-out.'
      using errcode = 'check_violation';
  end if;

  -- Habitación del tramo en curso o que termina hoy (antes de liberar las líneas).
  v_today := public._hotel_today(v_booking.hotel_id);
  v_dirty := coalesce((v_booking.settings->>'checkout_marks_dirty')::boolean, true);
  if v_dirty then
    update public.rooms r
       set clean_status = 'dirty'
     where r.id in (
       select br.room_id from public.booking_rooms br
        where br.booking_id = p_booking_id
          and br.status <> 'cancelled'
          and br.check_in <= v_today
          and br.check_out >= v_today
     );
  end if;

  update public.bookings set status = 'checked_out' where id = p_booking_id;
  update public.booking_rooms set status = 'cancelled' where booking_id = p_booking_id;

  perform public.log_audit(v_booking.hotel_id, 'check_out', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'from', v_booking.status, 'to', 'checked_out',
                       'room_marked_dirty', v_dirty));

  if v_balance > 0 then
    perform public.log_audit(
      v_booking.hotel_id, 'check_out_with_balance', 'booking', p_booking_id::text,
      jsonb_build_object('code', v_booking.code, 'balance_cents', v_balance,
                         'reason', trim(p_balance_reason))
    );
  end if;
end;
$$;

comment on function public.check_out_booking(uuid, text) is
  'Check-out con saldo controlado (0072) y habitación «Por limpiar» salvo settings.checkout_marks_dirty = false (0113).';

-- ===========================================================================
-- 4) Cargo por daño posterior al check-out
-- ===========================================================================
alter table public.booking_charges
  add column post_checkout boolean not null default false,
  add column maintenance_ticket_id uuid references public.maintenance_tickets (id) on delete set null,
  add column charge_reason text check (char_length(charge_reason) <= 300);

create or replace function public.add_post_checkout_charge(
  p_booking_id   uuid,
  p_description  text,
  p_amount_cents integer,
  p_reason       text,
  p_ticket_id    uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking    record;
  v_ticket     record;
  v_reason     text := nullif(btrim(coalesce(p_reason, '')), '');
  v_desc       text := nullif(btrim(coalesce(p_description, '')), '');
  v_days       integer;
  v_checkout   timestamptz;
  v_charge_id  uuid;
begin
  select b.id, b.hotel_id, b.code, b.status, h.settings into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.id = p_booking_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_hotel_member(v_booking.hotel_id)
          and public.has_permission(v_booking.hotel_id, 'charges', 'authorize')) then
    raise exception 'Un cargo posterior al check-out lo carga un encargado' using errcode = 'insufficient_privilege';
  end if;
  if v_booking.status <> 'checked_out' then
    raise exception 'El cargo posterior es solo para cuentas finalizadas (check-out hecho)' using errcode = 'check_violation';
  end if;
  if v_desc is null or char_length(v_desc) < 2 or char_length(v_desc) > 200 then
    raise exception 'Indicá el concepto del cargo' using errcode = 'check_violation';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 or p_amount_cents > 100000000 then
    raise exception 'El importe tiene que ser mayor a cero' using errcode = 'check_violation';
  end if;
  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 300 then
    raise exception 'Indicá el motivo del cargo (entre 3 y 300 caracteres)' using errcode = 'check_violation';
  end if;

  v_days := coalesce(nullif(v_booking.settings->>'post_checkout_charge_days', '')::integer, 7);
  select max(a.created_at) into v_checkout
  from public.audit_log a
  where a.hotel_id = v_booking.hotel_id
    and a.entity = 'booking' and a.entity_id = p_booking_id::text and a.action = 'check_out';
  if v_checkout is null or now() > v_checkout + make_interval(days => v_days) then
    raise exception 'Pasaron más de % días desde el check-out: el cargo posterior ya no se permite', v_days
      using errcode = 'check_violation';
  end if;

  select t.id, t.hotel_id, t.room_id into v_ticket
  from public.maintenance_tickets t where t.id = p_ticket_id;
  if v_ticket.id is null or v_ticket.hotel_id <> v_booking.hotel_id then
    raise exception 'Elegí la incidencia que respalda el cargo' using errcode = 'check_violation';
  end if;
  if v_ticket.room_id is null or not exists (
    select 1 from public.booking_rooms br
    where br.booking_id = p_booking_id and br.room_id = v_ticket.room_id
  ) then
    raise exception 'La incidencia tiene que ser de una habitación de esta reserva' using errcode = 'check_violation';
  end if;

  insert into public.booking_charges
    (hotel_id, booking_id, source, description, amount_cents, created_by,
     post_checkout, maintenance_ticket_id, charge_reason)
  values
    (v_booking.hotel_id, p_booking_id, 'manual', v_desc, p_amount_cents, auth.uid(),
     true, v_ticket.id, v_reason)
  returning id into v_charge_id;

  perform public.log_audit(v_booking.hotel_id, 'post_checkout_charge', 'booking_charge', v_charge_id::text,
    jsonb_build_object('booking', v_booking.code, 'amount_cents', p_amount_cents,
                       'reason', v_reason, 'maintenance_ticket_id', v_ticket.id));
  return v_charge_id;
end;
$$;

revoke all on function public.add_post_checkout_charge(uuid, text, integer, text, uuid) from public, anon;
grant execute on function public.add_post_checkout_charge(uuid, text, integer, text, uuid) to authenticated;

-- Reglas de Recepción del hotel (Configuración).
create or replace function public.set_hotel_reception_rules(
  p_hotel_id uuid,
  p_checkout_marks_dirty boolean,
  p_post_checkout_days integer
)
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
  if p_post_checkout_days is null or p_post_checkout_days < 0 or p_post_checkout_days > 60 then
    raise exception 'Los días para cargos posteriores van de 0 a 60' using errcode = 'check_violation';
  end if;
  update public.hotels
     set settings = coalesce(settings, '{}'::jsonb)
       || jsonb_build_object('checkout_marks_dirty', coalesce(p_checkout_marks_dirty, true),
                             'post_checkout_charge_days', p_post_checkout_days)
   where id = p_hotel_id;
  perform public.log_audit(p_hotel_id, 'update', 'hotel_reception_rules', p_hotel_id::text,
    jsonb_build_object('checkout_marks_dirty', coalesce(p_checkout_marks_dirty, true),
                       'post_checkout_charge_days', p_post_checkout_days));
end;
$$;

revoke all on function public.set_hotel_reception_rules(uuid, boolean, integer) from public, anon;
grant execute on function public.set_hotel_reception_rules(uuid, boolean, integer) to authenticated;

-- El permiso de encargado de cargos ahora también cubre el cargo posterior al check-out.
update public.permissions
   set description = 'Autorizar anulaciones de cargos y cargos posteriores al check-out'
 where module = 'charges' and action = 'authorize';
