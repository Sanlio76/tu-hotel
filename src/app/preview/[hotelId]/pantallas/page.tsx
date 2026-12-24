import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { SITE_FONT_VARIABLES } from "@/lib/site-font-google";
import { createClient } from "@/lib/supabase/server";

import { GuestScreenFrame } from "./frame-client";

export const metadata: Metadata = {
  title: "Vista previa de pantallas del huésped",
  robots: { index: false, follow: false },
};

/**
 * Ruta interna de vista previa de las pantallas del huésped (Etapa 2): mismo
 * permiso de edición que la vista previa del sitio (`website.edit`). El
 * editor manda el borrador vivo por postMessage (origen validado en el
 * cliente del marco); acá solo se resuelve el hotel y si tiene habitaciones
 * publicadas (para el aviso de ejemplos).
 */
export default async function GuestScreensPreviewPage({
  params,
}: {
  params: Promise<{ hotelId: string }>;
}) {
  const { hotelId } = await params;
  let hotel: Awaited<ReturnType<typeof requirePermission>>;
  try {
    hotel = await requirePermission(hotelId, "website", "edit");
  } catch (error) {
    // Sin sesión: al login (esta ruta solo se usa adentro del editor). Con
    // sesión pero sin permiso, el error sigue como en la vista previa del sitio.
    if (error instanceof AppError && error.code === "UNAUTHENTICATED") {
      redirect("/login");
    }
    throw error;
  }

  const supabase = await createClient();
  const [{ data: hotelRow }, { count: roomsCount }] = await Promise.all([
    supabase
      .from("hotels")
      .select("name, slug, contact, settings")
      .eq("id", hotelId)
      .maybeSingle(),
    supabase
      .from("room_categories")
      .select("id", { count: "exact", head: true })
      .eq("hotel_id", hotelId)
      .eq("status", "active"),
  ]);

  const row = (hotelRow ?? {}) as {
    name?: string;
    slug?: string;
    contact?: { email?: string | null; phone?: string | null; whatsapp?: string | null } | null;
    settings?: Record<string, unknown>;
  };

  return (
    <div className={SITE_FONT_VARIABLES}>
      <GuestScreenFrame
        hotelName={row.name ?? hotel.hotelName}
        slug={row.slug ?? hotel.hotelSlug}
        contact={row.contact ?? null}
        settings={row.settings ?? {}}
        hasRooms={roomsCount === null ? null : roomsCount > 0}
      />
    </div>
  );
}
