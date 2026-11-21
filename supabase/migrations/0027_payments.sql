-- 0027 · Pagos — Etapa 6, tarea 6.1
-- Los pagos son inmutables [D-007]: no se editan ni borran; una corrección es un
-- movimiento compensatorio. El saldo de una reserva = total - suma de pagos.

create table public.payments (
  id           uuid primary key default gen_random_uuid(),
  hotel_id     uuid not null,
  booking_id   uuid not null,
  amount_cents integer not null check (amount_cents > 0),
  currency     char(3) not null default 'ARS',
  method       text not null check (method in ('cash', 'debit', 'credit', 'transfer', 'qr', 'other')),
  type         text not null check (type in ('deposit', 'partial', 'full')),
  note         text,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  constraint payments_booking_belongs_hotel
    foreign key (booking_id, hotel_id) references public.bookings (id, hotel_id)
);

comment on table public.payments is
  'Cobros de una reserva. Inmutables: no se editan ni borran.';

create index payments_booking_idx on public.payments (booking_id);
create index payments_hotel_idx on public.payments (hotel_id, created_at desc);

alter table public.payments enable row level security;

-- Solo lectura + alta. Sin UPDATE ni DELETE (inmutables).
revoke all on public.payments from anon;
revoke all on public.payments from authenticated;
grant select, insert on public.payments to authenticated;

create policy payments_select on public.payments
  for select to authenticated
  using (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'payments', 'view'));

create policy payments_insert on public.payments
  for insert to authenticated
  with check (public.is_hotel_member(hotel_id) and public.has_permission(hotel_id, 'payments', 'create'));

-- Inmutabilidad: ni el propietario de la tabla puede editar ni borrar.
create or replace function public.block_payment_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Los pagos son inmutables: no se permite %', tg_op
    using errcode = 'restrict_violation';
end;
$$;

create trigger payments_no_update
  before update on public.payments
  for each row execute function public.block_payment_mutation();

create trigger payments_no_delete
  before delete on public.payments
  for each row execute function public.block_payment_mutation();

-- Saldo de una reserva (total - pagos).
create or replace function public.booking_balance(p_booking_id uuid)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(b.total_cents, 0) - coalesce((
    select sum(p.amount_cents) from public.payments p where p.booking_id = b.id
  ), 0)
  from public.bookings b where b.id = p_booking_id;
$$;

revoke all on function public.booking_balance(uuid) from public;
grant execute on function public.booking_balance(uuid) to authenticated;
