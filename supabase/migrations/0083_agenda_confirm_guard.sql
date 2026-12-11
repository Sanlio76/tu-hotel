-- 0083 · Paquete 13 (Parte D): la guarda de confirm_agenda_payment usa
-- session_user (mismo patrón que payment_account_secrets en 0055): en
-- SECURITY DEFINER, current_user es el dueño de la función. EXECUTE solo a
-- service_role (el webhook); authenticated queda revocado (lo dio 0081).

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
begin
  if session_user::text not in ('service_role', 'postgres', 'supabase_admin') then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  select * into v_order from public.agenda_orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Orden no encontrada' using errcode = 'no_data_found';
  end if;

  if v_order.status = 'paid' then
    return; -- idempotente: doble notificación, un solo efecto.
  end if;
  if v_order.status <> 'pending' then
    raise exception 'La orden no está pendiente' using errcode = 'check_violation';
  end if;

  if p_amount_cents is distinct from v_order.amount_cents then
    raise exception 'El monto pagado no coincide con la orden' using errcode = 'check_violation';
  end if;

  select * into v_order from public.agenda_orders where id = p_order_id for update;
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

revoke all on function public.confirm_agenda_payment(uuid, text, int) from public, anon, authenticated;
grant execute on function public.confirm_agenda_payment(uuid, text, int) to service_role;
