-- 0058 · Módulos por hotel (activar/desactivar desde el admin global)
-- hotels.enabled_modules existe desde 0001 pero nunca se usó (default '{}').
-- Semántica compatible: settings.modules_configured=false (default histórico)
-- = todos los módulos habilitados. Al configurar desde el admin global se
-- guarda la lista efectiva y modules_configured=true (incluso si es vacía).

create or replace function public.get_session_context()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'full_name',
      (select p.full_name from public.profiles p where p.id = auth.uid()),
    'is_platform_admin',
      coalesce((select p.is_platform_admin from public.profiles p where p.id = auth.uid()), false),
    'hotels',
      coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'hotel_id', m.hotel_id,
            'hotel_name', h.name,
            'hotel_slug', h.slug,
            'role_code', r.code,
            'role_name', r.name,
            'enabled_modules', h.enabled_modules,
            'modules_configured', coalesce((h.settings->>'modules_configured')::boolean, false),
            'permissions', coalesce((
              select jsonb_agg(jsonb_build_object('module', pm.module, 'action', pm.action))
              from public.role_permissions rp
              join public.permissions pm on pm.id = rp.permission_id
              where rp.role_id = m.role_id
            ), '[]'::jsonb)
          )
          order by h.name
        )
        from public.memberships m
        join public.roles r on r.id = m.role_id
        join public.hotels h on h.id = m.hotel_id
        where m.user_id = auth.uid()
          and m.status = 'active'
          and h.status = 'active'
      ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_session_context() from public;
grant execute on function public.get_session_context() to authenticated;

-- Catálogo cerrado de módulos (claves de ruta del panel de hotel).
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
begin
  if not public.is_platform_admin() then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select id, slug, enabled_modules into v_hotel
  from public.hotels where id = p_hotel_id for update;

  if v_hotel.id is null then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  -- Normaliza: únicos, en el orden del catálogo, solo claves válidas.
  select coalesce(array_agg(m order by array_position(
    array['calendar','bookings','reception','guests','housekeeping','maintenance','rooms','reports','website','settings','team'],
    m
  )), array[]::text[])
  into v_modules
  from (
    select distinct unnest(coalesce(p_modules, array[]::text[])) as m
  ) s
  where s.m in (
    'calendar','bookings','reception','guests','housekeeping','maintenance',
    'rooms','reports','website','settings','team'
  );

  if coalesce(array_length(p_modules, 1), 0) <> 0
     and coalesce(array_length(v_modules, 1), 0) <> coalesce(array_length(p_modules, 1), 0) then
    -- Hay claves inválidas o duplicadas: se guardan solo las válidas únicas,
    -- pero si el pedido traía desconocidas se rechaza para no perder intención.
    if exists (
      select 1 from unnest(p_modules) as m
      where m not in (
        'calendar','bookings','reception','guests','housekeeping','maintenance',
        'rooms','reports','website','settings','team'
      )
    ) then
      raise exception 'Módulo desconocido' using errcode = 'check_violation';
    end if;
  end if;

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
  'Activa/desactiva módulos del panel de un hotel. Solo administrador global. Audita el cambio.';

revoke all on function public.set_hotel_modules(uuid, text[]) from public, anon;
grant execute on function public.set_hotel_modules(uuid, text[]) to authenticated;
