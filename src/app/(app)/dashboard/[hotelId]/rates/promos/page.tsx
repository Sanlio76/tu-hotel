import { redirect } from "next/navigation";

import { legacyLodgingHref } from "../../rooms/lodging-url";

/**
 * Ruta vieja de Promos (Paquete 20): ahora es la pestaña Promos de
 * «Alojamiento y tarifas». Conserva el aviso de las acciones (ok / error).
 */
export default async function PromosRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ ok?: string | string[]; error?: string | string[] }>;
}) {
  const { hotelId } = await params;
  redirect(legacyLodgingHref(hotelId, "promos", await searchParams));
}
