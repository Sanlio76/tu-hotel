-- 0025 · Publicar el contenido y la visibilidad del sitio — Etapa 4, tarea 4.5
-- El flag `hotels.published` solo lo escribe el ADMIN global (RLS de hotels). Para
-- que la dueña/el rol de contenido publique, se exponen funciones SECURITY DEFINER
-- que validan `website.publish` en la base.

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

  update public.website_content set published = draft where hotel_id = p_hotel_id;
end;
$$;

create or replace function public.set_site_published(p_hotel_id uuid, p_published boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.has_permission(p_hotel_id, 'website', 'publish') then
    raise exception 'Permiso insuficiente para publicar' using errcode = 'insufficient_privilege';
  end if;

  update public.hotels set published = p_published where id = p_hotel_id;
end;
$$;

revoke all on function public.publish_website_content(uuid) from public;
grant execute on function public.publish_website_content(uuid) to authenticated;

revoke all on function public.set_site_published(uuid, boolean) from public;
grant execute on function public.set_site_published(uuid, boolean) to authenticated;
