import Link from "next/link";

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
    .select("published, slug")
    .eq("id", hotelId)
    .single();

  const sitePublished = hotelRow?.published ?? false;
  const siteSlug = hotelRow?.slug ?? "";
  const hasChanges = JSON.stringify(draft) !== JSON.stringify(published);

  return (
    <div className={`${SITE_FONT_VARIABLES} space-y-6`}>
      <header className="space-y-1">
        <p className="text-sm text-stone-500">
          <Link href="/dashboard" className="hover:text-stone-900">
            Panel
          </Link>
          {" · "}
          <span className="text-stone-700">{hotel.hotelName}</span>
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Sitio web</h1>
        <p className="text-sm text-stone-600">
          Diseñá tu sitio en un lienzo libre: agregá textos, imágenes y el widget
          de reserva, y movelos donde quieras. Guardá el borrador y publicalo.
        </p>
      </header>

      <WebsiteEditor
        hotelId={hotelId}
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
