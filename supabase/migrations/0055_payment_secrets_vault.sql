-- 0055 · Secretos de cobro en Supabase Vault + acceso solo por RPC
-- Antes: access_token/webhook_secret en claro y legibles por authenticated con
-- settings.manage (SELECT por columna). Ahora:
--  1) Los valores viven en vault.secrets (cifrado AEAD de Supabase Vault); la
--     tabla guarda solo las referencias (*_secret_id) y las columnas viejas
--     quedan en blanco (access_token = '', webhook_secret = NULL).
--  2) authenticated ya no puede leer esas columnas (revocados los grants de
--     tabla; solo se conceden las columnas no sensibles) ni escribir la tabla.
--  3) payment_account_status (booleanos) y set/delete_payment_account
--     (SECURITY DEFINER, con auditoría sin valores) para el panel;
--     payment_account_secrets solo service_role (session_user) para el servidor.
--
-- Reversión (manual, como postgres): restaurar access_token/webhook_secret
-- desde vault.decrypted_secrets por *_secret_id, re-otorgar grants de tabla a
-- authenticated y borrar esta migración de schema_migrations.
--
-- Entornos sin supabase_vault (Postgres efímero de tests/db): se crea un shim
-- mínimo vault.* con la misma API para poder probar permisos/auditoría. En
-- Supabase real la extensión existe y el shim no se crea.

