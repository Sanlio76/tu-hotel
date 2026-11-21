import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { getWebsiteDraft } from "@/lib/website";

import { WebsiteEditor } from "./editor";

export const instant = false;

export default async function WebsitePage({
  params,
}: {
  params: Promise<{ hotelId: string }>;
}) {
  const { hotelId } = await params;
  const hotel = await requirePermission(hotelId, "website", "edit");
  const draft = await getWebsiteDraft(hotelId);

  return (
    <div className="space-y-6">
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
          Editá el contenido y mirá la vista previa en vivo. Guardá el borrador
          y luego publicalo.
        </p>
      </header>

      <WebsiteEditor
        hotelId={hotelId}
        hotelName={hotel.hotelName}
        initialDraft={draft}
      />
    </div>
  );
}
