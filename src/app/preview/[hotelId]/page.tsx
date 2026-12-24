import type { Metadata } from "next";

import { requirePermission } from "@/lib/auth/session";
import { SITE_FONT_VARIABLES } from "@/lib/site-font-google";
import { getWebsiteDraft } from "@/lib/website";

import { PreviewClient } from "./preview-client";


export const metadata: Metadata = {
  title: "Vista previa del sitio",
  robots: { index: false, follow: false },
};

export default async function WebsitePreviewPage({
  params,
}: {
  params: Promise<{ hotelId: string }>;
}) {
  const { hotelId } = await params;
  const hotel = await requirePermission(hotelId, "website", "edit");
  const draft = await getWebsiteDraft(hotelId);

  return (
    <div className={SITE_FONT_VARIABLES}>
      <PreviewClient
        hotelId={hotelId}
        hotelName={hotel.hotelName}
        hotelSlug={hotel.hotelSlug}
        initialContent={draft}
        editorHref={`/dashboard/${hotelId}/website`}
      />
    </div>
  );
}
