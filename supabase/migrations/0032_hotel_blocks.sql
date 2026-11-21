-- 0032 · Bloques públicos para el feed iCal — Etapa 7, tarea 7.3

create or replace function public.hotel_blocks(p_hotel_id uuid)
returns table (room_code text, check_in date, check_out date, reason text)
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

  return query
  select
    coalesce(r.code, 'Todo el hotel'),
    rb.check_in,
    rb.check_out,
    rb.reason
  from public.room_blocks rb
  left join public.rooms r on r.id = rb.room_id
  where rb.hotel_id = p_hotel_id
    and rb.check_out > current_date
  order by rb.check_in;
end;
$$;

revoke all on function public.hotel_blocks(uuid) from public;
grant execute on function public.hotel_blocks(uuid) to anon;
