-- 0076 · Los permisos por columna de bookings (0072) no alcanzan columnas
-- nuevas: dar SELECT a authenticated solo de las columnas de la 0075
-- necesarias en el panel (deposit_cents no va en pantallas; sí va
-- review_requested_at para el botón «Pedir reseña»).

grant select (review_requested_at, review_email_sent_at, deposit_cents)
  on public.bookings to authenticated;
