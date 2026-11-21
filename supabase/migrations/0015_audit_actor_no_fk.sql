-- 0015 · Auditoría: actor_user_id sin FK (corrección)
-- El diseño original definía `actor_user_id ... on delete set null`. Borrar un
-- usuario dispara entonces un UPDATE sobre audit_log (para anular el actor) que
-- choca con el trigger de inmutabilidad, y la auditoría no puede modificarse.
-- Para una auditoría inmutable, el actor se guarda como uuid histórico sin FK:
-- borrar un usuario no debe modificar ni bloquear el registro de auditoría.

alter table public.audit_log drop constraint if exists audit_log_actor_user_id_fkey;

comment on column public.audit_log.actor_user_id is
  'UUID histórico del actor. Sin FK: borrar un usuario no modifica ni bloquea la auditoría.';
