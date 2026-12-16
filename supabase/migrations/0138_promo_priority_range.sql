-- 0138 — Prioridad de promos en escala 0–10 (M9 paso 2, E.195).
--
-- * La prioridad pasa a estar acotada entre 0 y 10 (CHECK en promos). 10 gana
--   sobre 0; a igual prioridad decide la más reciente (como siempre).
-- * NO se recorta nada en silencio: si hay valores fuera de rango o pares de
--   promos activas que empatarían al clampear sus prioridades a 0–10, la
--   migración falla con mensaje claro ANTES de tocar el esquema. Con los
--   datos auditados en el paso 1 (una sola promo activa, prioridad 0) no
--   toca ninguna fila.
-- * save_promo valida el rango con el mismo mensaje que muestra la pantalla.

do $$
begin
  if exists (
    select 1
    from public.promos a
    join public.promos b
      on b.hotel_id = a.hotel_id and b.id > a.id
    where a.archived_at is null and b.archived_at is null
      and a.priority <> b.priority
      and least(10, greatest(0, a.priority)) = least(10, greatest(0, b.priority))
  ) then
    raise exception 'Hay promos activas que empatarían al limitar la prioridad a 0–10: resolvé el empate antes de aplicar esta migración'
      using errcode = 'check_violation';
  end if;

  if exists (select 1 from public.promos where priority < 0 or priority > 10) then
    raise exception 'Hay promos con prioridad fuera de rango (0 a 10): corregilas antes de aplicar esta migración'
      using errcode = 'check_violation';
  end if;
end;
$$;

alter table public.promos
  add constraint promos_priority_range check (priority between 0 and 10);

comment on constraint promos_priority_range on public.promos is
  'Prioridad de desempate entre promos en escala 0–10 (10 gana; a igual valor, la más reciente).';

-- save_promo idéntica a la 0119, con la validación de rango explícita.
create or replace function public.save_promo(
  p_hotel_id            uuid,
  p_promo_id            uuid,
  p_name                text,
  p_kind                text,
  p_package_nights      integer,
  p_package_price_cents integer,
  p_extra_nights        text,
  p_discount_percent    integer,
  p_date_basis          text,
  p_starts_on           date,
  p_ends_on             date,
  p_priority            integer,
  p_min_nights          integer,
  p_rate_ids            uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id     uuid := p_promo_id;
  v_before jsonb;
  v_after  jsonb;
  v_name   text := trim(coalesce(p_name, ''));
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'El nombre de la promo debe tener entre 2 y 80 caracteres' using errcode = 'check_violation';
  end if;
  if p_kind = 'package' and (p_package_nights is null or p_package_nights < 1 or p_package_price_cents is null or p_package_price_cents < 0) then
    raise exception 'Un paquete necesita cantidad de noches y precio' using errcode = 'check_violation';
  end if;
  if p_kind = 'discount' and (p_discount_percent is null or p_discount_percent not between 1 and 100) then
    raise exception 'El descuento tiene que ser de 1 a 100 %%' using errcode = 'check_violation';
  end if;
  if p_kind not in ('package', 'discount') then
    raise exception 'Tipo de promo inválido' using errcode = 'check_violation';
  end if;
  if coalesce(p_priority, 0) not between 0 and 10 then
    raise exception 'La prioridad va de 0 a 10' using errcode = 'check_violation';
  end if;
  if p_starts_on is not null and p_ends_on is not null and p_ends_on < p_starts_on then
    raise exception 'La promo termina antes de empezar' using errcode = 'check_violation';
  end if;
  if exists (select 1 from unnest(coalesce(p_rate_ids, '{}')) x
             where not exists (select 1 from public.rates r
                               where r.id = x and r.hotel_id = p_hotel_id and r.archived_at is null)) then
    raise exception 'Una o más tarifas no pertenecen al hotel' using errcode = 'check_violation';
  end if;

  if v_id is not null then
    select to_jsonb(p) || jsonb_build_object('rate_ids',
             (select coalesce(jsonb_agg(rate_id), '[]') from public.promo_rates where promo_id = p.id))
      into v_before
    from public.promos p
    where p.id = v_id and p.hotel_id = p_hotel_id and p.archived_at is null
    for update;
    if v_before is null then
      raise exception 'Promo no encontrada' using errcode = 'no_data_found';
    end if;
    update public.promos
    set name = v_name, kind = p_kind,
        package_nights = case when p_kind = 'package' then p_package_nights end,
        package_price_cents = case when p_kind = 'package' then p_package_price_cents end,
        extra_nights = coalesce(p_extra_nights, 'extra_at_rate'),
        discount_percent = case when p_kind = 'discount' then p_discount_percent end,
        date_basis = coalesce(p_date_basis, 'stay'),
        starts_on = p_starts_on, ends_on = p_ends_on,
        priority = coalesce(p_priority, 0), min_nights = p_min_nights,
        updated_at = now()
    where id = v_id;
    delete from public.promo_rates where promo_id = v_id;
  else
    insert into public.promos
      (hotel_id, name, kind, package_nights, package_price_cents, extra_nights, discount_percent,
       date_basis, starts_on, ends_on, priority, min_nights, created_by)
    values
      (p_hotel_id, v_name, p_kind,
       case when p_kind = 'package' then p_package_nights end,
       case when p_kind = 'package' then p_package_price_cents end,
       coalesce(p_extra_nights, 'extra_at_rate'),
       case when p_kind = 'discount' then p_discount_percent end,
       coalesce(p_date_basis, 'stay'), p_starts_on, p_ends_on, coalesce(p_priority, 0), p_min_nights,
       auth.uid())
    returning id into v_id;
  end if;

  insert into public.promo_rates (promo_id, rate_id, hotel_id)
  select v_id, x, p_hotel_id from (select distinct unnest(coalesce(p_rate_ids, '{}')) x) s;

  select to_jsonb(p) || jsonb_build_object('rate_ids', coalesce(to_jsonb(p_rate_ids), '[]'))
    into v_after from public.promos p where p.id = v_id;

  perform public.log_audit(p_hotel_id, case when p_promo_id is null then 'create' else 'update' end,
    'promo', v_id::text, jsonb_build_object('before', v_before, 'after', v_after));
  return v_id;
end;
$$;

revoke all on function public.save_promo(uuid, uuid, text, text, integer, integer, text, integer, text, date, date, integer, integer, uuid[]) from public, anon;
grant execute on function public.save_promo(uuid, uuid, text, text, integer, integer, text, integer, text, date, date, integer, integer, uuid[]) to authenticated;
