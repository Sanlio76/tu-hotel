import { NIGHT_LABELS } from "@/lib/stay-price";

/**
 * URLs de «Alojamiento y tarifas» (Paquete 20): la pestaña, el panel abierto
 * (`edit` = id, `nuevo` = alta) y los filtros viven en la URL, así sobreviven a
 * recargar y se pueden compartir.
 */

export type LodgingTab = "habitaciones" | "tipos" | "tarifas" | "promos";

export const LODGING_TABS: LodgingTab[] = ["habitaciones", "tipos", "tarifas", "promos"];

export type LodgingParams = {
  tab?: string;
  edit?: string;
  /** Extra en edición dentro del panel de su tarifa (M6). */
  extra?: string;
  nuevo?: string;
  /** Panel «Cargar varias a la vez» (E.137). */
  varias?: string;
  q?: string;
  tipo?: string;
  page?: string;
  ok?: string;
  error?: string;
  cambiar?: string;
};

/** Enlace a la pantalla con los parámetros dados (los vacíos no se escriben). */
export function lodgingHref(
  hotelId: string,
  params: Partial<Record<keyof LodgingParams, string | undefined>>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  const qs = search.toString();
  return `/dashboard/${hotelId}/rooms${qs ? `?${qs}` : ""}`;
}

/**
 * Destino de las rutas viejas (/rates, /rates/promos): la pestaña que
 * corresponde, conservando el aviso de la acción (ok / error).
 */
export function legacyLodgingHref(
  hotelId: string,
  tab: LodgingTab,
  params: { ok?: string | string[]; error?: string | string[] },
): string {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return lodgingHref(hotelId, { tab, ok: first(params.ok), error: first(params.error) });
}

/**
 * Noches en texto corto, a partir de días ISO 1–7: «vie y sáb», «lun a jue»
 * (tres o más seguidas, también de domingo a jueves, se resumen como rango).
 */
export function nightsText(nights: readonly number[]): string {
  const sorted = [...new Set(nights)].sort((a, b) => a - b);
  const short = (n: number) => NIGHT_LABELS[n]?.slice(0, 3).toLowerCase() ?? String(n);
  if (sorted.length === 0) return "ninguna";
  // La semana es circular: domingo a jueves también es un rango.
  if (sorted.length >= 3 && sorted.length < 7) {
    for (let start = 0; start < sorted.length; start++) {
      const run = [...sorted.slice(start), ...sorted.slice(0, start)];
      if (run.every((n, i) => i === 0 || n === (run[i - 1] % 7) + 1)) {
        return `${short(run[0])} a ${short(run[run.length - 1])}`;
      }
    }
  }
  const names = sorted.map(short);
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

/** «tarifa Mostrador», sin repetir la palabra si el nombre ya la trae («Tarifa Habitación Doble»). */
export function rateLabel(name: string | null | undefined): string {
  const text = name ?? "";
  return /^tarifa\b/i.test(text) ? text : `tarifa ${text}`;
}
