-- 0145 — Aprobación de publicación del sitio (M14, E.211).
--
-- Definición del responsable: publicar con aprobación de un administrador
-- (cuatro ojos). Quien edita (con `website.edit`) propone una versión; un
-- administrador del hotel (rol `hotel_admin`, distinto del proponente) o el
-- administrador global la aprueba (pasa a `published`, el `draft` queda
-- igualado) o la rechaza con motivo. Los administradores del hotel que
-- editan conservan la publicación directa (son la autoridad que aprueba).

alter table public.website_content
  add column if not exists pending     jsonb,
  add column if not exists pending_by uuid references auth.users (id) on delete set null,
  add column if not exists pending_at timestamptz;

alter table public.website_content drop constraint if exists website_content_pending_consistent;
alter table public.website_content add constraint website_content_pending_consistent
  check ((pending is null) = (pending_by is null and pending_at is null));

comment on column public.website_content.pending is
  'Propuesta de publicación esperando aprobación (M14): contenido completo propuesto, autor y fecha. NULL = sin propuesta pendiente.';

-- Proponer una versión: deja `pending` sin tocar lo publicado.
create or replace function public.propose_website_publication(
  p_hotel_id uuid,
  p_content  jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id uuid;
begin
  select id into v_hotel_id from public.hotels where id = p_hotel_id;
  if v_hotel_id is null then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'website', 'edit')) then
    raise exception 'Permiso insuficiente para proponer la publicación' using errcode = 'insufficient_privilege';
  end if;

  if p_content is null or jsonb_typeof(p_content) <> 'object' then
    raise exception 'El contenido propuesto no es válido' using errcode = 'check_violation';
  end if;

  update public.website_content
     set pending = p_content,
         pending_by = auth.uid(),
         pending_at = now()
   where hotel_id = p_hotel_id;

  if not found then
    raise exception 'Contenido del sitio no encontrado' using errcode = 'no_data_found';
  end if;

  perform public.log_audit(p_hotel_id, 'propose', 'website', p_hotel_id::text,
    jsonb_build_object('via', 'editor'));
end;
$$;

revoke all on function public.propose_website_publication(uuid, jsonb) from public, anon;
grant execute on function public.propose_website_publication(uuid, jsonb) to authenticated;

-- ¿Puede aprobar? Admin global, o administrador del hotel distinto del proponente.
create or replace function public.can_approve_website_publication(
  p_hotel_id   uuid,
  p_pending_by uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_platform_admin()
    or (
      p_pending_by is distinct from auth.uid()
      and (
        exists (
          select 1
          from public.memberships m
          join public.roles r on r.id = m.role_id
          where m.hotel_id = p_hotel_id
            and m.user_id = auth.uid()
            and m.status = 'active'
            and r.code = 'hotel_admin'
        )
        or exists (
          select 1
          from public.membership_roles mr
          join public.roles r on r.id = mr.role_id
          join public.memberships m on m.id = mr.membership_id
          where mr.hotel_id = p_hotel_id
            and m.user_id = auth.uid()
            and m.status = 'active'
            and r.code = 'hotel_admin'
        )
      )
    );
$$;

revoke all on function public.can_approve_website_publication(uuid, uuid) from public, anon;
grant execute on function public.can_approve_website_publication(uuid, uuid) to authenticated;

-- Aprobar: la propuesta pasa a publicado (y el borrador queda igualado).
create or replace function public.approve_website_publication(p_hotel_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.website_content;
begin
  select * into v_row
  from public.website_content
  where hotel_id = p_hotel_id
  for update;

  if v_row.hotel_id is null then
    raise exception 'Contenido del sitio no encontrado' using errcode = 'no_data_found';
  end if;

  if v_row.pending is null then
    raise exception 'No hay una propuesta de publicación pendiente' using errcode = 'no_data_found';
  end if;

  if not public.can_approve_website_publication(p_hotel_id, v_row.pending_by) then
    raise exception 'Permiso insuficiente para aprobar la publicación (debe ser un administrador distinto del autor)'
      using errcode = 'insufficient_privilege';
  end if;

  update public.website_content
     set published = pending,
         draft = pending,
         pending = null,
         pending_by = null,
         pending_at = null
   where hotel_id = p_hotel_id;

  perform public.log_audit(p_hotel_id, 'approve', 'website', p_hotel_id::text,
    jsonb_build_object('proposer', v_row.pending_by::text, 'proposed_at', v_row.pending_at));
end;
$$;

revoke all on function public.approve_website_publication(uuid) from public, anon;
grant execute on function public.approve_website_publication(uuid) to authenticated;

-- Rechazar: descarta la propuesta con motivo (lo publicado no cambia).
create or replace function public.reject_website_publication(
  p_hotel_id uuid,
  p_reason   text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row    public.website_content;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into v_row
  from public.website_content
  where hotel_id = p_hotel_id
  for update;

  if v_row.hotel_id is null then
    raise exception 'Contenido del sitio no encontrado' using errcode = 'no_data_found';
  end if;

  if v_row.pending is null then
    raise exception 'No hay una propuesta de publicación pendiente' using errcode = 'no_data_found';
  end if;

  if not public.can_approve_website_publication(p_hotel_id, v_row.pending_by) then
    raise exception 'Permiso insuficiente para rechazar la publicación (debe ser un administrador distinto del autor)'
      using errcode = 'insufficient_privilege';
  end if;

  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 200 then
    raise exception 'Indicá el motivo del rechazo (entre 3 y 200 caracteres)' using errcode = 'check_violation';
  end if;

  update public.website_content
     set pending = null,
         pending_by = null,
         pending_at = null
   where hotel_id = p_hotel_id;

  perform public.log_audit(p_hotel_id, 'reject', 'website', p_hotel_id::text,
    jsonb_build_object('proposer', v_row.pending_by::text, 'reason', v_reason));
end;
$$;

revoke all on function public.reject_website_publication(uuid, text) from public, anon;
grant execute on function public.reject_website_publication(uuid, text) to authenticated;
