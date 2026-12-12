-- 0097 · Paquete 14: alta y lectura de la cuenta del punto solo por Vault
-- (0096 eliminó las columnas en texto plano).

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

  if v_enabled and not v_sandbox and v_hook_id is null then
    raise exception 'Para activar cobros en producción cargá primero la clave secreta del webhook'
      using errcode = 'check_violation';
  end if;

  if v_row is null then
    if v_token_id is null then
      raise exception 'Falta el token de acceso de Mercado Pago' using errcode = 'check_violation';
    end if;
    insert into public.pos_payment_accounts
      (point_id, hotel_id, provider, access_token_secret_id, webhook_secret_secret_id, sandbox, enabled)
    values
      (p_point_id, v_point.hotel_id, 'mercadopago', v_token_id, v_hook_id, v_sandbox, v_enabled);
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
      'has_webhook_secret', v_hook_id is not null,
      'sandbox', v_sandbox,
      'enabled', v_enabled
    )
  );
end;
$$;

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
    (select decrypted_secret from vault.decrypted_secrets where id = v_row.access_token_secret_id),
    (select decrypted_secret from vault.decrypted_secrets where id = v_row.webhook_secret_secret_id),
    v_row.sandbox,
    v_row.enabled;
end;
$$;
