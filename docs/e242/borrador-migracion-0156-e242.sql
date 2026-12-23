-- ===========================================================================
-- BORRADOR E.242 — Solicitud pendiente NO bloqueante + apartado de 30 minutos
-- al tocar «Pagar online» + pago tardío registrado (D-323/D-324).
-- Número de migración asignado: 0156. La 0155 quedó reservada por el cierre
-- urgente de confirm_web_payment (solo service_role, en su propia rama);
-- esta migración recrea esa misma función y debe repetir ese cierre.
--
-- *** NO APLICAR TAL CUAL. ***Archivo de planificación: vive en docs/e242/,
-- FUERA de supabase/migrations/, así el runner de migraciones no lo aplica.
-- Cuando el responsable autorice implementar, este texto se copia a
-- supabase/migrations/0156_*.sql, se contrasta función por función contra
-- las definiciones vigentes listadas abajo, se prueba en la base local de
-- tests y en staging, y recién ahí se aplica a la remota con respaldo
-- previo. Ver docs/30_PLAN_E242_*.md (decisiones 1-8 aceptadas el
-- 23/12/2026 con máximo 3 apartados por solicitud).
--
-- Definiciones vigentes en las que se basa cada reemplazo (confirmadas en el
-- relevamiento del 23/12/2026, sin aplicar nada):
--   * Restricción de exclusión ......... 0013_booking_rooms.sql:24-30
--   * expire_pending_bookings .......... 0016 + grants finales de 0037/0044
--   * expire_pending_bookings_for_hotel  0037:307-350 (+ grants 0151:36-37)
--   * category_availability ............ 0021 (única definición)
--   * public_category_quotes ........... 0122:17-68 (última)
--   * public_category_quote ............ 0137:520-567 (última)
--   * create_booking (panel) ........... 0127:909-1118 (última)
--   * create_web_booking_server ........ 0127:1122-1368 (última)
--   * move_booking_room ................ 0127:1370-1563 (última)
--   * confirm_booking .................. 0018 (única definición)
--   * cancel_booking ................... 0018 (única definición)
--   * transfer_booking_room ............ 0110 (única definición)
--   * maintenance_ticket_conflicts ..... 0108:195-232 (última)
--   * confirm_web_payment .............. 0136:69-131 (última)
-- Sin cambio (revisadas): validate_booking_rules (0119, solo reglas de
-- estadía), room_occupancy (0059, devuelve status para mostrar; la pantalla
-- decide colores) y panel_booking_quote (0137, solo precios, sin disponibilidad).
--
-- Idea central (D-323 + D-324):
--   * Una solicitud `pending` SIN apartado no retiene la habitación: no
--     cuenta como ocupada en disponibilidad, cotización ni exclusión.
--   * Al tocar «Pagar online», `start_web_payment_hold` aparta la solicitud
--     por 30 minutos (tope: su propio vencimiento general). Recién entonces
--     sus líneas bloquean, igual que una confirmada, hasta que paga (confirma),
--     vence el apartado (se libera el apartado, no la solicitud) o vence la
--     solicitud completa.
--   * La primera confirmación/pago gana. La otra solicitud sigue pendiente
--     sin apartado hasta su vencimiento general o hasta que el hotel la
--     coordine a mano (y ahí también se re-chequea).
--   * Todo pago aprobado que llega tarde (apartado vencido, solicitud
--     vencida/cancelada, o habitación ya ocupada al acreditarse) queda
--     REGISTRADO y la reserva marcada para revisión (DEVOLUCIÓN), nunca
--     confirmado en silencio ni perdido: ver `late_payment_review`.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1) Columnas nuevas
-- ---------------------------------------------------------------------------
-- bookings.hold_started_at / hold_expires_at: ventana del apartado de pago
-- (30 min desde el toque de «Pagar online»); NULL si no hay apartado vigente.
-- booking_rooms.held_until: copia en la línea para que la restricción de
-- exclusión (que no puede mirar otra tabla) y los chequeos de solape a nivel
-- línea sepan si esta línea está apartada. Se limpia al vencer el apartado,
-- al confirmar y al vencer/cancelar la solicitud.
-- bookings.late_payment_review: TRUE cuando entró un pago que no confirmó la
-- reserva (llegó tarde o la habitación ya estaba ocupada). El hotel debe
-- devolverlo por Mercado Pago o coordinar el cambio con el huésped; la
-- reserva no se confirma sola y el pago no desaparece.
alter table public.bookings
  add column hold_started_at   timestamptz,
  add column hold_expires_at   timestamptz,
  add column hold_attempts     integer not null default 0
                                 check (hold_attempts >= 0),
  add column late_payment_review boolean not null default false,
  add constraint bookings_hold_window
    check (hold_expires_at is null or hold_started_at is null
           or hold_expires_at >= hold_started_at);

alter table public.booking_rooms
  add column held_until timestamptz;

comment on column public.bookings.hold_expires_at is
  'Apartado de pago (D-324): vence 30 min después del toque de «Pagar online». NULL = sin apartado.';
comment on column public.bookings.hold_attempts is
  'Cantidad de apartados tomados por la solicitud (máx. 3, decisión del responsable 23/12/2026). El re-toque dentro de la ventana vigente no cuenta.';
comment on column public.booking_rooms.held_until is
  'Apartado de pago a nivel línea (copia de bookings.hold_expires_at). Bloquea solo mientras no es NULL.';
comment on column public.bookings.late_payment_review is
  'TRUE = entró un pago de Mercado Pago que no confirmó (tarde o habitación ocupada): revisar devolución/coordinación.';

create index bookings_hold_expiry_idx
  on public.bookings (hold_expires_at)
  where status = 'pending' and hold_expires_at is not null;

create index booking_rooms_held_until_idx
  on public.booking_rooms (held_until)
  where held_until is not null;

-- Sin backfill: las solicitudes pendientes existentes nacen sin apartado
-- (held_until NULL), igual que las nuevas hasta que toquen «Pagar online».

-- ---------------------------------------------------------------------------
-- 2) Restricción de exclusión: bloquea lo confirmado y lo apartado
-- ---------------------------------------------------------------------------
-- Antes: where (status in ('pending','confirmed')) — toda solicitud retenía.
-- Ahora: where (status = 'confirmed'
--                or (status = 'pending' and held_until is not null)).
-- Corrección clave (23/12/2026): el predicado exige status='pending' para el
-- apartado. Ninguna línea cancelada, vencida ni confirmada puede bloquear
-- por un held_until residual que un camino de estado haya dejado cargado
-- (vencimiento general y cancelación limpian held_until, §9 bis y §12,
-- pero aunque un camino futuro no limpie, la exclusión ya no lo obedece).
-- El predicado tampoco puede usar now(): un apartado pendiente recién
-- vencido pero aún no barrido por el cron (cada minuto) sigue bloqueando
-- hasta ~1 min. Es el lado conservador (nunca sobrevende) y las funciones
-- de disponibilidad sí comparan contra now(), así que la web lo libera
-- antes que la exclusión.
alter table public.booking_rooms
  drop constraint booking_rooms_no_overlap;

alter table public.booking_rooms
  add constraint booking_rooms_no_overlap
    exclude using gist (
      hotel_id with =,
      room_id   with =,
      daterange(check_in, check_out, '[)') with &&
    ) where (status = 'confirmed'
             or (status = 'pending' and held_until is not null));

