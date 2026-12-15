import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";

import { formatOccurrence } from "@/lib/agenda/display";
import { fetchCityAgenda } from "@/lib/agenda/public";
import { formatPdfSize, parseGuestRulesPdf } from "@/lib/guest-rules-pdf";
import {
  blockTitle,
  pickLocalized,
  resolveGuestPortalLayout,
  visibleBlocks,
  type GuestPortalBlock,
} from "@/lib/guest-portal-layout";
import { isModuleEnabled } from "@/lib/hotel-modules";
import { parseLang, T } from "@/lib/translations";
import { createAnonClient } from "@/lib/supabase/anon";

import type { CompanionItem } from "./actions";
import { CheckinSection } from "./checkin-section";
import { CompanionShare } from "./companions-share";
import { CopyButton } from "./copy-button";
import { StayPin } from "./stay-pin";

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
    paid_cents: number;
    balance_cents: number;
    room_codes: string[];
  };
  charges?: Array<{
    description: string;
    amount_cents: number;
    source: string;
    created_at: string;
  }>;
};

function pesos(cents: number, lang: string): string {
  return (cents / 100).toLocaleString(lang === "en" ? "en-US" : "es-AR", {
    style: "currency",
    currency: "ARS",
  });
}

function formatDate(iso: string, lang: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(
    lang === "en" ? "en-US" : "es-AR",
    { timeZone: "UTC", day: "2-digit", month: "long", year: "numeric" },
  );
}

