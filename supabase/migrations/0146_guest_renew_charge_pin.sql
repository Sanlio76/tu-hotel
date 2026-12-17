-- 0146 · Renovación del PIN de cargo por el propio huésped desde «Mi estadía».
--
-- Hoy el PIN inicial se ve una sola vez en el portal (0131) y, si el huésped
-- no lo anotó, solo recepción puede reemitirlo (0111, con motivo; el PIN no
-- vuelve al empleado). De noche eso genera fricción para ambos lados.
--
-- Esta función permite al titular (poseedor del token de Mi estadía) generar
-- un código nuevo: rota el hash (el anterior deja de funcionar), resetea
-- intentos/bloqueo, audita delivery='guest_renewal' y devuelve el PIN para
-- mostrarlo una sola vez en esa misma pantalla (no queda pendiente de ver:
-- charge_pin_pending se limpia, igual que al revelarlo).
--
-- Anti-spam: cooldown de 60 s entre renovaciones del huésped (auditoría).
-- Solo con estadía en curso (checked_in) y hotel activo; el token es la
-- credencial, como en reveal_stay_pin (0131).

create or replace function public.guest_renew_charge_pin(p_token uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_pin     text;
begin
  select b.id, b.hotel_id, b.code, b.status, b.charge_pin_hash
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.checkin_token = p_token
    and b.status = 'checked_in'
    and h.status = 'active'
  for update of b;
  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;
  if v_booking.charge_pin_hash is null then
    raise exception 'La estadía todavía no tiene código de cargo' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.audit_log
    where hotel_id = v_booking.hotel_id
      and action = 'guest_renew_charge_pin'
      and entity_id = v_booking.id::text
      and created_at > now() - interval '60 seconds'
  ) then
    raise exception 'Esperá un minuto para renovar de nuevo' using errcode = 'check_violation';
  end if;

  v_pin := public._new_charge_pin();
  update public.bookings
     set charge_pin_hash = encode(sha256(convert_to(v_booking.id::text || ':' || v_pin, 'UTF8')), 'hex'),
         charge_pin_failed_attempts = 0,
         charge_pin_locked_at = null,
         charge_pin_pending = null,
         charge_pin_pending_at = null
   where id = v_booking.id;

  perform public.log_audit(v_booking.hotel_id, 'guest_renew_charge_pin', 'booking', v_booking.id::text,
    jsonb_build_object('code', v_booking.code, 'delivery', 'guest_renewal'));

  return v_pin;
end;
$$;

comment on function public.guest_renew_charge_pin(uuid) is
  'Renovación del PIN de cargo por el huésped (token de Mi estadía): rota el código y lo devuelve para mostrarlo una sola vez. Cooldown 60s.';

revoke all on function public.guest_renew_charge_pin(uuid) from public, anon;
grant execute on function public.guest_renew_charge_pin(uuid) to anon, authenticated;