-- ---------------------------------------------------------------------------
-- 3) Disponibilidad pública por categoría (base 0021)
--    Ocupada = confirmada o apartada vigente. La solicitud sin apartado no.
-- ---------------------------------------------------------------------------
create or replace function public.category_availability(
  p_hotel_id  uuid,
  p_check_in  date,
  p_check_out date
)
returns table (
  category_id     uuid,
  category_name   text,
  total_rooms     integer,
  booked_rooms    integer,
  blocked_rooms   integer,
  available_rooms integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.hotels h
    where h.id = p_hotel_id and h.status = 'active' and h.published = true
  ) then
    raise exception 'Hotel no publicado' using errcode = 'insufficient_privilege';
  end if;

  if p_check_in is null or p_check_out is null or p_check_in >= p_check_out then
    raise exception 'Rango de fechas inválido' using errcode = 'check_violation';
  end if;

  return query
  with room_busy as (
    select
      r.id,
      r.category_id,
      exists (
        select 1 from public.booking_rooms br
        where br.room_id = r.id
          and (br.status = 'confirmed'
               or (br.status = 'pending' and br.held_until is not null
                   and br.held_until > now()))
          and br.check_in < p_check_out and br.check_out > p_check_in
      ) as booked,
      exists (
        select 1 from public.room_blocks rb
        where rb.hotel_id = p_hotel_id
          and (rb.room_id = r.id or rb.room_id is null)
          and rb.check_in < p_check_out and rb.check_out > p_check_in
      ) as blocked
    from public.rooms r
    where r.hotel_id = p_hotel_id and r.status = 'active'
  )
  select
    c.id,
    c.name,
    count(rb.id)::integer as total_rooms,
    count(rb.id) filter (where rb.booked)::integer as booked_rooms,
    count(rb.id) filter (where rb.blocked)::integer as blocked_rooms,
    count(rb.id) filter (where not rb.booked and not rb.blocked)::integer as available_rooms
  from public.room_categories c
  join room_busy rb on rb.category_id = c.id
  where c.hotel_id = p_hotel_id and c.status = 'active'
  group by c.id, c.name, c.sort_order
  order by c.sort_order;
end;
$$;

revoke all on function public.category_availability(uuid, date, date) from public;
grant execute on function public.category_availability(uuid, date, date) to anon;

