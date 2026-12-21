-- 0154 · Límite de intentos para acciones públicas (diseño, NO aplicada).
--
-- PROPUESTA preparada el 21/12/2026 (rama diseno-limite-intentos-pago).
-- Todavía NO aplicada en ningún entorno: aplicarla requiere la
-- autorización expresa del responsable y respaldo previo (D-261), y debe
-- ir ANTES del deploy que conecte `initiateWebPayment` (el código que
-- consume estas RPC todavía no está en master; esta migración + el
-- helper `src/lib/payment-attempt-limit.ts` son la propuesta).
--
-- Problema: `initiateWebPayment` (pago web) recibe código de reserva +
-- checkin_token de cualquiera, sin límite de intentos. El código es
-- secuencial; el token es un UUID, pero nada frena la enumeración
-- automatizada (cada intento pega contra la base). El mensaje ya es
-- genérico (PR #217): este cambio suma el freno por volumen.
--
-- Diseño:
--  1) Contador atómico en la base: tabla de contadores por clave y
--     ventana fija. La RPC consume (incrementa y compara) en una sola
--     sentencia upsert por clave: sin condición de carrera entre
--     requests concurrentes (a diferencia del patrón count-then-insert
--     del token de acompañante en 0133).
--  2) Dos claves en defensa en profundidad, con tope propio:
--       - booking_code: '<hotel_id>:<código normalizado>' → frena el
--         ataque dirigido a una reserva puntual.
--       - ip: '<hotel_id>:<HMAC-SHA256(ip) hex>' → frena la fuerza
--         bruta distribuida sobre muchos códigos desde una IP. La IP
--         viaja hasheada desde el servidor (secreto fuera del repo,
--         ver helper TS): nunca se guarda la IP en claro. Se incluye
--         el hotel para que una IP compartida (NAT de hotel/café) no
--         se bloquee entre hoteles distintos.
--  3) Ventana fija alineada (p. ej. 900 s) y topes pasados por el
--     servidor (configurables sin migración; la RPC valida rangos).
--     Orden de consumo fijo IP → código (también orden de locks): la
--     IP se consume primero y, si queda por encima de su tope, la RPC
--     devuelve false SIN incrementar el contador del código ni crear
--     su fila. Solo si la IP está dentro del tope se consume el del
--     código. Así una IP bloqueada no puede inflar ni ensuciar el
--     contador de reservas arbitrarias. Sin clave de IP (null), solo
--     se consume el del código. Al superarse un tope, la RPC devuelve
--     false y la app responde con el MISMO mensaje genérico que ante
--     código/token inválido: no se revela si el código existe ni
--     que hay un límite.
--  4) Limpieza: el propio consume borra las ventanas anteriores de
--     las mismas claves (oportunista, sobre la PK), y
--     `prune_public_attempt_counters` borra lo vencido globalmente
--     (para llamar desde el cron interno del Worker con service_role;
--     sin pg_cron: no se asume infraestructura nueva).
--  5) Sin auditoría por intento (evita inundar audit_log y no guarda
--     código/IP/token): el contador es el registro, y se borra al
--     vencer. Sin datos personales en ninguna parte.
--  6) Si el contador falla, la app corta (fail-closed): ver header
--     del helper TS. Esta RPC solo levanta excepción ante entradas
--     inválidas (check_kind no soportado, topes fuera de rango).
--
-- Privilegios (restricción del proyecto): tabla con RLS y revoke total
-- para public/anon/authenticated Y también para service_role: nadie
-- tiene grant directo sobre la tabla (los defaults de Supabase pueden
-- concedérselo a service_role al crearla; el revoke explícito de
-- abajo lo retira igual). Ningún camino legítimo lo necesita: el
-- consumo y la limpieza entran solo por las RPC security definer
-- (corren como el dueño, postgres), que son la única puerta. Si un
-- futuro camino necesitara acceso directo, deberá concederse en una
-- migración expresa y auditada, no por default.
-- Las RPC se revocan de public/anon/authenticated y se otorgan SOLO a
-- service_role: un cliente público no puede sondear ni resetear
-- contadores llamando la RPC directamente.

create table if not exists public.public_attempt_counters (
  check_kind   text not null check (check_kind in ('web_payment')),
  counter_kind text not null check (counter_kind in ('booking_code', 'ip')),
  counter_key  text not null,
  window_start timestamptz not null,
  attempts     integer not null default 0 check (attempts >= 0),
  updated_at   timestamptz not null default now(),
  primary key (check_kind, counter_kind, counter_key, window_start)
);

comment on table public.public_attempt_counters is
  'Contadores atómicos de intentos para acciones públicas (0154, propuesta no aplicada): claves por código de reserva (hotel:código) y por IP hasheada (hotel:HMAC), ventanas fijas. Sin IP en claro ni datos personales. Solo se accede vía consume/prune (security definer, service_role).';

create index if not exists public_attempt_counters_window_idx
  on public.public_attempt_counters (window_start);

alter table public.public_attempt_counters enable row level security;

revoke all on table public.public_attempt_counters from public, anon, authenticated, service_role;

