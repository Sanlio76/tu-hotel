-- 0060 · Cuenta del huésped (booking_charges) + módulo Comercio (POS)
-- Todo lo que mueve plata pasa por RPC atómicas auditadas; nada se borra:
-- los cargos y las ventas se anulan con motivo. Precios siempre desde la base.

-- ===========================================================================
-- Permisos nuevos: charges.add/void y pos.view/sell/void/manage
-- ===========================================================================
insert into public.permissions (module, action, description) values
  ('charges', 'add',    'Cargar consumos manuales a la cuenta'),
  ('charges', 'void',   'Anular consumos de la cuenta'),
  ('pos',     'view',   'Ver Comercio (productos y ventas)'),
  ('pos',     'sell',   'Vender en Comercio'),
  ('pos',     'void',   'Anular ventas de Comercio'),
  ('pos',     'manage', 'Administrar productos y puntos de venta')
on conflict (module, action) do nothing;

-- Rol inicial sugerido "Cafetería" (pos.view + pos.sell), plantilla y por hotel.
insert into public.roles (hotel_id, code, name, is_system)
values (null, 'cafeteria', 'Cafetería', true)
on conflict (hotel_id, code) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.module = 'pos' and p.action in ('view', 'sell')
where r.code = 'cafeteria'
on conflict do nothing;

insert into public.roles (hotel_id, code, name, is_system)
select h.id, 'cafeteria', 'Cafetería', true
from public.hotels h
on conflict (hotel_id, code) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.module = 'pos' and p.action in ('view', 'sell')
where r.code = 'cafeteria'
on conflict do nothing;

-- hotel_admin (plantilla y roles existentes): todo lo nuevo.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.code = 'hotel_admin'
  and p.module in ('pos', 'charges')
on conflict do nothing;

-- Recepción: vender y cargar consumos manuales (no anula).
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on
  (p.module = 'pos' and p.action in ('view', 'sell'))
  or (p.module = 'charges' and p.action = 'add')
where r.code = 'reception'
on conflict do nothing;

-- ===========================================================================
-- Tablas POS
-- ===========================================================================
create table public.pos_points (
  id         uuid primary key default gen_random_uuid(),
  hotel_id   uuid not null references public.hotels (id) on delete cascade,
  name       text not null check (char_length(name) between 2 and 80),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  constraint pos_points_hotel_name_unique unique (hotel_id, name),
  constraint pos_points_id_hotel_unique unique (id, hotel_id)
);

comment on table public.pos_points is
  'Puntos de venta del hotel (ej. Cafetería). Sin flag de concesión por ahora (ver DECISIONS).';