-- ---------------------------------------------------------------------------
-- 4) Cotización web, varias categorías (base 0122): «libre» = sin confirmada
--    ni apartado vigente solapado, igual que la disponibilidad.
-- ---------------------------------------------------------------------------
create or replace function public.public_category_quotes(
  p_hotel_id   uuid,
  p_check_in   date,
  p_check_out  date,
  p_max_adults integer
)
returns table (
  category_id  uuid,
  adults       integer,
  total_cents  integer,
  normal_cents integer,
  promo_name   text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.id, a.n, q.total_cents, q.normal_cents, q.promo_name
  from public.room_categories c
  join public.hotels h on h.id = c.hotel_id and h.status = 'active'
  cross join generate_series(0, least(greatest(coalesce(p_max_adults, 1), 1), 20)) a(n)
  cross join lateral (
    select sq.*
    from public.rooms r
    cross join lateral public.room_stay_quote(r.id, p_check_in, p_check_out, nullif(a.n, 0), null) sq
    cross join lateral (
      select not exists (
               select 1 from public.booking_rooms br
               where br.room_id = r.id
                 and (br.status = 'confirmed'
                      or (br.status = 'pending' and br.held_until is not null
                          and br.held_until > now()))
                 and br.check_in < p_check_out and br.check_out > p_check_in
             )
         and not exists (
               select 1 from public.room_blocks rb
               where rb.hotel_id = r.hotel_id
                 and (rb.room_id = r.id or rb.room_id is null)
                 and rb.check_in < p_check_out and rb.check_out > p_check_in
             ) as is_free
    ) f
    where r.category_id = c.id and r.status = 'active'
    order by f.is_free desc, sq.total_cents asc, r.sort_order, r.code
    limit 1
  ) q
  where c.hotel_id = p_hotel_id
    and c.status = 'active'
    and p_check_out > p_check_in
    and p_check_out - p_check_in <= 60;
$$;

revoke all on function public.public_category_quotes(uuid, date, date, integer) from public;
grant execute on function public.public_category_quotes(uuid, date, date, integer) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5) Cotización web exacta por categoría (base 0137): mismo «libre» de §4.
create or replace function public.public_category_quote(
  p_hotel_id      uuid,
  p_category_id   uuid,
  p_check_in      date,
  p_check_out     date,
  p_adults        integer,
  p_children_ages smallint[] default null
)
returns table (total_cents integer, normal_cents integer, promo_name text,
               extras_per_stay_cents integer, extras_per_night_cents integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select sq.total_cents, sq.normal_cents, sq.promo_name,
         sq.extras_per_stay_cents, sq.extras_per_night_cents
  from public.room_categories c
  join public.hotels h on h.id = c.hotel_id and h.status = 'active'
  join public.rooms r on r.category_id = c.id and r.status = 'active'
  cross join lateral public.room_stay_quote_people(
    r.id, p_check_in, p_check_out, least(greatest(coalesce(p_adults, 1), 1), 20), null, p_children_ages) sq
  cross join lateral (
    select not exists (
             select 1 from public.booking_rooms br
             where br.room_id = r.id
               and (br.status = 'confirmed'
                    or (br.status = 'pending' and br.held_until is not null
                        and br.held_until > now()))
               and br.check_in < p_check_out and br.check_out > p_check_in
           )
       and not exists (
             select 1 from public.room_blocks rb
             where rb.hotel_id = r.hotel_id
               and (rb.room_id = r.id or rb.room_id is null)
               and rb.check_in < p_check_out and rb.check_out > p_check_in
           ) as is_free
  ) f
  where c.id = p_category_id
    and c.hotel_id = p_hotel_id
    and c.status = 'active'
    and p_check_out > p_check_in
    and p_check_out - p_check_in <= 60
    and coalesce(cardinality(p_children_ages), 0) <= 20
  order by f.is_free desc, sq.total_cents asc nulls last, r.sort_order, r.code
  limit 1;
$$;

revoke all on function public.public_category_quote(uuid, uuid, date, date, integer, smallint[]) from public;
grant execute on function public.public_category_quote(uuid, uuid, date, date, integer, smallint[]) to anon, authenticated, service_role;
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 6) Alta de reserva desde el panel (base 0127:907-1118).
--    Único cambio: el chequeo de solape deja de frenar por una solicitud
--    pendiente sin apartado (el hotel puede cargar una confirmada por
--    teléfono aunque haya una solicitud web esperando, o una solicitud del
--    panel sobre otra solicitud). Frenan: confirmada ajena, apartado
--    vigente ajeno y bloqueo de habitación (esto último ya estaba).
create or replace function public.create_booking(
  p_hotel_id    uuid,
  p_check_in    date,
  p_check_out   date,
  p_room_ids    uuid[],
  p_guest_id    uuid      default null,
  p_guest_name  text      default null,
  p_guest_email text      default null,
  p_guest_phone text      default null,
  p_adults      integer   default 1,
  p_children    integer   default 0,
  p_origin      text      default 'phone',
  p_status      text      default 'confirmed',
  p_notes       text      default null,
  p_expires_at  timestamptz default null,
  p_children_ages smallint[] default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking_id uuid;
  v_guest_id   uuid;
  v_guest_reused boolean := false;
  v_code       text;
  v_room       record;
  v_room_ids   uuid[];
  v_nights     integer;
  v_price      integer;
  v_promo_id   uuid;
  v_total      integer := 0;
  v_inserted   integer := 0;
  v_by_guests  boolean;
  v_ages       smallint[];
begin
  if not public.is_hotel_member(p_hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(p_hotel_id, 'bookings', 'create') then
    raise exception 'Permiso insuficiente para crear reservas' using errcode = 'insufficient_privilege';
  end if;

  if p_check_in is null or p_check_out is null or p_check_in >= p_check_out then
    raise exception 'La fecha de salida debe ser posterior a la de ingreso'
      using errcode = 'check_violation';
  end if;

  if p_origin not in ('phone', 'whatsapp', 'walk_in', 'web', 'email', 'ota') then
    raise exception 'Origen de reserva inválido' using errcode = 'check_violation';
  end if;

  if p_status not in ('pending', 'confirmed') then
    raise exception 'Estado de reserva inválido' using errcode = 'check_violation';
  end if;

  select coalesce(array_agg(distinct x), '{}')
    into v_room_ids
    from unnest(p_room_ids) as x;

  if v_room_ids = '{}' then
    raise exception 'Indicá al menos una habitación' using errcode = 'check_violation';
  end if;

  perform public.validate_booking_rules(p_hotel_id, p_check_in, p_check_out, v_room_ids);

  -- Personas (Paquete 23): con una sola habitación el precio suma personas y
  -- menores, igual que la web; con varias, sin personas (A-75).
  if coalesce(p_adults, 1) < 1 or coalesce(p_adults, 1) > 20 then
    raise exception 'Cantidad de adultos inválida' using errcode = 'check_violation';
  end if;
  v_ages := case when cardinality(p_children_ages) > 0 then p_children_ages else null end;
  if v_ages is not null and cardinality(v_ages) <> coalesce(p_children, 0) then
    raise exception 'Indicá la edad de cada menor' using errcode = 'check_violation';
  end if;
  if v_ages is null and coalesce(p_children, 0) > 0
     and exists (select 1 from public.child_age_bands where hotel_id = p_hotel_id and archived_at is null) then
    raise exception 'Indicá la edad de cada menor' using errcode = 'check_violation';
  end if;
  perform public._child_price_effects(p_hotel_id, v_ages);
  v_by_guests := array_length(v_room_ids, 1) = 1;

  -- Huésped: existente explícito, o reutilizar por email, o nuevo.
  if p_guest_id is not null then
    select id into v_guest_id from public.guests where id = p_guest_id and hotel_id = p_hotel_id;
    if v_guest_id is null then
      raise exception 'El huésped no pertenece a este hotel' using errcode = 'check_violation';
    end if;
  else
    if p_guest_name is null or char_length(trim(p_guest_name)) < 2 then
      raise exception 'Falta el nombre del huésped' using errcode = 'check_violation';
    end if;

    if p_guest_email is not null and trim(p_guest_email) <> '' then
      select id into v_guest_id
      from public.guests
      where hotel_id = p_hotel_id
        and lower(trim(coalesce(email, ''))) = lower(trim(p_guest_email))
      order by created_at asc
      limit 1;
      v_guest_reused := v_guest_id is not null;
    end if;

    if v_guest_reused then
      -- Desde el panel (personal autenticado) se completa solo el teléfono faltante.
      update public.guests
      set phone = coalesce(nullif(trim(phone), ''), nullif(trim(p_guest_phone), ''))
      where id = v_guest_id;
    else
      insert into public.guests (hotel_id, full_name, email, phone)
      values (
        p_hotel_id,
        trim(p_guest_name),
        nullif(lower(trim(p_guest_email)), ''),
        nullif(trim(p_guest_phone), '')
      )
      returning id into v_guest_id;
    end if;
  end if;

  v_nights := p_check_out - p_check_in;
  v_code := public.next_booking_code();

  insert into public.bookings
    (hotel_id, code, guest_id, check_in, check_out, adults, children, children_ages, priced_by_guests,
     origin, status, notes, expires_at)
  values
    (p_hotel_id, v_code, v_guest_id, p_check_in, p_check_out,
     coalesce(p_adults, 1), coalesce(p_children, 0), v_ages, v_by_guests, p_origin, p_status, p_notes,
     case when p_status = 'pending' then coalesce(p_expires_at, now() + interval '24 hours') else null end)
  returning id into v_booking_id;

  for v_room in
    select r.id, r.code, ep.night_cents as base_price_cents, ep.rate_id
    from public.rooms r
    cross join lateral public.room_effective_price(r.id) ep
    where r.id = any(v_room_ids) and r.hotel_id = p_hotel_id and r.status = 'active'
  loop
    if exists (
      select 1 from public.room_blocks
      where hotel_id = p_hotel_id
        and (room_id = v_room.id or room_id is null)
        and check_in < p_check_out and check_out > p_check_in
    ) then
      raise exception 'La habitación % está bloqueada en esas fechas', v_room.code
        using errcode = 'exclusion_violation';
    end if;

    if exists (
      select 1 from public.booking_rooms
      where hotel_id = p_hotel_id
        and room_id = v_room.id
        and (status = 'confirmed'
             or (status = 'pending' and held_until is not null
                 and held_until > now()))
        and check_in < p_check_out and check_out > p_check_in
    ) then
      raise exception 'La habitación % ya está reservada en esas fechas', v_room.code
        using errcode = 'exclusion_violation';
    end if;

    select q.total_cents, q.promo_id into v_price, v_promo_id
      from public.room_stay_quote_people(
        v_room.id, p_check_in, p_check_out,
        case when v_by_guests then coalesce(p_adults, 1) else null end, null,
        case when v_by_guests then v_ages else null end) q;
    if v_price is null then
      raise exception 'La tarifa de la habitación % no tiene precio para esa cantidad de personas', v_room.code
        using errcode = 'check_violation';
    end if;
    v_total := v_total + v_price;
    v_inserted := v_inserted + 1;

    insert into public.booking_rooms
      (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status, rate_id, promo_id)
    values
      (v_booking_id, p_hotel_id, v_room.id, p_check_in, p_check_out, v_price, p_status, v_room.rate_id, v_promo_id);
  end loop;

  if v_inserted <> array_length(v_room_ids, 1) then
    raise exception 'Una o más habitaciones no están activas o no pertenecen al hotel'
      using errcode = 'check_violation';
  end if;

  update public.bookings set total_cents = v_total where id = v_booking_id;

  perform public.log_audit(
    p_hotel_id, 'create', 'booking', v_booking_id::text,
    jsonb_build_object(
      'code', v_code,
      'status', p_status,
      'rooms', v_room_ids,
      'check_in', p_check_in,
      'check_out', p_check_out,
      'total_cents', v_total,
      'origin', p_origin,
      'adults', coalesce(p_adults, 1),
      'children_ages', v_ages,
      'priced_by_guests', v_by_guests,
      'guest_reused', v_guest_reused
    )
  );

  return v_booking_id;
end;
$$;


revoke all on function public.create_booking(uuid, date, date, uuid[], uuid, text, text, text, integer, integer, text, text, text, timestamptz, smallint[]) from public, anon;
grant execute on function public.create_booking(uuid, date, date, uuid[], uuid, text, text, text, integer, integer, text, text, text, timestamptz, smallint[]) to authenticated;
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 7) Alta de reserva web (base 0127:1122-1368).
--    Único cambio: la elección de habitaciones libres deja de excluir las
--    que tienen una solicitud pendiente sin apartado, así dos huéspedes
--    pueden pedir la MISMA habitación (la segunda solicitud no nace
--    rechazada: compite y gana quien paga/se aparta/confirma primero).
--    Siguen excluyendo: confirmada solapada, apartado vigente y bloqueo.
create or replace function public.create_web_booking_server(
  p_hotel_id    uuid,
  p_check_in    date,
  p_check_out   date,
  p_category_id uuid,
  p_rooms       integer,
  p_guest_name  text,
  p_guest_email text,
  p_guest_phone text,
  p_notes       text default null,
  p_adults      integer default 1,
  p_ip          text default null,
  p_children_ages smallint[] default null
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
  v_promo_id    uuid;
  v_total       integer := 0;
  v_ttl_hours   integer;
  v_expires_at  timestamptz;
  v_inserted    integer := 0;
  v_ip          text;
  v_deposit_percent integer;
  v_deposit_min integer;
  v_deposit_cents integer;
  v_ages        smallint[] := case when cardinality(p_children_ages) > 0 then p_children_ages end;
begin
  select id, settings into v_hotel from public.hotels
  where id = p_hotel_id and status = 'active' and published = true;
  if v_hotel.id is null then
    raise exception 'Hotel no disponible' using errcode = 'insufficient_privilege';
  end if;

  -- Hotel nuevo con el asistente de primer ingreso sin terminar (D-191).
  if public.hotel_onboarding_pending(p_hotel_id) then
    raise exception 'El hotel todavía no recibe reservas web' using errcode = 'insufficient_privilege';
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

  if coalesce(cardinality(v_ages), 0) > 20 then
    raise exception 'Cantidad de menores inválida' using errcode = 'check_violation';
  end if;
  -- Valida las edades de los menores (Paquete 23).
  perform public._child_price_effects(p_hotel_id, v_ages);

  if p_guest_name is null or char_length(trim(p_guest_name)) < 2 then
    raise exception 'Falta el nombre' using errcode = 'check_violation';
  end if;

  if p_guest_email is null
     or p_guest_email !~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
    raise exception 'Email inválido' using errcode = 'check_violation';
  end if;

  -- IP verificada por el servidor (cabecera del borde). Si no es una IP válida
  -- se trata como desconocida.
  v_ip := nullif(btrim(coalesce(p_ip, '')), '');
  if v_ip is not null then
    begin
      v_ip := lower(host(v_ip::inet));
    exception when others then
      v_ip := null;
    end;
  end if;

  -- Antiabuso (D-185). Un candado por hotel e IP evita que pedidos en paralelo
  -- se cuelen entre el conteo y la inserción.
  perform pg_advisory_xact_lock(hashtext('web_booking:' || p_hotel_id::text || ':' || coalesce(v_ip, '-')));
  if v_ip is not null then
    -- Con IP: máximo 5 solicitudes web por IP y hotel en 1 hora (cualquier estado).
    if (
      select count(*) from public.bookings b
      where b.hotel_id = p_hotel_id
        and b.origin = 'web'
        and b.ip_address = v_ip
        and b.created_at > now() - interval '1 hour'
    ) >= 5 then
      raise exception 'Demasiadas solicitudes desde tu dirección. Probá de nuevo más tarde.'
        using errcode = 'check_violation';
    end if;
  else
    -- Sin IP (no debería pasar detrás de Cloudflare): tope de 10 por hotel en 1 hora.
    if (
      select count(*) from public.bookings b
      where b.hotel_id = p_hotel_id
        and b.origin = 'web'
        and b.ip_address is null
        and b.created_at > now() - interval '1 hour'
    ) >= 10 then
      raise exception 'Demasiadas solicitudes en este momento. Probá de nuevo más tarde.'
        using errcode = 'check_violation';
    end if;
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
          and (br.status = 'confirmed'
               or (br.status = 'pending' and br.held_until is not null
                   and br.held_until > now()))
          and br.check_in < p_check_out and br.check_out > p_check_in
      )
      and not exists (
        select 1 from public.room_blocks rb
        where rb.hotel_id = p_hotel_id
          and (rb.room_id = r.id or rb.room_id is null)
          and rb.check_in < p_check_out and rb.check_out > p_check_in
      )
    -- La más barata libre primero (D-204); a igual precio, el orden manual.
    order by (select q.total_cents
              from public.room_stay_quote_people(r.id, p_check_in, p_check_out, p_adults, null, v_ages) q) nulls last,
             r.sort_order, r.code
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
    (hotel_id, code, guest_id, check_in, check_out, adults, children, children_ages, priced_by_guests,
     origin, status, notes, expires_at, ip_address)
  values
    (p_hotel_id, v_code, v_guest_id, p_check_in, p_check_out,
     p_adults, coalesce(cardinality(v_ages), 0), v_ages, true, 'web', 'pending', p_notes, v_expires_at, v_ip)
  returning id into v_booking_id;

  for v_room in
    select r.id,
           ep.night_cents as base_price_cents,
           ep.extra_guest_cents,
           ep.rate_id
    from public.rooms r
    cross join lateral public.room_effective_price(r.id) ep
    where r.id = any(v_room_ids)
  loop
    -- Persona extra: si extra_guest_cents > 0 se usa ese valor; si no, igual a la noche.
    select q.total_cents, q.promo_id into v_price, v_promo_id
      from public.room_stay_quote_people(v_room.id, p_check_in, p_check_out, p_adults, null, v_ages) q;
    if v_price is null then
      raise exception 'No hay precio para esa cantidad de personas en esta habitación'
        using errcode = 'check_violation';
    end if;
    v_total := v_total + v_price;
    v_inserted := v_inserted + 1;

    insert into public.booking_rooms
      (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status, rate_id, promo_id)
    values
      (v_booking_id, p_hotel_id, v_room.id, p_check_in, p_check_out, v_price, 'pending', v_room.rate_id, v_promo_id);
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
    jsonb_build_object('code', v_code, 'status', 'pending', 'origin', 'web', 'total_cents', v_total, 'deposit_cents', v_deposit_cents, 'adults', p_adults, 'children_ages', v_ages, 'guest_reused', v_guest_reused)
  );

  return v_booking_id;
