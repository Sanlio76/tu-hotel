-- 0121 — Elegir tarifa desde Habitaciones (D-203).
--
-- `assign_rate` acepta, además de rates.edit, a quien puede editar
-- habitaciones (rooms.edit) y ver tarifas (rates.view): solo elige una tarifa
-- ya creada; crear o editar tarifas sigue siendo de Tarifas. La auditoría
-- registra también los nombres de la tarifa anterior y la nueva. Las reservas
-- hechas conservan su precio. Misma firma: compatible con el código publicado.

create or replace function public.assign_rate(
  p_hotel_id     uuid,
  p_rate_id      uuid,
  p_category_ids uuid[] default '{}',
  p_room_ids     uuid[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_categories jsonb;
  v_rooms      jsonb;
begin
  -- Elegir una tarifa ya creada: desde Tarifas (rates.edit) o desde
  -- Habitaciones (rooms.edit + rates.view). Crear o editar tarifas sigue
  -- siendo solo de Tarifas.
  if not (public.is_platform_admin()
          or public.has_permission(p_hotel_id, 'rates', 'edit')
          or (public.has_permission(p_hotel_id, 'rooms', 'edit')
              and public.has_permission(p_hotel_id, 'rates', 'view'))) then
    raise exception 'Permiso insuficiente para elegir tarifas' using errcode = 'insufficient_privilege';
  end if;
  if p_rate_id is not null and not exists (
    select 1 from public.rates where id = p_rate_id and hotel_id = p_hotel_id and archived_at is null
  ) then
    raise exception 'Tarifa no encontrada' using errcode = 'no_data_found';
  end if;
  if p_rate_id is null and coalesce(array_length(p_category_ids, 1), 0) > 0 then
    raise exception 'Una categoría siempre tiene tarifa: elegí cuál' using errcode = 'check_violation';
  end if;
  if coalesce(array_length(p_category_ids, 1), 0) = 0 and coalesce(array_length(p_room_ids, 1), 0) = 0 then
    raise exception 'Elegí al menos una categoría o habitación' using errcode = 'check_violation';
  end if;
  if exists (select 1 from unnest(coalesce(p_category_ids, '{}')) x
             where not exists (select 1 from public.room_categories c where c.id = x and c.hotel_id = p_hotel_id))
     or exists (select 1 from unnest(coalesce(p_room_ids, '{}')) x
             where not exists (select 1 from public.rooms r where r.id = x and r.hotel_id = p_hotel_id)) then
    raise exception 'Una o más categorías o habitaciones no pertenecen al hotel' using errcode = 'check_violation';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'code', c.code, 'previous_rate_id', c.rate_id,
                                    'previous_rate_name', (select name from public.rates where id = c.rate_id))), '[]')
    into v_categories
    from public.room_categories c where c.id = any(coalesce(p_category_ids, '{}'));
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'code', r.code, 'previous_rate_id', r.rate_id,
                                    'previous_rate_name', (select name from public.rates where id = r.rate_id))), '[]')
    into v_rooms
    from public.rooms r where r.id = any(coalesce(p_room_ids, '{}'));

  update public.room_categories set rate_id = p_rate_id where id = any(coalesce(p_category_ids, '{}'));
  update public.rooms set rate_id = p_rate_id where id = any(coalesce(p_room_ids, '{}'));

  perform public.log_audit(p_hotel_id, 'assign', 'rate', coalesce(p_rate_id::text, 'ninguna'),
    jsonb_build_object('rate_id', p_rate_id,
      'rate_name', (select name from public.rates where id = p_rate_id),
      'categories', v_categories, 'rooms', v_rooms));
end;
$$;

revoke all on function public.assign_rate(uuid, uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.assign_rate(uuid, uuid, uuid[], uuid[]) to authenticated;
