import type { WebsiteContent } from "@/lib/website";

/** Ventana para agrupar cambios seguidos (arrastres, tipeo) en un solo paso de deshacer. */
export const COALESCE_MS = 400;

/** Máximo de pasos guardados en el historial del editor. */
export const HISTORY_LIMIT = 60;

/** Campos que se consideran "continuos" (se pueden agrupar mientras se arrastra o se tipea). */
const CONTINUOUS_FIELDS = new Set(["x", "y", "w", "h", "text", "pts", "d", "fontSize", "rotation"]);

/**
 * Clave que identifica un cambio continuo (mover, redimensionar, tipear, ajustar
 * un color del tema). Devuelve null si el cambio no es continuo: crear, borrar,
 * reordenar o tocar una propiedad puntual. Así dos acciones distintas —por
 * ejemplo alinear y después borrar— nunca se agrupan en un mismo paso.
 */
export function continuousKey(a: WebsiteContent, b: WebsiteContent): string | null {
  const parts: string[] = [];
  const themeKeys = new Set([...Object.keys(a.theme), ...Object.keys(b.theme)]);
  for (const k of themeKeys) {
    const av = (a.theme as Record<string, unknown>)[k];
    const bv = (b.theme as Record<string, unknown>)[k];
    if (JSON.stringify(av) !== JSON.stringify(bv)) parts.push(`theme.${k}`);
  }
  if (a.canvas.width !== b.canvas.width || a.canvas.height !== b.canvas.height) return null;
  if (a.canvas.background !== b.canvas.background) parts.push("canvas.background");
  if (a.canvas.objects.length !== b.canvas.objects.length) return null;

  const changed: string[] = [];
  const fields = new Set<string>();
  for (let i = 0; i < a.canvas.objects.length; i++) {
    const oa = a.canvas.objects[i];
    const ob = b.canvas.objects[i];
    if (oa === ob) continue;
    if (oa.id !== ob.id) return null;
    const objectFields: string[] = [];
    const pa = oa as unknown as Record<string, unknown>;
    const pb = ob as unknown as Record<string, unknown>;
    for (const k of new Set([...Object.keys(pa), ...Object.keys(pb)])) {
      if (JSON.stringify(pa[k]) !== JSON.stringify(pb[k])) {
        if (!CONTINUOUS_FIELDS.has(k)) return null;
        objectFields.push(k);
      }
    }
    // Copias estructuralmente iguales no cuentan como cambio.
    if (objectFields.length === 0) continue;
    changed.push(oa.id);
    for (const k of objectFields) fields.add(k);
  }
  if (changed.length > 0) {
    parts.push(`objs:${changed.sort().join(",")}:${[...fields].sort().join(",")}`);
  }
  return parts.length > 0 ? parts.join("|") : null;
}
