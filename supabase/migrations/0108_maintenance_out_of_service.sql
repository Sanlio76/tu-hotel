-- 0108 · Mantenimiento «fuera de servicio» (D-187, H14, paso 4 del plan 12/12)
--
-- Al crear una incidencia se indica si deja la habitación fuera de servicio,
-- con desde/hasta estimado. Si sí, se crea un bloqueo de disponibilidad
-- (room_blocks): así frena las reservas del panel y de la web y aparece en el
-- Calendario con su motivo, por los mismos caminos que un bloqueo manual.
-- Al resolver la incidencia el bloqueo se libera: se borra si todavía no
-- empezó y, si ya empezó, termina hoy (las noches pasadas quedan registradas).
-- Todo vive en triggers para que valga por cualquier camino de escritura.

alter table public.maintenance_tickets
  add column out_of_service boolean not null default false,
  add column oos_from date,
  add column oos_until date,
  add column room_block_id uuid references public.room_blocks (id) on delete set null;

alter table public.maintenance_tickets
  add constraint maintenance_oos_dates check (
    not out_of_service
    or (oos_from is not null and oos_until is not null and oos_from < oos_until)
  );

comment on column public.maintenance_tickets.out_of_service is
  'La incidencia deja la habitación fuera de servicio entre oos_from y oos_until (estimado). Crea un bloqueo en room_blocks.';

-- Hoy en la zona horaria del hotel.
create or replace function public._hotel_today(p_hotel_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone coalesce(h.timezone, 'UTC'))::date
  from public.hotels h where h.id = p_hotel_id
$$;

revoke all on function public._hotel_today(uuid) from public, anon, authenticated;

-- Alta: valida y crea el bloqueo.
create or replace function public._maintenance_oos_on_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_block_id uuid;
begin
  new.room_block_id := null;
  if not new.out_of_service then
    new.oos_from := null;
    new.oos_until := null;
    return new;
  end if;

  if new.room_id is null then
    raise exception 'Elegí la habitación que queda fuera de servicio'
      using errcode = 'check_violation';
  end if;
  if not exists (
    select 1 from public.rooms r where r.id = new.room_id and r.hotel_id = new.hotel_id
  ) then
    raise exception 'La habitación no es de este hotel' using errcode = 'foreign_key_violation';
  end if;
  if new.oos_from is null or new.oos_until is null or new.oos_from >= new.oos_until then
    raise exception 'Indicá desde y hasta: la fecha hasta tiene que ser posterior'
      using errcode = 'check_violation';
  end if;

  v_today := public._hotel_today(new.hotel_id);
  if new.oos_from < v_today then
    raise exception 'La fecha desde no puede ser anterior a hoy' using errcode = 'check_violation';
  end if;
  if new.oos_until > v_today + 366 then
    raise exception 'La fecha hasta estimada no puede superar un año' using errcode = 'check_violation';
  end if;

  insert into public.room_blocks (hotel_id, room_id, reason, check_in, check_out, created_by)
  values (
    new.hotel_id,
    new.room_id,
    left('Fuera de servicio: ' || new.description, 200),
    new.oos_from,
    new.oos_until,
    auth.uid()
  )
  returning id into v_block_id;

  new.room_block_id := v_block_id;
  return new;
end;
$$;

revoke all on function public._maintenance_oos_on_insert() from public, anon, authenticated;

create trigger maintenance_oos_insert
  before insert on public.maintenance_tickets
  for each row execute function public._maintenance_oos_on_insert();

create or replace function public._maintenance_oos_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.out_of_service then
    perform public.log_audit(
      new.hotel_id, 'out_of_service', 'maintenance_ticket', new.id::text,
      jsonb_build_object('room_id', new.room_id, 'from', new.oos_from, 'until', new.oos_until,
                         'room_block_id', new.room_block_id)
    );
  end if;
  return null;
end;
$$;

revoke all on function public._maintenance_oos_after_insert() from public, anon, authenticated;

create trigger maintenance_oos_after_insert
  after insert on public.maintenance_tickets
  for each row execute function public._maintenance_oos_after_insert();

-- Cambios: el fuera de servicio no se edita.
create or replace function public._maintenance_oos_on_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.out_of_service is distinct from old.out_of_service
     or new.oos_from is distinct from old.oos_from
     or new.oos_until is distinct from old.oos_until
     or (new.room_id is distinct from old.room_id and new.room_id is not null)
     or (new.room_block_id is distinct from old.room_block_id and new.room_block_id is not null)
     or new.hotel_id is distinct from old.hotel_id then
    raise exception 'El fuera de servicio de una incidencia no se modifica'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public._maintenance_oos_on_update() from public, anon, authenticated;

create trigger maintenance_oos_update
  before update on public.maintenance_tickets
  for each row execute function public._maintenance_oos_on_update();

-- Al resolver se libera el bloqueo (después de actualizar: borrar el bloqueo
-- pone en null room_block_id de esta misma fila por la clave foránea).
create or replace function public._maintenance_oos_release()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_block public.room_blocks;
  v_today date;
begin
  if new.status = 'done' and old.status <> 'done' and new.room_block_id is not null then
    select * into v_block from public.room_blocks where id = new.room_block_id;
    if found then
      v_today := public._hotel_today(new.hotel_id);
      if v_today <= v_block.check_in then
        delete from public.room_blocks where id = v_block.id;
      elsif v_today < v_block.check_out then
        update public.room_blocks set check_out = v_today where id = v_block.id;
      end if;
      perform public.log_audit(
        new.hotel_id, 'release', 'room_block', v_block.id::text,
        jsonb_build_object('maintenance_ticket_id', new.id, 'check_in', v_block.check_in,
                           'check_out_before', v_block.check_out,
                           'check_out_after', case when v_today <= v_block.check_in then null
                                                   else least(v_today, v_block.check_out) end)
      );
    end if;
  end if;
  return null;
end;
$$;

revoke all on function public._maintenance_oos_release() from public, anon, authenticated;

create trigger maintenance_oos_release
  after update of status on public.maintenance_tickets
  for each row execute function public._maintenance_oos_release();

-- Reservas activas que se superponen con el fuera de servicio de una incidencia,
-- para avisar que hay que reubicarlas. Solo código y fechas.
create or replace function public.maintenance_ticket_conflicts(p_ticket_id uuid)
returns table (code text, check_in date, check_out date)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ticket public.maintenance_tickets;
begin
  select * into v_ticket from public.maintenance_tickets where id = p_ticket_id;
  if not found then
    return;
  end if;
  if not (public.is_hotel_member(v_ticket.hotel_id)
          and public.has_permission(v_ticket.hotel_id, 'maintenance', 'view')) then
    raise exception 'Sin permiso' using errcode = 'insufficient_privilege';
  end if;
  if not v_ticket.out_of_service or v_ticket.room_block_id is null then
    return;
  end if;

  return query
    select distinct b.code, br.check_in, br.check_out
    from public.booking_rooms br
    join public.bookings b on b.id = br.booking_id
    where br.hotel_id = v_ticket.hotel_id
      and br.room_id = v_ticket.room_id
      and br.status in ('pending', 'confirmed')
      and b.status in ('pending', 'confirmed', 'checked_in')
      and br.check_in < v_ticket.oos_until
      and br.check_out > v_ticket.oos_from
    order by br.check_in;
end;
$$;

revoke all on function public.maintenance_ticket_conflicts(uuid) from public, anon;
grant execute on function public.maintenance_ticket_conflicts(uuid) to authenticated;
