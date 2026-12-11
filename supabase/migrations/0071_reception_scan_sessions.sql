-- 0071 · Sesiones de escaneo recepción-PC ↔ celular
-- Recepción en la PC genera una sesión (QR en pantalla, válida 5 minutos);
-- el celular de recepción abre solo la página de cámara, escanea el pase del
-- huésped y la sesión guarda el código de la reserva. La PC consulta la sesión
-- y abre esa reserva. El celular nunca carga el panel completo.

create table public.reception_scan_sessions (
  id           uuid primary key default gen_random_uuid(),
  hotel_id     uuid not null references public.hotels (id) on delete cascade,
  created_by   uuid references auth.users (id) on delete set null,
  scanned_code text,
  scanned_at   timestamptz,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default (now() + interval '5 minutes')
);

comment on table public.reception_scan_sessions is
  'Puente PC↔celular para escanear el pase del huésped sin abrir el panel en el teléfono. Vence a los 5 minutos.';

create index reception_scan_sessions_hotel_created_idx
  on public.reception_scan_sessions (hotel_id, created_at desc);

alter table public.reception_scan_sessions enable row level security;

grant select, insert, update on public.reception_scan_sessions to authenticated;
revoke delete on public.reception_scan_sessions from authenticated;

create policy reception_scan_sessions_select on public.reception_scan_sessions
  for select to authenticated
  using (
    public.is_platform_admin()
    or (
      public.is_hotel_member(hotel_id)
      and public.has_permission(hotel_id, 'reception', 'operate')
    )
  );

create policy reception_scan_sessions_insert on public.reception_scan_sessions
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.is_hotel_member(hotel_id)
    and public.has_permission(hotel_id, 'reception', 'operate')
  );

create policy reception_scan_sessions_update on public.reception_scan_sessions
  for update to authenticated
  using (
    public.is_hotel_member(hotel_id)
    and public.has_permission(hotel_id, 'reception', 'operate')
  )
  with check (
    public.is_hotel_member(hotel_id)
    and public.has_permission(hotel_id, 'reception', 'operate')
  );

-- Resuelve el código de una reserva desde el token de su pase de check-in
-- (solo personal de recepción del hotel de esa reserva).
create or replace function public.reception_booking_code_by_token(p_token uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
begin
  if p_token is null then
    return null;
  end if;

  select id, hotel_id, code into v_booking
  from public.bookings
  where checkin_token = p_token;

  if v_booking.id is null then
    return null;
  end if;

  if not (
    public.is_platform_admin()
    or (
      public.is_hotel_member(v_booking.hotel_id)
      and public.has_permission(v_booking.hotel_id, 'reception', 'operate')
    )
  ) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  return v_booking.code;
end;
$$;

comment on function public.reception_booking_code_by_token(uuid) is
  'Código de la reserva de un token de pase de check-in, solo para recepción del hotel.';

revoke all on function public.reception_booking_code_by_token(uuid) from public, anon;
grant execute on function public.reception_booking_code_by_token(uuid) to authenticated;
