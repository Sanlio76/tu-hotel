-- 0033 · Configuración de reglas de estadía — Etapa 7 (cierre), pendiente P-06
-- Pantalla de configuración: defaults del hotel (hotels.settings) + override por
-- categoría (room_categories). Las reglas se validan dentro de create_booking.

create or replace function public.set_hotel_stay_rules(
  p_hotel_id      uuid,
  p_min_stay      integer,
  p_max_stay      integer,
  p_checkin_days  smallint[],
  p_checkout_days smallint[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_hotel_member(p_hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;
  if not public.has_permission(p_hotel_id, 'settings', 'manage') then
    raise exception 'Permiso insuficiente para administrar la configuración'
      using errcode = 'insufficient_privilege';
  end if;

  update public.hotels
  set settings = settings || jsonb_build_object(
    'min_stay',      p_min_stay,
    'max_stay',      p_max_stay,
    'checkin_days',  to_jsonb(p_checkin_days),
    'checkout_days', to_jsonb(p_checkout_days)
  )
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'settings', p_hotel_id::text,
    jsonb_build_object(
      'min_stay', p_min_stay,
      'max_stay', p_max_stay,
      'checkin_days', p_checkin_days,
      'checkout_days', p_checkout_days
    )
  );
end;
$$;

create or replace function public.set_category_stay_rules(
  p_hotel_id      uuid,
  p_category_id   uuid,
  p_min_stay      integer,
  p_max_stay      integer,
  p_checkin_days  smallint[],
  p_checkout_days smallint[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_category uuid;
begin
  if not public.is_hotel_member(p_hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;
  if not public.has_permission(p_hotel_id, 'settings', 'manage') then
    raise exception 'Permiso insuficiente para administrar la configuración'
      using errcode = 'insufficient_privilege';
  end if;

  select id into v_category
  from public.room_categories
  where id = p_category_id and hotel_id = p_hotel_id;

  if v_category is null then
    raise exception 'La categoría no pertenece a este hotel' using errcode = 'check_violation';
  end if;

  update public.room_categories
  set min_stay      = p_min_stay,
      max_stay      = p_max_stay,
      checkin_days  = p_checkin_days,
      checkout_days = p_checkout_days
  where id = p_category_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'category_rules', p_category_id::text,
    jsonb_build_object(
      'min_stay', p_min_stay,
      'max_stay', p_max_stay,
      'checkin_days', p_checkin_days,
      'checkout_days', p_checkout_days
    )
  );
end;
$$;

revoke all on function public.set_hotel_stay_rules(uuid, integer, integer, smallint[], smallint[]) from public;
grant execute on function public.set_hotel_stay_rules(uuid, integer, integer, smallint[], smallint[]) to authenticated;

revoke all on function public.set_category_stay_rules(uuid, uuid, integer, integer, smallint[], smallint[]) from public;
grant execute on function public.set_category_stay_rules(uuid, uuid, integer, integer, smallint[], smallint[]) to authenticated;