function nightsBetween(checkin: string, checkout: string): number {
  const a = new Date(`${checkin}T00:00:00Z`).getTime();
  const b = new Date(`${checkout}T00:00:00Z`).getTime();
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/** Portal del huésped: misma ruta con token que el check-in web, bilingüe. */
export default async function GuestPortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; token: string }>;
  searchParams: Promise<{ ok?: string; error?: string; pago?: string }>;
}) {
  const { slug, token } = await params;
  const { ok, error, pago } = await searchParams;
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
  // El acompañante solo ve bloques for_companions (y nunca el PIN, aunque el layout lo fuerce visible).
  const visible = visibleBlocks(homePage).filter(
    (b) => role === "titular" || (b.for_companions && b.type !== "pin"),
  );

  const { hotel, booking } = info;
  const charges = role === "titular" ? (info.charges ?? []) : [];
  const nights = nightsBetween(booking.check_in, booking.check_out);
  const people = booking.adults + booking.children;
  const mapQuery = encodeURIComponent(hotel.address ?? hotel.name);
  const whatsappDigits = hotel.whatsapp?.replace(/\D/g, "") ?? "";
  const whatsappText = encodeURIComponent(
    lang === "en"
      ? `Hello, I have a question about my booking ${booking.code}.`
      : `Hola, tengo una consulta sobre mi reserva ${booking.code}.`,
  );
  const statusLabel =
    booking.status === "checked_in"
      ? lang === "en" ? "Checked in" : "En casa"
      : booking.status === "checked_out"
        ? lang === "en" ? "Stay completed" : "Estadía finalizada"
        : booking.status === "confirmed"
          ? t.categoria && lang === "en" ? "Confirmed" : "Confirmada"
          : booking.status;

  const todayStr = new Date().toLocaleDateString("en-CA", {
    timeZone: hotel.timezone ?? "America/Argentina/Buenos_Aires",
  });
  const inStay = todayStr >= booking.check_in && todayStr <= booking.check_out;
  const hasPin = booking.has_charge_pin ?? booking.status === "checked_in";
  const cardClass = "rounded-2xl border border-stone-200 bg-white p-5 shadow-sm";
  const headingClass = "font-semibold text-[var(--site-primary)]";
  const sectionTitle = (block: GuestPortalBlock, fallbackEs: string, fallbackEn: string) =>
    blockTitle(block, lang) ?? (lang === "en" ? fallbackEn : fallbackEs);

  function renderBlock(block: GuestPortalBlock) {
    switch (block.type) {
      case "horarios": {
        if (!checkinTime && !checkoutTime) return null;
        return (
          <section key={block.id} className={cardClass}>
            <h2 className={headingClass}>
              {sectionTitle(block, "Horarios de ingreso y salida", "Check-in and check-out times")}
            </h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              {checkinTime && (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">{t.ingreso}</dt>
                  <dd className="font-medium">
                    {formatDate(booking.check_in, lang)} · {checkinTime}
                  </dd>
                </div>
              )}
              {checkoutTime && (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">{t.salida}</dt>
                  <dd className="font-medium">
                    {formatDate(booking.check_out, lang)} · {checkoutTime}
                  </dd>
                </div>
              )}
            </dl>
          </section>
        );
      }
      case "pin": {
        if (role === "companion") return null;
        if (pinPending === true) {
          return <StayPin key={block.id} token={token} lang={lang === "en" ? "en" : "es"} />;
        }
        if (!hasPin) return null;
        return (
          <section key={block.id} data-testid="stay-pin-gone" className={cardClass}>
            <h2 className={headingClass}>
              {lang === "en" ? "Room charge code" : "Código de cargo"}
            </h2>
            <p className="mt-2 text-sm text-stone-700">
              {lang === "en"
                ? "Your code was already shown once. If you lost it, ask reception for a new one: they will reissue it and you will see it here once again."
                : "Tu código ya se mostró una vez. Si lo perdiste, pedí uno nuevo en recepción: te lo reemiten y lo vas a ver acá una sola vez más."}
            </p>
          </section>
        );
      }
      case "checkin":
        return (
          <CheckinSection
            key={block.id}
            slug={slug}
            token={token}
            lang={lang}
            ok={ok}
            error={error}
            pago={pago}
            companionPass={companionPass}
          />
        );
      case "reglas": {
        if (!guestRules && !rulesPdf) return null;
        return (
          <section key={block.id} className={cardClass}>
            <h2 className={headingClass}>
              {sectionTitle(block, "Reglas del hotel", "House rules")}
            </h2>
            {guestRules && (
              <p className="mt-2 whitespace-pre-wrap text-sm text-stone-700">{guestRules}</p>
            )}
            {rulesPdf && (
              <a
                href={rulesPdf.url}
                download
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-block rounded-lg bg-[var(--site-primary)] px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
              >
                {lang === "en" ? "Download hotel rules (PDF)" : "Descargar reglas del hotel (PDF)"}
                <span className="block text-xs font-normal opacity-80">
                  {rulesPdf.name} · {formatPdfSize(rulesPdf.size, lang)} ·{" "}
                  {formatDate(rulesPdf.updated_at.slice(0, 10), lang)}
                </span>
              </a>
            )}
          </section>
        );
      }
      case "info": {
        if (!guestInfo) return null;
        return (
          <section key={block.id} className={cardClass}>
            <h2 className={headingClass}>
              {sectionTitle(block, "Información para huéspedes", "Guest information")}
            </h2>
            <p className="mt-2 whitespace-pre-wrap text-sm text-stone-700">{guestInfo}</p>
          </section>
        );
      }
      case "agenda": {
        if (agendaEvents.length === 0) return null;
        return (
          <section key={block.id} className={cardClass}>
            <h2 className={headingClass}>{sectionTitle(block, "Actividades", "Activities")}</h2>
            <ul className="mt-2 divide-y divide-stone-100">
              {agendaEvents.slice(0, 5).map((event) => {
                const title = lang === "en" && event.title_en ? event.title_en : event.title;
                const dateText = event.nextOccurrence
                  ? formatOccurrence(
                      event.nextOccurrence.starts_at,
                      event.nextOccurrence.ends_at,
                      hotel.timezone ?? "America/Argentina/Buenos_Aires",
                      lang === "en" ? "en-US" : "es-AR",
                    )
                  : null;
                return (
                  <li key={event.id}>
                    <Link
                      href={`/h/${slug}/agenda/${event.id}`}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium text-stone-900">{title}</span>
                        <span className="block text-sm text-stone-500">
                          {[dateText, event.venue_name].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span aria-hidden="true" className="text-[var(--site-primary)]">
                        →
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <Link
              href={`/h/${slug}/agenda`}
              className="mt-1 inline-block text-sm font-medium text-[var(--site-primary)] underline hover:opacity-80"
            >
              {t.agendaTitulo}
            </Link>
          </section>
        );
      }
      case "texto": {
        const body = pickLocalized(block.body_es, block.body_en, lang);
        if (!body) return null;
        const title = blockTitle(block, lang);
        return (
          <section key={block.id} className={cardClass}>
            {title && <h2 className={headingClass}>{title}</h2>}
            <p className="mt-2 whitespace-pre-wrap text-sm text-stone-700">{body}</p>
          </section>
        );
      }
      case "wifi": {
        return (
          <section key={block.id} className={cardClass}>
            <h2 className={headingClass}>{sectionTitle(block, t.wifi, t.wifi)}</h2>
            <div className="mt-3 space-y-1 text-sm">
              <p>
                <span className="text-stone-500">{t.redWifi}: </span>
                <span className="font-medium">{block.network}</span>
              </p>
              {inStay ? (
                <p className="flex flex-wrap items-center gap-2">
                  <span>
                    <span className="text-stone-500">{t.claveWifi}: </span>
                    <span className="font-mono font-medium">{block.password}</span>
                  </span>
                  <CopyButton
                    text={block.password}
                    label={lang === "en" ? "Copy password" : "Copiar clave"}
                    copiedLabel={lang === "en" ? "Copied!" : "¡Copiada!"}
                  />
                </p>
              ) : (
                <p className="text-stone-500">{t.wifiSoloEstadia}</p>
              )}
            </div>
          </section>
        );
      }
      case "enlace": {
        const label = pickLocalized(block.label_es, block.label_en, lang);
        if (!label) return null;
        const title = blockTitle(block, lang);
        const external = block.url.startsWith("https://");
        return (
          <section key={block.id} className={cardClass}>
            {title && <h2 className={headingClass}>{title}</h2>}
            <a
              href={block.url}
              {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="mt-3 block rounded-xl bg-[var(--site-primary)] px-4 py-3 text-center text-sm font-semibold text-white transition-opacity hover:opacity-90"
            >
              {label}
            </a>
          </section>
        );
      }
      case "telefonos": {
        return (
          <section key={block.id} className={cardClass}>
            <h2 className={headingClass}>
              {sectionTitle(block, "Teléfonos útiles", "Useful phones")}
            </h2>
            <ul className="mt-2 divide-y divide-stone-100 text-sm">
              {block.items.map((item, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2">
                  <span className="text-stone-600">
                    {pickLocalized(item.label_es, item.label_en, lang)}
                  </span>
                  <a
                    href={`tel:${item.phone.replace(/[^+\d]/g, "")}`}
                    className="font-medium text-[var(--site-primary)] underline"
                  >
                    {item.phone}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        );
      }
      case "foto": {
        const title = blockTitle(block, lang);
        return (
          <section key={block.id} className={cardClass}>
            {title && <h2 className={`${headingClass} mb-3`}>{title}</h2>}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={block.url}
              alt={block.alt_es ?? ""}
              className="w-full rounded-xl object-cover"
            />
          </section>
        );
      }
      case "pdf": {
        const label = pickLocalized(block.label_es, block.label_en, lang);
        if (!label) return null;
        const title = blockTitle(block, lang);
        return (
          <section key={block.id} className={cardClass}>
            {title && <h2 className={headingClass}>{title}</h2>}
            <a
              href={block.url}
              download
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-block rounded-lg bg-[var(--site-primary)] px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
            >
              {label}
            </a>
          </section>
        );
      }
      default:
        return null;
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 px-6 py-10">
      <p className="text-sm text-stone-500">
        <Link href={`/h/${slug}`} className="hover:text-stone-900">
          {hotel.name}
        </Link>
      </p>
      <h1 className="text-3xl font-semibold tracking-tight text-[var(--site-primary)]">
        {t.miEstadia}
      </h1>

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

      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs uppercase tracking-wide text-stone-500">
              {t.numeroReserva}
            </p>
            <p className="font-mono text-lg font-semibold">{booking.code}</p>
          </div>
          <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-700">
            {statusLabel}
          </span>
        </div>
        <p className="mt-3 text-sm text-stone-700">
          Hab. {(booking.room_codes ?? []).join(", ") || "—"} · {people}{" "}
          {people === 1 ? (lang === "en" ? "guest" : "persona") : t.huespedes}
        </p>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-wide text-stone-500">
              {t.ingreso}
            </dt>
            <dd className="font-medium">{formatDate(booking.check_in, lang)}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-stone-500">
              {t.salida}
            </dt>
            <dd className="font-medium">{formatDate(booking.check_out, lang)}</dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-stone-500">
          {nights} {nights === 1 ? t.noche : t.noches}
        </p>
      </section>

      {visible.map((block) => (
        <Fragment key={block.id}>{renderBlock(block)}</Fragment>
      ))}

      {role === "titular" && (
        <CompanionShare token={token} slug={slug} lang={lang} initial={initialCompanions} />
      )}

      {(hotel.address || hotel.arrival_instructions) && (
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-[var(--site-primary)]">{t.comoLlegar}</h2>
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
      )}

      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-[var(--site-primary)]">{t.wifi}</h2>
        {hotel.wifi_ssid ? (
          <dl className="mt-3 space-y-1 text-sm">
            <p>
              <span className="text-stone-500">{t.redWifi}: </span>
              <span className="font-medium">{hotel.wifi_ssid}</span>
            </p>
            {hotel.wifi_password && (
              <p>
                <span className="text-stone-500">{t.claveWifi}: </span>
                <span className="font-mono font-medium">{hotel.wifi_password}</span>
              </p>
            )}
          </dl>
        ) : (
          <p className="mt-2 text-sm text-stone-500">{t.wifiSoloEstadia}</p>
        )}
      </section>

      {role === "titular" && (
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-[var(--site-primary)]">{t.consumos}</h2>
        {charges.length === 0 ? (
          <p className="mt-2 text-sm text-stone-500">{t.sinConsumos}</p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100 text-sm">
            {charges.map((c, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-2">
                <span>{c.description}</span>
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
            <span>{pesos(booking.balance_cents, lang)}</span>
          </p>
          {booking.deposit_cents != null && booking.deposit_cents < booking.total_cents && (
            <p className="text-xs text-stone-500">
              {t.pagasAhora}: {pesos(booking.deposit_cents, lang)} · {t.restoEnHotel}:{" "}
              {pesos(booking.total_cents - booking.deposit_cents, lang)}
            </p>
          )}
        </dl>
      </section>
      )}

      {whatsappDigits && (
        <a
          href={`https://wa.me/${whatsappDigits}?text=${whatsappText}`}
          target="_blank"
          rel="noopener noreferrer"
          className="block rounded-xl bg-[var(--site-accent)] px-4 py-3 text-center text-sm font-semibold text-[var(--site-text)] transition-transform hover:-translate-y-0.5"
        >
          {t.escribirHotel}
        </a>
      )}
    </div>
  );
}
