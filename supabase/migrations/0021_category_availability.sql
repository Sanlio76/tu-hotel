-- 0021 · Disponibilidad por categoría (anónimo) — Etapa 3, tarea 3.3
-- Devuelve, para un rango de fechas, cuántas habitaciones libres hay por
-- categoría en un hotel publicado. Solo anon puede ejecutarla (es el camino
-- público); la comprobación de hotel publicado vive en la base.

create or replace function public.category_availability(
  p_hotel_id  uuid,
  p_check_in  date,
  p_check_out date
)
returns table (
  category_id     uuid,
  category_name   text,
  total_rooms     integer,
  booked_rooms    integer,
  blocked_rooms   integer,
  available_rooms integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.hotels h
    where h.id = p_hotel_id and h.status = 'active' and h.published = true
  ) then
    raise exception 'Hotel no publicado' using errcode = 'insufficient_privilege';
  end if;

  if p_check_in is null or p_check_out is null or p_check_in >= p_check_out then
    raise exception 'Rango de fechas inválido' using errcode = 'check_violation';
  end if;

  return query
  with room_busy as (
    select
      r.id,
      r.category_id,
      exists (
        select 1 from public.booking_rooms br
        where br.room_id = r.id
          and br.status in ('pending', 'confirmed')
          and br.check_in < p_check_out and br.check_out > p_check_in
      ) as booked,
      exists (
        select 1 from public.room_blocks rb
        where rb.hotel_id = p_hotel_id
          and (rb.room_id = r.id or rb.room_id is null)
          and rb.check_in < p_check_out and rb.check_out > p_check_in
      ) as blocked
    from public.rooms r
    where r.hotel_id = p_hotel_id and r.status = 'active'
  )
  select
    c.id,
    c.name,
    count(rb.id)::integer as total_rooms,
    count(rb.id) filter (where rb.booked)::integer as booked_rooms,
    count(rb.id) filter (where rb.blocked)::integer as blocked_rooms,
    count(rb.id) filter (where not rb.booked and not rb.blocked)::integer as available_rooms
  from public.room_categories c
  join room_busy rb on rb.category_id = c.id
  where c.hotel_id = p_hotel_id and c.status = 'active'
  group by c.id, c.name, c.sort_order
  order by c.sort_order;
end;
$$;

revoke all on function public.category_availability(uuid, date, date) from public;
grant execute on function public.category_availability(uuid, date, date) to anon;
