import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { requirePermission } from "@/lib/auth/session";
import { getGuestPortalEditorData } from "@/lib/guest-portal-editor-data";
import { can } from "@/lib/permissions";
import { PORTAL_TEMPLATES } from "@/lib/portal-templates";
import { createClient } from "@/lib/supabase/server";

import { GuestPortalEditor } from "../settings/guest-portal-editor";

/**
 * Módulo propio del Portal del huésped «Mi estadía» (ítem 15 de la etapa de
 * pruebas): el editor por bloques fuera de Configuración, con la misma
 * pantalla y los mismos datos que tenía en Ajustes → Check-in y portal.
 */
export default async function PortalModulePage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { hotelId } = await params;
  const { ok, error } = await searchParams;
  const hotel = await requirePermission(hotelId, "settings", "view");
  const canManage = can(hotel.permissions, "settings", "manage");

  const supabase = await createClient();
  const data = await getGuestPortalEditorData(supabase, hotelId);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Portal del huésped"
        description="El diseño de «Mi estadía»: ordená y ocultá los bloques, agregá los tuyos y mirá el resultado en la vista previa. El código de cargo (PIN) no se oculta ni se borra, y nunca lo ven las personas acompañantes."
      />
      {ok && <Alert tone="ok">{ok}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      <GuestPortalEditor
        hotelId={hotelId}
        canManage={canManage}
        initialLayout={data.layout}
        templates={PORTAL_TEMPLATES}
        hotelName={data.hotelName}
        bookingCode={data.bookingCode}
        guestUrl={data.guestUrl}
        previewCtx={data.previewCtx}
      />
    </div>
  );
}