create table public.pos_products (
  id           uuid primary key default gen_random_uuid(),
  hotel_id     uuid not null references public.hotels (id) on delete cascade,
  point_id     uuid references public.pos_points (id) on delete set null,
  category     text not null default 'General' check (char_length(category) between 1 and 60),
  name         text not null check (char_length(name) between 1 and 120),
  price_cents  integer not null check (price_cents > 0),
  active       boolean not null default true,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on table public.pos_products is
  'Productos vendibles. point_id NULL = se vende en cualquier punto.';

create trigger pos_products_set_updated_at
  before update on public.pos_products
  for each row execute function public.set_updated_at();

create table public.pos_sales (
  id             uuid primary key default gen_random_uuid(),
  hotel_id       uuid not null,
  point_id       uuid not null references public.pos_points (id) on delete restrict,
  number         integer not null,
  status         text not null default 'paid' check (status in ('paid', 'charged', 'voided')),
  payment_method text check (payment_method is null or payment_method in ('cash', 'debit', 'credit', 'transfer', 'qr')),
  booking_id     uuid,
  total_cents    integer not null check (total_cents > 0),
  created_by     uuid default auth.uid(),
  created_at     timestamptz not null default now(),
  voided_at      timestamptz,
  voided_by      uuid,
  void_reason    text,
  constraint pos_sales_hotel_number_unique unique (hotel_id, number),
  constraint pos_sales_hotel_point_fk foreign key (point_id, hotel_id)
    references public.pos_points (id, hotel_id),
  constraint pos_sales_paid_method check (
    (status = 'paid' and payment_method is not null)
    or (status <> 'paid' and payment_method is null)
  ),
  constraint pos_sales_charged_booking check (
    (status = 'charged' and booking_id is not null)
    or (status <> 'charged' or booking_id is not null)
  ),
  constraint pos_sales_voided_consistent check (
    (voided_at is null and voided_by is null and void_reason is null)
    or (voided_at is not null and void_reason is not null and char_length(trim(void_reason)) >= 2)
  )
);

comment on table public.pos_sales is
  'Ventas del POS. Se anulan con motivo (nunca se borran). number correlativo por hotel.';

create table public.pos_sale_items (
  id                uuid primary key default gen_random_uuid(),
  hotel_id          uuid not null,
  sale_id           uuid not null references public.pos_sales (id) on delete cascade,
  product_id        uuid references public.pos_products (id) on delete restrict,
  name              text not null,
  unit_price_cents  integer not null check (unit_price_cents > 0),
  quantity          integer not null check (quantity > 0 and quantity <= 999)
);

create index pos_sale_items_sale_idx on public.pos_sale_items (sale_id);
create index pos_sales_hotel_created_idx on public.pos_sales (hotel_id, created_at desc);
create index pos_products_hotel_idx on public.pos_products (hotel_id, point_id, category, sort_order);

-- ===========================================================================
-- Cuenta del huésped
-- ===========================================================================
create table public.booking_charges (
  id           uuid primary key default gen_random_uuid(),
  hotel_id     uuid not null,
  booking_id   uuid not null,
  source       text not null check (source in ('pos', 'manual')),
  pos_sale_id  uuid references public.pos_sales (id) on delete restrict,
  description  text not null check (char_length(description) between 2 and 200),
  amount_cents integer not null check (amount_cents > 0),
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  voided_at    timestamptz,
  voided_by    uuid,
  void_reason  text,
  constraint booking_charges_booking_hotel_fk foreign key (booking_id, hotel_id)
    references public.bookings (id, hotel_id),
  constraint booking_charges_voided_consistent check (
    (voided_at is null and voided_by is null and void_reason is null)
    or (voided_at is not null and void_reason is not null and char_length(trim(void_reason)) >= 2)
  )
);

comment on table public.booking_charges is
  'Consumos de una reserva (cuenta del huésped). Se anulan con motivo; nunca se borran.';

create index booking_charges_booking_idx on public.booking_charges (booking_id, created_at);
create index booking_charges_hotel_idx on public.booking_charges (hotel_id, created_at desc);

-- N° de comprobante externo cargado a mano en el check-out (sin facturación fiscal).
alter table public.bookings
  add column if not exists invoice_number text
    check (invoice_number is null or char_length(invoice_number) between 1 and 40);

comment on column public.bookings.invoice_number is
  'N° de comprobante emitido por el sistema propio del hotel (texto libre, opcional).';

-- ===========================================================================
-- RLS y grants (mismo criterio que payments: lectura con permiso, escritura por RPC)
-- ===========================================================================
alter table public.pos_points enable row level security;
alter table public.pos_products enable row level security;
alter table public.pos_sales enable row level security;
alter table public.pos_sale_items enable row level security;
alter table public.booking_charges enable row level security;

grant select on public.pos_points, public.pos_products, public.pos_sales,
  public.pos_sale_items, public.booking_charges to authenticated;

create policy pos_points_select on public.pos_points
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'pos', 'view'));

create policy pos_products_select on public.pos_products
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'pos', 'view'));

create policy pos_sales_select on public.pos_sales
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'pos', 'view'));

create policy pos_sale_items_select on public.pos_sale_items
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'pos', 'view'));

create policy booking_charges_select on public.booking_charges
  for select to authenticated
  using (
    public.is_hotel_member(hotel_id)
    and (
      public.has_permission(hotel_id, 'bookings', 'view')
      or public.has_permission(hotel_id, 'reception', 'view')
      or public.has_permission(hotel_id, 'pos', 'view')
    )
  );

-- Esos dos catálogos sí se administran con pos.manage (CRUD directo acotado).
grant insert, update, delete on public.pos_points to authenticated;
grant insert, update, delete on public.pos_products to authenticated;

create policy pos_points_write on public.pos_points
  for all to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'pos', 'manage'))
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'pos', 'manage'));

