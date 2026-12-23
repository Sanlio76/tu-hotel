import { getSession, requirePermission } from "@/lib/auth/session";
import { aiAssistantMode, aiAssistantReady } from "@/lib/env";
import { SITE_FONT_VARIABLES } from "@/lib/site-font-google";
import { createClient } from "@/lib/supabase/server";
import { getWebsiteDraft, getWebsitePublished, type WebsiteContent } from "@/lib/website";
import { websiteContentSchema } from "@/lib/website-schema";

import { WebsiteEditor } from "./editor";
import "./sitio-tokens.css";


export default async function WebsitePage({
  params,
}: {
  params: Promise<{ hotelId: string }>;
}) {
  const { hotelId } = await params;
  const hotel = await requirePermission(hotelId, "website", "edit");

  const draft = await getWebsiteDraft(hotelId);
  const published = await getWebsitePublished(hotelId);

  const supabase = await createClient();
  const { data: hotelRow } = await supabase
    .from("hotels")
    .select("published, slug, contact, settings")
    .eq("id", hotelId)
    .single();

  // Plantillas propias del hotel (M10): si la tabla aún no existe en este
  // entorno, la lista queda vacía (la migración 0139 las crea).
  const { data: savedRows } = await supabase
    .from("website_saved_templates")
    .select("id, name, content, created_at")
    .eq("hotel_id", hotelId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(3);
  // Se valida cada contenido al leer (defensa en profundidad: una fila con
  // contenido malformado no llega al editor y no puede romper la pantalla).
  const savedTemplates = ((savedRows ?? []) as Array<{ id: string; name: string; content: unknown; created_at: string }>).flatMap(
    (r) => {
      const parsed = websiteContentSchema.safeParse(r.content);
      return parsed.success
        ? [{ id: r.id, name: r.name, content: parsed.data as WebsiteContent, created_at: r.created_at }]
        : [];
    },
  );

  // Propuesta de publicación pendiente (M14): sin la migración 0145 las
  // columnas no existen y pendingInfo queda null (publicación directa).
  const { data: pendingRowRaw } = await supabase
    .from("website_content")
    .select("pending, pending_by, pending_at")
    .eq("hotel_id", hotelId)
    .maybeSingle();
  const pendingRow = pendingRowRaw as {
    pending: unknown;
    pending_by: string | null;
    pending_at: string | null;
  } | null;
  const session = await getSession();
  let pendingByName: string | null = null;
  if (pendingRow?.pending_by) {
    const { data: prof } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", pendingRow.pending_by)
      .maybeSingle();
    pendingByName = (prof as { full_name?: string | null } | null)?.full_name ?? null;
  }
  const pendingInfo = pendingRow?.pending_at
    ? {
        at: pendingRow.pending_at,
        byName: pendingByName,
        isMine: pendingRow.pending_by === session?.user.id,
      }
    : null;
  const isHotelAdmin = hotel.roles.some((r) => r.code === "hotel_admin");
  const canDirectPublish = isHotelAdmin || session?.user.isPlatformAdmin === true;
  const canApprove =
    session?.user.isPlatformAdmin === true ||
    (isHotelAdmin && pendingRow?.pending_by !== session?.user.id);

  const sitePublished = hotelRow?.published ?? false;
  const siteSlug = hotelRow?.slug ?? "";
  const hasChanges = JSON.stringify(draft) !== JSON.stringify(published);
  // Datos de Ajustes para el primer arranque y las secciones listas (solo lectura).
  const contact = (hotelRow?.contact ?? {}) as { email?: string | null; whatsapp?: string | null };
  const settings = (hotelRow?.settings ?? {}) as { legal_address?: string | null };
  const hotelData = {
    name: hotel.hotelName,
    whatsapp: contact.whatsapp ?? "",
    address: settings.legal_address ?? "",
    email: contact.email ?? "",
  };

  return (
    <div className={`${SITE_FONT_VARIABLES} sitio-scope h-full`}>
      <WebsiteEditor
        hotelId={hotelId}
        hotelName={hotel.hotelName}
        hotelData={hotelData}
        siteSlug={siteSlug}
        initialDraft={draft}
        sitePublished={sitePublished}
        hasChanges={hasChanges}
        aiEnabled={aiAssistantReady()}
        aiMode={aiAssistantMode()}
        savedTemplates={savedTemplates}
        canDirectPublish={canDirectPublish}
        canApprove={canApprove}
        pendingInfo={pendingInfo}
      />
    </div>
  );
}
