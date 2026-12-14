-- 0126 · «Conectar con Mercado Pago» por OAuth (E.148, Fase 3)
-- Cada hotel autoriza la aplicación de la plataforma desde su propia cuenta de Mercado Pago:
-- nadie copia claves y la plataforma no ve la cuenta ni el dinero (D-221). Aditiva: las cuentas
-- cargadas a mano siguen funcionando igual.
--
--  1) hotel_payment_accounts suma los datos de la conexión (sin secretos legibles):
--     connection, mp_user_id, token_expires_at, refresh_token_secret_id, live_mode,
--     connected_at, reconnect_reason.
--  2) mp_oauth_states: el `state` de cada intento de conexión. Un solo uso, vence a los
--     10 minutos, atado al hotel y al usuario. Se guarda el HASH del state, nunca el valor.
--     El code_verifier (PKCE) se guarda mientras dura el intento y se borra al usarlo.
--     Sin acceso para anon ni authenticated: solo por funciones.
--  3) Funciones:
--     - begin_mp_connect (panel, settings.manage): registra el intento.
--     - consume_mp_oauth_state (panel, mismo usuario): valida y marca usado; devuelve el
--       hotel, el modo y el verifier para el canje.
--     - complete_mp_connect (solo servidor): guarda los tokens en Vault, solo para un
--       intento recién consumido. Verifica que el token sea del modo pedido (Fase 2a: una
--       renovación sin test_token devolvió APP_USR).
--     - store_mp_refreshed_tokens y mark_mp_reconnect (solo servidor): para la renovación
--       (Fase 4). Guardan el par nuevo en la misma operación.
--     - mp_oauth_refresh_token (solo servidor): lee el refresh token.
--     - payment_account_status y delete_payment_account se amplían (estado de la conexión;
--       al desconectar también se borra el refresh token).
--  4) Por ahora SOLO modo prueba para las conexiones OAuth: el modo real es la Fase 5 y
--     necesita autorización aparte del responsable.
--
-- Reversión (manual, como postgres): borrar los secretos refresh de Vault, las funciones
-- nuevas y la tabla mp_oauth_states; quitar las columnas nuevas; restaurar
-- payment_account_status y delete_payment_account de 0055; borrar 0126 de schema_migrations.

-- 1) Columnas de la conexión ---------------------------------------------------------------
alter table public.hotel_payment_accounts
  add column if not exists connection text not null default 'manual'
    check (connection in ('manual', 'oauth')),
  add column if not exists mp_user_id text
    check (mp_user_id is null or mp_user_id ~ '^[0-9]{1,20}$'),
  add column if not exists token_expires_at timestamptz,
  add column if not exists refresh_token_secret_id uuid,
  add column if not exists live_mode boolean,
  add column if not exists connected_at timestamptz,
  add column if not exists reconnect_reason text
    check (reconnect_reason is null or char_length(reconnect_reason) <= 200);

comment on column public.hotel_payment_accounts.connection is
  'manual = claves cargadas a mano (como hasta 0125); oauth = «Conectar con Mercado Pago».';
comment on column public.hotel_payment_accounts.refresh_token_secret_id is
  'Referencia a vault.secrets con el refresh token cifrado. Nunca legible por authenticated.';
comment on column public.hotel_payment_accounts.reconnect_reason is
  'Si no es nulo, la conexión dejó de servir (revocada o vencida) y hay que reconectar.';

-- authenticated sigue leyendo solo columnas no sensibles (las de 0055 más las nuevas).
grant select (connection, mp_user_id, token_expires_at, live_mode, connected_at, reconnect_reason)
  on public.hotel_payment_accounts to authenticated;

-- 2) Intentos de conexión ------------------------------------------------------------------
create table public.mp_oauth_states (
  state_hash     text primary key check (state_hash ~ '^[0-9a-f]{64}$'),
  hotel_id       uuid not null references public.hotels(id) on delete cascade,
  user_id        uuid not null references auth.users(id) on delete cascade,
  sandbox        boolean not null default true,
  code_verifier  text check (code_verifier is null or char_length(code_verifier) between 43 and 128),
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null default now() + interval '10 minutes',
  consumed_at    timestamptz,
  completed_at   timestamptz
);

create index mp_oauth_states_hotel_idx on public.mp_oauth_states (hotel_id, created_at desc);

comment on table public.mp_oauth_states is
  'Intentos de «Conectar con Mercado Pago»: hash del state (un solo uso, 10 min) y PKCE. Solo por funciones.';

alter table public.mp_oauth_states enable row level security;
-- Sin políticas: anon y authenticated no ven nada. El acceso es por las funciones.
revoke all on public.mp_oauth_states from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant all on public.mp_oauth_states to service_role';
  end if;
