-- 0142 — Anular pagos por movimiento compensatorio (M13, E.203).
--
-- Un pago mal cargado se corrige SIN editar ni borrar el original (los pagos
-- son inmutables): se inserta una fila `reversal` con importe NEGATIVO igual
-- a -(original), tipo `reversal` y referencia al pago que anula. Como todos
-- los consumidores suman `amount_cents`, el saldo/cuenta/reportes dan el neto
-- correcto sin cambios en ellos.
--
-- Reglas:
-- * El insert directo (RLS) solo permite pagos normales (amount > 0, type
--   distinto de `reversal` y sin `reverses_payment_id`): una anulación solo
--   nace de la RPC `void_booking_payment` (security definer), que exige
--   `payments.authorize`. Nadie con `payments.create` puede saltarse la
--   autorización.
-- * FK compuesta (reverses_payment_id, hotel_id) → payments(id, hotel_id):
--   la anulación siempre apunta a un pago del mismo hotel.
-- * Un trigger BEFORE INSERT garantiza que la anulación sea de la misma
--   reserva, con importe exactamente opuesto, misma moneda y mismo método
--   (defensa en profundidad además de la RPC).
-- * Índice único parcial: un pago se anula una sola vez.

-- ---------------------------------------------------------------------------
-- 1) Columnas y restricciones
-- ---------------------------------------------------------------------------
alter table public.payments
  add column if not exists reverses_payment_id uuid;

-- Unique necesario para la FK compuesta.
alter table public.payments
  add constraint payments_id_hotel_unique unique (id, hotel_id);

alter table public.payments
  add constraint payments_reverses_fk
    foreign key (reverses_payment_id, hotel_id)
    references public.payments (id, hotel_id);

-- Ampliar type (agrega `reversal`) y relajar amount: un negativo solo puede
-- existir si anula un pago.
alter table public.payments drop constraint if exists payments_type_check;
alter table public.payments add constraint payments_type_check
  check (type in ('deposit', 'partial', 'full', 'reversal'));

alter table public.payments drop constraint if exists payments_amount_cents_check;
alter table public.payments add constraint payments_amount_cents_check
  check (amount_cents > 0 or (amount_cents < 0 and reverses_payment_id is not null));

-- Coherencia tipo ↔ referencia: `reversal` si y solo si hay reverses_payment_id.
alter table public.payments drop constraint if exists payments_reversal_type_check;
alter table public.payments add constraint payments_reversal_type_check
  check ((type = 'reversal') = (reverses_payment_id is not null));

-- Un pago se anula una sola vez.
create unique index payments_reversal_unique on public.payments (reverses_payment_id)
  where reverses_payment_id is not null;

-- ---------------------------------------------------------------------------
-- 2) RLS: el insert directo solo permite pagos normales.
-- ---------------------------------------------------------------------------
drop policy if exists payments_insert on public.payments;
create policy payments_insert on public.payments
  for insert to authenticated
  with check (
    public.is_hotel_member(hotel_id)
    and public.has_permission(hotel_id, 'payments', 'create')
    and amount_cents > 0
    and type <> 'reversal'
    and reverses_payment_id is null
  );

-- ---------------------------------------------------------------------------
-- 3) Guarda de coherencia de la anulación (BEFORE INSERT).
-- ---------------------------------------------------------------------------
create or replace function public.guard_payment_reversal()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_original public.payments;
begin
  if new.reverses_payment_id is not null then
    select * into v_original
    from public.payments
    where id = new.reverses_payment_id
    for update;

    if v_original.id is null then
      raise exception 'Pago original no encontrado' using errcode = 'no_data_found';
    end if;
    if v_original.type = 'reversal' then
      raise exception 'No se puede anular una anulación' using errcode = 'check_violation';
    end if;
    if new.booking_id <> v_original.booking_id then
      raise exception 'La anulación debe ser de la misma reserva' using errcode = 'check_violation';
    end if;
    if new.amount_cents <> -v_original.amount_cents then
      raise exception 'El importe de la anulación debe ser el opuesto del pago original' using errcode = 'check_violation';
    end if;
    if new.currency <> v_original.currency then
      raise exception 'La anulación debe usar la misma moneda que el pago original' using errcode = 'check_violation';
    end if;
    if new.method <> v_original.method then
      raise exception 'La anulación debe usar el mismo método que el pago original' using errcode = 'check_violation';
    end if;
    if new.type <> 'reversal' then
      raise exception 'Una anulación debe tener tipo reversal' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger payments_reversal_guard
  before insert on public.payments
  for each row execute function public.guard_payment_reversal();

-- ---------------------------------------------------------------------------
-- 4) RPC de anulación (única vía para crear una anulación).
-- ---------------------------------------------------------------------------
create or replace function public.void_booking_payment(
  p_payment_id uuid,
  p_reason     text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_payment public.payments;
  v_reason  text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  -- Localizar el pago (sin lock) para conocer la reserva y el hotel.
  select * into v_payment
  from public.payments
  where id = p_payment_id;

  if v_payment.id is null then
    raise exception 'Pago no encontrado' using errcode = 'no_data_found';
  end if;

  if not (public.is_platform_admin() or public.has_permission(v_payment.hotel_id, 'payments', 'authorize')) then
    raise exception 'Permiso insuficiente para anular pagos' using errcode = 'insufficient_privilege';
  end if;

  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 200 then
    raise exception 'Indicá el motivo de la anulación (entre 3 y 200 caracteres)' using errcode = 'check_violation';
  end if;

  -- Bloquear PRIMERO la reserva y DESPUÉS el pago, en el mismo orden que
  -- register_booking_payment (0141), para evitar deadlocks con altas
  -- simultáneas.
  perform 1 from public.bookings where id = v_payment.booking_id for update;

  select * into v_payment
  from public.payments
  where id = p_payment_id
  for update;

  -- Revalidar el estado del pago BAJO lock (autoridad ante concurrencia):
  -- no anular una anulación y no re-anular un pago ya anulado.
  if v_payment.type = 'reversal' then
    raise exception 'No se puede anular una anulación' using errcode = 'check_violation';
  end if;

  if exists (select 1 from public.payments where reverses_payment_id = v_payment.id) then
    raise exception 'Este pago ya fue anulado' using errcode = 'check_violation';
  end if;

  insert into public.payments
    (hotel_id, booking_id, amount_cents, currency, method, type, note, reverses_payment_id, created_by)
  values
    (v_payment.hotel_id, v_payment.booking_id, -v_payment.amount_cents, v_payment.currency,
     v_payment.method, 'reversal', v_reason, v_payment.id, auth.uid());

  perform public.log_audit(v_payment.hotel_id, 'void', 'payment', v_payment.id::text,
    jsonb_build_object(
      'code', (select code from public.bookings where id = v_payment.booking_id),
      'amount_cents', v_payment.amount_cents,
      'currency', v_payment.currency,
      'reason', v_reason
    ));
end;
$$;

comment on function public.void_booking_payment(uuid, text) is
  'Anula un pago con un movimiento compensatorio (fila reversal de importe opuesto). Exige payments.authorize, motivo, una sola anulación y no anular una anulación. Audita sin datos personales del huésped.';

revoke all on function public.void_booking_payment(uuid, text) from public, anon;
grant execute on function public.void_booking_payment(uuid, text) to authenticated;
