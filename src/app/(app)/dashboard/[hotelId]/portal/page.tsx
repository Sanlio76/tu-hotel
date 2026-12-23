import { Alert } from "@/components/ui/alert";
import { requirePermission } from "@/lib/auth/session";
import { getGuestPortalEditorData } from "@/lib/guest-portal-editor-data";
import { can } from "@/lib/permissions";
import { PORTAL_TEMPLATES } from "@/lib/portal-templates";
import { createClient } from "@/lib/supabase/server";

import { bricolage, inter } from "../reception/fonts";
import { GuestPortalEditor } from "../settings/guest-portal-editor";
import "./portal-tokens.css";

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
  const firstPageName = data.layout.pages[0]?.name_es?.trim() || "Mi estadía";

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} portal-scope -mx-4 -mt-8 space-y-4 px-4 pt-3 pb-10 sm:-mx-6 sm:px-6`}
    >
      <header>
        <h1 className="por-display text-[26px] leading-none font-extrabold text-[var(--por-ink,#1C2624)] sm:text-3xl">
          Portal del huésped
        </h1>
        <p className="mt-1.5 text-[13px] text-[var(--por-muted,#5C6663)]">
          <span className="sm:hidden">Diseño de «{firstPageName}».</span>
          <span className="hidden sm:inline">
            El diseño de «Mi estadía»: ordená y ocultá los bloques, agregá los tuyos y mirá el resultado en la vista
            previa. El código de cargo (PIN) no se oculta ni se borra, y nunca lo ven las personas acompañantes.
          </span>
        </p>
      </header>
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
