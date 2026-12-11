-- 0085 · Paquete 13 (corrección): sumar 'agenda' al catálogo de módulos
-- validado por set_hotel_modules (la UI ya lo ofrecía y la RPC lo rechazaba
-- con "Módulo desconocido"). Mismo patrón que 0061 con comercio.

create or replace function public.set_hotel_modules(
  p_hotel_id uuid,
  p_modules  text[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel   record;
  v_modules text[];
  v_catalog text[] := array[
    'calendar','bookings','reception','guests','housekeeping','maintenance',
    'rooms','comercio','agenda','reports','website','settings','team'
  ];
begin
  if not public.is_platform_admin() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select id, slug, enabled_modules into v_hotel
  from public.hotels where id = p_hotel_id for update;

  if v_hotel.id is null then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  if exists (
    select 1 from unnest(coalesce(p_modules, array[]::text[])) as m
    where m not in (select unnest(v_catalog))
  ) then
    raise exception 'Módulo desconocido' using errcode = 'check_violation';
  end if;

  select coalesce(array_agg(m order by array_position(v_catalog, m)), array[]::text[])
  into v_modules
  from (select distinct unnest(coalesce(p_modules, array[]::text[])) as m) s;

  update public.hotels
  set enabled_modules = v_modules,
      settings = settings || jsonb_build_object('modules_configured', true)
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'hotel_modules', p_hotel_id::text,
    jsonb_build_object('modules', to_jsonb(v_modules), 'previous', to_jsonb(v_hotel.enabled_modules))
  );
end;
$$;

comment on function public.set_hotel_modules(uuid, text[]) is
  'Activa/desactiva módulos del panel de un hotel (incl. comercio y agenda). Solo administrador global. Audita el cambio.';

revoke all on function public.set_hotel_modules(uuid, text[]) from public, anon;
grant execute on function public.set_hotel_modules(uuid, text[]) to authenticated;
