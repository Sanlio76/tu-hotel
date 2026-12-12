-- 0094 · Guardas service_role vía JWT (patrón 0056): vía PostgREST
-- session_user es siempre 'authenticator'; el rol efectivo viaja en el claim
-- `role` del JWT. Aplica a los secretos del punto, la confirmación QR del POS
-- y la confirmación de pagos de Agenda (0083 tenía el mismo problema latente).

create or replace function public.pos_payment_account_secrets(p_point_id uuid)
returns table (access_token text, webhook_secret text, sandbox boolean, enabled boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row record;
  v_jwt_role text;
begin
  begin
    v_jwt_role := (current_setting('request.jwt.claims', true)::jsonb) ->> 'role';
  exception when others then
    v_jwt_role := null;
  end;

  if coalesce(v_jwt_role, '') <> 'service_role'
     and session_user::text not in ('postgres', 'supabase_admin') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_row from public.pos_payment_accounts where point_id = p_point_id;
  if v_row is null then
    return;
  end if;

  return query select
    coalesce(
      (select decrypted_secret from vault.decrypted_secrets where id = v_row.access_token_secret_id),
      nullif(v_row.access_token, '')
    ),
    coalesce(
      (select decrypted_secret from vault.decrypted_secrets where id = v_row.webhook_secret_secret_id),
      v_row.webhook_secret
    ),
    v_row.sandbox,
    v_row.enabled;
end;
$$;

create or replace function public.confirm_pos_qr_payment(
  p_sale_id      uuid,
  p_payment_id   text,
  p_amount_cents integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sale record;
  v_jwt_role text;
begin
  begin
    v_jwt_role := (current_setting('request.jwt.claims', true)::jsonb) ->> 'role';
  exception when others then
    v_jwt_role := null;
  end;

  if coalesce(v_jwt_role, '') <> 'service_role'
     and session_user::text not in ('postgres', 'supabase_admin') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_sale from public.pos_sales where id = p_sale_id for update;
  if v_sale.id is null then
    raise exception 'Venta no encontrada' using errcode = 'no_data_found';
  end if;

  if v_sale.status = 'paid' then
    return;
  end if;
  if v_sale.status <> 'pending_payment' then
    raise exception 'La venta no está pendiente de pago QR' using errcode = 'check_violation';
  end if;
  if p_amount_cents is distinct from v_sale.total_cents then
    raise exception 'El monto pagado no coincide con la venta' using errcode = 'check_violation';
  end if;

  update public.pos_sales
  set status = 'paid', mp_payment_id = p_payment_id
  where id = p_sale_id;

  perform public.log_audit(
    v_sale.hotel_id, 'pay_qr', 'pos_sale', p_sale_id::text,
    jsonb_build_object(
      'number', v_sale.number, 'total_cents', v_sale.total_cents,
      'mp_payment_id', p_payment_id, 'point_id', v_sale.point_id
    )
  );
end;
$$;

create or replace function public.confirm_agenda_payment(
  p_order_id      uuid,
  p_payment_id    text,
  p_amount_cents  int
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order record;
  v_event record;
  v_jwt_role text;
begin
  begin
    v_jwt_role := (current_setting('request.jwt.claims', true)::jsonb) ->> 'role';
  exception when others then
    v_jwt_role := null;
  end;

  if coalesce(v_jwt_role, '') <> 'service_role'
     and session_user::text not in ('postgres', 'supabase_admin') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_order from public.agenda_orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Orden no encontrada' using errcode = 'no_data_found';
  end if;

  if v_order.status = 'paid' then
    return;
  end if;
  if v_order.status <> 'pending' then
    raise exception 'La orden no está pendiente' using errcode = 'check_violation';
  end if;

  if p_amount_cents is distinct from v_order.amount_cents then
    raise exception 'El monto pagado no coincide con la orden' using errcode = 'check_violation';
  end if;

  select * into v_event from public.agenda_events where id = v_order.event_id for update;

  update public.agenda_orders
  set status = 'paid', mp_payment_id = p_payment_id, paid_at = now()
  where id = p_order_id;

  if v_order.kind = 'publication' then
    update public.agenda_events
    set status = 'published',
        published_at = coalesce(published_at, now()),
        rejection_reason = null
    where id = v_order.event_id and status = 'approved_unpaid';
  else
    insert into public.agenda_featured (event_id, from_date, to_date)
    values (v_order.event_id, v_order.featured_from, v_order.featured_to)
    on conflict do nothing;
  end if;

  perform public.log_audit(
    null, 'pay', 'agenda_order', p_order_id::text,
    jsonb_build_object(
      'event_id', v_order.event_id, 'kind', v_order.kind,
      'amount_cents', p_amount_cents, 'mp_payment_id', p_payment_id
    )
  );
end;
$$;
