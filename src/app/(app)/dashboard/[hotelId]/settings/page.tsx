import Link from "next/link";
import { notFound } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import { maskedMpUser, mpOAuthConfig } from "@/lib/mp-oauth";
import { can } from "@/lib/permissions";
import { siteRootDomain } from "@/lib/site-domain";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { Field, inputClass } from "@/components/ui/field";

import { bricolage, inter } from "../reception/fonts";
import "./configuracion-tokens.css";
import { parseGuestRulesPdf, type GuestRulesPdf } from "@/lib/guest-rules-pdf";
import {
  removeDomain,
  removePaymentAccount,
  requestSubdomain,
  saveCategoryRules,
  saveHotelBilling,
  saveHotelCheckinConfig,
  saveHotelContact,
  saveHotelDepositConfig,
  saveHotelGuestPortalConfig,
  saveGuestCompanionsLimit,
  saveHotelGuestPortalContent,
  saveHotelLegalData,
  saveHotelTermsTexts,
  saveHotelPayAtHotel,
  saveChargeVoidThreshold,
  saveReceptionRules,
  saveHotelPosConfig,
  saveHotelGuestPinRenewalConfig,
  saveOneTimeChargeCodeConfig,
  saveHotelRules,
  savePaymentAccount,
  saveTicketWidth,
  startMpConnect,
} from "./actions";
import { RulesPdfField } from "./rules-pdf-field";


const DAY_NAMES = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];

type HotelSettings = {
  min_stay?: number | null;
  max_stay?: number | null;
  checkin_days?: number[] | null;
  checkout_days?: number[] | null;
  monthly_fee_cents?: number | null;
  checkin_document_required?: boolean | null;
  checkin_document_label?: string | null;
  pos_charge_requires_adult?: boolean | null;
  pos_add_mode?: string | null;
  pos_charge_requires_pin?: boolean | null;
  guest_pin_renewal_enabled?: boolean | null;
  one_time_charge_codes_enabled?: boolean | null;
  one_time_charge_code_ttl_minutes?: number | null;
  one_time_charge_code_max_cents?: number | null;
  wifi_ssid?: string | null;
  wifi_password?: string | null;
  arrival_instructions?: string | null;
  review_url?: string | null;
  guest_info_es?: string | null;
  guest_info_en?: string | null;
  guest_rules_es?: string | null;
  guest_rules_en?: string | null;
  guest_checkin_time?: string | null;
  guest_companions_max?: number | null;
  guest_checkout_time?: string | null;
  guest_rules_pdf_es?: GuestRulesPdf | null;
  guest_rules_pdf_en?: GuestRulesPdf | null;
  deposit_percent?: number | null;
  deposit_min_cents?: number | null;
  pay_at_hotel_allowed?: boolean | null;
  charge_void_authorize_cents?: number | null;
  checkout_marks_dirty?: boolean | null;
  post_checkout_charge_days?: number | null;
  ticket_width_mm?: number | null;
  legal_name?: string | null;
  legal_cuit?: string | null;
  legal_address?: string | null;
  legal_email?: string | null;
  terms_cancellation_es?: string | null;
  terms_cancellation_en?: string | null;
  terms_minors_es?: string | null;
  terms_minors_en?: string | null;
  terms_pets_es?: string | null;
  terms_pets_en?: string | null;
  terms_rules_es?: string | null;
  terms_rules_en?: string | null;
};

type CategoryRules = {
  id: string;
  name: string;
  code: string;
  min_stay: number | null;
  max_stay: number | null;
  checkin_days: number[] | null;
  checkout_days: number[] | null;
};

function DayCheckboxes({
  name,
  selected,
  disabled,
}: {
  name: string;
  selected: number[];
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {DAY_NAMES.map((label, i) => {
        const day = i + 1;
        return (
          <label
            key={day}
            className="flex cursor-pointer items-center gap-1 rounded-lg border border-stone-300 px-2 py-1 text-xs text-stone-700 has-checked:border-brand-800 has-checked:bg-brand-800 has-checked:text-white"
          >
            <input
              type="checkbox"
              name={name}
              value={day}
              defaultChecked={selected.includes(day)}
              disabled={disabled}
              className="accent-stone-900"
            />
            {label}
          </label>
        );
      })}
    </div>
  );
}

function resolveDays(own: number[] | null, inherited: number[] | null): number[] {
  return own ?? inherited ?? [];
}

