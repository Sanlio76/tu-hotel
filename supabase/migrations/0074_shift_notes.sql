-- 0074 · Libro de novedades entre turnos (Paquete 10)
-- Tabla shift_notes por hotel con prioridad, habitación/reserva opcionales y
-- resolución con auditoría. Permisos notes.view/create/resolve asignados por
-- defecto a recepción y administración (plantillas y hoteles existentes).

create table public.shift_notes (
  id          uuid primary key default gen_random_uuid(),
  hotel_id    uuid not null references public.hotels (id) on delete cascade,
  body        text not null check (char_length(trim(body)) between 2 and 2000),
  room_id     uuid references public.rooms (id) on delete set null,
  booking_id  uuid references public.bookings (id) on delete set null,
  priority    text not null default 'normal'
                check (priority in ('normal', 'important')),
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null
);

comment on table public.shift_notes is
  'Novedades entre turnos: pendientes primero; las importantes sin resolver se avisan en Recepción y en la campana.';

create index shift_notes_hotel_pending_idx
  on public.shift_notes (hotel_id, resolved_at, created_at desc);
create index shift_notes_hotel_priority_idx
  on public.shift_notes (hotel_id, priority, resolved_at);

alter table public.shift_notes enable row level security;

grant select on public.shift_notes to authenticated;
revoke insert, update, delete on public.shift_notes from authenticated;

create policy shift_notes_select on public.shift_notes
  for select to authenticated
  using (
    public.is_platform_admin()
    or (
      public.is_hotel_member(hotel_id)
      and public.has_permission(hotel_id, 'notes', 'view')
    )
  );

-- Permisos del módulo y asignación por defecto (plantillas y hoteles existentes).
insert into public.permissions (module, action, description) values
  ('notes', 'view', 'Ver el libro de novedades'),
  ('notes', 'create', 'Crear novedades'),
  ('notes', 'resolve', 'Marcar novedades como resueltas')
on conflict (module, action) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p
  on p.module = 'notes' and p.action in ('view', 'create', 'resolve')
where r.code in ('reception', 'hotel_admin')
on conflict do nothing;

-- Alta de novedad (notes.create; habitación/reserva del mismo hotel). Audita.
create or replace function public.create_shift_note(
  p_hotel_id   uuid,
  p_body       text,
  p_room_id    uuid default null,
  p_booking_id uuid default null,
  p_priority   text default 'normal'
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if not public.is_hotel_member(p_hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(p_hotel_id, 'notes', 'create') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if char_length(trim(coalesce(p_body, ''))) < 2 then
    raise exception 'Escribí la novedad' using errcode = 'check_violation';
  end if;

  if coalesce(p_priority, 'normal') not in ('normal', 'important') then
    raise exception 'Prioridad inválida' using errcode = 'check_violation';
  end if;

  if p_room_id is not null and not exists (
    select 1 from public.rooms where id = p_room_id and hotel_id = p_hotel_id
  ) then
    raise exception 'La habitación no pertenece a este hotel' using errcode = 'check_violation';
  end if;

  if p_booking_id is not null and not exists (
    select 1 from public.bookings where id = p_booking_id and hotel_id = p_hotel_id
  ) then
    raise exception 'La reserva no pertenece a este hotel' using errcode = 'check_violation';
  end if;

  insert into public.shift_notes (hotel_id, body, room_id, booking_id, priority, created_by)
  values (p_hotel_id, trim(p_body), p_room_id, p_booking_id, coalesce(p_priority, 'normal'), auth.uid())
  returning id into v_id;

  perform public.log_audit(
    p_hotel_id, 'create', 'shift_note', v_id::text,
    jsonb_build_object('priority', coalesce(p_priority, 'normal'),
                       'room_id', p_room_id, 'booking_id', p_booking_id)
  );

  return v_id;
end;
$$;

comment on function public.create_shift_note(uuid, text, uuid, uuid, text) is
  'Crea una novedad de turno (notes.create). Habitación/reserva opcionales del mismo hotel. Audita.';

revoke all on function public.create_shift_note(uuid, text, uuid, uuid, text) from public, anon;
grant execute on function public.create_shift_note(uuid, text, uuid, uuid, text) to authenticated;

-- Resolución de novedad (notes.resolve). Audita quién/cuándo.
create or replace function public.resolve_shift_note(p_note_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_note record;
begin
  select * into v_note from public.shift_notes where id = p_note_id for update;

  if v_note.id is null then
    raise exception 'Novedad no encontrada' using errcode = 'no_data_found';
  end if;

  if not public.is_hotel_member(v_note.hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;

  if not public.has_permission(v_note.hotel_id, 'notes', 'resolve') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if v_note.resolved_at is not null then
    raise exception 'Esta novedad ya está resuelta' using errcode = 'check_violation';
  end if;

  update public.shift_notes
  set resolved_at = now(), resolved_by = auth.uid()
  where id = p_note_id;

  perform public.log_audit(
    v_note.hotel_id, 'resolve', 'shift_note', p_note_id::text,
    jsonb_build_object('priority', v_note.priority)
  );
end;
$$;

comment on function public.resolve_shift_note(uuid) is
  'Marca una novedad como resuelta (notes.resolve). Audita quién la resolvió.';

revoke all on function public.resolve_shift_note(uuid) from public, anon;
grant execute on function public.resolve_shift_note(uuid) to authenticated;
