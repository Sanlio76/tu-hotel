/**
 * Formatos de presentación compartidos.
 * - Dinero: sin decimales cuando el monto es entero (`,00` se omite) y el
 *   cero nunca lleva signo (`$ 0`, jamás `−$ 0,00`).
 * - Nombres: Capitalización de Título solo al mostrar (el dato guardado no cambia).
 */

/** Montos en centavos → "$ 10.000" | "$ 1.234,50" | "$ 0". */
export function formatMoney(cents: number, lang: "es" | "en" = "es"): string {
  if (cents === 0) return "$ 0";
  const locale = lang === "en" ? "en-US" : "es-AR";
  const whole = cents % 100 === 0;
  return (cents / 100)
    .toLocaleString(locale, {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    })
    .replace(/[  ]/g, " ");
}

/** "MARÍA GÓMEZ" / "maría gomez" → "María Gómez" (solo presentación). */
export function titleCaseName(name: string | null | undefined): string {
  if (!name) return "";
  return name
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((word) =>
      word
        .split("-")
        .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : part))
        .join("-"),
    )
    .join(" ");
}