end;
$$;


comment on function public.create_web_booking_server(uuid, date, date, uuid, integer, text, text, text, text, integer, text, smallint[]) is
  'Reserva web (solo servidor, con IP verificada). Precio por personas y menores (Paquete 23).';

revoke all on function public.create_web_booking_server(uuid, date, date, uuid, integer, text, text, text, text, integer, text, smallint[]) from public, anon, authenticated;
grant execute on function public.create_web_booking_server(uuid, date, date, uuid, integer, text, text, text, text, integer, text, smallint[]) to service_role;
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 8) Mover de habitación una línea (base 0127:1370-1563).
--    Único cambio: el destino no frena por una solicitud pendiente sin
--    apartado (esa solicitud perderá la habitación si una confirmada se
--    mueve encima). Frenan: confirmada ajena y apartado vigente ajeno.
create or replace function public.move_booking_room(
  p_line_id              uuid,
  p_new_room_id          uuid,
  p_new_check_in         date,
  p_new_check_out        date,
  p_accept_price_change boolean default false
)
returns table (
  old_total_cents integer,
  new_total_cents integer,
  old_line_price_cents integer,
  new_line_price_cents integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line record;
  v_booking record;
  v_room record;
  v_cat record;
  v_hotel record;
  v_nights integer;
  v_eff_base integer;
  v_eff_extra integer;
  v_rate_id   uuid;
  v_promo_id  uuid;
  v_booked_on date;
  v_new_price integer;
  v_old_total integer;
  v_new_total integer;
  v_payments integer;
  v_deposit_percent integer;
  v_deposit_min integer;
  v_new_deposit integer;
  v_new_check_in date;
  v_new_check_out date;
begin
  select br.*, b.hotel_id as b_hotel_id, b.code as b_code, b.status as b_status,
         b.origin as b_origin, b.adults as b_adults, b.total_cents as b_total,
         b.priced_by_guests as b_by_guests, b.children_ages as b_ages
  into v_line
  from public.booking_rooms br
  join public.bookings b on b.id = br.booking_id
  where br.id = p_line_id
  for update of br, b;

  if v_line.id is null then
    raise exception 'La habitación de la reserva no fue encontrada' using errcode = 'no_data_found';
  end if;

  if not (public.is_platform_admin() or public.has_permission(v_line.b_hotel_id, 'bookings', 'edit')) then
    raise exception 'Permiso insuficiente para modificar reservas' using errcode = 'insufficient_privilege';
  end if;

  if v_line.b_status not in ('pending', 'confirmed') then
    raise exception 'Esta reserva ya no se puede mover (estado %)', v_line.b_status
      using errcode = 'check_violation';
  end if;

  if p_new_check_in is null or p_new_check_out is null or p_new_check_in >= p_new_check_out then
    raise exception 'La fecha de salida debe ser posterior a la de ingreso' using errcode = 'check_violation';
  end if;

  select * into v_room from public.rooms
  where id = p_new_room_id and hotel_id = v_line.b_hotel_id and status = 'active';
  if v_room.id is null then
    raise exception 'La habitación destino no está activa en este hotel' using errcode = 'check_violation';
  end if;

  select * into v_cat from public.room_categories where id = v_room.category_id;
  select * into v_hotel from public.hotels where id = v_line.b_hotel_id;

  -- Reglas de estadía existentes (mín/máx noches, días de ingreso/salida).
  perform public.validate_booking_rules(
    v_line.b_hotel_id, p_new_check_in, p_new_check_out, array[p_new_room_id]
  );

  -- Superposición con otras líneas de la misma habitación (excluye esta).
  if exists (
    select 1 from public.booking_rooms br
    where br.room_id = p_new_room_id
      and br.id <> p_line_id
      and (br.status = 'confirmed'
           or (br.status = 'pending' and br.held_until is not null
               and br.held_until > now()))
      and br.check_in < p_new_check_out and br.check_out > p_new_check_in
  ) then
    raise exception 'La habitación % ya está reservada en esas fechas', v_room.code
      using errcode = 'exclusion_violation';
  end if;

  if exists (
    select 1 from public.room_blocks rb
    where rb.hotel_id = v_line.b_hotel_id
      and (rb.room_id = p_new_room_id or rb.room_id is null)
      and rb.check_in < p_new_check_out and rb.check_out > p_new_check_in
  ) then
    raise exception 'La habitación % está bloqueada en esas fechas', v_room.code
      using errcode = 'exclusion_violation';
  end if;

  -- Precio efectivo con la regla vigente según origen.
  v_nights := p_new_check_out - p_new_check_in;
  select ep.night_cents, ep.extra_guest_cents, ep.rate_id
    into v_eff_base, v_eff_extra, v_rate_id
    from public.room_effective_price(v_room.id) ep;
  -- Personas según cómo se cobró la reserva (web siempre; Panel desde el
  -- Paquete 23 con una habitación): las reservas hechas siguen su regla.
  select (b.created_at at time zone h.timezone)::date into v_booked_on
  from public.bookings b join public.hotels h on h.id = b.hotel_id
  where b.id = v_line.booking_id;
  select q.total_cents, q.promo_id into v_new_price, v_promo_id
  from public.room_stay_quote_people(
    v_room.id, p_new_check_in, p_new_check_out,
    case when v_line.b_by_guests then coalesce(v_line.b_adults, 1) else null end,
    v_booked_on,
    case when v_line.b_by_guests then v_line.b_ages else null end) q;
  if v_new_price is null then
    raise exception 'La tarifa de la habitación % no tiene precio para esa cantidad de personas', v_room.code
      using errcode = 'check_violation';
  end if;

  select coalesce(sum(amount_cents), 0)::integer into v_payments
  from public.payments where booking_id = v_line.booking_id;

  if v_new_price is distinct from v_line.price_cents
     and v_payments > 0 and not coalesce(p_accept_price_change, false) then
    raise exception 'El precio de esta reserva cambia y ya hay pagos registrados: confirmá el cambio para continuar'
      using errcode = 'check_violation';
  end if;

  v_old_total := v_line.b_total;

  begin
    update public.booking_rooms
    set room_id = p_new_room_id,
        check_in = p_new_check_in,
        check_out = p_new_check_out,
        price_cents = v_new_price,
        rate_id = v_rate_id,
        promo_id = v_promo_id
    where id = p_line_id;
  exception when exclusion_violation then
    raise exception 'La habitación % ya está reservada en esas fechas', v_room.code
      using errcode = 'exclusion_violation';
  end;

  -- Encabezado: fechas min/max entre líneas y total = suma de líneas.
  select coalesce(sum(price_cents), 0)::integer, min(check_in), max(check_out)
  into v_new_total, v_new_check_in, v_new_check_out
  from public.booking_rooms where booking_id = v_line.booking_id;

  if v_line.b_origin = 'web' and v_line.b_status = 'pending' and v_payments = 0 then
    v_deposit_percent := nullif(v_hotel.settings->>'deposit_percent', '')::integer;
    v_deposit_min := nullif(v_hotel.settings->>'deposit_min_cents', '')::integer;
    if v_deposit_percent is not null and v_deposit_percent between 1 and 99 then
      v_new_deposit := least(
        v_new_total,
        greatest(round(v_new_total::numeric * v_deposit_percent / 100)::integer, coalesce(v_deposit_min, 0))
      );
    else
      v_new_deposit := v_new_total;
    end if;
    update public.bookings
    set total_cents = v_new_total, deposit_cents = v_new_deposit,
        check_in = v_new_check_in, check_out = v_new_check_out
    where id = v_line.booking_id;
  else
    update public.bookings
    set total_cents = v_new_total,
        check_in = v_new_check_in, check_out = v_new_check_out
    where id = v_line.booking_id;
  end if;

  perform public.log_audit(
    v_line.b_hotel_id, 'move', 'booking_room', p_line_id::text,
    jsonb_build_object(
      'booking_code', v_line.b_code,
      'before', jsonb_build_object(
        'room_id', v_line.room_id, 'check_in', v_line.check_in,
        'check_out', v_line.check_out, 'price_cents', v_line.price_cents,
        'total_cents', v_old_total
      ),
      'after', jsonb_build_object(
        'room_id', p_new_room_id, 'room_code', v_room.code,
        'check_in', p_new_check_in, 'check_out', p_new_check_out,
        'price_cents', v_new_price, 'total_cents', v_new_total
      )
    )
  );

  return query select v_old_total, v_new_total, v_line.price_cents, v_new_price;
end;
$$;
-- ---------------------------------------------------------------------------
revoke all on function public.move_booking_room(uuid, uuid, date, date, boolean) from public, anon;
grant execute on function public.move_booking_room(uuid, uuid, date, date, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 8 bis) Otros dos lugares que trataban «pending» como ocupado (inventario
--        completo en el plan, §4):
--        a) Traslado dentro de la estadía (base 0110): el destino de un
--           huésped ya en casa no debe frenar por una solicitud pendiente
--           sin apartado (esa solicitud perderá el cuarto, no el huésped
--           presente). Único cambio: el predicado de solape del destino.
create or replace function public.transfer_booking_room(
  p_line_id        uuid,
  p_new_room_id    uuid,
  p_reason         text,
  p_from_date      date default null,
  p_ticket_id      uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line record;
  v_room public.rooms;
  v_from date;
  v_today date;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_total_nights integer;
  v_done_nights integer;
  v_done_price integer;
  v_rest_price integer;
  v_new_line_id uuid;
  v_old_room_code text;
begin
  select br.*, b.hotel_id as b_hotel_id, b.code as b_code, b.status as b_status
    into v_line
  from public.booking_rooms br
  join public.bookings b on b.id = br.booking_id
  where br.id = p_line_id
  for update of br, b;

  if v_line.id is null then
    raise exception 'La habitación de la reserva no fue encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_hotel_member(v_line.b_hotel_id)
          and public.has_permission(v_line.b_hotel_id, 'reception', 'operate')) then
    raise exception 'Permiso insuficiente para trasladar huéspedes' using errcode = 'insufficient_privilege';
  end if;
  if v_line.b_status <> 'checked_in' or v_line.status <> 'confirmed' then
    raise exception 'Solo se trasladan reservas con huéspedes en casa' using errcode = 'check_violation';
  end if;
  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 300 then
    raise exception 'Indicá el motivo del traslado (entre 3 y 300 caracteres)' using errcode = 'check_violation';
  end if;

  v_today := public._hotel_today(v_line.b_hotel_id);
  v_from := coalesce(p_from_date, v_today);
  if v_from < v_today then
    raise exception 'El traslado no puede empezar antes de hoy' using errcode = 'check_violation';
  end if;
  if v_from < v_line.check_in or v_from >= v_line.check_out then
    raise exception 'La fecha del traslado tiene que estar dentro de la estadía en esa habitación'
      using errcode = 'check_violation';
  end if;

  select * into v_room from public.rooms
  where id = p_new_room_id and hotel_id = v_line.b_hotel_id and status = 'active';
  if v_room.id is null then
    raise exception 'La habitación destino no está activa en este hotel' using errcode = 'check_violation';
  end if;
  if v_room.id = v_line.room_id then
    raise exception 'Elegí una habitación distinta de la actual' using errcode = 'check_violation';
  end if;

  if p_ticket_id is not null and not exists (
    select 1 from public.maintenance_tickets t where t.id = p_ticket_id and t.hotel_id = v_line.b_hotel_id
  ) then
    raise exception 'La incidencia no es de este hotel' using errcode = 'foreign_key_violation';
  end if;

  if exists (
    select 1 from public.booking_rooms br
    where br.room_id = v_room.id
      and (br.status = 'confirmed'
           or (br.status = 'pending' and br.held_until is not null
               and br.held_until > now()))
      and br.check_in < v_line.check_out and br.check_out > v_from
  ) then
    raise exception 'La habitación % está ocupada o reservada en esas fechas', v_room.code
      using errcode = 'exclusion_violation';
  end if;
  if exists (
    select 1 from public.room_blocks rb
    where rb.hotel_id = v_line.b_hotel_id
      and (rb.room_id = v_room.id or rb.room_id is null)
      and rb.check_in < v_line.check_out and rb.check_out > v_from
  ) then
    raise exception 'La habitación % está bloqueada en esas fechas', v_room.code
      using errcode = 'exclusion_violation';
  end if;

  select code into v_old_room_code from public.rooms where id = v_line.room_id;
  v_total_nights := v_line.check_out - v_line.check_in;
  v_done_nights := v_from - v_line.check_in;

  begin
    if v_done_nights = 0 then
      -- Todavía no durmió ninguna noche ahí: cambia la habitación de la línea entera.
      update public.booking_rooms set room_id = v_room.id where id = p_line_id;
      v_new_line_id := p_line_id;
      v_done_price := 0;
      v_rest_price := v_line.price_cents;
    else
      v_done_price := round(v_line.price_cents::numeric * v_done_nights / v_total_nights)::integer;
      v_rest_price := v_line.price_cents - v_done_price;
      update public.booking_rooms
         set check_out = v_from, price_cents = v_done_price
       where id = p_line_id;
      insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
      values (v_line.booking_id, v_line.b_hotel_id, v_room.id, v_from, v_line.check_out, v_rest_price, 'confirmed')
      returning id into v_new_line_id;
    end if;
  exception when exclusion_violation then
    raise exception 'La habitación % está ocupada o reservada en esas fechas', v_room.code
      using errcode = 'exclusion_violation';
  end;

  -- La habitación que dejan queda para limpiar (solo si el traslado es hoy).
  if v_from = v_today then
    update public.rooms set clean_status = 'dirty' where id = v_line.room_id;
  end if;

  perform public.log_audit(
    v_line.b_hotel_id, 'transfer', 'booking', v_line.booking_id::text,
    jsonb_build_object(
      'booking_code', v_line.b_code,
      'reason', v_reason,
      'maintenance_ticket_id', p_ticket_id,
      'from_date', v_from,
      'from_room_id', v_line.room_id, 'from_room_code', v_old_room_code,
      'to_room_id', v_room.id, 'to_room_code', v_room.code,
      'kept_line_id', case when v_done_nights = 0 then null else p_line_id end,
      'new_line_id', v_new_line_id,
      'kept_price_cents', v_done_price, 'moved_price_cents', v_rest_price
    )
  );

  return jsonb_build_object(
    'booking_code', v_line.b_code,
    'from_room_code', v_old_room_code,
    'to_room_code', v_room.code,
    'from_date', v_from,
    'split', v_done_nights > 0
  );
