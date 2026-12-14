-- 0128 · Los permisos por columna de bookings (0072) no alcanzan columnas
-- nuevas: la 0127 agregó children_ages y priced_by_guests sin darlas a
-- authenticated, y el panel las lee (cuenta de la reserva y calendario).
-- Sin este permiso esas lecturas fallan: la cuenta da «no encontrada» y el
-- calendario no muestra reservas. Mismo criterio que la 0076.

grant select (children_ages, priced_by_guests)
  on public.bookings to authenticated;