export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ ok?: string; error?: string; tab?: string }>;
}) {
  const { hotelId } = await params;
  const { ok, error, tab } = await searchParams;

  const SETTINGS_TABS = [
    { id: "general", label: "General" },
    { id: "reservas", label: "Reservas y estadías" },
    { id: "cobros", label: "Cobros" },
    { id: "contacto", label: "Contacto" },
    { id: "web", label: "Web y dominio" },
    { id: "checkin", label: "Check-in y portal" },
  ] as const;
  const activeTab = SETTINGS_TABS.some((t) => t.id === tab) ? (tab as string) : "general";
  const sectionClass = (tabId: string) =>
    activeTab === tabId
      ? "space-y-4 rounded-[var(--cfg-radius-card,18px)] border border-[var(--cfg-line,#E4E4DF)] bg-[var(--cfg-surface,#FFFFFF)] shadow-sm p-5"
      : "hidden";
  // «Opciones avanzadas» (glosario único): lo que casi no se toca va plegado.
  const advancedClass = (tabId: string) =>
    activeTab === tabId
      ? "group rounded-[var(--cfg-radius-card,18px)] border border-[var(--cfg-line,#E4E4DF)] bg-[var(--cfg-surface,#FFFFFF)] shadow-sm p-5"
      : "hidden";
  const hasExplicitTab = SETTINGS_TABS.some((t) => t.id === tab);

  let hotel: Awaited<ReturnType<typeof requirePermission>>;
  try {
    hotel = await requirePermission(hotelId, "settings", "view");
  } catch (error) {
    // Sin permiso para ver Configuración: 404 limpio (como un módulo
    // apagado), no el boundary genérico de error (E6 del informe de uso).
    if (isAppError(error) && error.code === "FORBIDDEN") notFound();
    throw error;
  }
  const canManage = can(hotel.permissions, "settings", "manage");
  const canBackup = can(hotel.permissions, "backup", "download");

  const supabase = await createClient();

  const { data: hotelRow } = await supabase
    .from("hotels")
    .select("settings, contact")
    .eq("id", hotelId)
    .single();

  const contact = (hotelRow?.contact ?? {}) as {
    email?: string | null;
    phone?: string | null;
    whatsapp?: string | null;
  };

  const { data: paymentAccount } = await supabase
    .from("hotel_payment_accounts")
    .select("sandbox, enabled")
    .eq("hotel_id", hotelId)
    .maybeSingle();

  // El token y la clave ya no se leen de la tabla: solo booleanos por RPC.
  const { data: paymentStatusData } = await supabase.rpc(
    "payment_account_status",
    { p_hotel_id: hotelId },
  );
  const paymentStatus = (Array.isArray(paymentStatusData)
    ? paymentStatusData[0]
    : paymentStatusData) as
    | {
        has_webhook_secret?: boolean;
        connection?: string | null;
        mp_user_id?: string | null;
        connected_at?: string | null;
        reconnect_reason?: string | null;
      }
    | undefined;
  const hasWebhookSecret = paymentStatus?.has_webhook_secret === true;
  // «Conectar con Mercado Pago» (E.148): conexión OAuth, en lugar de copiar claves.
  const oauthConnected = paymentStatus?.connection === "oauth";
  const reconnectReason = paymentStatus?.reconnect_reason ?? null;
  const connectAvailable = mpOAuthConfig("https://tuhotel.app") !== null;
  const connectedSince = paymentStatus?.connected_at
    ? new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" }).format(
        new Date(paymentStatus.connected_at),
      )
    : null;

  const settings = (hotelRow?.settings ?? {}) as HotelSettings;
  const hotelMin = settings.min_stay ?? null;
  const hotelMax = settings.max_stay ?? null;
  const hotelCheckin = settings.checkin_days ?? null;
  const hotelCheckout = settings.checkout_days ?? null;
  const monthlyFeeCents = settings.monthly_fee_cents ?? null;
  const monthlyFee =
    monthlyFeeCents === null ? "" : (monthlyFeeCents / 100).toFixed(2);
  const checkinDocRequired = settings.checkin_document_required ?? false;
  const checkinDocLabel = settings.checkin_document_label ?? "DNI";
  const ticketWidthMm = settings.ticket_width_mm === 58 ? 58 : 80;
  const posChargeRequiresAdult = settings.pos_charge_requires_adult ?? false;
  const posChargeRequiresPin = settings.pos_charge_requires_pin ?? false;
  const guestPinRenewalEnabled = settings.guest_pin_renewal_enabled ?? true;
  const oneTimeCodesEnabled = settings.one_time_charge_codes_enabled ?? false;
  const oneTimeCodeTtl = settings.one_time_charge_code_ttl_minutes ?? 120;
  const oneTimeCodeMaxPesos =
    settings.one_time_charge_code_max_cents != null
      ? String(settings.one_time_charge_code_max_cents / 100)
      : "";
  const depositPercent = settings.deposit_percent ?? null;
  const depositMinPesos =
    settings.deposit_min_cents != null
      ? (settings.deposit_min_cents / 100).toFixed(2)
      : "";
  const legalName = settings.legal_name ?? "";
  const legalCuit = settings.legal_cuit ?? "";
  const legalAddress = settings.legal_address ?? "";
  const legalEmail = settings.legal_email ?? "";
  const legalComplete = Boolean(
    legalName.trim() && legalCuit.trim() && legalAddress.trim() && legalEmail.trim(),
  );
  const termsCancellationEs = settings.terms_cancellation_es ?? "";
  const termsCancellationEn = settings.terms_cancellation_en ?? "";
  const termsMinorsEs = settings.terms_minors_es ?? "";
  const termsMinorsEn = settings.terms_minors_en ?? "";
  const termsPetsEs = settings.terms_pets_es ?? "";
  const termsPetsEn = settings.terms_pets_en ?? "";
  const termsRulesEs = settings.terms_rules_es ?? "";
  const termsRulesEn = settings.terms_rules_en ?? "";
  const termsComplete = Boolean(
    legalComplete && (termsCancellationEs.trim() || termsCancellationEn.trim()),
  );

  const { data: categoriesData } = await supabase
    .from("room_categories")
    .select("id, name, code, min_stay, max_stay, checkin_days, checkout_days")
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .order("sort_order");

  const categories = (categoriesData ?? []) as unknown as CategoryRules[];

  const { data: domainsData } = await supabase
    .from("hotel_domains")
    .select("id, domain, kind, verified")
    .eq("hotel_id", hotelId)
    .order("created_at");

  const domains = (domainsData ?? []) as Array<{
    id: string;
    domain: string;
    kind: "subdomain" | "custom";
    verified: boolean;
  }>;

  const indexGroups: Array<{
    title: string;
    items: Array<{ label: string; summary: string; summaryTone?: "danger"; href: string }>;
  }> = [
    {
      title: "General",
      items: [
        {
          label: "Plan del servicio",
          summary: monthlyFee ? `$ ${monthlyFee}` : "Sin definir",
          href: `/dashboard/${hotelId}/settings?tab=general#plan`,
        },
        {
          label: "Respaldo de mis datos",
          summary: "Descargar archivo",
          href: `/dashboard/${hotelId}/settings?tab=general#respaldo`,
        },
      ],
    },
    {
      title: "Reservas y estadías",
      items: [
        {
          label: "Reglas del hotel",
          summary:
            hotelMin != null
              ? `Mínimo ${hotelMin} ${hotelMin === 1 ? "noche" : "noches"} · todos los días`
              : "Sin definir",
          href: `/dashboard/${hotelId}/settings?tab=reservas#reglas`,
        },
        {
          label: "Reglas por tipo de habitación",
          summary: "Opciones avanzadas",
          href: `/dashboard/${hotelId}/settings?tab=reservas#reglas-tipo`,
        },
      ],
    },
    {
      title: "Cobros",
      items: [
        {
          label: "Mercado Pago",
          summary: oauthConnected ? "Conectada" : paymentAccount ? "Clave cargada" : "Sin cuenta conectada",
          summaryTone: !oauthConnected && !paymentAccount ? "danger" : undefined,
          href: `/dashboard/${hotelId}/settings?tab=cobros#mercado-pago`,
        },
        {
          label: "Seña y pago en el hotel",
          summary: depositPercent ? "Se cobra seña" : "Se cobra el total",
          href: `/dashboard/${hotelId}/settings?tab=cobros#sena`,
        },
        {
          label: "Consumos y códigos",
          summary: "Opciones avanzadas",
          href: `/dashboard/${hotelId}/settings?tab=cobros#consumos`,
        },
        {
          label: "Check-out, anulaciones y ticket",
          summary: "Opciones avanzadas",
          href: `/dashboard/${hotelId}/settings?tab=cobros#consumos`,
        },
      ],
    },
    {
      title: "Contacto",
      items: [
        {
          label: "Email, teléfono y WhatsApp",
          summary: contact.email || "Sin email cargado",
          href: `/dashboard/${hotelId}/settings?tab=contacto#contacto`,
        },
      ],
    },
    {
      title: "Web y dominio",
      items: [
        {
          label: "Dominio",
          summary: domains[0]?.domain ?? "Sin dominio",
          href: `/dashboard/${hotelId}/settings?tab=web#dominio`,
        },
        {
          label: "Datos legales",
          summary: legalComplete ? "Datos cargados" : "Faltan datos para la privacidad",
          summaryTone: legalComplete ? undefined : "danger",
          href: `/dashboard/${hotelId}/settings?tab=web#datos-legales`,
        },
        {
          label: "Términos y condiciones",
          summary: termsComplete ? "Datos cargados" : "Falta la cancelación para publicar",
          summaryTone: termsComplete ? undefined : "danger",
          href: `/dashboard/${hotelId}/settings?tab=web#terminos`,
        },
      ],
    },
    {
      title: "Check-in y portal",
      items: [
        {
          label: "Check-in del huésped",
          summary: checkinDocRequired ? "Documento obligatorio" : "Documento opcional",
          href: `/dashboard/${hotelId}/settings?tab=checkin#checkin`,
        },
        {
          label: "Wifi, llegada y reseñas",
          summary: settings.wifi_ssid || "Sin red cargada",
          href: `/dashboard/${hotelId}/settings?tab=checkin#wifi`,
        },
        {
          label: "Información para huéspedes",
          summary: "Horarios, textos y acompañantes",
          href: `/dashboard/${hotelId}/settings?tab=checkin#informacion-huespedes`,
        },
        {
          label: "Reglas en PDF",
          summary: settings.guest_rules_pdf_es ? "Con archivo" : "Sin archivo",
          href: `/dashboard/${hotelId}/settings?tab=checkin#reglas-pdf`,
        },
        {
          label: "Diseño del portal",
          summary: "Abre el módulo Portal del huésped",
          href: `/dashboard/${hotelId}/portal`,
        },
      ],
    },
  ];

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} configuracion-scope -mx-4 -mt-8 space-y-6 px-4 pt-3 pb-10 sm:-mx-6 sm:px-6`}
    >
      <header>
        <h1 className="cfg-display text-[26px] leading-none font-extrabold text-[var(--cfg-ink,#1C2624)] sm:text-3xl">
          Configuración
        </h1>
        <p className="mt-1.5 text-[13px] text-[var(--cfg-muted,#5C6663)]">
          <span className="sm:hidden">Reglas y datos del hotel</span>
          <span className="hidden sm:inline">
            Las reglas y los datos del hotel, ordenados por tema. Lo que casi no se toca está plegado en «Opciones
            avanzadas».
          </span>
        </p>
      </header>

      {ok && <Alert tone="ok">{ok}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}

      {!hasExplicitTab && (
        <nav aria-label="Temas" className="space-y-5 lg:hidden">
          {indexGroups.map((group) => (
            <div key={group.title} className="space-y-2">
              <h2 className="px-1 text-xs font-bold tracking-wider text-[var(--cfg-muted,#5C6663)] uppercase">
                {group.title}
              </h2>
              <ul className="space-y-2">
                {group.items.map((item) => (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      className="flex items-center justify-between gap-3 rounded-[var(--cfg-radius-card,18px)] border border-[var(--cfg-line,#E4E4DF)] bg-[var(--cfg-surface,#FFFFFF)] p-4 shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-bold text-[var(--cfg-ink,#1C2624)]">{item.label}</span>
                        <span
                          className={`block truncate text-[13px] ${
                            item.summaryTone === "danger" ? "font-semibold text-red-700" : "text-[var(--cfg-muted,#5C6663)]"
                          }`}
                        >
                          {item.summary}
                        </span>
                      </span>
                      <span aria-hidden="true" className="shrink-0 text-[var(--cfg-muted,#5C6663)]">
                        ›
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="Configuración" className="hidden space-y-1 lg:block">
          {SETTINGS_TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <Link
                key={t.id}
                href={`/dashboard/${hotelId}/settings?tab=${t.id}`}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[var(--cfg-control-h,44px)] items-center rounded-[var(--cfg-radius-btn,12px)] px-4 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                  active
                    ? "bg-[var(--cfg-accent-soft,#E7EFED)] font-extrabold text-[var(--cfg-accent,#134E48)]"
                    : "font-semibold text-[var(--cfg-ink,#1C2624)] hover:bg-white"
                }`}
              >
                {t.label}
              </Link>
            );
          })}
        </nav>

        <div className={`${hasExplicitTab ? "" : "hidden"} min-w-0 space-y-6 lg:block`}>
          {hasExplicitTab && (
            <Link
              href={`/dashboard/${hotelId}/settings`}
              className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-[var(--cfg-accent,#134E48)] underline-offset-2 hover:underline lg:hidden"
            >
              ‹ Configuración
            </Link>
          )}

      <section id="plan" className={sectionClass("general")}>
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Plan del servicio</h2>
        <p className="mt-1 text-sm text-stone-600">
          Lo que el hotel paga por mes por usar tuhotel, en pesos argentinos. Lo
          define cada hotel; hoy solo se guarda y no se cobra.
        </p>
        <form action={saveHotelBilling} className="mt-4 space-y-4">
          <input type="hidden" name="hotelId" value={hotelId} />
          <label className="block text-sm text-stone-700">
            Precio por mes (ARS)
            <div className="mt-1 flex items-center gap-2">
              <input
                type="number"
                name="monthlyFee"
                min={0}
                step="0.01"
                defaultValue={monthlyFee}
                disabled={!canManage}
                placeholder="Sin definir"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
              />
            </div>
          </label>
          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar plan
            </button>
          )}
        </form>
      </section>
      <section id="respaldo" className={sectionClass("general")}>
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Respaldo de mis datos</h2>
        <p className="mt-1 text-sm text-stone-600">
          Descargás un archivo JSON con la configuración del hotel, tipos y habitaciones,
          tarifas, promos y extras, reservas con sus huéspedes, pagos y cargos,
          mantenimiento, ventas de Comercio, el contenido del sitio y del portal y la
          lista de archivos del hotel. <strong>Contiene datos personales de huéspedes</strong>:
          guardalo en un lugar seguro y no lo compartas. Los tokens, claves y PINs vienen
          redactados.
        </p>
        {canBackup ? (
          <p className="mt-4">
            <a href={`/api/hotels/${hotelId}/backup`} download className={buttonClass("primary", "md")}>
              Descargar respaldo de mis datos
            </a>
          </p>
        ) : (
          <p className="mt-4 text-sm text-stone-600">
            Solo el dueño o un administrador del hotel puede descargar el respaldo.
          </p>
        )}
      </section>
      <section id="reglas" className={sectionClass("reservas")}>
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Reglas generales del hotel</h2>
        <form action={saveHotelRules} className="mt-4 space-y-4">
          <input type="hidden" name="hotelId" value={hotelId} />

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm text-stone-700">
              Estadía mínima (noches)
              <input
                type="number"
                name="minStay"
                min={1}
                defaultValue={hotelMin ?? ""}
                disabled={!canManage}
                placeholder="Sin restricción"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
              />
            </label>
            <label className="text-sm text-stone-700">
              Estadía máxima (noches)
              <input
                type="number"
                name="maxStay"
                min={1}
                defaultValue={hotelMax ?? ""}
                disabled={!canManage}
                placeholder="Sin restricción"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <p className="text-sm text-stone-700">Días de ingreso permitidos</p>
              <DayCheckboxes
                name="checkinDays"
                selected={resolveDays(hotelCheckin, null)}
                disabled={!canManage}
              />
            </div>
            <div className="space-y-1">
              <p className="text-sm text-stone-700">Días de salida permitidos</p>
              <DayCheckboxes
                name="checkoutDays"
                selected={resolveDays(hotelCheckout, null)}
                disabled={!canManage}
              />
            </div>
          </div>

          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar reglas del hotel
            </button>
          )}
        </form>
      </section>
      <details id="reglas-tipo" className={advancedClass("reservas")}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3">
          <span>
            <span className="block text-xs font-semibold uppercase tracking-wide text-stone-500">
              Opciones avanzadas
            </span>
            <span className="block text-base font-semibold text-[#1C2624]">Reglas por tipo de habitación</span>
          </span>
          <span aria-hidden className="text-stone-500 transition-transform group-open:rotate-180">
            ▾
          </span>
        </summary>
        <div className="mt-4 space-y-6">
        <p className="text-sm text-stone-600">
          Para que un tipo de habitación tenga reglas distintas a las del hotel. Los campos vacíos heredan
          la regla general.
        </p>
        {categories.length === 0 ? (
          <p className="text-sm text-stone-500">
            Todavía no hay tipos de habitación activos.
          </p>
        ) : (
          <div className="space-y-4">
            {categories.map((category) => (
              <div
                key={category.id}
                className="rounded-lg border border-stone-200 p-4"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-medium">{category.name}</h3>
                  <span className="font-mono text-xs text-stone-400">
                    {category.code}
                  </span>
                </div>
                <form action={saveCategoryRules} className="mt-3 space-y-4">
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <input type="hidden" name="categoryId" value={category.id} />

                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-sm text-stone-700">
                      Estadía mínima
                      <input
                        type="number"
                        name="minStay"
                        min={1}
                        defaultValue={category.min_stay ?? ""}
                        disabled={!canManage}
                        placeholder={hotelMin ? `${hotelMin} (hotel)` : "Sin restricción"}
                        className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
                      />
                    </label>
                    <label className="text-sm text-stone-700">
                      Estadía máxima
                      <input
                        type="number"
                        name="maxStay"
                        min={1}
                        defaultValue={category.max_stay ?? ""}
                        disabled={!canManage}
                        placeholder={hotelMax ? `${hotelMax} (hotel)` : "Sin restricción"}
                        className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
                      />
                    </label>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1">
                      <p className="text-sm text-stone-700">Días de ingreso</p>
                      <DayCheckboxes
                        name="checkinDays"
                        selected={resolveDays(category.checkin_days, hotelCheckin)}
                        disabled={!canManage}
                      />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm text-stone-700">Días de salida</p>
                      <DayCheckboxes
                        name="checkoutDays"
                        selected={resolveDays(category.checkout_days, hotelCheckout)}
                        disabled={!canManage}
                      />
                    </div>
                  </div>

                  {canManage && (
                    <button
                      type="submit"
                      className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-medium transition-colors hover:bg-stone-100"
                    >
                      Guardar
                    </button>
                  )}
                </form>
              </div>
            ))}
          </div>
        )}
        </div>
      </details>
      <section id="mercado-pago" className={sectionClass("cobros")}>
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Cobros (Mercado Pago)</h2>
        <p className="mt-1 text-sm text-stone-600">
          Conectá la cuenta de Mercado Pago de este hotel para cobrar reservas online. La plata va
          directo a la cuenta del hotel.
        </p>

        {oauthConnected ? (
          <div className="mt-3 space-y-2" data-testid="mp-connection">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={
                  reconnectReason
                    ? "rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800"
                    : "rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800"
                }
              >
                {reconnectReason ? "Hay que reconectar" : "Conectada con Mercado Pago"}
              </span>
              <span className="text-xs text-stone-500">
                Cuenta {maskedMpUser(paymentStatus?.mp_user_id)}
                {connectedSince ? ` · desde ${connectedSince}` : ""}
                {paymentAccount?.sandbox ? " · modo prueba" : " · modo real"}
                {paymentAccount?.enabled ? "" : " · deshabilitado"}
              </span>
            </div>
            {reconnectReason && (
              <p className="text-sm text-amber-800">
                {reconnectReason}. Mientras tanto, la web no ofrece pagar online; las reservas por
                WhatsApp o email siguen.
              </p>
            )}
            <p className="text-xs text-stone-500">
              tuhotel no ve tu cuenta ni tu dinero: solo crea los cobros de las reservas y verifica los
              pagos. Podés quitar el permiso cuando quieras, desde acá o desde Mercado Pago.
            </p>
            {canManage && (
              <div className="flex flex-wrap items-center gap-4 pt-1">
                {reconnectReason && (
                  <form action={startMpConnect}>
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <button type="submit" className={buttonClass("primary", "md")} disabled={!connectAvailable}>
                      Reconectar
                    </button>
                  </form>
                )}
                <form action={removePaymentAccount}>
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <ConfirmSubmit
                    look="link"
                    label="Desconectar Mercado Pago"
                    question="¿Desconectar Mercado Pago? Se borra el permiso guardado y la web deja de ofrecer pagar online. Podés volver a conectar cuando quieras."
                    confirmLabel="Sí, desconectar"
                  />
                </form>
              </div>
            )}
          </div>
        ) : (
          <>
          <div className="mt-3 flex items-center gap-2">
            <span
              className={
                paymentAccount
                  ? "rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800"
                  : "rounded-full bg-stone-200 px-2.5 py-0.5 text-xs font-medium text-stone-700"
              }
            >
              {paymentAccount ? "Cuenta conectada" : "Sin cuenta conectada"}
            </span>
            {paymentAccount && (
              <span className="text-xs text-stone-500">
                {paymentAccount.sandbox ? "Modo sandbox (prueba)" : "Modo producción"}
                {paymentAccount.enabled ? "" : " · deshabilitado"}
                {hasWebhookSecret
                  ? " · firma verificada"
                  : paymentAccount.sandbox
                    ? " · sin clave de webhook (hace falta para el modo real)"
                    : " · sin clave de webhook"}
              </span>
            )}
          </div>
            {canManage && (
              <form action={startMpConnect} className="mt-4 space-y-2">
                <input type="hidden" name="hotelId" value={hotelId} />
                <button type="submit" className={buttonClass("primary", "md")} disabled={!connectAvailable}>
                  Conectar con Mercado Pago
                </button>
                <p className="text-xs text-stone-500">
                  {!connectAvailable
                    ? "Todavía no está disponible en la plataforma."
                    : paymentAccount
                      ? "Reemplaza las claves cargadas a mano: te lleva a Mercado Pago para que autorices a tuhotel con la cuenta del hotel. Por ahora, en modo prueba."
                      : "Te lleva a Mercado Pago para que autorices a tuhotel con la cuenta del hotel. No hace falta copiar claves. Por ahora, en modo prueba."}
                </p>
              </form>
            )}
            <details className="mt-4 rounded-2xl border border-stone-200 p-4" open={Boolean(paymentAccount)}>
              <summary className="cursor-pointer text-sm font-medium text-stone-700">
                Cargar claves a mano (opciones avanzadas)
              </summary>
          <form action={savePaymentAccount} className="mt-4 space-y-4">
            <input type="hidden" name="hotelId" value={hotelId} />
            <label className="block text-sm text-stone-700">
              Token de acceso de Mercado Pago
              <input
                type="password"
                name="mpAccessToken"
                autoComplete="off"
                disabled={!canManage}
                placeholder={paymentAccount ? "•••••• (dejá vacío para conservarlo)" : "APP_USR-… o TEST-…"}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
              />
              <span className="mt-1 block text-xs text-stone-500">
                El token se guarda cifrado en tránsito y nunca se muestra de nuevo. Dejalo vacío para
                conservar el actual.
              </span>
            </label>

            <label className="block text-sm text-stone-700">
              Clave secreta del webhook (obligatoria para cobrar en modo real)
              <input
                type="password"
                name="mpWebhookSecret"
                autoComplete="off"
                disabled={!canManage}
                placeholder={
                  hasWebhookSecret
                    ? "•••••• (configurada; vacío = conservar)"
                    : "La clave del panel de Mercado Pago"
                }
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
              />
              <span className="mt-1 block text-xs text-stone-500">
                Con clave, el aviso de pago de Mercado Pago tiene que venir firmado.
                Para cobrar en modo real (sin «Modo sandbox») es obligatoria: sin
                ella no se pueden activar los cobros. En sandbox se puede probar
                sin clave: el pago se verifica igual consultando a Mercado Pago.
                Nunca se muestra de nuevo.
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm text-stone-700">
                <input type="checkbox" name="mpSandbox" defaultChecked={paymentAccount?.sandbox ?? true} disabled={!canManage} />
                Modo sandbox (prueba)
              </label>
              <label className="flex items-center gap-2 text-sm text-stone-700">
                <input type="checkbox" name="mpEnabled" defaultChecked={paymentAccount?.enabled ?? false} disabled={!canManage} />
                Cobros habilitados
              </label>
            </div>

            {canManage && (
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className={buttonClass("primary", "md")}
                >
                  Guardar cobros
                </button>
              </div>
            )}
          </form>
          {canManage && paymentAccount && (
            <form action={removePaymentAccount} className="border-t border-stone-100 pt-4">
              <input type="hidden" name="hotelId" value={hotelId} />
              <ConfirmSubmit
                look="link"
                label="Quitar cuenta de Mercado Pago"
                question="¿Quitar la cuenta de Mercado Pago? Se borran el token y la clave guardados y se dejan de cobrar reservas online."
                confirmLabel="Sí, quitar cuenta"
              />
            </form>
          )}
            </details>
          </>
        )}
      </section>
      <section id="sena" className={sectionClass("cobros")}>
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Seña y pago en el hotel</h2>
        <form action={saveHotelDepositConfig} className="space-y-4">
          <h3 className="text-sm font-semibold text-[#1C2624]">Seña al reservar (web)</h3>
          <input type="hidden" name="hotelId" value={hotelId} />
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Al pagar online">
              <select
                name="depositMode"
                defaultValue={depositPercent ? "percent" : "total"}
                disabled={!canManage}
                className={inputClass}
              >
                <option value="total">Total de la reserva (como hasta ahora)</option>
                <option value="percent">Porcentaje (seña) y resto en el hotel</option>
              </select>
            </Field>
            <Field label="Porcentaje de seña (%)">
              <input
                name="depositPercent"
                type="number"
                min={1}
                max={99}
                defaultValue={depositPercent ?? ""}
                disabled={!canManage}
                placeholder="30"
                className={inputClass}
              />
            </Field>
            <Field label="Mínimo de seña ($, opcional)">
              <input
                name="depositMinPesos"
                type="number"
                min={0}
                step="0.01"
                defaultValue={depositMinPesos}
                disabled={!canManage}
                placeholder="Sin mínimo"
                className={inputClass}
              />
            </Field>
          </div>
          <p className="text-xs text-stone-500">
            Con porcentaje, Mercado Pago cobra solo la seña (con el mínimo si el
            porcentaje da menos) y el resto queda como saldo en Recepción y en el
            portal del huésped. El monto esperado queda guardado en la reserva.
          </p>
          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar seña al reservar
            </button>
          )}
        </form>
        <form action={saveHotelPayAtHotel} className="mt-6 space-y-3 border-t border-stone-100 pt-4">
          <input type="hidden" name="hotelId" value={hotelId} />
          <h3 className="text-sm font-semibold text-[#1C2624]">Pago en el hotel</h3>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="payAtHotel"
              defaultChecked={settings.pay_at_hotel_allowed === true}
              disabled={!canManage}
            />
            <span>
              Las reservas confirmadas pueden pagar al llegar: su pase de check-in (QR) se habilita sin seña.
            </span>
          </label>
          <p className="text-xs text-stone-500">
            Si está desactivado, el QR pide la seña acreditada. Un encargado puede igual marcar una reserva puntual
            como «paga en el hotel» desde su detalle de cuenta.
          </p>
          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar pago en el hotel
            </button>
          )}
        </form>
      </section>
      <details id="consumos" className={advancedClass("cobros")}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3">
          <span>
            <span className="block text-xs font-semibold uppercase tracking-wide text-stone-500">
              Opciones avanzadas
            </span>
            <span className="block text-base font-semibold text-[#1C2624]">Consumos a la habitación, check-out, anulaciones y ticket</span>
          </span>
          <span aria-hidden className="text-stone-500 transition-transform group-open:rotate-180">
            ▾
          </span>
        </summary>
        <div className="mt-4 space-y-6">
        <form action={saveHotelPosConfig} className="space-y-4">
          <h3 className="text-sm font-semibold text-[#1C2624]">Consumos a la habitación</h3>
          <input type="hidden" name="hotelId" value={hotelId} />
          <label className="flex items-start gap-2 text-sm text-stone-700">
            <input
              type="checkbox"
              name="posChargeRequiresAdult"
              defaultChecked={posChargeRequiresAdult}
              disabled={!canManage}
              className="mt-0.5 accent-stone-900"
            />
            <span>
              Exigir la confirmación de un adulto para cargar consumos a la habitación
              <span className="mt-0.5 block text-xs text-stone-500">
                Si está marcado, en Comercio y en Recepción hay que confirmar que un adulto
                responsable (presente o a distancia) autorizó el consumo antes de cargarlo a
                la cuenta. Así un menor no puede pedir solo a nombre de la habitación. Si
                está desmarcado, alcanza con el apellido del titular, como hasta ahora. El
                cobro en el momento no cambia.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-stone-700">
            <input
              type="checkbox"
              name="posChargeRequiresPin"
              defaultChecked={posChargeRequiresPin}
              disabled={!canManage}
              className="mt-0.5 accent-stone-900"
            />
            <span>
              Exigir el código de cargo de la habitación (PIN por estadía)
              <span className="mt-0.5 block text-xs text-stone-500">
                Al hacer el check-in se genera un código secreto de 6 dígitos por
                estadía, que recepción entrega al titular en una tarjeta. Para
                cargar un consumo (también por teléfono) hay que ingresarlo, y la
                base lo verifica. Así el apellido —que puede conocer cualquiera—
                ya no alcanza solo. Si está desmarcado, sigue alcanzando el
                apellido. El cobro en el momento no cambia.
              </span>
            </span>
          </label>
          <label className="block text-sm text-stone-700">
            Al tocar un producto en la pantalla de venta
            <select
              name="posAddMode"
              defaultValue={settings.pos_add_mode ?? "tap"}
              disabled={!canManage}
              className="mt-1 block rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
            >
              <option value="tap">Sumar 1 al pedido (tocar el producto)</option>
              <option value="bulk">Elegir cantidad y tocar «Agregar»</option>
            </select>
          </label>
          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar consumos a la habitación
            </button>
          )}
        </form>
        <form action={saveHotelGuestPinRenewalConfig} className="mt-6 space-y-4 border-t border-stone-100 pt-4">
          <h3 className="text-sm font-semibold text-[#1C2624]">Renovación del código de cargo por el huésped</h3>
          <input type="hidden" name="hotelId" value={hotelId} />
          <label className="flex items-start gap-2 text-sm text-stone-700">
            <input
              type="checkbox"
              name="guestPinRenewalEnabled"
              defaultChecked={guestPinRenewalEnabled}
              disabled={!canManage}
              className="mt-0.5 accent-stone-900"
            />
            <span>
              Permitir que el huésped renueve su código desde «Mi estadía»
              <span className="mt-0.5 block text-xs text-stone-500">
                El titular puede generar un código nuevo (el anterior deja de funcionar),
                con 60 segundos de espera entre renovaciones y un tope de 5 por estadía.
                Recepción lo ve marcado en la tarjeta y en la Cuenta, y al reemitir el
                código el contador vuelve a cero. Apagado, solo recepción puede dar uno nuevo.
                Encendido por defecto.
              </span>
            </span>
          </label>
          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar renovación del código
            </button>
          )}
        </form>
        <form action={saveOneTimeChargeCodeConfig} className="mt-6 space-y-4 border-t border-stone-100 pt-4">
          <h3 className="text-sm font-semibold text-[#1C2624]">Código de un solo uso para acompañantes</h3>
          <input type="hidden" name="hotelId" value={hotelId} />
          <label className="flex items-start gap-2 text-sm text-stone-700">
            <input
              type="checkbox"
              name="oneTimeCodesEnabled"
              defaultChecked={oneTimeCodesEnabled}
              disabled={!canManage}
              className="mt-0.5 accent-stone-900"
            />
            <span>
              Permitir que el titular autorice un pedido con un código de un solo uso
              <span className="mt-0.5 block text-xs text-stone-500">
                Desde «Mi estadía», el titular genera un código de 4 dígitos (para un
                acompañante o para cualquiera de su grupo) y recepción lo ingresa como si
                fuera el PIN: vale para un único cargo, vence a los minutos configurados y
                nunca muestra el PIN real. Apagado por defecto.
              </span>
            </span>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Vencimiento del código (minutos)" htmlFor="oneTimeCodeTtlMinutes" help="Entre 30 y 240 minutos.">
              <input
                id="oneTimeCodeTtlMinutes"
                name="oneTimeCodeTtlMinutes"
                type="number"
                min={30}
                max={240}
                step={1}
                defaultValue={oneTimeCodeTtl}
                disabled={!canManage}
                className={inputClass}
              />
            </Field>
            <Field label="Tope por código ($, opcional)" htmlFor="oneTimeCodeMaxPesos" help="Vacío = sin tope. El tope se copia en cada código al crearlo.">
              <input
                id="oneTimeCodeMaxPesos"
                name="oneTimeCodeMaxPesos"
                type="number"
                min="0.01"
                step="0.01"
                defaultValue={oneTimeCodeMaxPesos}
                disabled={!canManage}
                placeholder="Sin tope"
                className={inputClass}
              />
            </Field>
          </div>
          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar códigos de un solo uso
            </button>
          )}
        </form>
        <form action={saveReceptionRules} className="mt-6 space-y-3 border-t border-stone-100 pt-4">
          <input type="hidden" name="hotelId" value={hotelId} />
          <h3 className="text-sm font-semibold text-[#1C2624]">Check-out y cargos posteriores</h3>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="checkoutMarksDirty"
              defaultChecked={settings.checkout_marks_dirty !== false}
              disabled={!canManage}
            />
            <span>Al hacer el check-out, la habitación queda «Por limpiar».</span>
          </label>
          <label className="block text-sm">
            Días después del check-out para cargar un daño a la cuenta finalizada
            <input
              name="postCheckoutDays"
              type="number"
              min="0"
              max="60"
              step="1"
              defaultValue={settings.post_checkout_charge_days ?? 7}
              disabled={!canManage}
              className="mt-1 block w-24 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </label>
          <p className="text-xs text-stone-500">
            El cargo posterior lo hace un encargado (permiso «Autorizar anulaciones de cargos»), con motivo y la
            incidencia de la habitación.
          </p>
          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar reglas de check-out
            </button>
          )}
        </form>
        <form action={saveChargeVoidThreshold} className="mt-6 space-y-3 border-t border-stone-100 pt-4">
          <input type="hidden" name="hotelId" value={hotelId} />
          <h3 className="text-sm font-semibold text-[#1C2624]">Anulación de cargos a la habitación</h3>
          <label className="block text-sm">
            Desde este monto, anular un cargo lo hace un encargado ($)
            <input
              name="thresholdPesos"
              type="number"
              min="0.01"
              step="0.01"
              defaultValue={
                typeof settings.charge_void_authorize_cents === "number"
                  ? settings.charge_void_authorize_cents / 100
                  : ""
              }
              placeholder="Sin umbral"
              disabled={!canManage}
              className="mt-1 block w-40 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </label>
          <p className="text-xs text-stone-500">
            Vacío: sin regla de monto. Siempre, quien cargó un consumo no puede anularlo: lo anula un encargado
            (permiso «Autorizar anulaciones de cargos», de entrada el Administrador) desde su propia cuenta.
          </p>
          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar umbral
            </button>
          )}
        </form>
        <form action={saveTicketWidth} className="flex flex-wrap items-end gap-2 border-t border-stone-100 pt-4">
          <input type="hidden" name="hotelId" value={hotelId} />
          <h3 className="w-full text-sm font-semibold text-[#1C2624]">Ticket impreso</h3>
          <Alert tone="info">
            Este detalle no es una factura. Emití la factura correspondiente
            con el sistema de facturación del hotel.
          </Alert>
          <label className="text-sm text-stone-700">
            Ancho del ticket térmico
            <select
              name="ticketWidth"
              defaultValue={String(ticketWidthMm)}
              disabled={!canManage}
              className="mt-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
            >
              <option value="80">80 mm (ancho)</option>
              <option value="58">58 mm (angosto)</option>
            </select>
          </label>
          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar ancho de ticket
            </button>
          )}
        </form>
        </div>
      </details>
      <section id="contacto" className={sectionClass("contacto")}>
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Contacto</h2>
        <p className="mt-1 text-sm text-stone-600">
          Email, teléfono y WhatsApp del hotel. Se usan en el sitio público para que el huésped pueda
          contactarte al reservar.
        </p>
        <form action={saveHotelContact} className="mt-4 space-y-4">
          <input type="hidden" name="hotelId" value={hotelId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm text-stone-700">
              Email
              <input
                type="email"
                name="contactEmail"
                defaultValue={contact.email ?? ""}
                disabled={!canManage}
                placeholder="reservas@hotel.com"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
              />
            </label>
            <label className="text-sm text-stone-700">
              Teléfono
              <input
                name="contactPhone"
                defaultValue={contact.phone ?? ""}
                disabled={!canManage}
                placeholder="+54 11 5555 0000"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
              />
            </label>
            <label className="text-sm text-stone-700">
              WhatsApp
              <input
                name="contactWhatsapp"
                defaultValue={contact.whatsapp ?? ""}
                disabled={!canManage}
                placeholder="5491155550000"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
              />
              <span className="mt-1 block text-xs text-stone-500">
                Con código de país, sin espacios ni signos (ej. 5491155550000).
              </span>
            </label>
          </div>
          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar contacto
            </button>
          )}
        </form>
      </section>
      <section id="dominio" className={sectionClass("web")}>
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Dominio</h2>
        <p className="mt-1 text-sm text-stone-600">
          Publicá el sitio de este hotel en un subdominio propio (ej.{" "}
          <span className="font-mono">hotel.{siteRootDomain()}</span>). El dominio
          raíz se configura en la plataforma.
        </p>

        {domains.length > 0 && (
          <ul className="mt-4 space-y-2">
            {domains.map((domain) => (
              <li
                key={domain.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2"
              >
                <div className="space-y-0.5">
                  <p className="font-mono text-sm">{domain.domain}</p>
                  <p className="text-xs text-stone-500">
                    {domain.kind === "subdomain" ? "Subdominio propio" : "Dominio propio"}
                    {domain.verified ? "" : " · pendiente de verificación"}
                  </p>
                </div>
                <form action={removeDomain}>
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <input type="hidden" name="domainId" value={domain.id} />
                  <ConfirmSubmit
                    look="button"
                    label="Quitar"
                    question={`¿Quitar ${domain.domain}? El sitio deja de verse en esa dirección.`}
                    confirmLabel="Sí, quitar"
                  />
                </form>
              </li>
            ))}
          </ul>
        )}

        <form action={requestSubdomain} className="mt-4 flex flex-wrap items-end gap-2">
          <input type="hidden" name="hotelId" value={hotelId} />
          <label className="text-sm text-stone-700">
            Subdominio
            <div className="mt-1 flex items-center gap-1">
              <input
                name="subdomain"
                placeholder="hotel"
                required
                pattern="[a-z0-9][a-z0-9-]{1,62}"
                className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
              <span className="text-sm text-stone-500">.{siteRootDomain()}</span>
            </div>
          </label>
          <button
            type="submit"
            className={buttonClass("primary", "md")}
          >
            Crear subdominio
          </button>
        </form>
      </section>
      <section id="datos-legales" className={sectionClass("web")}>
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Datos legales del hotel</h2>
        <p className="mt-1 text-sm text-stone-600">
          Con estos datos se publica tu política de privacidad en{" "}
          <span className="font-mono">/privacidad</span> de tu sitio.
        </p>

        {!legalComplete && (
          <div className="mt-3">
            <Alert tone="warning">
              Completá los datos legales para publicar tu política de privacidad.
            </Alert>
          </div>
        )}

        <form action={saveHotelLegalData} className="mt-4 grid max-w-2xl gap-3">
          <input type="hidden" name="hotelId" value={hotelId} />
          <Field label="Razón social">
            <input
              name="legalName"
              defaultValue={legalName}
              maxLength={160}
              disabled={!canManage}
              placeholder="Hotel Ejemplo SRL"
              className={inputClass}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="CUIT">
              <input
                name="legalCuit"
                defaultValue={legalCuit}
                maxLength={20}
                disabled={!canManage}
                placeholder="30-12345678-9"
                className={inputClass}
              />
            </Field>
            <Field label="Email de privacidad">
              <input
                name="legalEmail"
                type="email"
                defaultValue={legalEmail}
                maxLength={254}
                disabled={!canManage}
                placeholder="privacidad@hotel.com"
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Domicilio">
            <input
              name="legalAddress"
              defaultValue={legalAddress}
              maxLength={300}
              disabled={!canManage}
              placeholder="Calle 123, Ciudad, Provincia"
              className={inputClass}
            />
          </Field>
          {canManage && (
            <button
              type="submit"
              className="justify-self-start rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
            >
              Guardar datos legales
            </button>
          )}
        </form>
      </section>
      <section id="terminos" className={sectionClass("web")}>
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Términos y condiciones</h2>
        <p className="mt-1 text-sm text-stone-600">
          Con estos textos se publica tu página de términos en{" "}
          <span className="font-mono">/terminos</span> de tu sitio. Lo que no cargues no se muestra.
        </p>

        {!termsComplete && (
          <div className="mt-3">
            <Alert tone="warning">
              Para publicar los términos completá los datos legales y cargá al menos la política de
              cancelación.
            </Alert>
          </div>
        )}

        <form action={saveHotelTermsTexts} className="mt-4 grid max-w-2xl gap-3">
          <input type="hidden" name="hotelId" value={hotelId} />
          <Field label="Cancelación (español)">
            <textarea
              name="termsCancellationEs"
              defaultValue={termsCancellationEs}
              rows={3}
              maxLength={4000}
              disabled={!canManage}
              className={inputClass}
            />
          </Field>
          <Field label="Cancelación (inglés)">
            <textarea
              name="termsCancellationEn"
              defaultValue={termsCancellationEn}
              rows={3}
              maxLength={4000}
              disabled={!canManage}
              className={inputClass}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Menores (español)">
              <textarea
                name="termsMinorsEs"
                defaultValue={termsMinorsEs}
                rows={3}
                maxLength={4000}
                disabled={!canManage}
                className={inputClass}
              />
            </Field>
            <Field label="Menores (inglés)">
              <textarea
                name="termsMinorsEn"
                defaultValue={termsMinorsEn}
                rows={3}
                maxLength={4000}
                disabled={!canManage}
                className={inputClass}
              />
            </Field>
            <Field label="Mascotas (español)">
              <textarea
                name="termsPetsEs"
                defaultValue={termsPetsEs}
                rows={3}
                maxLength={4000}
                disabled={!canManage}
                className={inputClass}
              />
            </Field>
            <Field label="Mascotas (inglés)">
              <textarea
                name="termsPetsEn"
                defaultValue={termsPetsEn}
                rows={3}
                maxLength={4000}
                disabled={!canManage}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Normas (español)">
            <textarea
              name="termsRulesEs"
              defaultValue={termsRulesEs}
              rows={4}
              maxLength={4000}
              disabled={!canManage}
              className={inputClass}
            />
          </Field>
          <Field label="Normas (inglés)">
            <textarea
              name="termsRulesEn"
              defaultValue={termsRulesEn}
              rows={4}
              maxLength={4000}
              disabled={!canManage}
              className={inputClass}
            />
          </Field>
          {canManage && (
            <button
              type="submit"
              className="justify-self-start rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
            >
              Guardar términos
            </button>
          )}
        </form>
      </section>
      <section id="checkin" className={sectionClass("checkin")}>
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Check-in del huésped</h2>
        <p className="mt-1 text-sm text-stone-600">
          Después del pago, el huésped completa el nombre de cada persona y ve su
          QR de check-in. Elegí si además le pedís el documento.
        </p>
        <form action={saveHotelCheckinConfig} className="mt-4 space-y-4">
          <input type="hidden" name="hotelId" value={hotelId} />
          <label className="flex items-start gap-2 text-sm text-stone-700">
            <input
              type="checkbox"
              name="checkinDocumentRequired"
              defaultChecked={checkinDocRequired}
              disabled={!canManage}
              className="mt-0.5 accent-stone-900"
            />
            <span>
              Pedir documento a cada huésped
              <span className="mt-0.5 block text-xs text-stone-500">
                Si está desmarcado, el documento es opcional.
              </span>
            </span>
          </label>
          <label className="block max-w-xs text-sm text-stone-700">
            Nombre del documento
            <input
              name="checkinDocumentLabel"
              defaultValue={checkinDocLabel}
              maxLength={40}
              disabled={!canManage}
              placeholder="DNI"
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
            />
          </label>
          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar check-in
            </button>
          )}
        </form>
      </section>
      <section id="wifi" className={sectionClass("checkin")}>
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Portal del huésped y reseñas</h2>
        <form action={saveHotelGuestPortalConfig} className="space-y-4">
          <p className="text-xs text-stone-500">
            Los enlaces de check-in y de Mi estadía de cada reserva se copian o se
            abren desde Recepción y desde su detalle de cuenta.
          </p>
          <input type="hidden" name="hotelId" value={hotelId} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Red wifi (SSID)">
              <input
                name="wifiSsid"
                defaultValue={settings.wifi_ssid ?? ""}
                maxLength={80}
                disabled={!canManage}
                placeholder="HotelWifi"
                className={inputClass}
              />
            </Field>
            <Field label="Clave wifi">
              <input
                name="wifiPassword"
                defaultValue={settings.wifi_password ?? ""}
                maxLength={120}
                disabled={!canManage}
                placeholder="Se muestra solo durante la estadía"
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Indicaciones de llegada">
            <textarea
              name="arrivalInstructions"
              rows={3}
              defaultValue={settings.arrival_instructions ?? ""}
              maxLength={2000}
              disabled={!canManage}
              placeholder="Portón gris al fondo, timbre a la derecha…"
              className={inputClass}
            />
          </Field>
          <Field
            label="Enlace para dejar reseña (Google u otro)"
            help="Si queda vacío, el pedido de reseña queda desactivado. El WhatsApp de contacto se edita en la pestaña Contacto."
          >
            <input
              name="reviewUrl"
              type="url"
              defaultValue={settings.review_url ?? ""}
              maxLength={500}
              disabled={!canManage}
              placeholder="https://g.page/…"
              className={inputClass}
            />
          </Field>
          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar portal y reseñas
            </button>
          )}
        </form>
      </section>
      <section id="informacion-huespedes" className={sectionClass("checkin")}>
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Información para huéspedes</h2>
        <p className="mt-1 text-sm text-stone-600">
          Se muestra en «Mi estadía», en la reserva de cada huésped. El inglés es
          opcional: si falta, se muestra el español. Si una sección queda vacía,
          no aparece en el portal.
        </p>
        <form action={saveHotelGuestPortalContent} className="mt-4 space-y-4">
          <input type="hidden" name="hotelId" value={hotelId} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Horario de ingreso" htmlFor="guestCheckinTime">
              <input
                id="guestCheckinTime"
                name="guestCheckinTime"
                type="time"
                defaultValue={settings.guest_checkin_time ?? ""}
                disabled={!canManage}
                className={inputClass}
              />
            </Field>
            <Field label="Horario de salida" htmlFor="guestCheckoutTime">
              <input
                id="guestCheckoutTime"
                name="guestCheckoutTime"
                type="time"
                defaultValue={settings.guest_checkout_time ?? ""}
                disabled={!canManage}
                className={inputClass}
              />
            </Field>
          </div>
          <Field
            label="Información para huéspedes (español)"
            htmlFor="guestInfoEs"
            help="Desayuno, teléfonos útiles, recomendaciones… Texto simple, con saltos de línea."
          >
            <textarea
              id="guestInfoEs"
              name="guestInfoEs"
              rows={4}
              defaultValue={settings.guest_info_es ?? ""}
              maxLength={4000}
              disabled={!canManage}
              placeholder="Desayuno de 8 a 10 en el quincho…"
              className={inputClass}
            />
          </Field>
          <Field label="Información para huéspedes (inglés, opcional)" htmlFor="guestInfoEn">
            <textarea
              id="guestInfoEn"
              name="guestInfoEn"
              rows={4}
              defaultValue={settings.guest_info_en ?? ""}
              maxLength={4000}
              disabled={!canManage}
              placeholder="Breakfast from 8 to 10am by the quincho…"
              className={inputClass}
            />
          </Field>
          <Field
            label="Reglas del hotel, texto corto (español)"
            htmlFor="guestRulesEs"
            help="Un resumen breve visible en pantalla. Hasta 2000 caracteres."
          >
            <textarea
              id="guestRulesEs"
              name="guestRulesEs"
              rows={3}
              defaultValue={settings.guest_rules_es ?? ""}
              maxLength={2000}
              disabled={!canManage}
              placeholder="Sin fumar en las habitaciones. La pileta cierra a las 20h…"
              className={inputClass}
            />
          </Field>
          <Field label="Reglas del hotel, texto corto (inglés, opcional)" htmlFor="guestRulesEn">
            <textarea
              id="guestRulesEn"
              name="guestRulesEn"
              rows={3}
              defaultValue={settings.guest_rules_en ?? ""}
              maxLength={2000}
              disabled={!canManage}
              placeholder="No smoking in the rooms. The pool closes at 8pm…"
              className={inputClass}
            />
          </Field>
          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar información para huéspedes
            </button>
          )}
        </form>
        <form action={saveGuestCompanionsLimit} className="mt-6 space-y-3 border-t border-stone-200 pt-4">
          <input type="hidden" name="hotelId" value={hotelId} />
          <Field
            label="Enlaces para acompañantes por reserva (0 = apagado, máx. 10)"
            htmlFor="companionsMax"
            help="El titular de cada reserva puede compartir hasta este tope de enlaces de solo lectura (sin PIN ni datos personales)."
          >
            <input
              id="companionsMax"
              name="companionsMax"
              type="number"
              min={0}
              max={10}
              defaultValue={settings.guest_companions_max ?? 6}
              disabled={!canManage}
              className={inputClass}
            />
          </Field>
          {canManage && (
            <button
              type="submit"
              className={buttonClass("primary", "md")}
            >
              Guardar tope de enlaces
            </button>
          )}
        </form>
      </section>
      <section className={sectionClass("checkin")}>
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Portal del huésped</h2>
        <p className="mt-1 text-sm text-stone-600">
          El diseño de «Mi estadía» (bloques, páginas y plantillas) se edita en su
          módulo propio, fuera de Configuración.
        </p>
        <Link
          href={`/dashboard/${hotelId}/portal`}
          className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-brand-800 px-4 text-sm font-medium text-white transition-colors hover:bg-brand-700"
        >
          Abrir el editor del portal
        </Link>
      </section>
      <section id="reglas-pdf" className={sectionClass("checkin")}>
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Reglas del hotel (PDF)</h2>
        <p className="mt-1 text-sm text-stone-600">
          PDF descargable desde «Mi estadía». El inglés es opcional: si falta un
          idioma, el portal ofrece el otro. Solo PDF de hasta 10 MB.
        </p>
        <div className="mt-4 space-y-3">
          <RulesPdfField
            hotelId={hotelId}
            lang="es"
            label="PDF en español"
            initialPdf={parseGuestRulesPdf(settings.guest_rules_pdf_es)}
            canManage={canManage}
          />
          <RulesPdfField
            hotelId={hotelId}
            lang="en"
            label="PDF en inglés (opcional)"
            initialPdf={parseGuestRulesPdf(settings.guest_rules_pdf_en)}
            canManage={canManage}
          />
        </div>
      </section>
        </div>
      </div>
    </div>
  );
}