end;
$$;

comment on function public.transfer_booking_room(uuid, uuid, text, date, uuid) is
  'Traslada una línea de una reserva en casa desde una fecha: noches cumplidas quedan, el resto pasa a la habitación destino. Total sin cambios. reception.operate. Auditado.';

revoke all on function public.transfer_booking_room(uuid, uuid, text, date, uuid) from public, anon;
grant execute on function public.transfer_booking_room(uuid, uuid, text, date, uuid) to authenticated;
--        b) Conflictos de mantenimiento (base 0108:195-232): el aviso de
--           «reservas a reubicar» por un fuera de servicio pasa a listar
--           confirmadas y apartados vigentes; una solicitud sin apartado
--           no figura (no hay nada que reubicar: no bloquea, y el bloqueo
--           de la habitación le impedirá confirmar hasta liberarse).
-- ---------------------------------------------------------------------------
create or replace function public.maintenance_ticket_conflicts(p_ticket_id uuid)
returns table (code text, check_in date, check_out date)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ticket public.maintenance_tickets;
begin
  select * into v_ticket from public.maintenance_tickets where id = p_ticket_id;
  if not found then
    return;
  end if;
  if not (public.is_hotel_member(v_ticket.hotel_id)
          and public.has_permission(v_ticket.hotel_id, 'maintenance', 'view')) then
    raise exception 'Sin permiso' using errcode = 'insufficient_privilege';
  end if;
  if not v_ticket.out_of_service or v_ticket.room_block_id is null then
    return;
  end if;

  return query
    select distinct b.code, br.check_in, br.check_out
    from public.booking_rooms br
    join public.bookings b on b.id = br.booking_id
    where br.hotel_id = v_ticket.hotel_id
      and br.room_id = v_ticket.room_id
      and (br.status = 'confirmed'
           or (br.status = 'pending' and br.held_until is not null
               and br.held_until > now()))
      and b.status in ('pending', 'confirmed', 'checked_in')
      and br.check_in < v_ticket.oos_until
      and br.check_out > v_ticket.oos_from
    order by br.check_in;
