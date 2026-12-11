/** Nombre seguro para las exportaciones de reportes (los parámetros vienen de la URL). */

const DATE_PARAM = /^\d{4}-\d{2}-\d{2}$/;

export function isValidReportDate(value: string): boolean {
  if (!DATE_PARAM.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

/**
 * Devuelve `reporte-YYYY-MM-DD-YYYY-MM-DD.ext`, o `null` si alguna fecha no es válida.
 * Al validar el formato antes de concatenar, el nombre no puede contener
 * separadores, comillas, cabeceras ni caracteres de control.
 */
export function safeReportFilename(
  from: string,
  to: string,
  extension: "csv" | "pdf",
): string | null {
  if (!isValidReportDate(from) || !isValidReportDate(to)) return null;
  return `reporte-${from}-${to}.${extension}`;
}
