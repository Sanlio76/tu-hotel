-- 0056 · Fix guarda de payment_account_secrets para PostgREST
-- En 0055 la guarda usaba session_user, pero vía PostgREST session_user es
-- siempre 'authenticator' (el rol efectivo viaja en el claim role del JWT:
-- service_role / authenticated / anon). Se acepta service_role desde el JWT
-- o conexiones directas postgres/supabase_admin (tests y mantenimiento).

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
  v_row       record;
  v_jwt_role  text;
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
  'Devuelve token y clave descifrados. Solo service_role (JWT) o postgres; authenticated no tiene EXECUTE.';
