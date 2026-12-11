-- 0059 · "Hoy" según la zona horaria del hotel + guarda de rango en room_occupancy
-- Antes: current_date (UTC del servidor) para ocupación/bloqueos vigentes.
-- Ahora: (now() at time zone h.timezone)::date en cada función.
-- Extra: room_occupancy por rango rechaza rangos de más de 400 días.

-- ---------------------------------------------------------------------------
-- room_occupancy(p_room_id): ocupación HOY en la zona del hotel (definición 0037)
-- ---------------------------------------------------------------------------
create or replace function public.room_occupancy(p_room_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id uuid;
  v_timezone text;
  v_today    date;
begin
  select h.id, h.timezone into v_hotel_id, v_timezone
  from public.rooms r
  join public.hotels h on h.id = r.hotel_id
  where r.id = p_room_id;

  if v_hotel_id is null then
    raise exception 'Habitación no encontrada' using errcode = 'no_data_found';
  end if;

  if not (
    public.has_permission(v_hotel_id, 'housekeeping', 'view')
    or public.has_permission(v_hotel_id, 'rooms', 'view')
  ) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  v_today := (now() at time zone coalesce(v_timezone, 'UTC'))::date;

  return case when exists (
    select 1 from public.booking_rooms br
    join public.bookings b on b.id = br.booking_id
    where br.room_id = p_room_id
      and b.status = 'checked_in'
      and br.check_in <= v_today
      and br.check_out > v_today
  ) then 'occupied' else 'vacant' end;
end;
$$;

revoke all on function public.room_occupancy(uuid) from public;
grant execute on function public.room_occupancy(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- hotel_blocks: bloqueos vigentes según la zona del hotel (definición 0032)
-- ---------------------------------------------------------------------------
create or replace function public.hotel_blocks(p_hotel_id uuid)
returns table (room_code text, check_in date, check_out date, reason text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_timezone text;
  v_today    date;
begin
  select h.timezone into v_timezone
  from public.hotels h
  where h.id = p_hotel_id and h.status = 'active' and h.published = true;

  if v_timezone is null then
    raise exception 'Hotel no publicado' using errcode = 'insufficient_privilege';
  end if;

  v_today := (now() at time zone v_timezone)::date;

  return query
  select
    coalesce(r.code, 'Todo el hotel'),
    rb.check_in,
    rb.check_out,
    rb.reason
  from public.room_blocks rb
  left join public.rooms r on r.id = rb.room_id
  where rb.hotel_id = p_hotel_id
    and rb.check_out > v_today
  order by rb.check_in;
end;
$$;

revoke all on function public.hotel_blocks(uuid) from public;
grant execute on function public.hotel_blocks(uuid) to anon;

-- ---------------------------------------------------------------------------
-- room_occupancy por rango (0057): rechaza rangos enormes (> 400 días)
-- ---------------------------------------------------------------------------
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

  if p_to - p_from > 400 then
    raise exception 'El rango no puede superar los 400 días' using errcode = 'check_violation';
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
  'Ocupaciones del rango (máx. 400 días) sin datos del huésped. Solo miembros con rooms.view.';

revoke all on function public.room_occupancy(uuid, date, date) from public, anon;
grant execute on function public.room_occupancy(uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- get_session_context: suma timezone del hotel (definición 0036 + 0058)
-- ---------------------------------------------------------------------------
create or replace function public.get_session_context()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'full_name',
      (select p.full_name from public.profiles p where p.id = auth.uid()),
    'is_platform_admin',
      coalesce((select p.is_platform_admin from public.profiles p where p.id = auth.uid()), false),
    'hotels',
      coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'hotel_id', m.hotel_id,
            'hotel_name', h.name,
            'hotel_slug', h.slug,
            'timezone', h.timezone,
            'role_code', r.code,
            'role_name', r.name,
            'enabled_modules', h.enabled_modules,
            'modules_configured', coalesce((h.settings->>'modules_configured')::boolean, false),
            'permissions', coalesce((
              select jsonb_agg(jsonb_build_object('module', pm.module, 'action', pm.action))
              from public.role_permissions rp
              join public.permissions pm on pm.id = rp.permission_id
              where rp.role_id = m.role_id
            ), '[]'::jsonb)
          )
          order by h.name
        )
        from public.memberships m
        join public.roles r on r.id = m.role_id
        join public.hotels h on h.id = m.hotel_id
        where m.user_id = auth.uid()
          and m.status = 'active'
          and h.status = 'active'
      ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_session_context() from public;
grant execute on function public.get_session_context() to authenticated;
