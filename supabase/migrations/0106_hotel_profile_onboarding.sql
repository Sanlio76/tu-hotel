-- 0106 · Alta de hotel: ubicación, contacto y marca de primer ingreso (D-191, E.119)
--
-- El alta de hotel en /admin/hoteles suma ciudad, dirección, coordenadas del
-- mapa y contacto (email, teléfono, WhatsApp). Los hoteles nuevos quedan con
-- settings.onboarding.required = true: el dueño completa un asistente en su
-- primer ingreso (paso 3b). Los hoteles existentes no cambian.

alter table public.hotels
  add column if not exists address text
    check (address is null or char_length(address) <= 300);

comment on column public.hotels.address is
  'Dirección del establecimiento (texto libre). Se usa para el mapa y el contacto.';

create or replace function public.platform_set_hotel_profile(
  p_hotel_id            uuid,
  p_city                text default null,
  p_address             text default null,
  p_latitude            double precision default null,
  p_longitude           double precision default null,
  p_email               text default null,
  p_phone               text default null,
  p_whatsapp            text default null,
  p_require_onboarding  boolean default false
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_city text;
begin
  if not public.is_platform_admin() then
    raise exception 'Solo el administrador global puede cargar el perfil del hotel'
      using errcode = 'insufficient_privilege';
  end if;

  if not exists (select 1 from public.hotels where id = p_hotel_id) then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  if (p_latitude is null) <> (p_longitude is null) then
    raise exception 'Faltan coordenadas: latitud y longitud van juntas'
      using errcode = 'check_violation';
  end if;
  if p_latitude is not null and (p_latitude not between -90 and 90 or p_longitude not between -180 and 180) then
    raise exception 'Coordenadas fuera de rango' using errcode = 'check_violation';
  end if;

  if p_email is not null and btrim(p_email) <> ''
     and btrim(p_email) !~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
    raise exception 'Email de contacto inválido' using errcode = 'check_violation';
  end if;

  v_city := case
    when btrim(coalesce(p_city, '')) = '' then null
    else public.normalize_agenda_city(p_city)
  end;

  update public.hotels
  set city = coalesce(v_city, city),
      address = coalesce(nullif(btrim(coalesce(p_address, '')), ''), address),
      latitude = coalesce(p_latitude, latitude),
      longitude = coalesce(p_longitude, longitude),
      contact = jsonb_build_object(
        'email',    nullif(lower(btrim(coalesce(p_email, ''))), ''),
        'phone',    nullif(btrim(coalesce(p_phone, '')), ''),
        'whatsapp', nullif(btrim(coalesce(p_whatsapp, '')), '')
      ),
      settings = case
        when p_require_onboarding
          then settings || jsonb_build_object('onboarding', jsonb_build_object('required', true))
        else settings
      end
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'hotel_profile', p_hotel_id::text,
    jsonb_build_object(
      'city', v_city,
      'has_address', nullif(btrim(coalesce(p_address, '')), '') is not null,
      'has_coordinates', p_latitude is not null,
      'onboarding_required', p_require_onboarding
    )
  );
end;
$$;

comment on function public.platform_set_hotel_profile(uuid, text, text, double precision, double precision, text, text, text, boolean) is
  'Perfil del hotel desde el admin global: ciudad, dirección, coordenadas, contacto y marca de primer ingreso (D-191).';

revoke all on function public.platform_set_hotel_profile(uuid, text, text, double precision, double precision, text, text, text, boolean) from public, anon;
grant execute on function public.platform_set_hotel_profile(uuid, text, text, double precision, double precision, text, text, text, boolean) to authenticated;
