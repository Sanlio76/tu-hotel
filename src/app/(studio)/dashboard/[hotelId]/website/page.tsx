import { requirePermission } from "@/lib/auth/session";
import { aiAssistantMode, aiAssistantReady } from "@/lib/env";
import { SITE_FONT_VARIABLES } from "@/lib/site-font-google";
import { createClient } from "@/lib/supabase/server";
import { getWebsiteDraft, getWebsitePublished, type WebsiteContent } from "@/lib/website";
import { websiteContentSchema } from "@/lib/website-schema";

import { WebsiteEditor } from "./editor";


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
    <div className={`${SITE_FONT_VARIABLES} h-full`}>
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
      />
    </div>
  );
}
