-- 0047 · Cuenta de cobro por hotel (Mercado Pago)
-- Cada hotel conecta SU cuenta de Mercado Pago (D-100): la plata va directo al
-- hotel, la plataforma no toca el dinero. El token solo lo leen el admin global,
-- el administrador del hotel y el servidor (nunca anon ni el navegador).

create table public.hotel_payment_accounts (
  hotel_id     uuid primary key references public.hotels(id) on delete cascade,
  provider     text not null default 'mercadopago' check (provider = 'mercadopago'),
  access_token text not null,
  sandbox      boolean not null default true,
  enabled      boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on table public.hotel_payment_accounts is
  'Cuenta de Mercado Pago de cada hotel (token de acceso). Nunca expuesta a anon.';

alter table public.hotel_payment_accounts enable row level security;

create policy payment_accounts_select on public.hotel_payment_accounts
  for select to authenticated
  using (public.is_platform_admin() or public.has_permission(hotel_id, 'settings', 'manage'));

create policy payment_accounts_write on public.hotel_payment_accounts
  for all to authenticated
  using (public.is_platform_admin() or public.has_permission(hotel_id, 'settings', 'manage'))
  with check (public.is_platform_admin() or public.has_permission(hotel_id, 'settings', 'manage'));
