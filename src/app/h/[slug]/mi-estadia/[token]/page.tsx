import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";

import { fetchCityAgenda } from "@/lib/agenda/public";
import { parseGuestRulesPdf } from "@/lib/guest-rules-pdf";
import {
  PortalBlockView,
  type PortalBlockContext,
} from "@/components/guest-portal/portal-block-view";
import {
  pickLocalized,
  resolveGuestPortalLayout,
  visibleBlocks,
} from "@/lib/guest-portal-layout";
import {
  GUEST_WHATSAPP_GREEN,
  guestScreensOf,
  resolveGuestParts,
  stripInvalidGuestScreens,
  type GuestScreens,
} from "@/lib/guest-screens";
import { isModuleEnabled } from "@/lib/hotel-modules";
import { homeCoverPhoto } from "@/lib/website";
import { websiteContentSchema } from "@/lib/website-schema";
import { parseLang, T } from "@/lib/translations";
import { titleCaseName } from "@/lib/format";
import {
  GUEST_PIN_RENEWAL_LIMIT,
  GUEST_PIN_RENEWAL_LIMIT_TEXT,
  formatGuestPinLastRenewal,
} from "@/lib/guest-pin-renewal";
import { createAnonClient } from "@/lib/supabase/anon";

import { LanguageSwitcher } from "../../language-switcher";
import "../../guest-galeria.css";

import type { CompanionItem, OneTimeCodeItem } from "./actions";
import { CheckinAnchorRedirect } from "./checkin-anchor";
import { InstallStayPrompt } from "./install-prompt";
import { CheckinSection } from "./checkin-section";
import { CompanionShare } from "./companions-share";
import { OneTimeCodeShare } from "./one-time-code-share";
import { CopyButton } from "./copy-button";
import { RenewPinButton, StayPin } from "./stay-pin";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PortalInfo = {
  ok: boolean;
  hotel?: {
    id: string;
    name: string;
    slug: string;
    timezone?: string;
    address: string | null;
    whatsapp: string | null;
    email: string | null;
    arrival_instructions: string | null;
    guest_portal_layout?: unknown;
    one_time_charge_codes_enabled?: boolean;
    one_time_charge_code_ttl_minutes?: number;
    one_time_charge_code_max_cents?: number | null;
    guest_pin_renewal_enabled?: boolean | null;
    wifi_ssid: string | null;
    wifi_password: string | null;
  };
  booking?: {
    code: string;
    check_in: string;
    check_out: string;
    adults: number;
    children: number;
    status: string;
    total_cents: number;
    deposit_cents: number | null;
    has_charge_pin?: boolean;
    guest_pin_renewals_count?: number;
    guest_pin_last_renewed_at?: string | null;
    paid_cents: number;
    balance_cents: number;
    room_codes: string[];
  };
  charges?: Array<{
    description: string;
    amount_cents: number;
    source: string;
    created_at: string;
    one_time_code_id?: string | null;
  }>;
};

function pesos(cents: number, lang: string): string {
  return (cents / 100).toLocaleString(lang === "en" ? "en-US" : "es-AR", {
    style: "currency",
    currency: "ARS",
  });
}

/** Rango corto para la franja de bienvenida: «18 al 21 de diciembre». */
function shortStayRange(checkin: string, checkout: string, lang: string): string {
  const start = new Date(`${checkin}T00:00:00Z`);
  const end = new Date(`${checkout}T00:00:00Z`);
  const locale = lang === "en" ? "en-US" : "es-AR";
  const monthLong = (d: Date) =>
    d.toLocaleDateString(locale, { month: "long", timeZone: "UTC" });
  const monthShort = (d: Date) =>
    d.toLocaleDateString(locale, { month: "short", timeZone: "UTC" });
  const sameMonth =
    start.getUTCMonth() === end.getUTCMonth() &&
    start.getUTCFullYear() === end.getUTCFullYear();
  if (checkin === checkout) {
    return lang === "en"
      ? `${monthShort(start)} ${start.getUTCDate()}`
      : `${start.getUTCDate()} de ${monthLong(start)}`;
  }
  if (lang === "en") {
    return sameMonth
      ? `${monthShort(start)} ${start.getUTCDate()} to ${end.getUTCDate()}`
      : `${monthShort(start)} ${start.getUTCDate()} to ${monthShort(end)} ${end.getUTCDate()}`;
  }
  return sameMonth
    ? `${start.getUTCDate()} al ${end.getUTCDate()} de ${monthLong(start)}`
    : `${start.getUTCDate()} de ${monthLong(start)} al ${end.getUTCDate()} de ${monthLong(end)}`;
}

