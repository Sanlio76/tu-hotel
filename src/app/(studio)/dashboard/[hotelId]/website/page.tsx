import { requirePermission } from "@/lib/auth/session";
import { aiAssistantMode, aiAssistantReady } from "@/lib/env";
import { SITE_FONT_VARIABLES } from "@/lib/site-font-google";
import { createClient } from "@/lib/supabase/server";
import { getWebsiteDraft, getWebsitePublished } from "@/lib/website";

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
      />
    </div>
  );
}
