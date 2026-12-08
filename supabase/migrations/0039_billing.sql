-- 0039 · Configuración de facturación — Etapa 8 (cierre local)
-- Tarifa mensual fija por hotel (D-069/D-071): el monto lo define cada hotel y se
-- guarda en centavos dentro de `hotels.settings.monthly_fee_cents`. La moneda es
-- ARS (A-02). No habilita cobros: es solo la configuración del monto.

create or replace function public.set_hotel_billing(
  p_hotel_id          uuid,
  p_monthly_fee_cents bigint
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_hotel_member(p_hotel_id) then
    raise exception 'No tenés acceso a este hotel' using errcode = 'insufficient_privilege';
  end if;
  if not public.has_permission(p_hotel_id, 'settings', 'manage') then
    raise exception 'Permiso insuficiente para administrar la facturación'
      using errcode = 'insufficient_privilege';
  end if;

  if p_monthly_fee_cents is not null and p_monthly_fee_cents < 0 then
    raise exception 'La tarifa mensual no puede ser negativa' using errcode = 'check_violation';
  end if;

  update public.hotels
  set settings = settings || jsonb_build_object(
    'monthly_fee_cents', to_jsonb(p_monthly_fee_cents)
  )
  where id = p_hotel_id;

  perform public.log_audit(
    p_hotel_id, 'update', 'billing', p_hotel_id::text,
    jsonb_build_object('monthly_fee_cents', p_monthly_fee_cents)
  );
end;
$$;

revoke all on function public.set_hotel_billing(uuid, bigint) from public;
grant execute on function public.set_hotel_billing(uuid, bigint) to authenticated;