end;
$$;

-- Guarda común: ¿quien llama es el servidor? (misma regla que 0056)
create or replace function public.is_service_caller()
returns boolean
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_jwt_role text;
begin
  begin
    v_jwt_role := (current_setting('request.jwt.claims', true)::jsonb) ->> 'role';
  exception when others then
    v_jwt_role := null;
  end;
  return coalesce(v_jwt_role, '') = 'service_role'
    or session_user::text in ('postgres', 'supabase_admin');
end;
$$;

comment on function public.is_service_caller() is
  'true si llama el servidor (JWT service_role) o una conexión directa de mantenimiento.';

-- 3a) Comenzar la conexión (panel) ---------------------------------------------------------
create or replace function public.begin_mp_connect(
  p_hotel_id      uuid,
  p_state_hash    text,
  p_code_verifier text,
  p_sandbox       boolean default true
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_recent integer;
begin
  if v_user is null
     or not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'settings', 'manage')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if not coalesce(p_sandbox, true) then
    raise exception 'El modo real de «Conectar con Mercado Pago» todavía no está habilitado'
      using errcode = 'check_violation';
  end if;

  -- Limpieza: los intentos viejos no son historial (no hay dinero ni datos personales).
  delete from public.mp_oauth_states where created_at < now() - interval '1 day';

  -- Tope contra abuso: 10 intentos por hotel por hora.
  select count(*) into v_recent from public.mp_oauth_states
  where hotel_id = p_hotel_id and created_at > now() - interval '1 hour';
  if v_recent >= 10 then
    raise exception 'Demasiados intentos de conexión. Probá de nuevo en un rato.'
      using errcode = 'check_violation';
  end if;

  insert into public.mp_oauth_states (state_hash, hotel_id, user_id, sandbox, code_verifier)
  values (p_state_hash, p_hotel_id, v_user, true, p_code_verifier);
end;
$$;

comment on function public.begin_mp_connect(uuid, text, text, boolean) is
  'Registra un intento de conexión OAuth (hash del state + PKCE). settings.manage; solo modo prueba por ahora.';

