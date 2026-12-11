-- 0057 · Ocupación visible sin datos del huésped (calendario, Paquete 6)
-- booking_rooms/bookings exigen bookings.view por RLS, así que un rol con
-- solo rooms.view no puede saber qué habitaciones están ocupadas. Esta
-- función SECURITY DEFINER devuelve únicamente habitación, fechas y estado
-- (sin código ni huésped) a miembros del hotel con rooms.view.

create or replace function public.room_occupancy(
  p_hotel_id uuid,
  p_from     date,
  p_to       date
)
returns table (
  room_id   uuid,
  check_in  date,
  check_out date,
  status    text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not (public.is_hotel_member(p_hotel_id)
          and public.has_permission(p_hotel_id, 'rooms', 'view')) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if p_from is null or p_to is null or p_from >= p_to then
    raise exception 'Rango de fechas inválido' using errcode = 'check_violation';
  end if;

  return query
  select br.room_id, br.check_in, br.check_out, b.status::text
  from public.booking_rooms br
  join public.bookings b on b.id = br.booking_id
  where br.hotel_id = p_hotel_id
    and br.status in ('pending', 'confirmed')
    and b.status in ('pending', 'confirmed', 'checked_in')
    and br.check_in < p_to
    and br.check_out > p_from
  order by br.check_in, br.room_id;
end;
$$;

comment on function public.room_occupancy(uuid, date, date) is
  'Ocupaciones del rango sin datos del huésped. Solo miembros con rooms.view.';

revoke all on function public.room_occupancy(uuid, date, date) from public, anon;
grant execute on function public.room_occupancy(uuid, date, date) to authenticated;
