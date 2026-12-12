-- 0099 · Paquete 14: corrige el loop de videos del trigger de validación
-- (array_remove no resuelve en este contexto; FOREACH directo).

create or replace function public.agenda_validate_event_links()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_url text;
  v_key text;
  v_is_video boolean;
  v_urls text[];
begin
  if new.ticket_url is not null and new.ticket_url !~* '^https?://' then
    raise exception 'El link de entradas debe empezar con http:// o https://' using errcode = 'check_violation';
  end if;

  if new.social_links is not null and jsonb_typeof(new.social_links) = 'object' then
    for v_key, v_url in select key, value from jsonb_each_text(new.social_links) loop
      if v_key like '%\_label' escape '\' then
        continue;
      end if;
      if v_url !~* '^https?://' then
        raise exception 'Enlace inválido en "%": solo se aceptan http/https', v_key
          using errcode = 'check_violation';
      end if;
    end loop;
  end if;

  v_urls := array[new.video_url, new.kiosk_video_url];
  foreach v_url in array v_urls loop
    v_is_video := false;
    if v_url is null then
      continue;
    end if;
    if v_url ~* '^https?://(www\.)?(youtube\.com/(watch|embed|shorts)|youtu\.be/)' then
      v_is_video := true;
    elsif v_url ~* '^https?://(player\.)?vimeo\.com/' then
      v_is_video := true;
    elsif v_url like '%/storage/v1/object/public/agenda/%'
          and (v_url ~* '\.(mp4|webm)(\?.*)?$') then
      v_is_video := true;
    end if;
    if not v_is_video then
      raise exception 'El video debe ser de YouTube, Vimeo o un archivo subido (mp4/webm)'
        using errcode = 'check_violation';
    end if;
  end loop;

  if new.contact_name is not null and char_length(trim(new.contact_name)) < 2 then
    raise exception 'El nombre de contacto es demasiado corto' using errcode = 'check_violation';
  end if;
  if new.contact_whatsapp is not null
     and trim(new.contact_whatsapp) !~ '^\+?[0-9]{8,15}$' then
    raise exception 'El WhatsApp debe tener solo números (8 a 15 dígitos, opcional +)'
      using errcode = 'check_violation';
  end if;
  if new.contact_phone is not null
     and trim(new.contact_phone) !~ '^\+?[0-9\s\-()]{6,24}$' then
    raise exception 'El teléfono debe tener solo números, espacios, guiones, paréntesis y +'
      using errcode = 'check_violation';
  end if;
  if new.contact_email is not null
     and trim(new.contact_email) !~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
    raise exception 'El email de contacto no es válido' using errcode = 'check_violation';
  end if;

  return new;
end;
$$;
