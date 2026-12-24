-- 0157 — Hoteles nuevos sin fila en website_content: el editor «guardaba» en el aire.
--
-- Bug: la 0024 creó website_content solo para los hoteles existentes al
-- momento de aplicarla; `create_hotel` (0006) nunca insertó la fila para
-- hoteles nuevos. Como el editor guarda el borrador con un UPDATE por
-- hotel_id y no controlaba filas afectadas, en un hotel nuevo el update
-- afectaba 0 filas sin error: la UI mostraba «Guardado» y al recargar el
-- sitio volvía vacío (lee la versión publicada, nunca escrita).
--
-- Esta migración:
--   1. Inserta las filas faltantes de website_content para todo hotel
--      existente que no la tenga (con los defaults de la tabla).
--   2. Hace que create_hotel cree la fila al dar de alta un hotel.
--   3. Hace que publish_website_content falle si no actualiza ninguna fila
--      (mismo criterio que propose_website_publication en la 0145), en vez
--      de terminar en silencio. La app además controla el conteo en sus
--      updates de borrador (saveDraft/saveAndPublish).
--
-- Numeración: la 0155 está reservada al cierre de permisos de
-- confirm_web_payment (rama aparte, sin aplicar) y la 0156 al plan E.242
-- (borrador en docs/e242/); por eso esta es la 0157. Si la 0155 se aplica
-- antes, el orden numérico sigue siendo el cronológico correcto.

-- ---------------------------------------------------------------------------
-- 1) Backfill: una fila (con los defaults de draft/published) por hotel
--    que hoy no la tenga. Idempotente.
-- ---------------------------------------------------------------------------
insert into public.website_content (hotel_id)
select id from public.hotels
on conflict (hotel_id) do nothing;

-- ---------------------------------------------------------------------------
-- 2) create_hotel (base 0006): mismo cuerpo + la fila de website_content.
-- ---------------------------------------------------------------------------
create or replace function public.create_hotel(
  p_slug text,
  p_name text,
  p_timezone text default 'America/Argentina/Buenos_Aires',
  p_currency char(3) default 'ARS'
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id uuid;
  v_template  record;
  v_role_id   uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Solo el administrador global puede crear hoteles'
      using errcode = 'insufficient_privilege';
  end if;

  insert into public.hotels (slug, name, timezone, currency)
  values (p_slug, p_name, p_timezone, p_currency)
  returning id into v_hotel_id;

  for v_template in
    select * from public.roles where hotel_id is null and is_system order by code
  loop
    insert into public.roles (hotel_id, code, name, is_system)
    values (v_hotel_id, v_template.code, v_template.name, true)
    returning id into v_role_id;

    insert into public.role_permissions (role_id, permission_id)
    select v_role_id, rp.permission_id
    from public.role_permissions rp
    where rp.role_id = v_template.id;
  end loop;

  -- Fila de contenido del sitio con los defaults de la tabla: sin ella el
  -- editor actualiza 0 filas y parece guardar sin persistir (bug 0157).
  insert into public.website_content (hotel_id)
  values (v_hotel_id)
  on conflict (hotel_id) do nothing;

  perform public.log_audit(
    v_hotel_id, 'create', 'hotel', v_hotel_id::text,
    jsonb_build_object('slug', p_slug, 'name', p_name)
  );

  return v_hotel_id;
end;
$$;

revoke all on function public.create_hotel(text, text, text, char(3)) from public;
grant execute on function public.create_hotel(text, text, text, char(3)) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) publish_website_content (base 0107): falla si no hay fila que publicar.
-- ---------------------------------------------------------------------------
create or replace function public.publish_website_content(p_hotel_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.has_permission(p_hotel_id, 'website', 'publish') then
    raise exception 'Permiso insuficiente para publicar' using errcode = 'insufficient_privilege';
  end if;
  if public.hotel_onboarding_pending(p_hotel_id) then
    raise exception 'Terminá la configuración inicial antes de publicar el sitio'
      using errcode = 'check_violation';
  end if;

  update public.website_content set published = draft where hotel_id = p_hotel_id;

  if not found then
    raise exception 'Contenido del sitio no encontrado' using errcode = 'no_data_found';
  end if;
end;
$$;

revoke all on function public.publish_website_content(uuid) from public, anon;
grant execute on function public.publish_website_content(uuid) to authenticated, service_role;