end;
$$;

revoke all on function public.maintenance_ticket_conflicts(uuid) from public, anon;
grant execute on function public.maintenance_ticket_conflicts(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 9) Confirmación manual en el panel (base 0018) + re-chequeo explícito.
--    Hasta hoy la confirmación confiaba solo en la exclusión, que con el
--    cambio nuevo ya no ve a las solicitudes sin apartado: el re-chequeo da
--    el mensaje claro en el panel en vez de un error crudo de la base.
--    (La exclusión sigue frenando la carrera entre dos confirmaciones a la
--    vez; el mensaje de esa carrera lo muestra la capa de acciones.)
-- ---------------------------------------------------------------------------
create or replace function public.confirm_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
begin
  select id, hotel_id, code, status into v_booking
  from public.bookings where id = p_booking_id for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(v_booking.hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(v_booking.hotel_id, 'bookings', 'edit') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_booking.status <> 'pending' then
    raise exception 'Solo se puede confirmar una reserva pendiente' using errcode = 'check_violation';
  end if;

  -- Re-chequeo (D-323/E.242): otra reserva ya confirmó la habitación, o hay
  -- un apartado de pago vigente sobre ella. Sin esto, confirmar pisaría a
  -- la otra solicitud en silencio hasta que la exclusión explotara.
  if exists (
    select 1
    from public.booking_rooms mine
    join public.booking_rooms br
      on br.room_id = mine.room_id
     and br.booking_id <> mine.booking_id
     and br.hotel_id = mine.hotel_id
     and (br.status = 'confirmed'
          or (br.status = 'pending' and br.held_until is not null
              and br.held_until > now()))
     and br.check_in < mine.check_out and br.check_out > mine.check_in
    where mine.booking_id = p_booking_id and mine.status = 'pending'
  ) then
    raise exception 'La habitación ya está ocupada en esas fechas por otra reserva o por un pago en curso. Coordiná con el huésped antes de confirmar esta solicitud.'
      using errcode = 'exclusion_violation';
  end if;

  -- Bloqueos de habitación (room_blocks) también frenan la confirmación
  -- manual: el hotel bloqueó el cuarto en esas fechas para mantenimiento
  -- u otro motivo y la solicitud no puede confirmarse encima.
  if exists (
    select 1
    from public.booking_rooms mine
    join public.room_blocks rb
      on rb.hotel_id = mine.hotel_id
     and (rb.room_id = mine.room_id or rb.room_id is null)
     and rb.check_in < mine.check_out and rb.check_out > mine.check_in
    where mine.booking_id = p_booking_id and mine.status = 'pending'
  ) then
    raise exception 'La habitación está bloqueada en esas fechas: no se puede confirmar esta solicitud hasta que se libere el bloqueo.'
      using errcode = 'exclusion_violation';
  end if;

  update public.bookings
    set status = 'confirmed', expires_at = null,
        hold_started_at = null, hold_expires_at = null,
        late_payment_review = false
  where id = p_booking_id;
  update public.booking_rooms set status = 'confirmed', held_until = null
  where booking_id = p_booking_id and status = 'pending';

  perform public.log_audit(v_booking.hotel_id, 'confirm', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'from', v_booking.status, 'to', 'confirmed'));
end;
$$;

revoke all on function public.confirm_booking(uuid) from public;
grant execute on function public.confirm_booking(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 9 bis) Cancelación (base 0018) limpiando el apartado.
--     Cancelar una solicitud apartada debe liberar la habitación al instante:
--     se limpia el apartado en cabecera y en líneas (held_until = null) junto
--     con el cambio de estado, para que ninguna línea cancelada conserve un
--     apartado cargado. (Con el predicado de §2 ya no bloquearía, pero no se
--     deja estado sucio para lecturas futuras.)
-- ---------------------------------------------------------------------------
create or replace function public.cancel_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
begin
  select id, hotel_id, code, status into v_booking
  from public.bookings where id = p_booking_id for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(v_booking.hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(v_booking.hotel_id, 'bookings', 'cancel') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_booking.status not in ('pending', 'confirmed') then
    raise exception 'Solo se puede cancelar una reserva pendiente o confirmada'
      using errcode = 'check_violation';
  end if;

  update public.bookings
    set status = 'cancelled', hold_started_at = null, hold_expires_at = null
  where id = p_booking_id;
  update public.booking_rooms set status = 'cancelled', held_until = null
  where booking_id = p_booking_id;

  perform public.log_audit(v_booking.hotel_id, 'cancel', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'from', v_booking.status, 'to', 'cancelled'));
end;
$$;

