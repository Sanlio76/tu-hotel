-- 0158 · Textos de los términos y condiciones del hotel (página /terminos)
-- Se guardan en hotels.settings (terms_cancellation_es/en, terms_minors_es/en,
-- terms_pets_es/en, terms_rules_es/en) vía RPC auditada, con el mismo permiso
-- que los datos legales: settings.manage o admin global. La página pública
-- solo se publica (y se enlaza) con datos legales completos y cancelación
-- cargada; el resto de apartados que falten no se muestra.
-- Preparada en rama sin aplicar (autorización aparte para aplicar).

create or replace function public.set_hotel_terms_texts(
  p_hotel_id        uuid,
  p_cancellation_es text,
  p_cancellation_en text,
  p_minors_es       text,
  p_minors_en       text,
  p_pets_es         text,
  p_pets_en         text,
  p_rules_es        text,
  p_rules_en        text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cancellation_es text := trim(coalesce(p_cancellation_es, ''));
  v_cancellation_en text := trim(coalesce(p_cancellation_en, ''));
  v_minors_es       text := trim(coalesce(p_minors_es, ''));
  v_minors_en       text := trim(coalesce(p_minors_en, ''));
  v_pets_es         text := trim(coalesce(p_pets_es, ''));
  v_pets_en         text := trim(coalesce(p_pets_en, ''));
  v_rules_es        text := trim(coalesce(p_rules_es, ''));
  v_rules_en        text := trim(coalesce(p_rules_en, ''));
begin
  if not (public.is_platform_admin() or public.has_permission(p_hotel_id, 'settings', 'manage')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if char_length(v_cancellation_es) > 4000 or char_length(v_cancellation_en) > 4000
     or char_length(v_minors_es) > 4000 or char_length(v_minors_en) > 4000
     or char_length(v_pets_es) > 4000 or char_length(v_pets_en) > 4000
     or char_length(v_rules_es) > 4000 or char_length(v_rules_en) > 4000 then
    raise exception 'Los textos de términos son demasiado largos' using errcode = 'check_violation';
  end if;

  update public.hotels
  set settings = settings || jsonb_build_object(
    'terms_cancellation_es', nullif(v_cancellation_es, ''),
    'terms_cancellation_en', nullif(v_cancellation_en, ''),
    'terms_minors_es', nullif(v_minors_es, ''),
    'terms_minors_en', nullif(v_minors_en, ''),
    'terms_pets_es', nullif(v_pets_es, ''),
    'terms_pets_en', nullif(v_pets_en, ''),
    'terms_rules_es', nullif(v_rules_es, ''),
    'terms_rules_en', nullif(v_rules_en, '')
  )
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'terms_texts', p_hotel_id::text,
    jsonb_build_object(
      'fields', to_jsonb(array_remove(array[
        case when v_cancellation_es <> '' then 'terms_cancellation_es' end,
        case when v_cancellation_en <> '' then 'terms_cancellation_en' end,
        case when v_minors_es <> '' then 'terms_minors_es' end,
        case when v_minors_en <> '' then 'terms_minors_en' end,
        case when v_pets_es <> '' then 'terms_pets_es' end,
        case when v_pets_en <> '' then 'terms_pets_en' end,
        case when v_rules_es <> '' then 'terms_rules_es' end,
        case when v_rules_en <> '' then 'terms_rules_en' end
      ], null))
    )
  );
end;
$$;

comment on function public.set_hotel_terms_texts(uuid, text, text, text, text, text, text, text, text) is
  'Guarda los textos de términos del hotel (cancelación/menores/mascotas/normas ES-EN) en settings. settings.manage o admin global.';

revoke all on function public.set_hotel_terms_texts(uuid, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.set_hotel_terms_texts(uuid, text, text, text, text, text, text, text, text) to authenticated;
