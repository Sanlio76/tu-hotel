-- 0045 · Contacto del hotel (email, WhatsApp, teléfono)
-- Fuente estructurada de contacto para el sitio público y el flujo de reserva
-- (D-100): el huésped puede elegir contactar por WhatsApp o email.

alter table public.hotels add column if not exists contact jsonb;

comment on column public.hotels.contact is
  'Contacto del hotel: { email, phone, whatsapp }. Se muestra en el sitio público.';

create or replace function public.set_hotel_contact(
  p_hotel_id uuid,
  p_email    text default null,
  p_phone    text default null,
  p_whatsapp text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.has_permission(p_hotel_id, 'settings', 'manage') then
    raise exception 'Permiso insuficiente para editar el contacto'
      using errcode = 'insufficient_privilege';
  end if;

  update public.hotels
  set contact = jsonb_build_object(
    'email',    nullif(btrim(coalesce(p_email, '')), ''),
    'phone',    nullif(btrim(coalesce(p_phone, '')), ''),
    'whatsapp', nullif(btrim(coalesce(p_whatsapp, '')), '')
  )
  where id = p_hotel_id;

  insert into public.audit_log (hotel_id, actor_user_id, action, entity, entity_id)
  values (p_hotel_id, auth.uid(), 'settings.contact_update', 'hotel', p_hotel_id::text);
end;
$$;

comment on function public.set_hotel_contact(uuid, text, text, text) is
  'Actualiza el contacto del hotel. Requiere settings.manage en el hotel.';

revoke all on function public.set_hotel_contact(uuid, text, text, text) from public, anon;
grant execute on function public.set_hotel_contact(uuid, text, text, text) to authenticated;
