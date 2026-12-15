-- 0129 · Paquete 24, Paso 1: contenido del hotel para «Mi estadía»
-- Información para huéspedes y texto corto de reglas (español e inglés opcional)
-- y horarios de ingreso/salida, guardados en hotels.settings por el mismo
-- patrón que set_hotel_guest_portal_config (0075): settings.manage, miembro
-- del hotel y auditoría sin guardar el contenido.
--
-- IMPORTANTE: migración preparada el 14/12/2026 y todavía NO aplicada en
-- ningún entorno remoto. Aplicarla requiere aviso/autorización del responsable
-- (supabase db push o el mecanismo habitual) antes de publicar el código que
-- la consume, porque Configuración guarda llamando a esta función.

create or replace function public.set_hotel_guest_portal_content(
  p_hotel_id       uuid,
  p_guest_info_es  text,
  p_guest_info_en  text,
  p_guest_rules_es text,
  p_guest_rules_en text,
  p_checkin_time   text,
  p_checkout_time  text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id       uuid;
  v_info_es        text := trim(coalesce(p_guest_info_es, ''));
  v_info_en        text := trim(coalesce(p_guest_info_en, ''));
  v_rules_es       text := trim(coalesce(p_guest_rules_es, ''));
  v_rules_en       text := trim(coalesce(p_guest_rules_en, ''));
  v_checkin_time   text := nullif(trim(coalesce(p_checkin_time, '')), '');
  v_checkout_time  text := nullif(trim(coalesce(p_checkout_time, '')), '');
begin
  select id into v_hotel_id from public.hotels where id = p_hotel_id for update;
  if v_hotel_id is null then
    raise exception 'Hotel no encontrado' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(p_hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(p_hotel_id, 'settings', 'manage') then
    raise exception 'Permiso insuficiente para administrar la configuración'
      using errcode = 'insufficient_privilege';
  end if;

  if char_length(v_info_es) > 4000 or char_length(v_info_en) > 4000
     or char_length(v_rules_es) > 2000 or char_length(v_rules_en) > 2000 then
    raise exception 'Datos demasiado largos' using errcode = 'check_violation';
  end if;

  if (v_checkin_time is not null and v_checkin_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
     or (v_checkout_time is not null and v_checkout_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
    raise exception 'Horario inválido (usá HH:MM)' using errcode = 'check_violation';
  end if;

  -- Se borran primero las claves propias para que vaciar un campo lo quite
  -- de verdad (jsonb_strip_nulls solo no alcanza: el merge conservaría el valor viejo).
  update public.hotels
  set settings = (coalesce(settings, '{}'::jsonb)
      - 'guest_info_es' - 'guest_info_en'
      - 'guest_rules_es' - 'guest_rules_en'
      - 'guest_checkin_time' - 'guest_checkout_time')
    || jsonb_strip_nulls(jsonb_build_object(
      'guest_info_es', nullif(v_info_es, ''),
      'guest_info_en', nullif(v_info_en, ''),
      'guest_rules_es', nullif(v_rules_es, ''),
      'guest_rules_en', nullif(v_rules_en, ''),
      'guest_checkin_time', v_checkin_time,
      'guest_checkout_time', v_checkout_time
    ))
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'settings', p_hotel_id::text,
    jsonb_build_object(
      'guest_info_es_set', v_info_es <> '',
      'guest_info_en_set', v_info_en <> '',
      'guest_rules_es_set', v_rules_es <> '',
      'guest_rules_en_set', v_rules_en <> '',
      'guest_checkin_time', v_checkin_time,
      'guest_checkout_time', v_checkout_time
    )
  );
end;
$$;

comment on function public.set_hotel_guest_portal_content(uuid, text, text, text, text, text, text) is
  'Guarda información para huéspedes, reglas cortas y horarios del portal «Mi estadía». settings.manage. Audita sin guardar el contenido.';

revoke all on function public.set_hotel_guest_portal_content(uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.set_hotel_guest_portal_content(uuid, text, text, text, text, text, text) to authenticated;
