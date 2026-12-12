-- 0092 · Cobro QR dinámico en Comercio: cuenta de Mercado Pago por punto
-- (concesión) con fallback a la del hotel, y venta QR que nace
-- pending_payment hasta que el webhook confirma el pago exacto.

-- ---------------------------------------------------------------------------
-- Cuenta de cobro por punto de venta (secretos en Vault, como las del hotel)
-- ---------------------------------------------------------------------------

create table public.pos_payment_accounts (
  point_id    uuid primary key references public.pos_points (id) on delete cascade,
  hotel_id    uuid not null references public.hotels (id) on delete restrict,
  provider    text not null default 'mercadopago' check (provider = 'mercadopago'),
  access_token text not null default '',
  webhook_secret text,
  access_token_secret_id uuid,
  webhook_secret_secret_id uuid,
  sandbox     boolean not null default true,
  enabled     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.pos_payment_accounts is
  'Cuenta de Mercado Pago de un punto de venta (concesión). Si el punto no tiene, se usa la del hotel. Secretos en Vault.';

create index pos_payment_accounts_hotel_idx
  on public.pos_payment_accounts (hotel_id);

alter table public.pos_payment_accounts enable row level security;

grant select on public.pos_payment_accounts to authenticated;
revoke insert, update, delete on public.pos_payment_accounts from authenticated;

create policy pos_payment_accounts_select on public.pos_payment_accounts
  for select to authenticated
  using (public.is_platform_admin() or public.has_permission(hotel_id, 'settings', 'manage'));

create trigger pos_payment_accounts_set_updated_at
  before update on public.pos_payment_accounts
  for each row execute function public.set_updated_at();

-- Estado para el panel (solo booleanos).
create or replace function public.pos_payment_account_status(p_point_id uuid)
returns table (
  has_token          boolean,
  has_webhook_secret boolean,
  sandbox            boolean,
  enabled            boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row record;
  v_hotel_id uuid;
begin
  select hotel_id into v_hotel_id from public.pos_points where id = p_point_id;
  if v_hotel_id is null then
    raise exception 'Punto de venta no encontrado' using errcode = 'no_data_found';
  end if;

  if not (public.is_platform_admin() or public.has_permission(v_hotel_id, 'settings', 'manage')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_row from public.pos_payment_accounts where point_id = p_point_id;
  if v_row is null then
    return query select false, false, true, false;
    return;
  end if;

  return query select
    v_row.access_token_secret_id is not null or coalesce(v_row.access_token, '') <> '',
    v_row.webhook_secret_secret_id is not null or coalesce(v_row.webhook_secret, '') <> '',
    v_row.sandbox,
    v_row.enabled;
end;
$$;

comment on function public.pos_payment_account_status(uuid) is
  'Estado de la cuenta MP del punto (sin valores). settings.manage o admin global.';

revoke all on function public.pos_payment_account_status(uuid) from public, anon;
grant execute on function public.pos_payment_account_status(uuid) to authenticated;

-- Escritura auditada (valores vacíos = conservar). Nunca audita valores.
create or replace function public.set_pos_payment_account(
  p_point_id     uuid,
  p_access_token text default null,
  p_webhook_secret text default null,
  p_sandbox      boolean default null,
  p_enabled      boolean default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_point record;
  v_row record;
  v_token_id uuid;
  v_hook_id uuid;
  v_sandbox boolean;
  v_enabled boolean;
  v_has_hook boolean;
begin
  select * into v_point from public.pos_points where id = p_point_id for update;
  if v_point.id is null then
    raise exception 'Punto de venta no encontrado' using errcode = 'no_data_found';
  end if;

  if not (public.is_platform_admin() or public.has_permission(v_point.hotel_id, 'settings', 'manage')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_row from public.pos_payment_accounts where point_id = p_point_id for update;
  v_token_id := v_row.access_token_secret_id;
  v_hook_id := v_row.webhook_secret_secret_id;

  if p_access_token is not null and trim(p_access_token) <> '' then
    select id into v_token_id from vault.secrets
    where name = 'mp_pos_access_token_' || p_point_id::text;
    if v_token_id is null then
      v_token_id := vault.create_secret(
        new_secret := p_access_token,
        new_name := 'mp_pos_access_token_' || p_point_id::text,
        new_description := 'Mercado Pago access token (punto de venta)'
      );
    else
      perform vault.update_secret(secret_id := v_token_id, new_secret := p_access_token);
    end if;
  end if;

  if p_webhook_secret is not null and trim(p_webhook_secret) <> '' then
    select id into v_hook_id from vault.secrets
    where name = 'mp_pos_webhook_secret_' || p_point_id::text;
    if v_hook_id is null then
      v_hook_id := vault.create_secret(
        new_secret := p_webhook_secret,
        new_name := 'mp_pos_webhook_secret_' || p_point_id::text,
        new_description := 'Mercado Pago webhook secret (punto de venta)'
      );
    else
      perform vault.update_secret(secret_id := v_hook_id, new_secret := p_webhook_secret);
    end if;
  end if;

  v_sandbox := coalesce(p_sandbox, v_row.sandbox, true);
  v_enabled := coalesce(p_enabled, v_row.enabled, false);
  v_has_hook := v_hook_id is not null or coalesce(v_row.webhook_secret, '') <> '';

  if v_enabled and not v_sandbox and not v_has_hook then
    raise exception 'Para activar cobros en producción cargá primero la clave secreta del webhook'
      using errcode = 'check_violation';
  end if;

  if v_row is null then
    if v_token_id is null then
      raise exception 'Falta el token de acceso de Mercado Pago' using errcode = 'check_violation';
    end if;
    insert into public.pos_payment_accounts
      (point_id, hotel_id, provider, access_token, webhook_secret,
       access_token_secret_id, webhook_secret_secret_id, sandbox, enabled)
    values
      (p_point_id, v_point.hotel_id, 'mercadopago', '', null, v_token_id, v_hook_id, v_sandbox, v_enabled);
  else
    update public.pos_payment_accounts
    set access_token_secret_id = v_token_id,
        webhook_secret_secret_id = v_hook_id,
        sandbox = v_sandbox,
        enabled = v_enabled
    where point_id = p_point_id;
  end if;

  perform public.log_audit(
    v_point.hotel_id, 'update', 'pos_payment_account', p_point_id::text,
    jsonb_build_object(
      'has_token', v_token_id is not null,
      'has_webhook_secret', v_has_hook,
      'sandbox', v_sandbox,
      'enabled', v_enabled
    )
  );
end;
$$;

comment on function public.set_pos_payment_account(uuid, text, text, boolean, boolean) is
  'Guarda token/clave del punto cifrados en Vault (vacío = conservar) y flags. Audita solo booleanos.';

revoke all on function public.set_pos_payment_account(uuid, text, text, boolean, boolean) from public, anon;
grant execute on function public.set_pos_payment_account(uuid, text, text, boolean, boolean) to authenticated;

-- Lectura de secretos del punto: SOLO service_role (el servidor).
create or replace function public.pos_payment_account_secrets(p_point_id uuid)
returns table (access_token text, webhook_secret text, sandbox boolean, enabled boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row record;
  v_jwt_role text;
begin
  begin
    v_jwt_role := (current_setting('request.jwt.claims', true)::jsonb) ->> 'role';
  exception when others then
    v_jwt_role := null;
  end;

  if coalesce(v_jwt_role, '') <> 'service_role'
     and session_user::text not in ('postgres', 'supabase_admin') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_row from public.pos_payment_accounts where point_id = p_point_id;
  if v_row is null then
    return;
  end if;

  return query select
    coalesce(
      (select decrypted_secret from vault.decrypted_secrets where id = v_row.access_token_secret_id),
      nullif(v_row.access_token, '')
    ),
    coalesce(
      (select decrypted_secret from vault.decrypted_secrets where id = v_row.webhook_secret_secret_id),
      v_row.webhook_secret
    ),
    v_row.sandbox,
    v_row.enabled;
end;
$$;

comment on function public.pos_payment_account_secrets(uuid) is
  'Devuelve token y clave del punto descifrados. Solo service_role; authenticated no tiene EXECUTE.';

revoke all on function public.pos_payment_account_secrets(uuid) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.pos_payment_account_secrets(uuid) to service_role';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Venta QR: estado pendiente + datos de la preferencia
-- ---------------------------------------------------------------------------

alter table public.pos_sales
  drop constraint pos_sales_status_check;

alter table public.pos_sales
  add constraint pos_sales_status_check
    check (status in ('paid', 'charged', 'voided', 'pending_payment'));

-- pending_payment lleva método 'qr' (el pago se confirma después por webhook).
alter table public.pos_sales
  drop constraint pos_sales_paid_method;

alter table public.pos_sales
  add constraint pos_sales_paid_method check (
    (status = 'paid' and payment_method is not null)
    or (status = 'pending_payment' and payment_method = 'qr')
    or (status = 'charged' and payment_method is null)
    or (status = 'voided')
  );

alter table public.pos_sales
  add column mp_preference_id text,
  add column mp_payment_id text,
  add column mp_init_point text;

comment on column public.pos_sales.mp_init_point is
  'URL de Checkout Pro para el QR dinámico (venta pending_payment).';

-- Toda venta cobrada con método qr nace pendiente hasta que el webhook de
-- Mercado Pago confirma el pago exacto (create_pos_sale la inserta 'paid').
create or replace function public.pos_sales_qr_pending()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.payment_method = 'qr' and new.status = 'paid' then
    new.status := 'pending_payment';
  end if;
  return new;
end;
$$;

create trigger pos_sales_qr_pending_trigger
  before insert on public.pos_sales
  for each row execute function public.pos_sales_qr_pending();

-- Adjuntar la preferencia creada (vendedor asignado al punto o admin global).
create or replace function public.attach_pos_sale_preference(
  p_sale_id       uuid,
  p_preference_id text,
  p_init_point    text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sale record;
begin
  select * into v_sale from public.pos_sales where id = p_sale_id for update;
  if v_sale.id is null then
    raise exception 'Venta no encontrada' using errcode = 'no_data_found';
  end if;

  if not (
    public.is_platform_admin()
    or (
      public.has_permission(v_sale.hotel_id, 'pos', 'sell')
      and public.user_can_sell_at_point(v_sale.hotel_id, v_sale.point_id)
    )
  ) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_sale.status <> 'pending_payment' then
    raise exception 'La venta no está pendiente de pago QR' using errcode = 'check_violation';
  end if;

  update public.pos_sales
  set mp_preference_id = p_preference_id,
      mp_init_point = p_init_point
  where id = p_sale_id;
end;
$$;

comment on function public.attach_pos_sale_preference(uuid, text, text) is
  'Guarda la preferencia y el link del QR dinámico en una venta pending_payment.';

revoke all on function public.attach_pos_sale_preference(uuid, text, text) from public, anon;
grant execute on function public.attach_pos_sale_preference(uuid, text, text) to authenticated;

-- Confirmación del webhook: monto exacto, idempotente (solo service_role).
create or replace function public.confirm_pos_qr_payment(
  p_sale_id      uuid,
  p_payment_id   text,
  p_amount_cents integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sale record;
  v_jwt_role text;
begin
  begin
    v_jwt_role := (current_setting('request.jwt.claims', true)::jsonb) ->> 'role';
  exception when others then
    v_jwt_role := null;
  end;

  if coalesce(v_jwt_role, '') <> 'service_role'
     and session_user::text not in ('postgres', 'supabase_admin') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_sale from public.pos_sales where id = p_sale_id for update;
  if v_sale.id is null then
    raise exception 'Venta no encontrada' using errcode = 'no_data_found';
  end if;

  if v_sale.status = 'paid' then
    return; -- idempotente: doble notificación, un solo efecto.
  end if;
  if v_sale.status <> 'pending_payment' then
    raise exception 'La venta no está pendiente de pago QR' using errcode = 'check_violation';
  end if;
  if p_amount_cents is distinct from v_sale.total_cents then
    raise exception 'El monto pagado no coincide con la venta' using errcode = 'check_violation';
  end if;

  update public.pos_sales
  set status = 'paid', mp_payment_id = p_payment_id
  where id = p_sale_id;

  perform public.log_audit(
    v_sale.hotel_id, 'pay_qr', 'pos_sale', p_sale_id::text,
    jsonb_build_object(
      'number', v_sale.number, 'total_cents', v_sale.total_cents,
      'mp_payment_id', p_payment_id, 'point_id', v_sale.point_id
    )
  );
end;
$$;

comment on function public.confirm_pos_qr_payment(uuid, text, integer) is
  'Confirma una venta QR pagada (webhook MP): monto exacto e idempotente. Audita.';

revoke all on function public.confirm_pos_qr_payment(uuid, text, integer) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.confirm_pos_qr_payment(uuid, text, integer) to service_role';
  end if;
end $$;
