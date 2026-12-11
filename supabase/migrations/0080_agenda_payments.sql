-- 0080 · Paquete 13 (Parte D): pagos de anunciantes (cuenta MP de la plataforma)
-- Precios versionados (la orden copia el monto al crearla), órdenes con
-- vencimiento a las 48 h y confirmación idempotente por webhook: al pagarse
-- la publicación el evento pasa a published; el destacado pago crea la fila
-- en agenda_featured. La plataforma NO factura: invoice_number es un texto
-- libre que carga el admin global (factura con su propio sistema).

create table public.agenda_pricing (
  id                 uuid primary key default gen_random_uuid(),
  publication_cents  int not null check (publication_cents >= 0),
  featured_day_cents int not null check (featured_day_cents >= 0),
  effective_from     timestamptz not null default now(),
  created_by         uuid references auth.users (id) on delete set null,
  created_at         timestamptz not null default now()
);

comment on table public.agenda_pricing is
  'Precios vigentes de agenda (histórico: cada fila es un precio nuevo; las órdenes copian el monto).';

create index agenda_pricing_effective_idx
  on public.agenda_pricing (effective_from desc);

create table public.agenda_orders (
  id                uuid primary key default gen_random_uuid(),
  organizer_id      uuid not null references public.agenda_organizers (id) on delete restrict,
  event_id          uuid not null references public.agenda_events (id) on delete cascade,
  kind              text not null check (kind in ('publication', 'featured')),
  featured_from     date,
  featured_to       date,
  amount_cents      int not null check (amount_cents >= 0),
  status            text not null default 'pending'
                      check (status in ('pending', 'paid', 'expired', 'cancelled')),
  mp_preference_id  text,
  mp_payment_id     text,
  paid_at           timestamptz,
  invoice_number    text,
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null default (now() + interval '48 hours'),
  check (
    (kind = 'publication' and featured_from is null and featured_to is null)
    or (kind = 'featured' and featured_from is not null and featured_to is not null and featured_to >= featured_from)
  )
);

comment on table public.agenda_orders is
  'Órdenes de pago de anunciantes (publicación/destacado). Vencen a las 48 h; el monto se copia al crear.';

create index agenda_orders_organizer_created_idx
  on public.agenda_orders (organizer_id, created_at desc);
create index agenda_orders_event_idx
  on public.agenda_orders (event_id, kind, status);

alter table public.agenda_pricing enable row level security;
alter table public.agenda_orders enable row level security;

grant select on public.agenda_pricing to authenticated;
revoke insert, update, delete on public.agenda_pricing from authenticated;

grant select on public.agenda_orders to authenticated;
revoke insert, update, delete on public.agenda_orders from authenticated;

create policy agenda_pricing_select on public.agenda_pricing
  for select to authenticated
  using (true);

create policy agenda_orders_select on public.agenda_orders
  for select to authenticated
  using (
    public.is_platform_admin()
    or organizer_id = public.agenda_organizer_id()
  );

