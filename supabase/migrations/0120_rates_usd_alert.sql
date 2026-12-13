-- 0120 — Tarifas, etapa 4 (D-199, H26, E.132): aviso de tarifa desactualizada por dólar.
--
-- * `rates.reference_usd_cents`: precio de referencia en dólares de la noche
--   (opcional, por tarifa).
-- * Por hotel: qué dólar se usa (`usd_rate_kind`: oficial, blue, bolsa = MEP,
--   contado con liquidación, mayorista, cripto, tarjeta), margen de aviso en %
--   (`usd_alert_margin_percent`) y cotización cargada a mano
--   (`usd_manual_cents` + `usd_manual_at`), para cuando la fuente falla.
-- * `usd_quotes`: cotizaciones leídas de DolarApi (gratuita y sin clave,
--   elegida por el responsable). Es un dato público y común a todos los
--   hoteles, sin `hotel_id`: la leen los usuarios del panel y la escribe solo
--   el servidor con la clave de servicio.
-- * El aviso NUNCA cambia precios: solo compara y sugiere.
-- * Compatible con el código publicado: solo agrega columnas, una tabla y
--   funciones nuevas.

alter table public.rates
  add column reference_usd_cents integer
    check (reference_usd_cents is null or reference_usd_cents between 1 and 100000000);

comment on column public.rates.reference_usd_cents is
  'Precio de referencia de la noche en USD (centavos), para el aviso por dólar (D-199). Nunca cambia precios.';

alter table public.hotels
  add column usd_rate_kind text not null default 'oficial'
    check (usd_rate_kind in ('oficial', 'blue', 'bolsa', 'contadoconliqui', 'mayorista', 'cripto', 'tarjeta')),
  add column usd_alert_margin_percent integer not null default 10
    check (usd_alert_margin_percent between 1 and 100),
  add column usd_manual_cents integer
    check (usd_manual_cents is null or usd_manual_cents between 1 and 1000000000),
  add column usd_manual_at timestamptz;

comment on column public.hotels.usd_rate_kind is 'Dólar elegido para el aviso de tarifas (D-199).';
comment on column public.hotels.usd_alert_margin_percent is 'Diferencia (%) desde la que se avisa que una tarifa quedó desactualizada.';
comment on column public.hotels.usd_manual_cents is 'Cotización cargada a mano (pesos por dólar, en centavos), si la fuente falla.';

create table public.usd_quotes (
  kind        text primary key
                check (kind in ('oficial', 'blue', 'bolsa', 'contadoconliqui', 'mayorista', 'cripto', 'tarjeta')),
  buy_cents   integer check (buy_cents is null or buy_cents > 0),
  sell_cents  integer not null check (sell_cents > 0),
  quoted_at   timestamptz not null,
  fetched_at  timestamptz not null default now(),
  source      text not null default 'dolarapi'
);

comment on table public.usd_quotes is
  'Última cotización del dólar por tipo, leída de DolarApi (D-199, E.132). Dato público, sin hotel; solo la escribe el servidor.';

alter table public.usd_quotes enable row level security;
grant select on public.usd_quotes to authenticated;
create policy usd_quotes_select on public.usd_quotes for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Gestión (rates.edit; auditada)
-- ---------------------------------------------------------------------------
create or replace function public.set_rate_reference_usd(p_rate_id uuid, p_usd_cents integer)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rate public.rates;
begin
  select * into v_rate from public.rates where id = p_rate_id for update;
  if v_rate.id is null or v_rate.archived_at is not null then
    raise exception 'Tarifa no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_platform_admin() or public.has_permission(v_rate.hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  if p_usd_cents is not null and p_usd_cents not between 1 and 100000000 then
    raise exception 'El precio en dólares no es válido' using errcode = 'check_violation';
  end if;
  update public.rates set reference_usd_cents = p_usd_cents, updated_at = now() where id = v_rate.id;
  perform public.log_audit(v_rate.hotel_id, 'update', 'rate', v_rate.id::text,
    jsonb_build_object('before', jsonb_build_object('reference_usd_cents', v_rate.reference_usd_cents),
                       'after', jsonb_build_object('reference_usd_cents', p_usd_cents)));
end;
$$;

revoke all on function public.set_rate_reference_usd(uuid, integer) from public, anon;
grant execute on function public.set_rate_reference_usd(uuid, integer) to authenticated;

create or replace function public.set_usd_alert_settings(
  p_hotel_id       uuid,
  p_kind           text,
  p_margin_percent integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_before jsonb;
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  if p_kind not in ('oficial', 'blue', 'bolsa', 'contadoconliqui', 'mayorista', 'cripto', 'tarjeta') then
    raise exception 'Tipo de dólar inválido' using errcode = 'check_violation';
  end if;
  if p_margin_percent is null or p_margin_percent not between 1 and 100 then
    raise exception 'El margen tiene que ser de 1 a 100 %%' using errcode = 'check_violation';
  end if;
  select jsonb_build_object('usd_rate_kind', usd_rate_kind, 'usd_alert_margin_percent', usd_alert_margin_percent)
    into v_before from public.hotels where id = p_hotel_id for update;
  if v_before is null then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;
  update public.hotels
  set usd_rate_kind = p_kind, usd_alert_margin_percent = p_margin_percent
  where id = p_hotel_id;
  perform public.log_audit(p_hotel_id, 'update', 'usd_alert_settings', p_hotel_id::text,
    jsonb_build_object('before', v_before,
                       'after', jsonb_build_object('usd_rate_kind', p_kind, 'usd_alert_margin_percent', p_margin_percent)));
end;
$$;

revoke all on function public.set_usd_alert_settings(uuid, text, integer) from public, anon;
grant execute on function public.set_usd_alert_settings(uuid, text, integer) to authenticated;

-- Cotización a mano (null = quitarla y volver a la fuente).
create or replace function public.set_manual_usd_quote(p_hotel_id uuid, p_cents integer)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_before integer;
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  if p_cents is not null and p_cents not between 1 and 1000000000 then
    raise exception 'La cotización no es válida' using errcode = 'check_violation';
  end if;
  select usd_manual_cents into v_before from public.hotels where id = p_hotel_id for update;
  if not found then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;
  update public.hotels
  set usd_manual_cents = p_cents,
      usd_manual_at = case when p_cents is null then null else now() end
  where id = p_hotel_id;
  perform public.log_audit(p_hotel_id, 'update', 'usd_manual_quote', p_hotel_id::text,
    jsonb_build_object('before', v_before, 'after', p_cents));
end;
$$;

revoke all on function public.set_manual_usd_quote(uuid, integer) from public, anon;
grant execute on function public.set_manual_usd_quote(uuid, integer) to authenticated;