create policy pos_products_write on public.pos_products
  for all to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'pos', 'manage'))
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'pos', 'manage'));

-- ===========================================================================
-- Saldo centralizado: alojamiento + consumos vigentes - pagos
-- ===========================================================================
create or replace function public.booking_balance(p_booking_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id uuid;
begin
  select hotel_id into v_hotel_id from public.bookings where id = p_booking_id;
  if v_hotel_id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.has_permission(v_hotel_id, 'payments', 'view') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  return coalesce((
    select b.total_cents
      + coalesce((select sum(c.amount_cents) from public.booking_charges c
                  where c.booking_id = b.id and c.voided_at is null), 0)
      - coalesce((select sum(p.amount_cents) from public.payments p
                  where p.booking_id = b.id), 0)
    from public.bookings b where b.id = p_booking_id
  ), 0);
end;
$$;

revoke all on function public.booking_balance(uuid) from public;
grant execute on function public.booking_balance(uuid) to authenticated;

-- ===========================================================================
-- Normalización de apellidos (sin mayúsculas ni acentos)
-- ===========================================================================
create or replace function public.normalize_last_name(p_value text)
returns text
language sql
immutable
as $$
  select lower(translate(trim(coalesce(p_value, '')),
    'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'));
$$;

revoke all on function public.normalize_last_name(text) from public;
grant execute on function public.normalize_last_name(text) to authenticated;

-- ===========================================================================
-- Cargos manuales a la cuenta
-- ===========================================================================
create or replace function public.add_booking_charge(
  p_booking_id   uuid,
  p_description  text,
  p_amount_cents integer
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_id      uuid;
begin
  select id, hotel_id, code, status into v_booking
  from public.bookings where id = p_booking_id for update;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.has_permission(v_booking.hotel_id, 'charges', 'add') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_booking.status <> 'checked_in' then
    raise exception 'Solo se puede cargar a una reserva con check-in realizado'
      using errcode = 'check_violation';
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'El importe debe ser mayor a cero' using errcode = 'check_violation';
  end if;

  if char_length(trim(coalesce(p_description, ''))) < 2 then
    raise exception 'Indicá el concepto del cargo' using errcode = 'check_violation';
  end if;

  insert into public.booking_charges
    (hotel_id, booking_id, source, description, amount_cents, created_by)
  values
    (v_booking.hotel_id, v_booking.id, 'manual', trim(p_description), p_amount_cents, auth.uid())
  returning id into v_id;

  perform public.log_audit(
    v_booking.hotel_id, 'create', 'booking_charge', v_id::text,
    jsonb_build_object('booking', v_booking.code, 'description', trim(p_description),
                       'amount_cents', p_amount_cents, 'source', 'manual')
  );

  return v_id;
end;
$$;

comment on function public.add_booking_charge(uuid, text, integer) is
  'Cargo manual a la cuenta de una reserva en curso (ej. lavandería). Solo checked_in.';

create or replace function public.void_booking_charge(
  p_charge_id uuid,
  p_reason    text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_charge record;
begin
  if char_length(trim(coalesce(p_reason, ''))) < 2 then
    raise exception 'El motivo de anulación es obligatorio' using errcode = 'check_violation';
  end if;

  select * into v_charge from public.booking_charges where id = p_charge_id for update;

  if v_charge.id is null then
    raise exception 'Cargo no encontrado' using errcode = 'no_data_found';
  end if;

  if not public.has_permission(v_charge.hotel_id, 'charges', 'void') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_charge.voided_at is not null then
    raise exception 'Este cargo ya está anulado' using errcode = 'check_violation';
  end if;

  if v_charge.source = 'pos' then
    raise exception 'Un consumo del POS se anula anulando la venta desde Comercio'
      using errcode = 'check_violation';
  end if;

  update public.booking_charges
  set voided_at = now(), voided_by = auth.uid(), void_reason = trim(p_reason)
  where id = p_charge_id;

  perform public.log_audit(
    v_charge.hotel_id, 'void', 'booking_charge', p_charge_id::text,
    jsonb_build_object('reason', trim(p_reason), 'amount_cents', v_charge.amount_cents)
  );
end;
$$;

comment on function public.void_booking_charge(uuid, text) is
  'Anula un cargo manual con motivo obligatorio. Los del POS se anulan con la venta.';

-- ===========================================================================
-- Ventas POS
-- ===========================================================================
create or replace function public.create_pos_sale(
  p_hotel_id        uuid,
  p_point_id        uuid,
  p_items           jsonb,
  p_mode            text,
  p_payment_method  text default null,
  p_booking_id      uuid default null,
  p_guest_last_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel       record;
  v_point       record;
  v_item        jsonb;
  v_product     record;
  v_total       integer := 0;
  v_number      integer;
  v_sale_id     uuid;
  v_booking     record;
  v_booking_code text;
  v_guest       record;
  v_expected    text;
  v_provided    text;
begin
  if p_mode not in ('paid', 'charge') then
    raise exception 'Modo de venta inválido' using errcode = 'check_violation';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta no tiene productos' using errcode = 'check_violation';
  end if;

  -- Bloquea el hotel: serializa el número correlativo y las validaciones.
  select id, name into v_hotel from public.hotels where id = p_hotel_id for update;
  if v_hotel.id is null then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  if not public.has_permission(p_hotel_id, 'pos', 'sell') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_point from public.pos_points
  where id = p_point_id and hotel_id = p_hotel_id and active = true;
  if v_point.id is null then
    raise exception 'Punto de venta no disponible' using errcode = 'check_violation';
  end if;

  if p_mode = 'paid' then
    if p_payment_method is null or p_payment_method not in ('cash', 'debit', 'credit', 'transfer', 'qr') then
      raise exception 'Indicá el medio de pago' using errcode = 'check_violation';
    end if;
  else
    if p_booking_id is null then
      raise exception 'Indicá la reserva a cargar' using errcode = 'check_violation';
    end if;

    select b.id, b.code, b.status, b.guest_id into v_booking
    from public.bookings b
    where b.id = p_booking_id and b.hotel_id = p_hotel_id
    for update of b;

    if v_booking.id is null then
      raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
    end if;

    if v_booking.status <> 'checked_in' then
      raise exception 'Solo se puede cargar a una reserva con check-in realizado'
        using errcode = 'check_violation';
    end if;
    v_booking_code := v_booking.code;

    select full_name into v_guest from public.guests where id = v_booking.guest_id;
    v_expected := public.normalize_last_name(
      coalesce((regexp_match(coalesce(v_guest.full_name, ''), '([^\s]+)\s*$'))[1], '')
    );
    v_provided := public.normalize_last_name(p_guest_last_name);
    if v_provided = '' or v_provided <> v_expected then
      raise exception 'El apellido no coincide con el titular de la reserva'
        using errcode = 'check_violation';
    end if;
  end if;

  -- Precios siempre desde la base; cualquier precio del cliente se ignora.
  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_product from public.pos_products
    where id = nullif(btrim(coalesce(v_item->>'product_id', '')), '')::uuid
      and hotel_id = p_hotel_id
      and active = true
      and (point_id is null or point_id = p_point_id)
    for share;

    if v_product.id is null then
      raise exception 'Producto no disponible: %', v_item->>'product_id'
        using errcode = 'check_violation';
    end if;

    if coalesce((v_item->>'quantity')::integer, 0) < 1
       or coalesce((v_item->>'quantity')::integer, 0) > 999 then
      raise exception 'Cantidad inválida para %', v_product.name
        using errcode = 'check_violation';
    end if;

    v_total := v_total + v_product.price_cents * (v_item->>'quantity')::integer;
  end loop;

  if v_total <= 0 then
    raise exception 'El total debe ser mayor a cero' using errcode = 'check_violation';
  end if;

  select coalesce(max(number), 0) + 1 into v_number
  from public.pos_sales where hotel_id = p_hotel_id;

  insert into public.pos_sales
    (hotel_id, point_id, number, status, payment_method, booking_id, total_cents, created_by)
  values
    (p_hotel_id, p_point_id, v_number,
     case when p_mode = 'paid' then 'paid' else 'charged' end,
     case when p_mode = 'paid' then p_payment_method else null end,
     case when p_mode = 'charge' then p_booking_id else null end,
     v_total, auth.uid())
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_product from public.pos_products
    where id = nullif(btrim(coalesce(v_item->>'product_id', '')), '')::uuid;

    insert into public.pos_sale_items
      (hotel_id, sale_id, product_id, name, unit_price_cents, quantity)
    values
      (p_hotel_id, v_sale_id, v_product.id, v_product.name,
       v_product.price_cents, (v_item->>'quantity')::integer);
  end loop;

  if p_mode = 'charge' then
    insert into public.booking_charges
      (hotel_id, booking_id, source, pos_sale_id, description, amount_cents, created_by)
    values
      (p_hotel_id, p_booking_id, 'pos', v_sale_id,
       'Venta POS N° ' || v_number || ' (' || v_point.name || ')',
       v_total, auth.uid());
  end if;

  perform public.log_audit(
    p_hotel_id, 'create', 'pos_sale', v_sale_id::text,
    jsonb_build_object('number', v_number, 'total_cents', v_total,
                       'status', case when p_mode = 'paid' then 'paid' else 'charged' end,
                       'booking', v_booking_code, 'point', v_point.name)
  );

  return v_sale_id;
end;
$$;

comment on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text) is
  'Venta POS atómica: precios desde la base; modo paid o charge a habitación checked_in con apellido confirmado.';

create or replace function public.void_pos_sale(
  p_sale_id uuid,
  p_reason  text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sale record;
begin
  if char_length(trim(coalesce(p_reason, ''))) < 2 then
    raise exception 'El motivo de anulación es obligatorio' using errcode = 'check_violation';
  end if;

  select * into v_sale from public.pos_sales where id = p_sale_id for update;

  if v_sale.id is null then
    raise exception 'Venta no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.has_permission(v_sale.hotel_id, 'pos', 'void') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_sale.status = 'voided' then
    raise exception 'Esta venta ya está anulada' using errcode = 'check_violation';
  end if;

  update public.pos_sales
  set status = 'voided', voided_at = now(), voided_by = auth.uid(),
      void_reason = trim(p_reason)
  where id = p_sale_id;

  update public.booking_charges
  set voided_at = now(), voided_by = auth.uid(), void_reason = trim(p_reason)
  where pos_sale_id = p_sale_id and voided_at is null;

  perform public.log_audit(
    v_sale.hotel_id, 'void', 'pos_sale', p_sale_id::text,
    jsonb_build_object('number', v_sale.number, 'reason', trim(p_reason),
                       'total_cents', v_sale.total_cents, 'previous_status', v_sale.status)
  );
end;
$$;

comment on function public.void_pos_sale(uuid, text) is
  'Anula una venta con motivo; si era cargo a habitación, anula también su consumo.';

-- Ancho de ticket térmico por hotel (80 mm default / 58 mm), guardado en settings.
create or replace function public.set_hotel_ticket_width(
  p_hotel_id   uuid,
  p_width_mm   integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'settings', 'manage')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if p_width_mm not in (58, 80) then
    raise exception 'Ancho de ticket inválido (usá 58 u 80 mm)' using errcode = 'check_violation';
  end if;

  update public.hotels
  set settings = settings || jsonb_build_object('ticket_width_mm', p_width_mm)
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'settings', p_hotel_id::text,
    jsonb_build_object('ticket_width_mm', p_width_mm)
  );
end;
$$;

comment on function public.set_hotel_ticket_width(uuid, integer) is
  'Ancho del ticket térmico (58 u 80 mm): settings.manage del hotel o admin global.';

grant execute on function public.set_hotel_ticket_width(uuid, integer) to authenticated;

revoke all on function public.add_booking_charge(uuid, text, integer) from public, anon;
revoke all on function public.void_booking_charge(uuid, text) from public, anon;
revoke all on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text) from public, anon;
revoke all on function public.void_pos_sale(uuid, text) from public, anon;
revoke all on function public.set_hotel_ticket_width(uuid, integer) from public, anon;

grant execute on function public.add_booking_charge(uuid, text, integer) to authenticated;
grant execute on function public.void_booking_charge(uuid, text) to authenticated;
grant execute on function public.create_pos_sale(uuid, uuid, jsonb, text, text, uuid, text) to authenticated;
grant execute on function public.void_pos_sale(uuid, text) to authenticated;