revoke all on function public.cancel_booking(uuid) from public;
grant execute on function public.cancel_booking(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 10) Apartado al tocar «Pagar online» (D-324) — función NUEVA.
--     La llama el servidor (service_role) desde initiateWebPayment, DESPUÉS
--     de validar código/token/estado/importes/cuenta y ANTES de crear la
--     preferencia de Mercado Pago: si el apartado no se puede tomar, no se
--     crea ninguna preferencia (nadie paga por una habitación que ya perdió).
--     Devuelve el fin del apartado para fijar la expiración del link de MP
--     a ese mismo instante (cambio de app, ver el plan).
-- ---------------------------------------------------------------------------
create function public.start_web_payment_hold(p_booking_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_until   timestamptz;
begin
  select id, hotel_id, code, status, expires_at, hold_expires_at, hold_attempts
    into v_booking
  from public.bookings where id = p_booking_id
  for update;

  if v_booking.id is null then
    raise exception 'Solicitud no encontrada' using errcode = 'no_data_found';
  end if;

  if v_booking.status <> 'pending' then
    raise exception 'Esta solicitud ya no está pendiente de pago' using errcode = 'check_violation';
  end if;

  if v_booking.expires_at is not null and v_booking.expires_at <= now() then
    raise exception 'La solicitud venció. Hacé una solicitud nueva.' using errcode = 'check_violation';
  end if;

  -- Re-toque dentro de la ventana: el mismo apartado, sin extenderlo.
  if v_booking.hold_expires_at is not null and v_booking.hold_expires_at > now() then
    update public.booking_rooms
      set held_until = v_booking.hold_expires_at
    where booking_id = p_booking_id and status = 'pending';
    return v_booking.hold_expires_at;
  end if;

  -- Máximo 3 apartados por solicitud (decisión del responsable, 23/12/2026):
  -- el re-toque dentro de la ventana vigente (rama de arriba) no cuenta;
  -- cada apartado nuevo tras un vencimiento suma uno. Agotados, el huésped
  -- coordina con el hotel («Consultar al hotel») y el hotel confirma a mano
  -- si corresponde.
  if v_booking.hold_attempts >= 3 then
    raise exception 'Esta solicitud ya alcanzó el máximo de 3 apartados de pago. Coordiná con el hotel para completar la reserva.'
      using errcode = 'check_violation';
  end if;

  -- Conflicto con lo que ya ganó: confirmada ajena, apartado vigente ajeno
  -- o bloqueo de la habitación en esas fechas.
  if exists (
    select 1
    from public.booking_rooms mine
    join public.booking_rooms br
      on br.room_id = mine.room_id
     and br.booking_id <> mine.booking_id
     and br.hotel_id = mine.hotel_id
     and (br.status = 'confirmed'
          or (br.status = 'pending' and br.held_until is not null
              and br.held_until > now()))
     and br.check_in < mine.check_out and br.check_out > mine.check_in
    where mine.booking_id = p_booking_id and mine.status = 'pending'
  ) or exists (
    select 1
    from public.booking_rooms mine
    join public.room_blocks rb
      on rb.hotel_id = mine.hotel_id
     and (rb.room_id = mine.room_id or rb.room_id is null)
     and rb.check_in < mine.check_out and rb.check_out > mine.check_in
    where mine.booking_id = p_booking_id and mine.status = 'pending'
  ) then
    raise exception 'Esta solicitud ya no está disponible en esas fechas: la habitación se ocupó por otra reserva.'
      using errcode = 'exclusion_violation';
  end if;

  -- 30 minutos, sin pasar el vencimiento general de la solicitud.
  v_until := least(now() + interval '30 minutes',
                   coalesce(v_booking.expires_at, now() + interval '30 minutes'));

  update public.bookings
    set hold_started_at = now(), hold_expires_at = v_until,
        hold_attempts = hold_attempts + 1
  where id = p_booking_id;

  begin
    update public.booking_rooms
      set held_until = v_until
    where booking_id = p_booking_id and status = 'pending';
  exception when exclusion_violation then
    raise exception 'Esta solicitud ya no está disponible en esas fechas: la habitación se ocupó por otra reserva.'
      using errcode = 'exclusion_violation';
  end;

  perform public.log_audit(v_booking.hotel_id, 'hold_start', 'booking', p_booking_id::text,
    jsonb_build_object('code', v_booking.code, 'hold_until', v_until));

  return v_until;
end;
$$;

comment on function public.start_web_payment_hold(uuid) is
  'E.242/D-324: aparta una solicitud pendiente por 30 min al tocar «Pagar online». Solo service_role (servidor).';

revoke all on function public.start_web_payment_hold(uuid) from public, anon, authenticated;
grant execute on function public.start_web_payment_hold(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 11) Confirmación por pago web (base 0136) con pago tardío registrado.
--     Cambia el retorno a text: 'confirmed' | 'late_registered' |
--     'already_processed'. La ruta del webhook (app) debe tratar
--     'late_registered' como OK (200): el dinero quedó registrado y marcado
--     para revisión; responder 500 solo haría reintentar a Mercado Pago.
--     La versión void anterior se borra primero (mismo nombre y argumentos,
--     distinto retorno: CREATE OR REPLACE no alcanza).
-- ---------------------------------------------------------------------------
drop function if exists public.confirm_web_payment(uuid, integer, text);

create function public.confirm_web_payment(
  p_booking_id   uuid,
  p_amount_cents integer,
  p_payment_id   text
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_expected integer;
  v_conflict boolean;
  v_note     text := 'Mercado Pago ' || p_payment_id;
begin
  select b.id, b.hotel_id, b.code, b.status, b.total_cents, b.deposit_cents,
         coalesce(nullif(h.currency, ''), 'ARS') as currency
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.id = p_booking_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  -- El mismo pago ya registrado (reintento del webhook): no se duplica.
  -- La comparación es EXACTA contra las notas conocidas que esta función
  -- escribe ('Mercado Pago <id>' y sus tres sufijos): nada de LIKE por
  -- prefijo, para que el pago 'mp-1' jamás se confunda con 'mp-12'.
  if exists (
    select 1 from public.payments
    where booking_id = v_booking.id
      and note in (
        v_note,
        v_note || ' (pago tardío: la solicitud ya no estaba pendiente; revisar devolución)',
        v_note || ' (la habitación se ocupó antes de acreditarse: revisar devolución)',
        v_note || ' (la reserva ya estaba confirmada: revisar devolución)'
      )
  ) then
    return 'already_processed';
  end if;

  if v_booking.status <> 'pending' then
    -- Pago NUEVO sobre una reserva que ya no está pendiente —incluida una
    -- YA CONFIRMADA—: el dinero entró igual. Se registra, se marca para
    -- revisión (devolución por MP o coordinación) y la reserva NO cambia
    -- de estado. (Confirmada ocurre si el huésped paga de nuevo con otra
    -- preferencia/link viejo después de que la primera seña confirmó.)
    insert into public.payments
      (hotel_id, booking_id, amount_cents, currency, method, type, note, created_by)
    values
      (v_booking.hotel_id, v_booking.id, p_amount_cents, v_booking.currency, 'other',
       case when p_amount_cents >= v_booking.total_cents then 'full' else 'deposit' end,
       case when v_booking.status = 'confirmed'
         then v_note || ' (la reserva ya estaba confirmada: revisar devolución)'
         else v_note || ' (pago tardío: la solicitud ya no estaba pendiente; revisar devolución)'
       end, null);

    update public.bookings set late_payment_review = true where id = v_booking.id;

    perform public.log_audit(v_booking.hotel_id, 'late_payment', 'booking', v_booking.id::text,
      jsonb_build_object('code', v_booking.code, 'via', 'mercadopago', 'payment_id', p_payment_id,
                         'amount_cents', p_amount_cents, 'previous_status', v_booking.status));

    return 'late_registered';
  end if;

  v_expected := coalesce(v_booking.deposit_cents, v_booking.total_cents);
  if p_amount_cents is null or p_amount_cents < v_expected then
    raise exception 'El pago no cubre la seña esperada de la reserva'
      using errcode = 'check_violation';
  end if;

  -- ¿La habitación ya se confirmó para otra reserva, o hay un apartado
  -- vigente ajeno, en un rango solapado con alguna de mis líneas?
  select exists (
    select 1
    from public.booking_rooms mine
    join public.booking_rooms br
      on br.room_id = mine.room_id
     and br.booking_id <> mine.booking_id
     and br.hotel_id = mine.hotel_id
     and (br.status = 'confirmed'
          or (br.status = 'pending' and br.held_until is not null
              and br.held_until > now()))
     and br.check_in < mine.check_out and br.check_out > mine.check_in
    where mine.booking_id = v_booking.id and mine.status = 'pending'
  ) or exists (
    -- Bloqueos de habitación: si el hotel bloqueó el cuarto en esas fechas
    -- (mantenimiento), el pago igual se registra pero NO confirma: queda
    -- marcado para revisión/devolución, nunca confirmado en silencio.
    select 1
    from public.booking_rooms mine
    join public.room_blocks rb
      on rb.hotel_id = mine.hotel_id
     and (rb.room_id = mine.room_id or rb.room_id is null)
     and rb.check_in < mine.check_out and rb.check_out > mine.check_in
    where mine.booking_id = v_booking.id and mine.status = 'pending'
  ) into v_conflict;

  insert into public.payments
    (hotel_id, booking_id, amount_cents, currency, method, type, note, created_by)
  values
    (v_booking.hotel_id, v_booking.id, p_amount_cents, v_booking.currency, 'other',
     case when p_amount_cents >= v_booking.total_cents then 'full' else 'deposit' end,
     case when v_conflict
       then v_note || ' (la habitación se ocupó antes de acreditarse: revisar devolución)'
       else v_note end,
     null);

  if v_conflict then
    -- Pagó en tiempo (apartado vigente o preferencia viva), pero durante el
    -- pago el hotel confirmó la habitación a otra solicitud (coordinación a
    -- mano) y la exclusión ya no admite la confirmación. El pago queda
    -- registrado y la solicitud sigue pendiente, marcada para revisión:
    -- el hotel devuelve por MP o coordina cambio de habitación/fecha.
    update public.bookings
      set late_payment_review = true, hold_started_at = null, hold_expires_at = null
    where id = v_booking.id;

    update public.booking_rooms set held_until = null
    where booking_id = v_booking.id and status = 'pending';

    perform public.log_audit(v_booking.hotel_id, 'confirm_conflict_late_payment', 'booking', v_booking.id::text,
      jsonb_build_object('code', v_booking.code, 'via', 'mercadopago', 'payment_id', p_payment_id,
                         'amount_cents', p_amount_cents, 'deposit_cents', v_expected,
                         'total_cents', v_booking.total_cents));

    return 'late_registered';
  end if;

  update public.bookings
    set status = 'confirmed', expires_at = null,
        hold_started_at = null, hold_expires_at = null
  where id = v_booking.id;

  update public.booking_rooms set status = 'confirmed', held_until = null
  where booking_id = v_booking.id and status = 'pending';

  perform public.log_audit(v_booking.hotel_id, 'confirm', 'booking', v_booking.id::text,
    jsonb_build_object('code', v_booking.code, 'via', 'mercadopago', 'payment_id', p_payment_id,
                       'amount_cents', p_amount_cents, 'deposit_cents', v_expected,
                       'total_cents', v_booking.total_cents));

  return 'confirmed';
end;
$$;

comment on function public.confirm_web_payment(uuid, integer, text) is
  'E.242: confirma una reserva web por pago acreditado; si llega tarde o la habitación ya está ocupada, registra el pago y marca late_payment_review. Devuelve confirmed|late_registered|already_processed.';

-- Solo service_role (el webhook), igual que el cierre urgente de la 0155:
-- esta función se RECREA arriba (DROP + CREATE por el cambio de retorno),
-- y una función recién creada puede nacer con EXECUTE para PUBLIC según los
-- default privileges del rol que la aplica. El revoke explícito de PUBLIC,
-- anon y authenticated en la misma migración deja el cierre garantizado
-- sin depender de esos defaults.
revoke all on function public.confirm_web_payment(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.confirm_web_payment(uuid, integer, text) to service_role;

-- ---------------------------------------------------------------------------
-- 12) Barrido de vencimientos (base 0016 + grants finales 0037/0151).
--     Dos relojes: (a) el apartado de 30 min vencido libera SOLO el apartado
--     (la solicitud sigue pendiente hasta su vencimiento general);
--     (b) el vencimiento general de la solicitud la pasa a expired y libera
--     todo, como hoy. El cron de pg_cron (0044) ya corre esto cada minuto.
--     Caminos de estado revisados SIN cambio en esta migración: check-in
--     (cabecera confirmed->checked_in, líneas intactas), check-out y
--     no-show (líneas confirmed->cancelled: llegan con held_until ya limpio
--     desde las confirmaciones de §9/§11, y con el predicado de §2 un
--     held_until residual no bloquearía de todos modos), undo_no_show y
--     set_booking_guests (sin cambio de estados de línea). La única baja
--     de líneas desde `pending` que apartaba era cancelar/vencer, y ambas
--     limpian held_until arriba (§9 bis y los dos bucles (b) de esta sección).
-- ---------------------------------------------------------------------------
create or replace function public.expire_pending_bookings()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_count integer := 0;
begin
  -- (a) Apartados vencidos de solicitudes todavía vivas: se libera el
  -- apartado (cabecera y líneas), la solicitud NO vence.
  for v_booking in
    select id, hotel_id, code, hold_expires_at
    from public.bookings
    where status = 'pending'
      and hold_expires_at is not null
      and hold_expires_at <= now()
      and (expires_at is null or expires_at > now())
    order by hold_expires_at
    for update
  loop
    update public.bookings
      set hold_started_at = null, hold_expires_at = null
    where id = v_booking.id;

    update public.booking_rooms
      set held_until = null
    where booking_id = v_booking.id and status = 'pending';

    perform public.log_audit(
      v_booking.hotel_id, 'hold_expire', 'booking', v_booking.id::text,
      jsonb_build_object('code', v_booking.code, 'hold_expires_at', v_booking.hold_expires_at)
    );
  end loop;

  -- (b) Solicitudes vencidas en general: como hoy.
  for v_booking in
    select id, hotel_id, code
    from public.bookings
    where status = 'pending'
      and expires_at is not null
      and expires_at <= now()
    order by expires_at
    for update
  loop
    update public.bookings set status = 'expired' where id = v_booking.id;

    update public.booking_rooms
    set status = 'cancelled', held_until = null
    where booking_id = v_booking.id and status = 'pending';

    perform public.log_audit(
      v_booking.hotel_id, 'expire', 'booking', v_booking.id::text,
      jsonb_build_object('code', v_booking.code)
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.expire_pending_bookings() from public, anon, authenticated;
grant execute on function public.expire_pending_bookings() to postgres;

create or replace function public.expire_pending_bookings_for_hotel(p_hotel_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_count   integer := 0;
begin
  if not public.has_permission(p_hotel_id, 'bookings', 'edit') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  -- (a) Apartados vencidos de este hotel (mismo criterio que la global).
  for v_booking in
    select id, hotel_id, code, hold_expires_at
    from public.bookings
    where hotel_id = p_hotel_id
      and status = 'pending'
      and hold_expires_at is not null
      and hold_expires_at <= now()
      and (expires_at is null or expires_at > now())
    order by hold_expires_at
    for update
  loop
    update public.bookings
      set hold_started_at = null, hold_expires_at = null
    where id = v_booking.id;

    update public.booking_rooms
      set held_until = null
    where booking_id = v_booking.id and status = 'pending';

    perform public.log_audit(
      v_booking.hotel_id, 'hold_expire', 'booking', v_booking.id::text,
      jsonb_build_object('code', v_booking.code, 'hold_expires_at', v_booking.hold_expires_at)
    );
  end loop;

  -- (b) Solicitudes vencidas de este hotel: como hoy.
  for v_booking in
    select id, hotel_id, code
    from public.bookings
    where hotel_id = p_hotel_id
      and status = 'pending'
      and expires_at is not null
      and expires_at <= now()
    order by expires_at
    for update
  loop
    update public.bookings set status = 'expired' where id = v_booking.id;

    update public.booking_rooms
    set status = 'cancelled', held_until = null
    where booking_id = v_booking.id and status = 'pending';

    perform public.log_audit(
      v_booking.hotel_id, 'expire', 'booking', v_booking.id::text,
      jsonb_build_object('code', v_booking.code)
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.expire_pending_bookings_for_hotel(uuid) from public, anon;
grant execute on function public.expire_pending_bookings_for_hotel(uuid) to authenticated, service_role;

commit;

-- ===========================================================================
-- Verificación posterior a aplicar (manual, fuera de la migración):
--   * select count(*) from public.bookings where late_payment_review;
--   * solapes confirmados (debe dar 0; la exclusión lo garantiza, pero sirve
--     de cinturón): buscar pares confirmed/held solapados por habitación.
--   * pruebas de la 0037/DB existentes + las nuevas de E.242 (ver el plan).
-- ===========================================================================
