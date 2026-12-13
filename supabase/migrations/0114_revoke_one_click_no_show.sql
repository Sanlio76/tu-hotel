-- E.126 (D-196): retira el no-show de un clic.
-- Desde la versión publicada del paso 8, el panel usa mark_no_show_with_reason
-- (con motivo). La función vieja queda en la base, sin permiso de ejecución para
-- nadie del panel ni del sitio, para poder volver atrás sin recrearla.
revoke all on function public.mark_no_show(uuid) from public, anon, authenticated;
