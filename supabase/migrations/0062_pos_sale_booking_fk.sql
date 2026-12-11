-- 0062 · FK de pos_sales.booking_id a bookings (para joins de PostgREST)
-- La columna existía desde 0060 sin FK; se agrega la restricción compuesta
-- (booking_id, hotel_id) -> bookings(id, hotel_id), igual que en payments.

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'pos_sales_booking_hotel_fk'
  ) then
    alter table public.pos_sales
      add constraint pos_sales_booking_hotel_fk
      foreign key (booking_id, hotel_id)
      references public.bookings (id, hotel_id);
  end if;
end;
$$;
