-- Paso 9 (E.125, H23, D-197): portal del editor de Agenda en formato estudio.
--
-- «Nuevo evento» crea el borrador solo con el título, y el estudio guarda solo
-- los borradores mientras se escriben. Para eso, en borrador y rechazado se
-- aceptan resumen, descripción y lugar todavía vacíos; se exigen al enviar a
-- revisión o publicar, y siguen exigidos en cualquier otro estado.
--
-- Compatible con el código publicado: el formulario anterior manda todo
-- completo, y eso sigue valiendo igual.

alter table public.agenda_events
  drop constraint if exists agenda_events_summary_check,
  drop constraint if exists agenda_events_description_check,
  drop constraint if exists agenda_events_venue_name_check;

alter table public.agenda_events
  add constraint agenda_events_summary_check check (
    char_length(trim(summary)) <= 500
    and (status in ('draft', 'rejected') or char_length(trim(summary)) >= 2)
  ),
  add constraint agenda_events_description_check check (
    char_length(trim(description)) <= 20000
    and (status in ('draft', 'rejected') or char_length(trim(description)) >= 2)
  ),
  add constraint agenda_events_venue_name_check check (
    char_length(trim(venue_name)) <= 160
    and (status in ('draft', 'rejected') or char_length(trim(venue_name)) >= 2)
  );

-- Lo que falta para enviar, en palabras del editor (vacío = listo).
create or replace function public.agenda_event_missing(p_event_id uuid)
returns text[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select array_remove(array[
    case when char_length(trim(e.summary)) < 2 then 'Resumen corto' end,
    case when char_length(trim(e.description)) < 2 then 'Descripción completa' end,
    case when char_length(trim(e.venue_name)) < 2 then 'Lugar' end,
    case when not exists (
      select 1 from public.agenda_event_occurrences o where o.event_id = e.id
    ) then 'Al menos una fecha' end
  ], null)
  from public.agenda_events e
  where e.id = p_event_id;
$$;

revoke all on function public.agenda_event_missing(uuid) from public, anon, authenticated;

create or replace function public.submit_agenda_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.agenda_events;
  v_kind text;
  v_missing text[];
begin
  v_event := public.agenda_assert_event_writable(p_event_id);
  select kind into v_kind from public.agenda_organizers where id = v_event.organizer_id;

  if v_event.status not in ('draft', 'rejected') then
    raise exception 'Solo se puede enviar un borrador o un evento rechazado' using errcode = 'check_violation';
  end if;

  if not exists (select 1 from public.agenda_event_occurrences where event_id = p_event_id) then
    raise exception 'El evento necesita al menos una fecha' using errcode = 'check_violation';
  end if;

  v_missing := public.agenda_event_missing(p_event_id);
  if coalesce(array_length(v_missing, 1), 0) > 0 then
    raise exception 'Falta completar: %', array_to_string(v_missing, ', ') using errcode = 'check_violation';
  end if;

  if v_kind = 'municipal' then
    update public.agenda_events
    set status = 'published', published_at = now(), rejection_reason = null
    where id = p_event_id;
    perform public.log_audit(null, 'publish', 'agenda_event', p_event_id::text, jsonb_build_object('kind', v_kind));
  else
    update public.agenda_events
    set status = 'in_review', rejection_reason = null
    where id = p_event_id;
    perform public.log_audit(null, 'submit', 'agenda_event', p_event_id::text, jsonb_build_object('kind', v_kind));
  end if;
end;
$$;
comment on function public.submit_agenda_event(uuid) is
  'Municipal: publica directo. Privado: pasa a revisión del admin global. Exige al menos una fecha, resumen, descripción y lugar. Audita.';

revoke all on function public.submit_agenda_event(uuid) from public, anon;
grant execute on function public.submit_agenda_event(uuid) to authenticated;
