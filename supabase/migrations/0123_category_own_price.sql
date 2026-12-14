-- 0123 — Precio escrito en un tipo de habitación (D-205, E.134).
--
-- Un tipo siempre tiene tarifa (D-201). Escribir un precio en «Editar tipo»:
-- * si el tipo usa su propia tarifa (automática), le cambia el precio;
-- * si usa una tarifa compartida, le crea su propia tarifa con ese precio (o
--   reusa la propia que tenía, si no está archivada) y se la asigna. La
--   tarifa compartida no cambia, ni los otros tipos ni las habitaciones que
--   la usan.
-- Crea o cambia una tarifa: pide rates.edit. Auditado (tarifa anterior y
-- nueva, precios). Las reservas hechas conservan su precio. Función nueva:
-- compatible con el código publicado.

create or replace function public.set_category_own_price(
  p_category_id uuid,
  p_night_cents integer,
  p_extra_cents integer default 0
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cat      public.room_categories;
  v_before   record;
  v_own      uuid;
  v_created  boolean := false;
  v_name     text;
  v_currency char(3);
begin
  select * into v_cat from public.room_categories where id = p_category_id for update;
  if v_cat.id is null then
    raise exception 'Tipo de habitación no encontrado' using errcode = 'no_data_found';
  end if;
  if not (public.is_platform_admin() or public.has_permission(v_cat.hotel_id, 'rates', 'edit')) then
    raise exception 'Permiso insuficiente para cambiar tarifas' using errcode = 'insufficient_privilege';
  end if;
  if p_night_cents is null or p_night_cents not between 0 and 10000000000
     or coalesce(p_extra_cents, 0) not between 0 and 10000000000 then
    raise exception 'El precio no es válido' using errcode = 'check_violation';
  end if;

  select id, name, night_cents, extra_guest_cents into v_before
  from public.rates where id = v_cat.rate_id;

  -- Tarifa propia del tipo: la automática vinculada, si no está archivada.
  select id into v_own
  from public.rates
  where hotel_id = v_cat.hotel_id and is_auto and auto_category_id = v_cat.id and archived_at is null
  order by (id = v_cat.rate_id) desc, created_at desc
  limit 1;

  if v_own is null then
    select currency into v_currency from public.hotels where id = v_cat.hotel_id;
    v_name := left('Tarifa ' || v_cat.name, 80);
    if exists (
      select 1 from public.rates
      where hotel_id = v_cat.hotel_id and archived_at is null and lower(name) = lower(v_name)
    ) then
      v_name := left('Tarifa ' || v_cat.name || ' (' || v_cat.code || ')', 80);
    end if;
    insert into public.rates
      (hotel_id, name, night_cents, extra_guest_cents, currency, is_auto, auto_category_id, created_by)
    values
      (v_cat.hotel_id, v_name, p_night_cents, coalesce(p_extra_cents, 0), v_currency, true, v_cat.id, auth.uid())
    returning id into v_own;
    v_created := true;
  end if;

  -- Asignar y fijar el precio en una sola escritura: el disparador
  -- room_categories_rate_sync actualiza la tarifa propia (y lo audita).
  update public.room_categories
  set rate_id = v_own,
      base_price_cents = p_night_cents,
      extra_guest_cents = coalesce(p_extra_cents, 0)
  where id = v_cat.id;

  perform public.log_audit(v_cat.hotel_id, 'set_own_price', 'room_category', v_cat.id::text,
    jsonb_build_object(
      'category', v_cat.name,
      'before', jsonb_build_object('rate_id', v_before.id, 'rate_name', v_before.name,
                                   'night_cents', v_before.night_cents, 'extra_guest_cents', v_before.extra_guest_cents),
      'after', jsonb_build_object('rate_id', v_own,
                                  'rate_name', (select name from public.rates where id = v_own),
                                  'night_cents', p_night_cents, 'extra_guest_cents', coalesce(p_extra_cents, 0)),
      'created_rate', v_created));
  return v_own;
end;
$$;

revoke all on function public.set_category_own_price(uuid, integer, integer) from public, anon;
grant execute on function public.set_category_own_price(uuid, integer, integer) to authenticated;
