-- 0100 · Paquete 15: modo de agregado en la pantalla de venta
-- 'tap' (tocar un producto suma 1, default) o 'bulk' (cantidad + Agregar,
-- el comportamiento anterior). Vive en hotels.settings como pos_add_mode.

create or replace function public.set_hotel_pos_add_mode(
  p_hotel_id uuid,
  p_add_mode text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'settings', 'manage')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if coalesce(p_add_mode, 'tap') not in ('tap', 'bulk') then
    raise exception 'Modo de agregado inválido' using errcode = 'check_violation';
  end if;

  if not exists (select 1 from public.hotels where id = p_hotel_id) then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  update public.hotels
  set settings = settings || jsonb_build_object('pos_add_mode', coalesce(p_add_mode, 'tap'))
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'hotel_pos_add_mode', p_hotel_id::text,
    jsonb_build_object('pos_add_mode', coalesce(p_add_mode, 'tap'))
  );
end;
$$;

comment on function public.set_hotel_pos_add_mode(uuid, text) is
  'Fija el modo de agregado de productos al vender: tap (tocar suma 1) o bulk (cantidad + Agregar).';

revoke all on function public.set_hotel_pos_add_mode(uuid, text) from public, anon;
grant execute on function public.set_hotel_pos_add_mode(uuid, text) to authenticated;
