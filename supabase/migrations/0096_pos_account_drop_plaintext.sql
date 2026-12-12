-- 0096 · Paquete 14 seguridad: pos_payment_accounts sin secretos en texto
-- plano. Migra lo que hubiera a Vault y elimina las columnas legacy; las RPC
-- dejan de leerlas (todo el uso real ya va por Vault desde 0092).

do $$
declare
  v_row record;
  v_id uuid;
begin
  for v_row in
    select * from public.pos_payment_accounts
    where (access_token is not null and trim(access_token) <> '' and access_token_secret_id is null)
       or (webhook_secret is not null and trim(webhook_secret) <> '' and webhook_secret_secret_id is null)
  loop
    if trim(coalesce(v_row.access_token, '')) <> '' and v_row.access_token_secret_id is null then
      select id into v_id from vault.secrets
      where name = 'mp_pos_access_token_' || v_row.point_id::text;
      if v_id is null then
        v_id := vault.create_secret(
          new_secret := v_row.access_token,
          new_name := 'mp_pos_access_token_' || v_row.point_id::text,
          new_description := 'Mercado Pago access token (punto de venta)'
        );
      else
        perform vault.update_secret(secret_id := v_id, new_secret := v_row.access_token);
      end if;
      update public.pos_payment_accounts
      set access_token_secret_id = v_id
      where point_id = v_row.point_id;
    end if;

    if trim(coalesce(v_row.webhook_secret, '')) <> '' and v_row.webhook_secret_secret_id is null then
      select id into v_id from vault.secrets
      where name = 'mp_pos_webhook_secret_' || v_row.point_id::text;
      if v_id is null then
        v_id := vault.create_secret(
          new_secret := v_row.webhook_secret,
          new_name := 'mp_pos_webhook_secret_' || v_row.point_id::text,
          new_description := 'Mercado Pago webhook secret (punto de venta)'
        );
      else
        perform vault.update_secret(secret_id := v_id, new_secret := v_row.webhook_secret);
      end if;
      update public.pos_payment_accounts
      set webhook_secret_secret_id = v_id
      where point_id = v_row.point_id;
    end if;
  end loop;
end $$;

-- Estado y secretos ya no leen las columnas en texto plano.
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
    v_row.access_token_secret_id is not null,
    v_row.webhook_secret_secret_id is not null,
    v_row.sandbox,
    v_row.enabled;
end;
$$;

alter table public.pos_payment_accounts
  drop column access_token,
  drop column webhook_secret;
