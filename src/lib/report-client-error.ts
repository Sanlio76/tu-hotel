/**
 * Reporta un error de cliente al servidor para capturarlo en Sentry.
 * Nunca muestra el detalle técnico al usuario.
 */
export function reportClientError(error: Error) {
  console.error(error);
  try {
    void fetch("/api/client-error", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: error.message, stack: error.stack }),
    }).catch(() => undefined);
  } catch {
    // El reporte nunca debe romper la pantalla de error.
  }
}
