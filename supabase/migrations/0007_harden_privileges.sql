-- 0007 · Endurecimiento de privilegios
-- Supabase otorga permisos por defecto a `anon` en el schema public. Las
-- políticas RLS ya lo bloquean, pero se revoca explícitamente como segunda
-- barrera: un usuario sin sesión no debe tener ningún privilegio de tabla.

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;

-- `authenticated` mantiene los permisos concedidos en 0003.