-- Precio vigente (última fila efectiva).
create or replace function public.current_agenda_pricing()
returns table (publication_cents int, featured_day_cents int, effective_from timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select publication_cents, featured_day_cents, effective_from
  from public.agenda_pricing
  where effective_from <= now()
  order by effective_from desc
  limit 1;
$$;

revoke all on function public.current_agenda_pricing() from public;
grant execute on function public.current_agenda_pricing() to authenticated;

-- Nuevo precio (solo admin global). No pisa filas: las órdenes ya creadas
-- conservan su monto copiado.
create or replace function public.set_agenda_pricing(
  p_publication_cents  int,
  p_featured_day_cents int
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if coalesce(p_publication_cents, -1) < 0 or coalesce(p_featured_day_cents, -1) < 0 then
    raise exception 'Los montos no pueden ser negativos' using errcode = 'check_violation';
  end if;

  insert into public.agenda_pricing (publication_cents, featured_day_cents, created_by)
  values (p_publication_cents, p_featured_day_cents, auth.uid());

  perform public.log_audit(
    null, 'create', 'agenda_pricing', 'current',
    jsonb_build_object(
      'publication_cents', p_publication_cents,
      'featured_day_cents', p_featured_day_cents
    )
  );
end;
$$;

comment on function public.set_agenda_pricing(int, int) is
  'Fija precios nuevos de agenda (solo admin global). Las órdenes existentes conservan su monto. Audita.';

revoke all on function public.set_agenda_pricing(int, int) from public, anon;
grant execute on function public.set_agenda_pricing(int, int) to authenticated;

-- Crear orden (editor de su organizador). Reutiliza la pendiente vigente del
-- mismo evento/tipo/rango para no duplicar checkout.
create or replace function public.create_agenda_order(
  p_event_id      uuid,
  p_kind          text,
  p_featured_from date default null,
  p_featured_to   date default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event record;
  v_pricing record;
  v_amount int;
  v_existing uuid;
  v_id uuid;
begin
  select * into v_event from public.agenda_events where id = p_event_id for update;
  if v_event.id is null then
    raise exception 'Evento no encontrado' using errcode = 'no_data_found';
  end if;

  if not public.is_platform_admin() and v_event.organizer_id <> public.agenda_organizer_id() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if p_kind not in ('publication', 'featured') then
    raise exception 'Tipo de orden inválido' using errcode = 'check_violation';
  end if;

  if p_kind = 'publication' and v_event.status <> 'approved_unpaid' then
    raise exception 'Solo se puede pagar la publicación de un evento aprobado pendiente de pago'
      using errcode = 'check_violation';
  end if;

  if p_kind = 'featured' then
    if v_event.status not in ('approved_unpaid', 'published') then
      raise exception 'Solo se puede destacar un evento aprobado o publicado' using errcode = 'check_violation';
    end if;
    if p_featured_from is null or p_featured_to is null or p_featured_to < p_featured_from then
      raise exception 'Rango de destacado inválido' using errcode = 'check_violation';
    end if;
  end if;

  -- Vence las pendientes vencidas del evento antes de buscar una reutilizable.
  update public.agenda_orders
  set status = 'expired'
  where event_id = p_event_id and status = 'pending' and expires_at <= now();

  select id into v_existing
  from public.agenda_orders
  where event_id = p_event_id
    and kind = p_kind
    and status = 'pending'
    and (p_kind = 'publication' or (featured_from = p_featured_from and featured_to = p_featured_to))
  order by created_at desc
  limit 1;
  if v_existing is not null then
    return v_existing;
  end if;

  select * into v_pricing from public.current_agenda_pricing();
  if v_pricing.publication_cents is null then
    raise exception 'Todavía no hay precios de agenda configurados' using errcode = 'check_violation';
  end if;

  v_amount := case
    when p_kind = 'publication' then v_pricing.publication_cents
    else v_pricing.featured_day_cents * (p_featured_to - p_featured_from + 1)
  end;

  insert into public.agenda_orders (
    organizer_id, event_id, kind, featured_from, featured_to, amount_cents
  ) values (
    v_event.organizer_id, p_event_id, p_kind, p_featured_from, p_featured_to, v_amount
  )
  returning id into v_id;

  perform public.log_audit(
    null, 'create', 'agenda_order', v_id::text,
    jsonb_build_object('event_id', p_event_id, 'kind', p_kind, 'amount_cents', v_amount)
  );

  return v_id;
end;
$$;

comment on function public.create_agenda_order(uuid, text, date, date) is
  'Crea (o reutiliza) la orden pendiente de publicación/destacado copiando el precio vigente. Vence a las 48 h. Audita.';

revoke all on function public.create_agenda_order(uuid, text, date, date) from public, anon;
grant execute on function public.create_agenda_order(uuid, text, date, date) to authenticated;

-- Adjuntar la preferencia de MP creada para esta orden (editor propio).
create or replace function public.attach_agenda_order_preference(
  p_order_id         uuid,
  p_mp_preference_id text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order record;
begin
  select * into v_order from public.agenda_orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Orden no encontrada' using errcode = 'no_data_found';
  end if;
  if not public.is_platform_admin() and v_order.organizer_id <> public.agenda_organizer_id() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  if v_order.status <> 'pending' then
    raise exception 'La orden ya no está pendiente' using errcode = 'check_violation';
  end if;

  update public.agenda_orders
  set mp_preference_id = p_mp_preference_id
  where id = p_order_id;
end;
$$;

comment on function public.attach_agenda_order_preference(uuid, text) is
  'Guarda el id de preferencia de Mercado Pago de una orden pendiente del propio organizador.';

revoke all on function public.attach_agenda_order_preference(uuid, text) from public, anon;
grant execute on function public.attach_agenda_order_preference(uuid, text) to authenticated;

create or replace function public.cancel_agenda_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order record;
begin
  select * into v_order from public.agenda_orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Orden no encontrada' using errcode = 'no_data_found';
  end if;
  if not public.is_platform_admin() and v_order.organizer_id <> public.agenda_organizer_id() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  if v_order.status <> 'pending' then
    raise exception 'Solo se puede cancelar una orden pendiente' using errcode = 'check_violation';
  end if;

  update public.agenda_orders set status = 'cancelled' where id = p_order_id;

  perform public.log_audit(
    null, 'cancel', 'agenda_order', p_order_id::text,
    jsonb_build_object('event_id', v_order.event_id, 'kind', v_order.kind)
  );
end;
$$;

comment on function public.cancel_agenda_order(uuid) is
  'Cancela una orden pendiente (editor propio o admin global). Audita.';

revoke all on function public.cancel_agenda_order(uuid) from public, anon;
grant execute on function public.cancel_agenda_order(uuid) to authenticated;

-- Vencer pendientes vencidas (la llaman las pantallas y el webhook).
create or replace function public.expire_agenda_orders()
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count int;
begin
  update public.agenda_orders
  set status = 'expired'
  where status = 'pending' and expires_at <= now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

comment on function public.expire_agenda_orders() is
  'Marca vencidas (48 h) las órdenes pendientes. Devuelve cuántas vencieron.';

revoke all on function public.expire_agenda_orders() from public, anon;
grant execute on function public.expire_agenda_orders() to authenticated;

-- Confirmación del pago (solo service_role vía webhook, o admin global en
-- pruebas). Idempotente: una orden pagada no se vuelve a aplicar. Monto
-- exacto contra el copiado al crear la orden.
create or replace function public.confirm_agenda_payment(
  p_order_id      uuid,
  p_payment_id    text,
  p_amount_cents  int
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order record;
  v_event record;
begin
  if session_user::text not in ('service_role', 'postgres', 'supabase_admin') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_order from public.agenda_orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Orden no encontrada' using errcode = 'no_data_found';
  end if;

  if v_order.status = 'paid' then
    return; -- idempotente: doble notificación, un solo efecto.
  end if;
  if v_order.status <> 'pending' then
    raise exception 'La orden no está pendiente' using errcode = 'check_violation';
  end if;

  if p_amount_cents is distinct from v_order.amount_cents then
    raise exception 'El monto pagado no coincide con la orden' using errcode = 'check_violation';
  end if;

  select * into v_event from public.agenda_events where id = v_order.event_id for update;

  update public.agenda_orders
  set status = 'paid', mp_payment_id = p_payment_id, paid_at = now()
  where id = p_order_id;

  if v_order.kind = 'publication' then
    update public.agenda_events
    set status = 'published',
        published_at = coalesce(published_at, now()),
        rejection_reason = null
    where id = v_order.event_id and status = 'approved_unpaid';
  else
    insert into public.agenda_featured (event_id, from_date, to_date)
    values (v_order.event_id, v_order.featured_from, v_order.featured_to)
    on conflict do nothing;
  end if;

  perform public.log_audit(
    null, 'pay', 'agenda_order', p_order_id::text,
    jsonb_build_object(
      'event_id', v_order.event_id, 'kind', v_order.kind,
      'amount_cents', p_amount_cents, 'mp_payment_id', p_payment_id
    )
  );
end;
$$;

comment on function public.confirm_agenda_payment(uuid, text, int) is
  'Confirma una orden pagada (webhook MP plataforma): publica o crea el destacado. Idempotente y monto exacto. Audita.';

revoke all on function public.confirm_agenda_payment(uuid, text, int) from public, anon, authenticated;
grant execute on function public.confirm_agenda_payment(uuid, text, int) to service_role;

-- N° de factura externa (lo carga el admin global; la plataforma no factura).
create or replace function public.set_agenda_order_invoice(
  p_order_id       uuid,
  p_invoice_number text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if not exists (select 1 from public.agenda_orders where id = p_order_id) then
    raise exception 'Orden no encontrada' using errcode = 'no_data_found';
  end if;

  update public.agenda_orders
  set invoice_number = nullif(trim(coalesce(p_invoice_number, '')), '')
  where id = p_order_id;

  perform public.log_audit(
    null, 'update', 'agenda_order_invoice', p_order_id::text,
    jsonb_build_object('invoice_number', p_invoice_number)
  );
end;
$$;

comment on function public.set_agenda_order_invoice(uuid, text) is
  'Carga el N° de comprobante externo de una orden (solo admin global). Audita.';

revoke all on function public.set_agenda_order_invoice(uuid, text) from public, anon;
grant execute on function public.set_agenda_order_invoice(uuid, text) to authenticated;
