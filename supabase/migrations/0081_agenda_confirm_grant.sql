-- 0081 · Paquete 13 (Parte D): concede EXECUTE de confirm_agenda_payment a
-- authenticated (la función 0080 re-verifica adentro: solo service_role o
-- admin global confirman). Necesario en bases donde 0080 ya se aplicó solo
-- con service_role.

grant execute on function public.confirm_agenda_payment(uuid, text, int) to authenticated;
