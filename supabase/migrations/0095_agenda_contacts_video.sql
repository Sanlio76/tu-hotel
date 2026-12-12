-- 0095 · Paquete 14: contactos del evento, video público y validación de enlaces
-- Trigger central de validación (URLs http/https, video YouTube/Vimeo/bucket
-- propio, formatos de contacto) para TODAS las vías de escritura.

alter table public.agenda_events
  add column contact_name     text,
  add column contact_whatsapp text,
  add column contact_phone    text,
  add column contact_email    text,
  add column show_whatsapp    boolean not null default false,
  add column show_phone       boolean not null default false,
  add column show_email       boolean not null default false,
  add column video_url        text;

comment on column public.agenda_events.video_url is
  'Video público del detalle (YouTube, Vimeo o archivo del bucket agenda). Si hay uno de kiosco, se reutiliza.';

-- Reutilizar el video de kiosco ya cargado como video público.
update public.agenda_events
set video_url = kiosk_video_url
where video_url is null and kiosk_video_url is not null;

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
  -- ticket_url: solo http/https
  if new.ticket_url is not null and new.ticket_url !~* '^https?://' then
    raise exception 'El link de entradas debe empezar con http:// o https://' using errcode = 'check_violation';
  end if;

  -- social_links: cada valor string (excepto etiquetas *_label) http/https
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

  -- Videos: YouTube, Vimeo o archivo mp4/webm del bucket agenda.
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

  -- Contactos: formatos.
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

create trigger agenda_events_validate_links
  before insert or update on public.agenda_events
  for each row execute function public.agenda_validate_event_links();

-- RPC de contactos (editor propio o admin global), auditada.
create or replace function public.update_agenda_event_contacts(
  p_event_id       uuid,
  p_contact_name   text,
  p_contact_whatsapp text,
  p_contact_phone  text,
  p_contact_email  text,
  p_show_whatsapp  boolean,
  p_show_phone     boolean,
  p_show_email     boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
begin
  v_event := public.agenda_assert_event_writable(p_event_id);
  if not public.is_platform_admin() then
    perform public.agenda_require_editable(v_event.status);
  end if;

  update public.agenda_events
  set contact_name = nullif(trim(coalesce(p_contact_name, '')), ''),
      contact_whatsapp = nullif(trim(coalesce(p_contact_whatsapp, '')), ''),
      contact_phone = nullif(trim(coalesce(p_contact_phone, '')), ''),
      contact_email = nullif(lower(trim(coalesce(p_contact_email, ''))), ''),
      show_whatsapp = coalesce(p_show_whatsapp, false),
      show_phone = coalesce(p_show_phone, false),
      show_email = coalesce(p_show_email, false)
  where id = p_event_id;

  perform public.log_audit(
    null, 'update', 'agenda_event_contacts', p_event_id::text,
    jsonb_build_object(
      'show_whatsapp', coalesce(p_show_whatsapp, false),
      'show_phone', coalesce(p_show_phone, false),
      'show_email', coalesce(p_show_email, false)
    )
  );
end;
$$;

comment on function public.update_agenda_event_contacts(uuid, text, text, text, text, boolean, boolean, boolean) is
  'Actualiza contactos y qué se muestra al público. Formatos validados por trigger. Audita.';

revoke all on function public.update_agenda_event_contacts(uuid, text, text, text, text, boolean, boolean, boolean) from public, anon;
grant execute on function public.update_agenda_event_contacts(uuid, text, text, text, text, boolean, boolean, boolean) to authenticated;

-- Coordenadas geocodificadas en el servidor al guardar (sin Nominatim desde el navegador).
create or replace function public.set_agenda_event_coords(
  p_event_id uuid,
  p_latitude double precision,
  p_longitude double precision
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
begin
  v_event := public.agenda_assert_event_writable(p_event_id);

  if p_latitude is not null and (p_latitude < -90 or p_latitude > 90) then
    raise exception 'Latitud inválida' using errcode = 'check_violation';
  end if;
  if p_longitude is not null and (p_longitude < -180 or p_longitude > 180) then
    raise exception 'Longitud inválida' using errcode = 'check_violation';
  end if;

  update public.agenda_events
  set latitude = p_latitude, longitude = p_longitude
  where id = p_event_id;
end;
$$;

comment on function public.set_agenda_event_coords(uuid, double precision, double precision) is
  'Guarda las coordenadas geocodificadas en el servidor al guardar el evento.';

revoke all on function public.set_agenda_event_coords(uuid, double precision, double precision) from public, anon;
grant execute on function public.set_agenda_event_coords(uuid, double precision, double precision) to authenticated;
