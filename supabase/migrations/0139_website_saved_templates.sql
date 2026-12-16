-- 0139 — Plantillas propias del sitio por hotel (M10, E.196): máximo 3.
--
-- * Cada hotel guarda hasta 3 diseños propios (el borrador completo en
--   `content`, validado en el servidor con el mismo esquema del sitio).
--   Al guardar la cuarta, la más antigua se elimina en la misma operación.
-- * Escritura solo por RPCs con `website.edit`, auditadas sin el contenido
--   (solo id, nombre y hotel). Lectura por RLS para miembros con ese permiso.
-- * Restaurar una plantilla reemplaza el BORRADOR desde la pantalla (con la
--   copia de deshacer del editor); lo publicado no se toca.

create table public.website_saved_templates (
  id         uuid primary key default gen_random_uuid(),
  hotel_id   uuid not null references public.hotels (id) on delete cascade,
  name       text not null check (char_length(trim(name)) between 2 and 80),
  content    jsonb not null check (jsonb_typeof(content) = 'object'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.website_saved_templates is
  'Plantillas propias del sitio de cada hotel (M10): máximo 3 por hotel; al guardar una cuarta se elimina la más antigua. El contenido es el borrador completo (WebsiteContent); restaurar reemplaza el borrador, nunca lo publicado.';

create index website_saved_templates_hotel_created_idx
  on public.website_saved_templates (hotel_id, created_at desc, id desc);

alter table public.website_saved_templates enable row level security;
grant select on public.website_saved_templates to authenticated;

create policy website_saved_templates_select on public.website_saved_templates
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'website', 'edit'));

-- Guarda una plantilla del hotel y recorta a las 3 más nuevas (la más antigua
-- se elimina en la misma transacción). El bloqueo de la fila del hotel
-- serializa altas simultáneas del mismo hotel.
create or replace function public.create_website_template(
  p_hotel_id uuid,
  p_name     text,
  p_content  jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id   uuid;
  v_name text := trim(coalesce(p_name, ''));
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'website', 'edit')) then
    raise exception 'Permiso insuficiente para editar el sitio' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'El nombre de la plantilla debe tener entre 2 y 80 caracteres' using errcode = 'check_violation';
  end if;
  if p_content is null or jsonb_typeof(p_content) <> 'object' then
    raise exception 'El contenido de la plantilla no es válido' using errcode = 'check_violation';
  end if;

  perform 1 from public.hotels where id = p_hotel_id for update;
  if not found then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  insert into public.website_saved_templates (hotel_id, name, content, created_by)
  values (p_hotel_id, v_name, p_content, auth.uid())
  returning id into v_id;

  delete from public.website_saved_templates
  where hotel_id = p_hotel_id
    and id in (
      select id from public.website_saved_templates
      where hotel_id = p_hotel_id
      order by created_at desc, id desc
      offset 3
    );

  perform public.log_audit(p_hotel_id, 'create', 'website_template', v_id::text,
    jsonb_build_object('name', v_name));
  return v_id;
end;
$$;

revoke all on function public.create_website_template(uuid, text, jsonb) from public, anon;
grant execute on function public.create_website_template(uuid, text, jsonb) to authenticated;

create or replace function public.delete_website_template(p_template_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_template public.website_saved_templates;
begin
  select * into v_template from public.website_saved_templates where id = p_template_id for update;
  if v_template.id is null then
    raise exception 'Plantilla no encontrada' using errcode = 'no_data_found';
  end if;
  if not (public.is_platform_admin() or public.has_permission(v_template.hotel_id, 'website', 'edit')) then
    raise exception 'Permiso insuficiente para editar el sitio' using errcode = 'insufficient_privilege';
  end if;

  delete from public.website_saved_templates where id = v_template.id;
  perform public.log_audit(v_template.hotel_id, 'delete', 'website_template', v_template.id::text,
    jsonb_build_object('name', v_template.name));
end;
$$;

revoke all on function public.delete_website_template(uuid) from public, anon;
grant execute on function public.delete_website_template(uuid) to authenticated;
