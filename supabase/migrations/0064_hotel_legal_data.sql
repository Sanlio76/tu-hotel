-- 0064 · Datos legales del hotel para su política de privacidad publicada
-- Se guardan en hotels.settings (legal_name, legal_cuit, legal_address,
-- legal_email) vía RPC auditada: settings.manage o admin global.

create or replace function public.set_hotel_legal_data(
  p_hotel_id uuid,
  p_name     text,
  p_cuit     text,
  p_address  text,
  p_email    text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name    text := trim(coalesce(p_name, ''));
  v_cuit    text := trim(coalesce(p_cuit, ''));
  v_address text := trim(coalesce(p_address, ''));
  v_email   text := lower(trim(coalesce(p_email, '')));
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'settings', 'manage')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if char_length(v_name) > 160 or char_length(v_cuit) > 20
     or char_length(v_address) > 300 or char_length(v_email) > 254 then
    raise exception 'Datos legales demasiado largos' using errcode = 'check_violation';
  end if;

  if v_email <> '' and v_email !~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
    raise exception 'El correo de privacidad no es válido' using errcode = 'check_violation';
  end if;

  update public.hotels
  set settings = settings || jsonb_build_object(
    'legal_name', nullif(v_name, ''),
    'legal_cuit', nullif(v_cuit, ''),
    'legal_address', nullif(v_address, ''),
    'legal_email', nullif(v_email, '')
  )
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'legal_data', p_hotel_id::text,
    jsonb_build_object(
      'fields', to_jsonb(array_remove(array[
        case when v_name <> '' then 'legal_name' end,
        case when v_cuit <> '' then 'legal_cuit' end,
        case when v_address <> '' then 'legal_address' end,
        case when v_email <> '' then 'legal_email' end
      ], null))
    )
  );
end;
$$;

comment on function public.set_hotel_legal_data(uuid, text, text, text, text) is
  'Guarda razón social/CUIT/domicilio/email de privacidad del hotel (settings). settings.manage o admin global.';

revoke all on function public.set_hotel_legal_data(uuid, text, text, text, text) from public, anon;
grant execute on function public.set_hotel_legal_data(uuid, text, text, text, text) to authenticated;
