import { notFound, redirect } from "next/navigation";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Ruta vieja del check-in (Paquete 24, Paso 4): los enlaces y QR ya enviados
 * siguen sirviendo, pero llevan directo a la sección «Check-in» de
 * «Mi estadía» (mismo token), conservando los avisos de pago/guardado.
 */
export default async function LegacyCheckinPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; token: string }>;
  searchParams: Promise<{ ok?: string; error?: string; pago?: string }>;
}) {
  const { slug, token } = await params;
  if (!UUID_RE.test(token)) notFound();

  const { ok, error, pago } = await searchParams;
  const query = new URLSearchParams();
  if (ok) query.set("ok", ok);
  if (error) query.set("error", error);
  if (pago) query.set("pago", pago);
  const qs = query.toString();

  redirect(`/h/${slug}/mi-estadia/${token}${qs ? `?${qs}` : ""}#checkin`);
}
