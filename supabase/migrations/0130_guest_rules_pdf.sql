-- 0130 · Paquete 24, Paso 1b: PDF de reglas del hotel para «Mi estadía»
-- Guarda en hotels.settings los metadatos del PDF descargable por idioma
-- (guest_rules_pdf_es / guest_rules_pdf_en: { url, path, name, size, updated_at }).
-- El archivo se sube antes a storage (bucket website, carpeta {hotelId}/reglas/)
-- vía /api/upload tipo pdf; esta función solo registra/quita la referencia,
-- con el mismo patrón de seguridad y auditoría de 0075/0129.
--
-- IMPORTANTE: migración preparada el 14/12/2026 y todavía NO aplicada en
-- ningún entorno remoto. Aplicarla requiere aviso/autorización del responsable
-- antes de publicar el código que la consume (Configuración guarda llamando a
-- esta función). Depende de la 0129 solo en el orden de aplicación habitual.

create or replace function public.set_hotel_guest_rules_pdf(
  p_hotel_id uuid,
  p_lang     text,
  p_pdf      jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id uuid;
  v_key      text;
  v_prev     jsonb;
  v_url      text;
  v_path     text;
  v_name     text;
  v_size     bigint;
  v_updated  text;
  v_action   text;
begin
  select id, settings into v_hotel_id, v_prev from public.hotels where id = p_hotel_id for update;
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

  if p_lang not in ('es', 'en') then
    raise exception 'Idioma inválido' using errcode = 'check_violation';
  end if;
  v_key := 'guest_rules_pdf_' || p_lang;

  if p_pdf is null then
    -- Quitar: sin referencia previa no hay nada que auditar.
    if coalesce(v_prev -> v_key, 'null'::jsonb) = 'null'::jsonb then
      return;
    end if;
    update public.hotels
    set settings = coalesce(settings, '{}'::jsonb) - v_key
    where id = p_hotel_id;

    perform public.log_audit(
      p_hotel_id, 'update', 'settings', p_hotel_id::text,
      jsonb_build_object(
        'guest_rules_pdf_lang', p_lang,
        'guest_rules_pdf_action', 'removed',
        'guest_rules_pdf_name', v_prev -> v_key ->> 'name',
        'guest_rules_pdf_size', nullif(v_prev -> v_key ->> 'size', '')::bigint
      )
    );
    return;
  end if;

  v_url := trim(coalesce(p_pdf ->> 'url', ''));
  v_path := trim(coalesce(p_pdf ->> 'path', ''));
  v_name := trim(coalesce(p_pdf ->> 'name', ''));
  v_updated := trim(coalesce(p_pdf ->> 'updated_at', ''));

  if coalesce(p_pdf ->> 'size', '') !~ '^[0-9]+$' then
    raise exception 'Tamaño de PDF inválido' using errcode = 'check_violation';
  end if;
  v_size := (p_pdf ->> 'size')::bigint;

  if v_url !~ '^https://' or char_length(v_url) > 2048
     or v_path !~ ('^' || p_hotel_id::text || '/reglas/') or v_path like '%..%'
     or char_length(v_path) > 500
     or char_length(v_name) < 1 or char_length(v_name) > 200 or v_name ~ '[\r\n<>]'
     or v_size < 1 or v_size > 10485760
     or v_updated !~ '^\d{4}-\d{2}-\d{2}T' or char_length(v_updated) > 40 then
    raise exception 'Datos del PDF inválidos' using errcode = 'check_violation';
  end if;

  v_action := case when coalesce(v_prev -> v_key, 'null'::jsonb) = 'null'::jsonb
                     then 'uploaded' else 'replaced' end;

  update public.hotels
  set settings = (coalesce(settings, '{}'::jsonb) - v_key)
    || jsonb_build_object(v_key, jsonb_build_object(
      'url', v_url,
      'path', v_path,
      'name', v_name,
      'size', v_size,
      'updated_at', v_updated
    ))
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'settings', p_hotel_id::text,
    jsonb_build_object(
      'guest_rules_pdf_lang', p_lang,
      'guest_rules_pdf_action', v_action,
      'guest_rules_pdf_name', v_name,
      'guest_rules_pdf_size', v_size
    )
  );
end;
$$;

comment on function public.set_hotel_guest_rules_pdf(uuid, text, jsonb) is
  'Registra o quita el PDF de reglas del hotel por idioma (es/en) en hotels.settings. settings.manage. Audita quién sube, reemplaza o quita, sin guardar el contenido.';

revoke all on function public.set_hotel_guest_rules_pdf(uuid, text, jsonb) from public, anon;
grant execute on function public.set_hotel_guest_rules_pdf(uuid, text, jsonb) to authenticated;