-- ===========================================================================
-- Consumo atómico de un intento
-- ===========================================================================
create or replace function public.consume_public_attempt(
  p_check_kind     text,
  p_booking_key    text,
  p_ip_key         text,
  p_code_limit     integer,
  p_ip_limit       integer,
  p_window_seconds integer,
  p_now            timestamptz default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now          timestamptz := coalesce(p_now, clock_timestamp());
  v_window_start timestamptz;
  v_code_attempts integer;
  v_ip_attempts   integer;
begin
  if p_check_kind is distinct from 'web_payment' then
    raise exception 'Tipo de control no soportado' using errcode = 'check_violation';
  end if;
  if p_booking_key is null or char_length(p_booking_key) < 1 or char_length(p_booking_key) > 300 then
    raise exception 'Clave de reserva inválida' using errcode = 'check_violation';
  end if;
  if p_ip_key is not null and (char_length(p_ip_key) < 1 or char_length(p_ip_key) > 300) then
    raise exception 'Clave de IP inválida' using errcode = 'check_violation';
  end if;
  if p_code_limit is null or p_code_limit < 1 or p_code_limit > 1000 then
    raise exception 'Tope por código fuera de rango' using errcode = 'check_violation';
  end if;
  if p_ip_limit is null or p_ip_limit < 1 or p_ip_limit > 1000 then
    raise exception 'Tope por IP fuera de rango' using errcode = 'check_violation';
  end if;
  if p_window_seconds is null or p_window_seconds < 60 or p_window_seconds > 3600 then
    raise exception 'Ventana fuera de rango' using errcode = 'check_violation';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
  );

  -- Orden de consumo y de locks FIJO: IP primero, código después. Toda
  -- llamada sigue el mismo orden, así dos consumes concurrentes nunca
  -- se bloquean en orden inverso.
  --
  -- 1) IP: incremento atómico (upsert sobre la PK). Si queda por encima
  --    del tope, se devuelve false SIN tocar el contador del código:
  --    ni se incrementa ni se crea su fila (una IP bloqueada no puede
  --    inflar contadores de reservas arbitrarias).
  if p_ip_key is not null then
    insert into public.public_attempt_counters
      (check_kind, counter_kind, counter_key, window_start, attempts, updated_at)
    values
      (p_check_kind, 'ip', p_ip_key, v_window_start, 1, v_now)
    on conflict (check_kind, counter_kind, counter_key, window_start)
    do update set attempts = public_attempt_counters.attempts + 1,
                  updated_at = excluded.updated_at
    returning attempts into v_ip_attempts;

    if v_ip_attempts > p_ip_limit then
      -- Solo limpieza oportunista de la propia IP; el código no se toca.
      delete from public.public_attempt_counters
      where check_kind = p_check_kind
        and counter_kind = 'ip'
        and counter_key = p_ip_key
        and window_start < v_window_start;
      return false;
    end if;
  end if;

  -- 2) Código: solo con la IP dentro del tope (o sin clave de IP).
  insert into public.public_attempt_counters
    (check_kind, counter_kind, counter_key, window_start, attempts, updated_at)
  values
    (p_check_kind, 'booking_code', p_booking_key, v_window_start, 1, v_now)
  on conflict (check_kind, counter_kind, counter_key, window_start)
  do update set attempts = public_attempt_counters.attempts + 1,
                updated_at = excluded.updated_at
  returning attempts into v_code_attempts;

  -- Limpieza oportunista: ventanas anteriores de estas mismas claves.
  delete from public.public_attempt_counters
  where check_kind = p_check_kind
    and window_start < v_window_start
    and (
      (counter_kind = 'booking_code' and counter_key = p_booking_key)
      or (counter_kind = 'ip' and counter_key = p_ip_key)
    );

  return v_code_attempts <= p_code_limit;
end;
$$;

comment on function public.consume_public_attempt(text, text, text, integer, integer, integer, timestamptz) is
  'Consume atómicamente un intento de acción pública (0154, propuesta): primero la IP (si excede, false sin tocar el código) y después el código, en la ventana fija actual; devuelve true si el código queda dentro del tope. Solo service_role. p_ip_key null = solo tope por código.';

revoke all on function public.consume_public_attempt(text, text, text, integer, integer, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.consume_public_attempt(text, text, text, integer, integer, integer, timestamptz)
  to service_role;

-- ===========================================================================
-- Limpieza global de contadores vencidos (para cron interno con service_role)
-- ===========================================================================
create or replace function public.prune_public_attempt_counters(
  p_retention interval default interval '2 days'
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_deleted integer;
begin
  if p_retention is null or p_retention < interval '1 hour' then
    raise exception 'Retención fuera de rango' using errcode = 'check_violation';
  end if;

  delete from public.public_attempt_counters
  where window_start < now() - p_retention;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

comment on function public.prune_public_attempt_counters(interval) is
  'Borra contadores públicos vencidos (0154, propuesta) y devuelve cuántos borró. Solo service_role; pensada para el cron diario interno.';

revoke all on function public.prune_public_attempt_counters(interval)
  from public, anon, authenticated;
grant execute on function public.prune_public_attempt_counters(interval)
  to service_role;
