import type { Metadata } from "next";

import { requirePermission } from "@/lib/auth/session";
import { getWebsiteDraft } from "@/lib/website";

import { PreviewClient } from "./preview-client";

export const instant = false;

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
    <PreviewClient
      hotelId={hotelId}
      hotelName={hotel.hotelName}
      initialContent={draft}
      editorHref={`/dashboard/${hotelId}/website`}
    />
  );
}