-- 3b) Consumir el state en el regreso (panel, mismo usuario) -------------------------------
create or replace function public.consume_mp_oauth_state(p_state_hash text)
returns table (hotel_id uuid, sandbox boolean, code_verifier text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.mp_oauth_states;
begin
  select * into v_row from public.mp_oauth_states s
  where s.state_hash = p_state_hash
  for update;

  -- Mismo mensaje para todos los casos: no se revela si el state existe.
  if v_row.state_hash is null
     or v_row.consumed_at is not null
     or v_row.expires_at < now()
     or v_row.user_id is distinct from auth.uid()
     or not (public.is_platform_admin() or public.has_permission(v_row.hotel_id, 'settings', 'manage')) then
    raise exception 'La conexión venció o no es válida. Volvé a tocar «Conectar con Mercado Pago».'
      using errcode = 'check_violation';
  end if;

  update public.mp_oauth_states s
  set consumed_at = now(), code_verifier = null
  where s.state_hash = p_state_hash;

  return query select v_row.hotel_id, v_row.sandbox, v_row.code_verifier;
end;
$$;

comment on function public.consume_mp_oauth_state(text) is
  'Valida el state (existe, no usado, no vencido, mismo usuario, settings.manage) y lo marca usado.';

-- Guarda o reemplaza un secreto con nombre fijo por hotel.
create or replace function public.mp_put_secret(p_name text, p_value text, p_description text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = p_name;
  if v_id is null then
    v_id := vault.create_secret(new_secret := p_value, new_name := p_name, new_description := p_description);
  else
    perform vault.update_secret(secret_id := v_id, new_secret := p_value);
  end if;
  return v_id;
end;
$$;

-- Verifica que el token sea del modo esperado (Fase 2a).
create or replace function public.mp_token_matches_mode(p_token text, p_sandbox boolean)
returns boolean
language sql
immutable
as $$
  select case when p_sandbox then p_token like 'TEST-%' else p_token like 'APP_USR-%' end;
$$;

-- 3c) Completar la conexión (solo servidor) ------------------------------------------------
create or replace function public.complete_mp_connect(
  p_state_hash    text,
  p_access_token  text,
  p_refresh_token text,
  p_mp_user_id    text,
  p_expires_in    integer
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_state   public.mp_oauth_states;
  v_row     record;
  v_access  uuid;
  v_refresh uuid;
begin
  if not public.is_service_caller() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_state from public.mp_oauth_states
  where state_hash = p_state_hash
  for update;

  if v_state.state_hash is null
     or v_state.consumed_at is null
     or v_state.completed_at is not null
     or v_state.consumed_at < now() - interval '10 minutes' then
    raise exception 'La conexión venció o no es válida' using errcode = 'check_violation';
  end if;

  if coalesce(trim(p_access_token), '') = '' or coalesce(trim(p_refresh_token), '') = '' then
    raise exception 'Mercado Pago no devolvió los datos de la conexión' using errcode = 'check_violation';
  end if;

  if not public.mp_token_matches_mode(p_access_token, v_state.sandbox) then
    raise exception 'La cuenta conectada no corresponde al modo elegido' using errcode = 'check_violation';
  end if;

  if p_mp_user_id is null or p_mp_user_id !~ '^[0-9]{1,20}$' then
    raise exception 'Usuario de Mercado Pago inválido' using errcode = 'check_violation';
  end if;

  if p_expires_in is null or p_expires_in <= 0 then
    raise exception 'Vigencia inválida' using errcode = 'check_violation';
  end if;

  v_access := public.mp_put_secret(
    'mp_access_token_' || v_state.hotel_id::text, p_access_token, 'Mercado Pago access token (por hotel)');
  v_refresh := public.mp_put_secret(
    'mp_refresh_token_' || v_state.hotel_id::text, p_refresh_token, 'Mercado Pago refresh token (OAuth, por hotel)');

  select * into v_row from public.hotel_payment_accounts
  where hotel_id = v_state.hotel_id for update;

  if v_row is null then
    insert into public.hotel_payment_accounts
      (hotel_id, provider, access_token, access_token_secret_id, refresh_token_secret_id,
       sandbox, enabled, connection, mp_user_id, token_expires_at, live_mode, connected_at, reconnect_reason)
    values
      (v_state.hotel_id, 'mercadopago', '', v_access, v_refresh,
       v_state.sandbox, true, 'oauth', p_mp_user_id, now() + make_interval(secs => p_expires_in),
       not v_state.sandbox, now(), null);
  else
    update public.hotel_payment_accounts
    set access_token_secret_id = v_access,
        refresh_token_secret_id = v_refresh,
        sandbox = v_state.sandbox,
        enabled = true,
        connection = 'oauth',
        mp_user_id = p_mp_user_id,
        token_expires_at = now() + make_interval(secs => p_expires_in),
        live_mode = not v_state.sandbox,
        connected_at = now(),
        reconnect_reason = null,
        updated_at = now()
    where hotel_id = v_state.hotel_id;
  end if;

  update public.mp_oauth_states set completed_at = now() where state_hash = p_state_hash;

  insert into public.audit_log (hotel_id, actor_user_id, action, entity, entity_id, detail)
  values (
    v_state.hotel_id, v_state.user_id, 'mp_connect', 'payment_account', v_state.hotel_id::text,
    jsonb_build_object('mp_user_id', p_mp_user_id, 'sandbox', v_state.sandbox,
                       'replaced', v_row is not null, 'previous_connection', v_row.connection)
  );

  return v_state.hotel_id;
end;
$$;

comment on function public.complete_mp_connect(text, text, text, text, integer) is
  'Guarda la conexión OAuth (tokens en Vault) para un intento recién consumido. Solo servidor; audita sin valores.';

-- 3d) Renovación (solo servidor, Fase 4) ---------------------------------------------------
create or replace function public.mp_oauth_refresh_token(p_hotel_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if not public.is_service_caller() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;
  select refresh_token_secret_id into v_id from public.hotel_payment_accounts
  where hotel_id = p_hotel_id and connection = 'oauth';
  return (select decrypted_secret from vault.decrypted_secrets where id = v_id);
end;
$$;

create or replace function public.store_mp_refreshed_tokens(
  p_hotel_id      uuid,
  p_access_token  text,
  p_refresh_token text,
  p_expires_in    integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row record;
begin
  if not public.is_service_caller() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_row from public.hotel_payment_accounts
  where hotel_id = p_hotel_id and connection = 'oauth' for update;
  if v_row is null then
    raise exception 'El hotel no tiene una conexión de Mercado Pago' using errcode = 'check_violation';
  end if;

  if coalesce(trim(p_access_token), '') = '' or coalesce(trim(p_refresh_token), '') = ''
     or p_expires_in is null or p_expires_in <= 0 then
    raise exception 'Renovación incompleta' using errcode = 'check_violation';
  end if;

  -- Si la renovación cambió de modo, no se guarda (Fase 2a).
  if not public.mp_token_matches_mode(p_access_token, v_row.sandbox) then
    raise exception 'La renovación devolvió credenciales de otro modo' using errcode = 'check_violation';
  end if;

  perform public.mp_put_secret('mp_access_token_' || p_hotel_id::text, p_access_token,
    'Mercado Pago access token (por hotel)');
  perform public.mp_put_secret('mp_refresh_token_' || p_hotel_id::text, p_refresh_token,
    'Mercado Pago refresh token (OAuth, por hotel)');

  update public.hotel_payment_accounts
  set token_expires_at = now() + make_interval(secs => p_expires_in),
      reconnect_reason = null,
      updated_at = now()
  where hotel_id = p_hotel_id;

  perform public.log_audit(p_hotel_id, 'mp_refresh', 'payment_account', p_hotel_id::text, '{}'::jsonb);
end;
$$;

create or replace function public.mark_mp_reconnect(p_hotel_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_service_caller() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  update public.hotel_payment_accounts
  set reconnect_reason = left(coalesce(nullif(trim(p_reason), ''), 'Hay que volver a conectar'), 200),
      updated_at = now()
  where hotel_id = p_hotel_id and connection = 'oauth';

  if found then
    perform public.log_audit(p_hotel_id, 'mp_reconnect_needed', 'payment_account', p_hotel_id::text,
      jsonb_build_object('reason', left(coalesce(p_reason, ''), 200)));
  end if;
end;
$$;

-- 3e) Estado y desconexión (se amplían las de 0055) ----------------------------------------
drop function public.payment_account_status(uuid);

create function public.payment_account_status(p_hotel_id uuid)
returns table (
  has_token          boolean,
  has_webhook_secret boolean,
  sandbox            boolean,
  enabled            boolean,
  connection         text,
  mp_user_id         text,
  connected_at       timestamptz,
  token_expires_at   timestamptz,
  reconnect_reason   text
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

  select * into v_row from public.hotel_payment_accounts a where a.hotel_id = p_hotel_id;

  if v_row is null then
    return query select false, false, true, false, null::text, null::text,
      null::timestamptz, null::timestamptz, null::text;
    return;
  end if;

  return query select
    v_row.access_token_secret_id is not null or coalesce(v_row.access_token, '') <> '',
    v_row.webhook_secret_secret_id is not null or coalesce(v_row.webhook_secret, '') <> '',
    v_row.sandbox,
    v_row.enabled,
    v_row.connection,
    v_row.mp_user_id,
    v_row.connected_at,
    v_row.token_expires_at,
    v_row.reconnect_reason;
end;
$$;

comment on function public.payment_account_status(uuid) is
  'Estado de la cuenta de cobro y de la conexión (sin valores). Solo platform admin o settings.manage del hotel.';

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
  where id in (v_row.access_token_secret_id, v_row.webhook_secret_secret_id, v_row.refresh_token_secret_id);

  delete from public.hotel_payment_accounts where hotel_id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'delete', 'payment_account', p_hotel_id::text,
    jsonb_build_object('had_token', v_row.access_token_secret_id is not null,
                       'connection', v_row.connection)
  );
end;
$$;

comment on function public.delete_payment_account(uuid) is
  'Quita la cuenta de cobro (manual u OAuth) y todos sus secretos de Vault.';

-- Permisos ---------------------------------------------------------------------------------
revoke all on function public.is_service_caller() from public, anon;
revoke all on function public.mp_put_secret(text, text, text) from public, anon, authenticated;
revoke all on function public.mp_token_matches_mode(text, boolean) from public, anon;
revoke all on function public.begin_mp_connect(uuid, text, text, boolean) from public, anon;
revoke all on function public.consume_mp_oauth_state(text) from public, anon;
revoke all on function public.complete_mp_connect(text, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.mp_oauth_refresh_token(uuid) from public, anon, authenticated;
revoke all on function public.store_mp_refreshed_tokens(uuid, text, text, integer) from public, anon, authenticated;
revoke all on function public.mark_mp_reconnect(uuid, text) from public, anon, authenticated;
revoke all on function public.payment_account_status(uuid) from public, anon;

grant execute on function public.is_service_caller() to authenticated;
grant execute on function public.mp_token_matches_mode(text, boolean) to authenticated;
grant execute on function public.begin_mp_connect(uuid, text, text, boolean) to authenticated;
grant execute on function public.consume_mp_oauth_state(text) to authenticated;
grant execute on function public.payment_account_status(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.is_service_caller() to service_role';
    execute 'grant execute on function public.complete_mp_connect(text, text, text, text, integer) to service_role';
    execute 'grant execute on function public.mp_oauth_refresh_token(uuid) to service_role';
    execute 'grant execute on function public.store_mp_refreshed_tokens(uuid, text, text, integer) to service_role';
    execute 'grant execute on function public.mark_mp_reconnect(uuid, text) to service_role';
    execute 'grant execute on function public.payment_account_status(uuid) to service_role';
  end if;
end;
$$;
