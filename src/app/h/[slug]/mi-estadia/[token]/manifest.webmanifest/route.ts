import { createAnonClient } from "@/lib/supabase/anon";

/**
 * Manifiesto instalable acotado a esta estadía: al instalar desde el enlace
 * de WhatsApp/QR, el acceso abre directamente este portal (no el panel).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string; token: string }> },
) {
  const { slug, token } = await params;
  const startUrl = `/h/${slug}/mi-estadia/${token}`;

  let hotelName: string | null = null;
  try {
    const supabase = createAnonClient();
    const { data } = await supabase.rpc("guest_portal_info", { p_token: token });
    const info = data as { hotel?: { name?: string } } | null;
    hotelName = info?.hotel?.name ?? null;
  } catch {
    hotelName = null;
  }

  return new Response(
    JSON.stringify({
      id: startUrl,
      name: hotelName ? `Mi Estadía · ${hotelName}` : "Mi Estadía",
      short_name: "Mi Estadía",
      description: "Tu estadía: código de cargo, consumos y saldo.",
      start_url: startUrl,
      scope: startUrl,
      display: "standalone",
      background_color: "#f6f3ec",
      theme_color: "#134e48",
      icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    }),
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
