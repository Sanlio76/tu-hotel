-- 0028 · Estado de limpieza por habitación — Etapa 6, tarea 6.3

alter table public.rooms
  add column clean_status text not null default 'clean'
    check (clean_status in ('clean', 'dirty'));

comment on column public.rooms.clean_status is
  'Estado de limpieza: clean (limpia) / dirty (por limpiar).';

-- Marcar limpia/sucia (housekeeping.operate).
create or replace function public.set_room_clean_status(p_room_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id uuid;
begin
  select hotel_id into v_hotel_id from public.rooms where id = p_room_id;
  if v_hotel_id is null then
    raise exception 'Habitación no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.has_permission(v_hotel_id, 'housekeeping', 'operate') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if p_status not in ('clean', 'dirty') then
    raise exception 'Estado inválido' using errcode = 'check_violation';
  end if;

  update public.rooms set clean_status = p_status where id = p_room_id;
end;
$$;

revoke all on function public.set_room_clean_status(uuid, text) from public;
grant execute on function public.set_room_clean_status(uuid, text) to authenticated;

-- Ocupación de una habitación hoy (para que housekeeping la vea sin bookings.view).
create or replace function public.room_occupancy(p_room_id uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when exists (
    select 1 from public.booking_rooms br
    join public.bookings b on b.id = br.booking_id
    where br.room_id = p_room_id
      and b.status = 'checked_in'
      and br.check_in <= current_date
      and br.check_out > current_date
  ) then 'occupied' else 'vacant' end;
$$;

revoke all on function public.room_occupancy(uuid) from public;
grant execute on function public.room_occupancy(uuid) to authenticated;
