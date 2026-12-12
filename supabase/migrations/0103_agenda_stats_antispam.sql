-- 0103 · Anti-spam de las estadísticas de la Agenda en la base
--
-- Antes: el límite por IP y la deduplicación vivían en la memoria de cada
-- instancia del servidor (en Cloudflare cada pedido puede caer en otra), y
-- `record_agenda_stat` se podía llamar directo con la clave pública, sin límite.
--
-- Ahora:
-- - `record_agenda_stats_guarded` (solo service_role) aplica, en la base y para
--   todas las instancias a la vez, un límite de 30 llamadas por minuto por IP y
--   la deduplicación por dispositivo + evento + acción durante 10 minutos.
-- - La IP y el identificador del dispositivo nunca se guardan en claro: solo un
--   hash SHA-256 con una sal secreta que vive en la base, y solo por minutos.
-- - `record_agenda_stat` deja de estar abierta a anon/authenticated.

create table public.agenda_stat_secret (
  id   boolean primary key default true check (id),
  salt text not null
);

comment on table public.agenda_stat_secret is
  'Sal secreta (una fila) para el hash de IP y dispositivo del anti-spam de Agenda. Sin acceso para anon/authenticated.';

insert into public.agenda_stat_secret (salt)
values (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));

create table public.agenda_stat_rate (
  ip_hash      text        not null,
  window_start timestamptz not null,
  hits         integer     not null default 0,
  primary key (ip_hash, window_start)
);

comment on table public.agenda_stat_rate is
  'Llamadas por minuto al tracking de Agenda, por hash de IP (sin IP en claro). Se purga sola.';

create table public.agenda_stat_dedup (
  dedup_hash text        primary key,
  last_at    timestamptz not null
);

comment on table public.agenda_stat_dedup is
  'Última vez que se contó un dispositivo+evento+acción (solo hash). Se purga sola a los 10 minutos.';

alter table public.agenda_stat_secret enable row level security;
alter table public.agenda_stat_rate enable row level security;
alter table public.agenda_stat_dedup enable row level security;

revoke all on public.agenda_stat_secret from public, anon, authenticated;
revoke all on public.agenda_stat_rate from public, anon, authenticated;
revoke all on public.agenda_stat_dedup from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Conteo protegido: lo llama solo el servidor (endpoint /api/agenda/track).
-- ---------------------------------------------------------------------------

create or replace function public.record_agenda_stats_guarded(
  p_event_ids  uuid[],
  p_hotel_slug text,
  p_kind       text,
  p_ip         text,
  p_device     text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_salt     text;
  v_hotel    record;
  v_day      date;
  v_ip_hash  text;
  v_hits     integer;
  v_event_id uuid;
  v_key      text;
  v_new      boolean;
  v_recorded integer := 0;
  v_deduped  integer := 0;
  v_skipped  integer := 0;
begin
  if p_kind not in ('views', 'detail_opens', 'calendar_adds', 'shares', 'kiosk_views') then
    raise exception 'Tipo de estadística inválido' using errcode = 'check_violation';
  end if;

  if p_event_ids is null or cardinality(p_event_ids) = 0 or cardinality(p_event_ids) > 100 then
    raise exception 'Indicá entre 1 y 100 eventos' using errcode = 'check_violation';
  end if;

  select id, timezone into v_hotel
  from public.hotels
  where slug = p_hotel_slug and status = 'active' and published;
  if v_hotel.id is null then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  select salt into v_salt from public.agenda_stat_secret;

  -- Límite por IP (ventana fija de un minuto), compartido por todas las instancias.
  -- Sin IP confiable no hay límite por IP: queda la deduplicación por dispositivo.
  if nullif(trim(p_ip), '') is not null then
    v_ip_hash := encode(sha256(convert_to(v_salt || '|ip|' || trim(p_ip), 'UTF8')), 'hex');
    insert into public.agenda_stat_rate as r (ip_hash, window_start, hits)
    values (v_ip_hash, date_trunc('minute', now()), 1)
    on conflict (ip_hash, window_start) do update set hits = r.hits + 1
    returning hits into v_hits;

    if v_hits > 30 then
      return jsonb_build_object('limited', true, 'recorded', 0, 'deduped', 0, 'skipped', 0);
    end if;
  end if;

  v_day := (now() at time zone coalesce(v_hotel.timezone, 'America/Argentina/Buenos_Aires'))::date;

  foreach v_event_id in array p_event_ids loop
    v_key := encode(sha256(convert_to(
      v_salt || '|dev|' || coalesce(v_ip_hash, '') || '|' ||
      left(coalesce(nullif(trim(p_device), ''), 'sin-id'), 80) || '|' ||
      v_event_id::text || '|' || p_kind, 'UTF8')), 'hex');

    -- Atómico: solo se cuenta si no hubo un conteo igual en los últimos 10 minutos.
    insert into public.agenda_stat_dedup as d (dedup_hash, last_at)
    values (v_key, now())
    on conflict (dedup_hash) do update set last_at = excluded.last_at
      where d.last_at < now() - interval '10 minutes'
    returning true into v_new;

    if not coalesce(v_new, false) then
      v_deduped := v_deduped + 1;
      continue;
    end if;
    v_new := null;

    begin
      perform public.record_agenda_stat(v_event_id, v_hotel.id, v_day, p_kind);
      v_recorded := v_recorded + 1;
    exception when check_violation then
      -- Evento no publicado o de otra ciudad: no se cuenta y no corta el resto.
      v_skipped := v_skipped + 1;
    end;
  end loop;

  -- Purga ocasional: no se guarda nada más allá de la ventana necesaria.
  if random() < 0.05 then
    delete from public.agenda_stat_rate where window_start < now() - interval '5 minutes';
    delete from public.agenda_stat_dedup where last_at < now() - interval '10 minutes';
  end if;

  return jsonb_build_object(
    'limited', false,
    'recorded', v_recorded,
    'deduped', v_deduped,
    'skipped', v_skipped
  );
end;
$$;

comment on function public.record_agenda_stats_guarded(uuid[], text, text, text, text) is
  'Suma contadores de Agenda con límite por IP (30/min) y deduplicación por dispositivo (10 min) en la base. Solo service_role. IP y dispositivo solo como hash con sal.';

revoke all on function public.record_agenda_stats_guarded(uuid[], text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_agenda_stats_guarded(uuid[], text, text, text, text) to service_role;

-- La función base deja de ser pública: solo se usa desde la protegida.
revoke all on function public.record_agenda_stat(uuid, uuid, date, text) from public, anon, authenticated;
grant execute on function public.record_agenda_stat(uuid, uuid, date, text) to service_role;
