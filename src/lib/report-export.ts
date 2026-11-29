/** Nombre seguro para las exportaciones de reportes (los parámetros vienen de la URL). */

const DATE_PARAM = /^\d{4}-\d{2}-\d{2}$/;

export function isValidReportDate(value: string): boolean {
  if (!DATE_PARAM.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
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
