import type { SupabaseClient } from "@supabase/supabase-js";

import { fetchCityAgenda, type AgendaEventPublic } from "@/lib/agenda/public";
import { resolveGuestPortalLayout, type GuestPortalLayout } from "@/lib/guest-portal-layout";
import { parseGuestRulesPdf } from "@/lib/guest-rules-pdf";
import { isModuleEnabled } from "@/lib/hotel-modules";
import type { PortalBlockContext } from "@/components/guest-portal/portal-block-view";

type PortalSettings = {
  guest_info_es?: string | null;
  guest_info_en?: string | null;
  guest_rules_es?: string | null;
  guest_rules_en?: string | null;
  guest_checkin_time?: string | null;
  guest_checkout_time?: string | null;
  guest_rules_pdf_es?: unknown;
  guest_portal_layout?: unknown;
  modules_configured?: boolean | null;
};

export type GuestPortalEditorData = {
  layout: GuestPortalLayout;
  previewCtx: PortalBlockContext;
  guestUrl: string | null;
  bookingCode: string | null;
  hotelName: string;
};

/**
 * Datos del editor por bloques del portal (compartidos por la página del
 * módulo en /portal): layout guardado o por defecto, la reserva visible más
 * reciente para «Ver como huésped» y el contexto de vista previa con el
 * contenido actual del hotel. Mismos datos y mismos componentes que el
 * portal real.
 */
export async function getGuestPortalEditorData(
  supabase: SupabaseClient,
  hotelId: string,
): Promise<GuestPortalEditorData> {
  const { data: hotelRow } = await supabase
    .from("hotels")
    .select("name, slug, timezone, city, enabled_modules, settings")
    .eq("id", hotelId)
    .single();

  const settings = (hotelRow?.settings ?? {}) as PortalSettings;
  const slug = hotelRow?.slug ?? "";
  const timezone = hotelRow?.timezone ?? "America/Argentina/Buenos_Aires";
  const layout = resolveGuestPortalLayout(settings.guest_portal_layout ?? null);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: timezone });
  const plusDays = (days: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };

  const { data: demoBooking } = await supabase
    .from("bookings")
    .select("code, check_in, check_out, checkin_token")
    .eq("hotel_id", hotelId)
    .gte("check_out", plusDays(-7))
    .order("check_out", { ascending: false })
    .limit(1)
    .maybeSingle();

  const agendaCity = hotelRow?.city ?? null;
  const agendaEnabled =
    !!agendaCity &&
    isModuleEnabled(
      {
        enabledModules: (hotelRow?.enabled_modules ?? []) as string[],
        modulesConfigured: settings.modules_configured === true,
      },
      "agenda",
    );
  const agendaEvents: AgendaEventPublic[] =
    agendaEnabled && agendaCity
      ? await fetchCityAgenda(supabase, { city: agendaCity, hotelId, timezone })
      : [];

  const pickGuest = (es?: string | null, en?: string | null) =>
    es?.trim() ? es : en?.trim() ? en : null;
  const checkIn = demoBooking?.check_in ?? today;
  const checkOut = demoBooking?.check_out ?? plusDays(2);

  return {
    layout,
    bookingCode: demoBooking?.code ?? null,
    hotelName: hotelRow?.name ?? "",
    guestUrl:
      slug && demoBooking?.checkin_token
        ? `/h/${slug}/mi-estadia/${demoBooking.checkin_token}`
        : null,
    previewCtx: {
      lang: "es",
      slug,
      timezone,
      checkIn,
      checkOut,
      checkinTime: settings.guest_checkin_time ?? null,
      checkoutTime: settings.guest_checkout_time ?? null,
      guestInfo: pickGuest(settings.guest_info_es, settings.guest_info_en),
      guestRules: pickGuest(settings.guest_rules_es, settings.guest_rules_en),
      rulesPdf: parseGuestRulesPdf(settings.guest_rules_pdf_es),
      inStay: today >= checkIn && today <= checkOut,
      agendaEvents,
    },
  };
}