do $$
begin
  if not exists (
    select 1 from information_schema.tables
    where table_schema = 'vault' and table_name = 'secrets'
  ) then
    raise notice 'supabase_vault no disponible: se crea shim local vault.* (tests efimeros)';
    execute 'create schema if not exists vault';
    execute 'create table if not exists vault.secrets (
      id uuid primary key default gen_random_uuid(),
      name text unique,
      description text not null default '''',
      secret text not null,
      key_id uuid,
      nonce bytea,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )';
    execute 'create or replace view vault.decrypted_secrets as
      select id, name, description, secret, secret as decrypted_secret,
             key_id, nonce, created_at, updated_at
      from vault.secrets';
    execute $fn$
      create or replace function vault.create_secret(
        new_secret text,
        new_name text default null,
        new_description text default '',
        new_key_id uuid default null
      )
      returns uuid
      language plpgsql
      as $b$
      declare
        v_id uuid;
      begin
        insert into vault.secrets (name, description, secret, key_id)
        values (new_name, coalesce(new_description, ''), new_secret, new_key_id)
        on conflict (name) do update
          set secret = excluded.secret,
              description = excluded.description,
              updated_at = now()
        returning id into v_id;
        return v_id;
      end;
      $b$
    $fn$;
    execute $fn$
      create or replace function vault.update_secret(
        secret_id uuid,
        new_secret text,
        new_name text default null,
        new_description text default '',
        new_key_id uuid default null
      )
      returns void
      language plpgsql
      as $b$
      begin
        update vault.secrets
        set secret = new_secret,
            name = coalesce(new_name, name),
            description = case when coalesce(new_description, '') <> ''
                               then new_description else description end,
            key_id = coalesce(new_key_id, key_id),
            updated_at = now()
        where id = secret_id;
      end;
      $b$
    $fn$;
  end if;
end;
$$;

alter table public.hotel_payment_accounts
  add column if not exists access_token_secret_id uuid,
  add column if not exists webhook_secret_secret_id uuid;

comment on column public.hotel_payment_accounts.access_token_secret_id is
  'Referencia a vault.secrets con el access token cifrado. Nunca legible por authenticated.';
comment on column public.hotel_payment_accounts.webhook_secret_secret_id is
  'Referencia a vault.secrets con la clave del webhook cifrada. Nunca legible por authenticated.';

-- Migración de valores existentes a Vault y blanqueo de las columnas viejas.
do $$
declare
  r record;
  v_id uuid;
begin
  for r in
    select hotel_id, access_token from public.hotel_payment_accounts
    where access_token is not null and access_token <> ''
  loop
    select id into v_id from vault.secrets
    where name = 'mp_access_token_' || r.hotel_id::text;

    if v_id is null then
      v_id := vault.create_secret(
        new_secret := r.access_token,
        new_name := 'mp_access_token_' || r.hotel_id::text,
        new_description := 'Mercado Pago access token (por hotel)'
      );
    else
      perform vault.update_secret(secret_id := v_id, new_secret := r.access_token);
    end if;

    update public.hotel_payment_accounts
    set access_token_secret_id = v_id, access_token = ''
    where hotel_id = r.hotel_id;
  end loop;

  for r in
    select hotel_id, webhook_secret from public.hotel_payment_accounts
    where webhook_secret is not null and webhook_secret <> ''
  loop
    select id into v_id from vault.secrets
    where name = 'mp_webhook_secret_' || r.hotel_id::text;

    if v_id is null then
      v_id := vault.create_secret(
        new_secret := r.webhook_secret,
        new_name := 'mp_webhook_secret_' || r.hotel_id::text,
        new_description := 'Mercado Pago webhook secret (por hotel)'
      );
    else
      perform vault.update_secret(secret_id := v_id, new_secret := r.webhook_secret);
    end if;

    update public.hotel_payment_accounts
    set webhook_secret_secret_id = v_id, webhook_secret = null
    where hotel_id = r.hotel_id;
  end loop;
end;
$$;

-- authenticated: sin lectura de columnas sensibles ni escritura directa.
-- La escritura pasa solo por los RPC SECURITY DEFINER siguientes.
revoke select, insert, update, delete on public.hotel_payment_accounts from authenticated;
grant select (hotel_id, provider, sandbox, enabled, created_at, updated_at)
  on public.hotel_payment_accounts to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant all on public.hotel_payment_accounts to service_role';
  end if;
end;
$$;

comment on table public.hotel_payment_accounts is
  'Cuenta de cobro por hotel. Token y clave del webhook cifrados en Vault; authenticated solo lee columnas no sensibles y el estado por RPC.';

-- Estado para el panel: solo booleanos, con verificación de permiso.
create or replace function public.payment_account_status(p_hotel_id uuid)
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
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'settings', 'manage')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_row from public.hotel_payment_accounts where hotel_id = p_hotel_id;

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

comment on function public.payment_account_status(uuid) is
  'Estado de la cuenta de cobro (sin valores). Solo platform admin o settings.manage del hotel.';

-- Escritura auditada. Valores vacíos/nulos = conservar los actuales.
-- Nunca registra los valores en la auditoría.
create or replace function public.set_payment_account(
  p_hotel_id        uuid,
  p_access_token    text default null,
  p_webhook_secret  text default null,
  p_sandbox         boolean default null,
  p_enabled         boolean default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row       record;
  v_sandbox   boolean;
  v_enabled   boolean;
  v_token_id  uuid;
  v_hook_id   uuid;
  v_has_hook  boolean;
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'settings', 'manage')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_row from public.hotel_payment_accounts
  where hotel_id = p_hotel_id for update;

  v_token_id := v_row.access_token_secret_id;
  v_hook_id := v_row.webhook_secret_secret_id;

  if p_access_token is not null and trim(p_access_token) <> '' then
    select id into v_token_id from vault.secrets
    where name = 'mp_access_token_' || p_hotel_id::text;
    if v_token_id is null then
      v_token_id := vault.create_secret(
        new_secret := p_access_token,
        new_name := 'mp_access_token_' || p_hotel_id::text,
        new_description := 'Mercado Pago access token (por hotel)'
      );
    else
      perform vault.update_secret(secret_id := v_token_id, new_secret := p_access_token);
    end if;
  end if;

  if p_webhook_secret is not null and trim(p_webhook_secret) <> '' then
    select id into v_hook_id from vault.secrets
    where name = 'mp_webhook_secret_' || p_hotel_id::text;
    if v_hook_id is null then
      v_hook_id := vault.create_secret(
        new_secret := p_webhook_secret,
        new_name := 'mp_webhook_secret_' || p_hotel_id::text,
        new_description := 'Mercado Pago webhook secret (por hotel)'
      );
    else
      perform vault.update_secret(secret_id := v_hook_id, new_secret := p_webhook_secret);
    end if;
  end if;

  v_sandbox := coalesce(p_sandbox, v_row.sandbox, true);
  v_enabled := coalesce(p_enabled, v_row.enabled, false);
  v_has_hook := v_hook_id is not null
    or coalesce(v_row.webhook_secret, '') <> '';

  -- Defensa en profundidad (además del chequeo en la app): producción activa
  -- sin clave de webhook no se guarda.
  if v_enabled and not v_sandbox and not v_has_hook then
    raise exception 'Para activar cobros en producción cargá primero la clave secreta del webhook'
      using errcode = 'check_violation';
  end if;

  if v_row is null then
    if v_token_id is null then
      raise exception 'Falta el token de acceso de Mercado Pago' using errcode = 'check_violation';
    end if;
    insert into public.hotel_payment_accounts
      (hotel_id, provider, access_token, webhook_secret,
       access_token_secret_id, webhook_secret_secret_id, sandbox, enabled)
    values
      (p_hotel_id, 'mercadopago', '', null, v_token_id, v_hook_id, v_sandbox, v_enabled);
  else
    update public.hotel_payment_accounts
    set access_token_secret_id = v_token_id,
        webhook_secret_secret_id = v_hook_id,
        sandbox = v_sandbox,
        enabled = v_enabled
    where hotel_id = p_hotel_id;
  end if;

  perform public.log_audit(
    p_hotel_id, 'update', 'payment_account', p_hotel_id::text,
    jsonb_build_object(
      'has_token', v_token_id is not null,
      'has_webhook_secret', v_has_hook,
      'sandbox', v_sandbox,
      'enabled', v_enabled
    )
  );
end;
$$;

comment on function public.set_payment_account(uuid, text, text, boolean, boolean) is
  'Guarda token/clave cifrados en Vault (vacío = conservar) y flags. Audita solo booleanos.';

-- Borrado de la cuenta: elimina también los secretos de Vault.
create or replace function public.delete_payment_account(p_hotel_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row record;
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'settings', 'manage')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_row from public.hotel_payment_accounts
  where hotel_id = p_hotel_id for update;

  if v_row is null then
    return;
  end if;

  delete from vault.secrets
  where id in (v_row.access_token_secret_id, v_row.webhook_secret_secret_id);

  delete from public.hotel_payment_accounts where hotel_id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'delete', 'payment_account', p_hotel_id::text,
    jsonb_build_object('had_token', v_row.access_token_secret_id is not null)
  );
end;
$$;

comment on function public.delete_payment_account(uuid) is
  'Quita la cuenta de cobro del hotel y sus secretos de Vault.';

-- Lectura de valores descifrados: SOLO service_role (el servidor).
-- session_user es quien llama realmente (current_user seria el owner).
create or replace function public.payment_account_secrets(p_hotel_id uuid)
returns table (
  access_token    text,
  webhook_secret  text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row record;
begin
  if session_user::text not in ('service_role', 'postgres', 'supabase_admin') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_row from public.hotel_payment_accounts where hotel_id = p_hotel_id;

  if v_row is null then
    return query select null::text, null::text;
    return;
  end if;

  return query select
    coalesce(
      (select decrypted_secret from vault.decrypted_secrets
       where id = v_row.access_token_secret_id),
      nullif(v_row.access_token, '')
    ),
    coalesce(
      (select decrypted_secret from vault.decrypted_secrets
       where id = v_row.webhook_secret_secret_id),
      v_row.webhook_secret
    );
end;
$$;

comment on function public.payment_account_secrets(uuid) is
  'Devuelve token y clave descifrados. Solo service_role; authenticated no tiene EXECUTE.';

revoke all on function public.payment_account_status(uuid) from public, anon;
revoke all on function public.set_payment_account(uuid, text, text, boolean, boolean) from public, anon;
revoke all on function public.delete_payment_account(uuid) from public, anon;
revoke all on function public.payment_account_secrets(uuid) from public, anon, authenticated;

grant execute on function public.payment_account_status(uuid) to authenticated;
grant execute on function public.set_payment_account(uuid, text, text, boolean, boolean) to authenticated;
grant execute on function public.delete_payment_account(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.payment_account_secrets(uuid) to service_role';
    execute 'grant execute on function public.payment_account_status(uuid) to service_role';
    execute 'grant execute on function public.set_payment_account(uuid, text, text, boolean, boolean) to service_role';
    execute 'grant execute on function public.delete_payment_account(uuid) to service_role';
  end if;
end;
$$;