/** Manifiesto acotado a esta estadía + modo app en iOS (instalación desde el enlace). */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; token: string }>;
}): Promise<Metadata> {
  const { slug, token } = await params;
  return {
    manifest: `/h/${slug}/mi-estadia/${token}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: "Mi Estadía", statusBarStyle: "default" },
  };
}

/** Portal del huésped: misma ruta con token que el check-in web, bilingüe. */
export default async function GuestPortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; token: string }>;
  searchParams: Promise<{ ok?: string; error?: string; pago?: string; p?: string }>;
}) {
  const { slug, token } = await params;
  const { ok, error, pago, p: pageParam } = await searchParams;
  // Titular = UUID; acompañante = token hex de 64 (la validación real va en las RPC).
  if (!UUID_RE.test(token) && !/^[0-9a-f]{64}$/i.test(token)) notFound();

  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get("lang")?.value);
  const t = T[lang];

  const supabase = createAnonClient();

  // Rol en el servidor (Paquete 26, M6): token UUID = titular; token de
  // acompañante (hex) = `guest_portal_info_companion`, sin PIN ni cuenta.
  // Jamás se decide por el cliente: lo que no valida la función, no se renderiza.
  let role: "titular" | "companion" = "titular";
  let companionLabel: string | null = null;
  let companionPass: {
    hotelId: string;
    code: string;
    completed: boolean;
    pass: { ready: boolean; reason: string | null };
  } | null = null;
  let info: PortalInfo;
  let pinPending: boolean | null = null;

  if (UUID_RE.test(token)) {
    const { data } = await supabase.rpc("guest_portal_info", { p_token: token });
    info = (data ?? { ok: false }) as PortalInfo;
    // Código de cargo pendiente de ver (0111 + 0131): se revela con un botón, no al abrir.
    const { data: pp } = await supabase.rpc("stay_pin_pending", { p_token: token });
    pinPending = pp === true;
    if (!info.ok || !info.hotel || !info.booking || info.hotel.slug !== slug) {
      notFound();
    }
  } else {
    const { data } = await supabase.rpc("guest_portal_info_companion", { p_token: token });
    const cinfo = (data ?? { ok: false }) as {
      ok: boolean;
      companion?: { label: string | null };
      hotel?: PortalInfo["hotel"];
      booking?: PortalInfo["booking"];
      pass?: { ready: boolean; reason: string | null; completed: boolean };
    };
    if (!cinfo.ok || !cinfo.hotel || !cinfo.booking || cinfo.hotel.slug !== slug) {
      notFound();
    }
    role = "companion";
    companionLabel = cinfo.companion?.label ?? null;
    companionPass = {
      hotelId: cinfo.hotel.id,
      code: cinfo.booking.code,
      completed: cinfo.pass?.completed ?? false,
      pass: {
        ready: cinfo.pass?.ready ?? false,
        reason: cinfo.pass?.reason ?? null,
      },
    };
    info = cinfo as unknown as PortalInfo;
  }

  if (!info.ok || !info.hotel || !info.booking || info.hotel.slug !== slug) {
    notFound();
  }

  // Enlaces de acompañante ya creados (solo titular): para compartir de nuevo.
  let initialCompanions: CompanionItem[] = [];
  if (role === "titular") {
    const { data: list } = await supabase.rpc("list_portal_companions", {
      p_titular_token: token,
    });
    initialCompanions = Array.isArray(list) ? (list as CompanionItem[]) : [];
  }

  // Códigos de un solo uso activos (M7): solo titular y solo si el hotel los
  // tiene encendidos. El acompañante nunca ve esta sección.
  const oneTimeEnabled =
    role === "titular" && info.hotel.one_time_charge_codes_enabled === true;
  let initialOneTimeCodes: OneTimeCodeItem[] = [];
  if (oneTimeEnabled) {
    const { data: list } = await supabase.rpc("list_one_time_charge_codes", {
      p_titular_token: token,
    });
    initialOneTimeCodes = Array.isArray(list) ? (list as OneTimeCodeItem[]) : [];
  }

  // Contenido del hotel para el portal (Paquete 24, Paso 1): información para
  // huéspedes, reglas cortas y horarios, guardados en hotels.settings. Es
  // información del hotel (sin datos personales): se lee tras validar el token.
  // El inglés es opcional: si falta en el idioma del huésped, se muestra el otro.
  const { data: hotelSettingsRow } = await supabase
    .from("hotels")
    .select("settings, city, enabled_modules")
    .eq("slug", slug)
    .maybeSingle();
  const guestSettings = (hotelSettingsRow?.settings ?? {}) as Record<string, unknown>;

  // Plantillas del huésped (Etapa 1): el estilo Galería es solo piel; los
  // bloques, el orden y las páginas configurados por el hotel no cambian.
  // Sin estilo elegido (o contenido inválido), todo se ve como hoy.
  const { data: contentRow } = await supabase
    .from("website_content")
    .select("published")
    .eq("hotel_id", info.hotel.id)
    .maybeSingle();
  const publishedParsed = websiteContentSchema.safeParse(
    stripInvalidGuestScreens(contentRow?.published ?? null),
  );
  const siteContent = publishedParsed.success ? publishedParsed.data : null;
  const guestScreens: GuestScreens | undefined = siteContent
    ? guestScreensOf(siteContent)
    : undefined;
  const galeria = guestScreens?.style === "galeria";
  const miEstadiaParts = resolveGuestParts("mi-estadia", guestScreens?.screens?.["mi-estadia"]);
  const partVisible = (id: string) => miEstadiaParts.find((p) => p.id === id)?.visible ?? true;
  const cover = galeria && siteContent ? homeCoverPhoto(siteContent) : null;

  // Agenda de actividades (Paquete 24, Paso 3): mismos datos y mismo criterio
  // que la agenda pública del hotel. Sin módulo Agenda activo (o sin ciudad,
  // o sin próximos eventos) la sección no se muestra.
  const agendaCity = hotelSettingsRow?.city ?? null;
  const agendaEnabled =
    !!agendaCity &&
    isModuleEnabled(
      {
        enabledModules: (hotelSettingsRow?.enabled_modules ?? []) as string[],
        modulesConfigured: guestSettings.modules_configured === true,
      },
      "agenda",
    );
  const agendaEvents = agendaEnabled
    ? await fetchCityAgenda(supabase, {
        city: agendaCity,
        hotelId: info.hotel.id,
        timezone: info.hotel.timezone ?? "America/Argentina/Buenos_Aires",
      })
    : [];
  const guestText = (keyEs: string, keyEn: string): string | null => {
    const es =
      typeof guestSettings[keyEs] === "string" && guestSettings[keyEs].trim()
        ? (guestSettings[keyEs] as string)
        : null;
    const en =
      typeof guestSettings[keyEn] === "string" && guestSettings[keyEn].trim()
        ? (guestSettings[keyEn] as string)
        : null;
    return lang === "en" ? en ?? es : es ?? en;
  };
  const guestInfo = guestText("guest_info_es", "guest_info_en");
  const guestRules = guestText("guest_rules_es", "guest_rules_en");
  // PDF de reglas (Paso 1b): el del idioma del huésped o, si falta, el otro.
  const pdfEs = parseGuestRulesPdf(guestSettings.guest_rules_pdf_es);
  const pdfEn = parseGuestRulesPdf(guestSettings.guest_rules_pdf_en);
  const rulesPdf = lang === "en" ? pdfEn ?? pdfEs : pdfEs ?? pdfEn;
  const checkinTime =
    typeof guestSettings.guest_checkin_time === "string" && guestSettings.guest_checkin_time
      ? guestSettings.guest_checkin_time
      : null;
  const checkoutTime =
    typeof guestSettings.guest_checkout_time === "string" && guestSettings.guest_checkout_time
      ? guestSettings.guest_checkout_time
      : null;

  // Layout por bloques (Paquete 26, M1): lo guardado por el hotel o, si no
  // hay, uno equivalente a la pantalla actual. El PIN nunca se oculta.
  const portalLayout = resolveGuestPortalLayout(
    info.hotel.guest_portal_layout ?? guestSettings.guest_portal_layout ?? null,
  );
  const homePage = portalLayout.pages[0];
  // Páginas múltiples (M4): la activa va en ?p=id (compartible); si el id no
  // existe se muestra la primera. Con una sola página no hay menú.
  const activePage =
    portalLayout.pages.find((page) => page.id === pageParam) ?? homePage;
  const pageVisibleForRole = (page: (typeof portalLayout.pages)[number]) =>
    visibleBlocks(page).filter(
      (b) => role === "titular" || (b.for_companions && b.type !== "pin"),
    );
  // El acompañante solo ve bloques for_companions (y nunca el PIN, aunque el layout lo fuerce visible).
  const visible = pageVisibleForRole(activePage);
  const checkinPageId =
    portalLayout.pages.find((page) =>
      pageVisibleForRole(page).some((b) => b.type === "checkin"),
    )?.id ?? null;

  const { hotel, booking } = info;
  // Primer nombre del titular para la bienvenida, solo si sus datos de
  // check-in ya están cargados (sin migración: reutiliza `web_checkin_info`,
  // la misma lectura del pase QR). El acompañante nunca pide este dato.
  let firstName: string | null = null;
  if (role === "titular") {
    const { data: checkinData } = await supabase.rpc("web_checkin_info", {
      p_token: token,
    });
    const checkinGuests =
      ((checkinData ?? {}) as {
        guests?: Array<{ position: number; full_name: string }>;
      }).guests ?? [];
    const titularGuest =
      checkinGuests.find((g) => g.position === 1) ?? checkinGuests[0];
    firstName =
      titleCaseName(titularGuest?.full_name?.trim().split(/\s+/)[0]) || null;
  }
  const charges = role === "titular" ? (info.charges ?? []) : [];
  const mapQuery = encodeURIComponent(hotel.address ?? hotel.name);
  const whatsappDigits = hotel.whatsapp?.replace(/\D/g, "") ?? "";
  const whatsappText = encodeURIComponent(
    lang === "en"
      ? `Hello, I have a question about my booking ${booking.code}.`
      : `Hola, tengo una consulta sobre mi reserva ${booking.code}.`,
  );
  const todayStr = new Date().toLocaleDateString("en-CA", {
    timeZone: hotel.timezone ?? "America/Argentina/Buenos_Aires",
  });
  const inStay = todayStr >= booking.check_in && todayStr <= booking.check_out;
  const hasPin = booking.has_charge_pin ?? booking.status === "checked_in";
  const cardClass = galeria
    ? "guest-card rounded border border-transparent bg-white p-5 shadow-none"
    : "rounded-2xl border border-stone-200 bg-white p-5 shadow-sm";
  const headingClass = galeria
    ? "text-lg font-extrabold text-[var(--site-primary)]"
    : "text-lg font-semibold text-[var(--site-primary)]";

  // Vista por bloques compartida con la vista previa de Configuración
  // (Paquete 26, M2): mismo componente; PIN y check-in entran por slot con
  // la decisión ya tomada acá (pendiente de ver / ya mostrado / sin PIN).
  const blockCtx: PortalBlockContext = {
    lang,
    slug,
    timezone: hotel.timezone ?? "America/Argentina/Buenos_Aires",
    checkIn: booking.check_in,
    checkOut: booking.check_out,
    checkinTime,
    checkoutTime,
    guestInfo,
    guestRules,
    rulesPdf,
    inStay,
    agendaEvents,
  };
  const renewalCount = booking.guest_pin_renewals_count ?? 0;
  const renewalEnabled = info.hotel.guest_pin_renewal_enabled ?? true;
  const renewalLimitReached = renewalCount >= GUEST_PIN_RENEWAL_LIMIT;
  const hotelTz = hotel.timezone ?? "America/Argentina/Buenos_Aires";
  const lastRenewalLabel = formatGuestPinLastRenewal(
    booking.guest_pin_last_renewed_at,
    hotelTz,
    lang === "en" ? "en" : "es",
  );
  const pinSlot =
    role === "companion" ? null : pinPending === true ? (
      <StayPin token={token} lang={lang === "en" ? "en" : "es"} />
    ) : !hasPin ? null : (
      <section
        data-testid="stay-pin-gone"
        className={`${galeria ? "guest-dark " : ""}${cardClass}`}
      >
        <h2 className={headingClass}>
          {lang === "en" ? "Your room charge PIN" : "Tu PIN de consumos"}
        </h2>
        <p className="mt-2 text-sm text-stone-700">
          {!renewalEnabled
            ? lang === "en"
              ? "Your code was already shown once. If you lost it, ask reception for a new one."
              : "Tu código ya se mostró una vez. Si lo perdiste, pedí uno nuevo en recepción."
            : renewalLimitReached
              ? GUEST_PIN_RENEWAL_LIMIT_TEXT[lang === "en" ? "en" : "es"]
              : lang === "en"
                ? "Your code was already shown once. If you lost it, ask reception for a new one: they will reissue it and you will see it here once again, or generate a new one here (the previous one stops working):"
                : "Tu código ya se mostró una vez. Si lo perdiste, pedí uno nuevo en recepción o genera uno nuevo acá (el anterior deja de funcionar):"}
        </p>
        {renewalEnabled && !renewalLimitReached && (
          <RenewPinButton
            token={token}
            lang={lang === "en" ? "en" : "es"}
            lastRenewedAt={booking.guest_pin_last_renewed_at ?? null}
            timezone={hotelTz}
          />
        )}
        {(!renewalEnabled || renewalLimitReached) && lastRenewalLabel && (
          <p className="mt-2 text-xs text-stone-500" data-testid="guest-pin-last-renewal">
            {lastRenewalLabel}
          </p>
        )}
      </section>
    );
  const checkinSlot = (
    <CheckinSection
      slug={slug}
      token={token}
      lang={lang}
      ok={ok}
      error={error}
      pago={pago}
      companionPass={companionPass}
    />
  );

  // Partes de Mi estadía (Etapa 1): el orden y las páginas de los bloques
  // configurados no cambian; solo se visten cuando el estilo está elegido.
  const bloquesPart = (
    <div className="space-y-4">
      {role === "companion" && (
        <p
          data-testid="companion-banner"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          {lang === "en"
            ? `You are viewing this portal as a companion${companionLabel ? ` of ${companionLabel}` : ""}.`
            : `Estás viendo el portal como acompañante${companionLabel ? ` de ${companionLabel}` : ""}.`}
        </p>
      )}

      {portalLayout.pages.length > 1 && (
        <>
          <CheckinAnchorRedirect
            activePageId={activePage.id}
            checkinPageId={checkinPageId}
          />
          <nav
            data-testid="portal-page-tabs"
            aria-label={lang === "en" ? "Stay pages" : "Páginas de la estadía"}
            className="flex gap-6 overflow-x-auto border-b border-stone-300/80 px-1"
          >
            {portalLayout.pages.map((page) => {
              const isActive = page.id === activePage.id;
              return (
                <Link
                  key={page.id}
                  href={`?p=${encodeURIComponent(page.id)}`}
                  data-testid="portal-page-tab"
                  data-page-id={page.id}
                  aria-current={isActive ? "page" : undefined}
                  style={
                    isActive
                      ? { boxShadow: "inset 0 -3px 0 0 var(--site-accent)" }
                      : undefined
                  }
                  className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-1 text-sm transition-colors ${
                    isActive
                      ? "font-semibold text-[var(--site-primary)]"
                      : "text-stone-600 hover:text-stone-900"
                  }`}
                >
                  {pickLocalized(page.name_es, page.name_en, lang) ??
                    (lang === "en" ? "Page" : "Página")}
                </Link>
              );
            })}
          </nav>
        </>
      )}

      <InstallStayPrompt lang={lang === "en" ? "en" : "es"} />

      {visible.map((block) => (
        <PortalBlockView
          key={block.id}
          block={block}
          ctx={blockCtx}
          pinSlot={pinSlot}
          checkinSlot={checkinSlot}
          galeria={galeria}
        />
      ))}

    </div>
  );

  const wifiPart = (
      <section className={cardClass}>
        <h2 className={headingClass}>{t.wifi}</h2>
        {hotel.wifi_ssid ? (
          <div className="mt-3 flex items-start justify-between gap-3 text-sm">
            <div className="min-w-0 space-y-3">
              <p>
                <span className="block text-xs text-stone-500">{t.redWifi}</span>
                <span className="font-semibold text-stone-900">{hotel.wifi_ssid}</span>
              </p>
              {hotel.wifi_password && (
                <p>
                  <span className="block text-xs text-stone-500">{t.claveWifi}</span>
                  <span className="font-semibold break-all text-stone-900">
                    {hotel.wifi_password}
                  </span>
                </p>
              )}
            </div>
            {hotel.wifi_password && (
              <CopyButton
                text={hotel.wifi_password}
                label={lang === "en" ? "Copy password" : "Copiar clave"}
                copiedLabel={lang === "en" ? "Copied!" : "¡Copiada!"}
              />
            )}
          </div>
        ) : (
          <p className="mt-2 text-sm text-stone-500">{t.wifiSoloEstadia}</p>
        )}
      </section>
  );

  const compartirPart = (
    <div className="space-y-4">
      {role === "titular" && (
        <CompanionShare token={token} slug={slug} lang={lang} initial={initialCompanions} />
      )}
      {oneTimeEnabled && (
        <OneTimeCodeShare
          token={token}
          lang={lang}
          ttlMinutes={info.hotel.one_time_charge_code_ttl_minutes ?? 120}
          maxCents={info.hotel.one_time_charge_code_max_cents ?? null}
          currency="ARS"
          companions={initialCompanions}
          initial={initialOneTimeCodes}
        />
      )}
    </div>
  );

  const llegadaPart = (hotel.address || hotel.arrival_instructions) && (
    <section className={cardClass}>
      <h2 className={headingClass}>{t.comoLlegar}</h2>
      {hotel.address && <p className="mt-2 text-sm text-stone-700">{hotel.address}</p>}
      {hotel.arrival_instructions && (
        <p className="mt-2 whitespace-pre-wrap text-sm text-stone-700">
          {hotel.arrival_instructions}
        </p>
      )}
      <a
        href={`https://www.google.com/maps/search/?api=1&query=${mapQuery}`}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 inline-block rounded-lg bg-[var(--site-primary)] px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
      >
        {t.verMapa}
      </a>
    </section>
  );

  const cuentaPart = role === "titular" && (
    <section className={`${galeria ? "guest-dark " : ""}${cardClass}`}>
      <h2 className={headingClass}>{t.consumos}</h2>
      {charges.length === 0 ? (
        <p className="mt-2 text-sm text-stone-500">{t.sinConsumos}</p>
      ) : (
        <ul className="mt-3 divide-y divide-stone-100 text-sm">
          {charges.map((c, i) => (
            <li key={i} className="flex items-center justify-between gap-3 py-2">
              <span>
                {c.description}
                {c.one_time_code_id && (
                  <span className="block text-xs text-stone-500">
                    {lang === "en" ? "Authorized by you · one-time code" : "Autorizado por vos · código de un solo uso"}
                  </span>
                )}
              </span>
              <span className="font-medium">{pesos(c.amount_cents, lang)}</span>
            </li>
          ))}
        </ul>
      )}
      <dl className="mt-4 space-y-1 border-t border-stone-200 pt-3 text-sm">
        <p className="flex justify-between">
          <span className="text-stone-500">{t.total}</span>
          <span>{pesos(booking.total_cents, lang)}</span>
        </p>
        <p className="flex justify-between">
          <span className="text-stone-500">{t.pagado}</span>
          <span>{pesos(booking.paid_cents, lang)}</span>
        </p>
        <p className="flex justify-between text-base font-semibold">
          <span>{t.saldo}</span>
          <span className={galeria ? "guest-accent-text" : undefined}>
            {pesos(booking.balance_cents, lang)}
          </span>
        </p>
        {booking.deposit_cents != null && booking.deposit_cents < booking.total_cents && (
          <p className="text-xs text-stone-500">
            {t.pagasAhora}: {pesos(booking.deposit_cents, lang)} · {t.restoEnHotel}:{" "}
            {pesos(booking.total_cents - booking.deposit_cents, lang)}
          </p>
        )}
      </dl>
    </section>
  );

  const whatsappPart = whatsappDigits && (
    <a
      href={`https://wa.me/${whatsappDigits}?text=${whatsappText}`}
      target="_blank"
      rel="noopener noreferrer"
      style={galeria ? { backgroundColor: GUEST_WHATSAPP_GREEN } : undefined}
      className={
        galeria
          ? "block rounded px-4 py-3 text-center text-sm font-semibold uppercase tracking-wide text-white transition-transform hover:-translate-y-0.5"
          : "block rounded-xl bg-[var(--site-accent)] px-4 py-3 text-center text-sm font-semibold text-[var(--site-text)] transition-transform hover:-translate-y-0.5"
      }
    >
      {t.escribirHotel}
    </a>
  );

  const miEstadiaBlocks: Record<string, ReactNode> = {
    bloques: bloquesPart,
    compartir: compartirPart,
    llegada: llegadaPart,
    wifi: wifiPart,
    cuenta: cuentaPart,
    whatsapp: whatsappPart,
  };

  const heroTitle = firstName
    ? lang === "en"
      ? `Hello, ${firstName}`
      : `Hola, ${firstName}`
    : t.miEstadia;
  const heroSub = [
    (booking.room_codes ?? []).length
      ? `${lang === "en" ? "Room" : "Habitación"} ${(booking.room_codes ?? []).join(", ")}`
      : null,
    shortStayRange(booking.check_in, booking.check_out, lang),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={galeria ? "guest-galeria" : undefined}>
      {galeria && partVisible("hero") && (
        <section
          data-guest-part="hero"
          data-guest-screen="mi-estadia"
          style={
            cover
              ? {
                  backgroundImage: `linear-gradient(to top, rgba(0,0,0,.55), rgba(0,0,0,.12)), url(${JSON.stringify(cover)})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }
              : undefined
          }
          className="w-full bg-[var(--site-primary)] pt-6 pb-6 text-white"
        >
          <div className="mx-auto w-full max-w-2xl px-4 sm:px-6">
            <h1 className="text-3xl font-bold tracking-tight">{heroTitle}</h1>
            <p className="mt-1 text-sm text-white/85">{heroSub}</p>
          </div>
        </section>
      )}
      <div
        className={
          galeria
            ? "mx-auto w-full max-w-2xl space-y-4 px-4 pb-6"
            : "mx-auto w-full max-w-2xl space-y-4 px-4 pb-6 sm:px-6 sm:py-10"
        }
      >
        {!galeria && (
          <section className="-mx-4 rounded-b-3xl bg-[var(--site-primary)] px-5 pt-6 pb-6 text-white shadow-sm sm:mx-0 sm:rounded-3xl sm:px-6 sm:py-6">
            <div className="flex items-start justify-between gap-3">
              <p className="pt-3 text-sm text-white/80">{hotel.name}</p>
              <LanguageSwitcher lang={lang} tone="light" />
            </div>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">{heroTitle}</h1>
            <p className="mt-1 text-sm text-white/85">{heroSub}</p>
          </section>
        )}

        {miEstadiaParts
          .filter((part) => part.visible)
          .map((part) => (
            <div key={part.id} data-guest-part={part.id} data-guest-screen="mi-estadia">
              {miEstadiaBlocks[part.id]}
            </div>
          ))}
      </div>
    </div>
  );
}
