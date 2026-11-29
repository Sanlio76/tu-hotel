/** CSS px por centímetro (96 px = 1 pulgada). */
export const PX_PER_CM = 96 / 2.54;

/** Valor legible en centímetros, con un decimal. */
export function formatCm(px: number): string {
  return `${(px / PX_PER_CM).toFixed(1)} cm`;
}
