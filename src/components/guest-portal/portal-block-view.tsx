import type { ReactNode } from "react";
import Link from "next/link";

import { formatOccurrence } from "@/lib/agenda/display";
import { formatPdfSize } from "@/lib/guest-rules-pdf";
import {
  blockTitle,
  pickLocalized,
  type GuestPortalBlock,
} from "@/lib/guest-portal-layout";
import { T } from "@/lib/translations";

import { CopyButton } from "@/app/h/[slug]/mi-estadia/[token]/copy-button";

/** Fecha `YYYY-MM-DD` en el formato del idioma (misma que usa el portal). */
export function formatPortalDate(iso: string, lang: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(
    lang === "en" ? "en-US" : "es-AR",
    { timeZone: "UTC", day: "2-digit", month: "long", year: "numeric" },
  );
}

export type PortalAgendaEventPreview = {
  id: string;
  title: string;
  title_en: string | null;
  venue_name: string;
  nextOccurrence: { starts_at: string; ends_at: string } | null;
};

/** Datos sin secretos que el bloque necesita para renderizarse (portal real y vista previa). */
export type PortalBlockContext = {
  lang: "es" | "en";
  slug: string;
  timezone: string;
  checkIn: string;
  checkOut: string;
  checkinTime: string | null;
  checkoutTime: string | null;
  guestInfo: string | null;
  guestRules: string | null;
  rulesPdf: { url: string; name: string; size: number; updated_at: string } | null;
  inStay: boolean;
  agendaEvents: PortalAgendaEventPreview[];
};

const cardClassDefault = "rounded-2xl border border-stone-200 bg-white p-5 shadow-sm";
/** Piel Galería (Etapa 1): bordes rectos, sin sombra; solo si el hotel la eligió. */
const cardClassGaleria = "guest-card rounded border border-transparent bg-white p-5 shadow-none";
const headingClassDefault = "text-lg font-semibold text-[var(--site-primary)]";
const headingClassGaleria = "text-lg font-extrabold text-[var(--site-primary)]";

/**
 * Vista de UN bloque del portal «Mi estadía». Es el mismo componente en el
 * portal real y en la vista previa del editor (Paquete 26, M2): recibe los
 * datos ya cargados por el servidor.
 *
 * `pin` y `checkin` son interactivos y dependen del token (revelar el código,
 * cargar el QR con datos personales): el portal real los pasa por slot
 * (`<StayPin>`, `<CheckinSection>`); sin slot se dibuja una muestra con el
 * mismo estilo, solo para la vista previa. El acompañante nunca recibe el
 * slot del PIN (el filtro va en el servidor, M6).
 */
export function PortalBlockView({
  block,
  ctx,
  pinSlot,
  checkinSlot,
  galeria = false,
}: {
  block: GuestPortalBlock;
  ctx: PortalBlockContext;
  pinSlot?: ReactNode;
  checkinSlot?: ReactNode;
  /** Piel Galería de Mi estadía (Etapa 1); la vista previa del editor no la pasa. */
  galeria?: boolean;
}) {
  const cardClass = galeria ? cardClassGaleria : cardClassDefault;
  const headingClass = galeria ? headingClassGaleria : headingClassDefault;
  const { lang } = ctx;
  const t = T[lang];
  const sectionTitle = (fallbackEs: string, fallbackEn: string) =>
    blockTitle(block, lang) ?? (lang === "en" ? fallbackEn : fallbackEs);

  switch (block.type) {
    case "horarios": {
      if (!ctx.checkinTime && !ctx.checkoutTime) return null;
      return (
        <section className={cardClass}>
          <h2 className={headingClass}>
            {sectionTitle("Horarios de ingreso y salida", "Check-in and check-out times")}
          </h2>
          <p className="mt-2 text-sm text-stone-700">
            {[
              ctx.checkinTime
                ? lang === "en"
                  ? `Check-in from ${ctx.checkinTime}`
                  : `Ingreso desde las ${ctx.checkinTime}`
                : null,
              ctx.checkoutTime
                ? lang === "en"
                  ? `Check-out until ${ctx.checkoutTime}`
                  : `Salida hasta las ${ctx.checkoutTime}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </section>
      );
    }
    case "pin": {
      if (pinSlot !== undefined) return <>{pinSlot}</>;
      return (
        <section data-testid="portal-preview-pin" className={cardClass}>
          <h2 className={headingClass}>
            {lang === "en" ? "Your room charge PIN" : "Tu PIN de consumos"}
          </h2>
          <p className="mt-2 text-sm text-stone-700">
            {lang === "en"
              ? "Preview: the guest sees their code here exactly once."
              : "Vista previa: el huésped ve acá su código una sola vez."}
          </p>
        </section>
      );
    }
    case "checkin": {
      if (checkinSlot !== undefined) return <>{checkinSlot}</>;
      return (
        <section data-testid="portal-preview-checkin" className={cardClass}>
          <h2 className={headingClass}>{sectionTitle("Check-in", "Check-in")}</h2>
          <p className="mt-2 text-sm text-stone-700">
            {lang === "en"
              ? "Preview: the guest completes their details and gets their check-in QR here."
              : "Vista previa: el huésped completa sus datos y recibe acá su QR de check-in."}
          </p>
        </section>
      );
    }
    case "reglas": {
      if (!ctx.guestRules && !ctx.rulesPdf) return null;
      return (
        <section className={cardClass}>
          <h2 className={headingClass}>{sectionTitle("Reglas del hotel", "House rules")}</h2>
          {ctx.guestRules && (
            <p className="mt-2 whitespace-pre-wrap text-sm text-stone-700">{ctx.guestRules}</p>
          )}
          {ctx.rulesPdf && (
            <>
              <a
                href={ctx.rulesPdf.url}
                download
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-block rounded-lg border border-[var(--site-primary)] bg-white px-4 py-2 text-sm font-semibold text-[var(--site-primary)] transition-opacity hover:opacity-80"
              >
                {lang === "en" ? "Download hotel rules (PDF)" : "Descargar reglas del hotel (PDF)"}
              </a>
              <p className="mt-1 text-xs text-stone-500">
                {ctx.rulesPdf.name} · {formatPdfSize(ctx.rulesPdf.size, lang)} ·{" "}
                {formatPortalDate(ctx.rulesPdf.updated_at.slice(0, 10), lang)}
              </p>
            </>
          )}
        </section>
      );
    }
    case "info": {
      if (!ctx.guestInfo) return null;
      return (
        <section className={cardClass}>
          <h2 className={headingClass}>
            {sectionTitle("Información para huéspedes", "Guest information")}
          </h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-stone-700">{ctx.guestInfo}</p>
        </section>
      );
    }
    case "agenda": {
      if (ctx.agendaEvents.length === 0) return null;
      return (
        <section className={cardClass}>
          <h2 className={headingClass}>{sectionTitle("Actividades", "Activities")}</h2>
          <ul className="mt-2 divide-y divide-stone-100">
            {ctx.agendaEvents.slice(0, 5).map((event) => {
              const title = lang === "en" && event.title_en ? event.title_en : event.title;
              const dateText = event.nextOccurrence
                ? formatOccurrence(
                    event.nextOccurrence.starts_at,
                    event.nextOccurrence.ends_at,
                    ctx.timezone,
                    lang === "en" ? "en-US" : "es-AR",
                  )
                : null;
              return (
                <li key={event.id}>
                  <Link
                    href={`/h/${ctx.slug}/agenda/${event.id}`}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold text-stone-900">{title}</span>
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
            href={`/h/${ctx.slug}/agenda`}
            className="mt-3 inline-block rounded-lg border border-[var(--site-primary)] bg-white px-4 py-2 text-sm font-semibold text-[var(--site-primary)] transition-opacity hover:opacity-80"
          >
            {lang === "en" ? "View the full agenda" : "Ver la agenda completa"}
          </Link>
        </section>
      );
    }
    case "texto": {
      const body = pickLocalized(block.body_es, block.body_en, lang);
      if (!body) return null;
      const title = blockTitle(block, lang);
      return (
        <section className={cardClass}>
          {title && <h2 className={headingClass}>{title}</h2>}
          <p className="mt-2 whitespace-pre-wrap text-sm text-stone-700">{body}</p>
        </section>
      );
    }
    case "wifi": {
      return (
        <section className={cardClass}>
          <h2 className={headingClass}>{sectionTitle(t.wifi, t.wifi)}</h2>
          <div className="mt-3 flex items-start justify-between gap-3 text-sm">
            <div className="min-w-0 space-y-3">
              <p>
                <span className="block text-xs text-stone-500">{t.redWifi}</span>
                <span className="font-semibold text-stone-900">{block.network}</span>
              </p>
              {ctx.inStay ? (
                <p>
                  <span className="block text-xs text-stone-500">{t.claveWifi}</span>
                  <span className="font-semibold break-all text-stone-900">{block.password}</span>
                </p>
              ) : (
                <p className="text-stone-500">{t.wifiSoloEstadia}</p>
              )}
            </div>
            {ctx.inStay && block.password && (
              <CopyButton
                text={block.password}
                label={lang === "en" ? "Copy password" : "Copiar clave"}
                copiedLabel={lang === "en" ? "Copied!" : "¡Copiada!"}
              />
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
        <section className={cardClass}>
          {title && <h2 className={headingClass}>{title}</h2>}
          <a
            href={block.url}
            {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            className="mt-3 inline-block min-h-11 rounded-lg bg-[var(--site-primary)] px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            {label}
          </a>
        </section>
      );
    }
    case "telefonos": {
      return (
        <section className={cardClass}>
          <h2 className={headingClass}>
            {sectionTitle("Teléfonos útiles", "Useful phones")}
          </h2>
          <ul className="mt-2 divide-y divide-stone-100 text-sm">
            {block.items.map((item, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-2">
                <span className="text-stone-600">
                  {pickLocalized(item.label_es, item.label_en, lang)}
                </span>
                <a
                  href={`tel:${item.phone.replace(/[^+\d]/g, "")}`}
                  className="shrink-0 rounded-full bg-stone-100 px-4 py-1.5 font-semibold text-[var(--site-primary)] transition-opacity hover:opacity-80"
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
        <section className={cardClass}>
          {title && <h2 className={`${headingClass} mb-3`}>{title}</h2>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={block.url}
            alt={pickLocalized(block.alt_es, block.alt_en, lang) ?? ""}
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
        <section className={cardClass}>
          {title && <h2 className={headingClass}>{title}</h2>}
          <a
            href={block.url}
            download
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-block min-h-11 rounded-lg border border-[var(--site-primary)] bg-white px-4 py-2 text-sm font-semibold text-[var(--site-primary)] transition-opacity hover:opacity-80"
          >
            {label}
          </a>
          {(block.name || block.size != null) && (
            <p className="mt-1 text-xs text-stone-500">
              {[block.name, block.size != null ? formatPdfSize(block.size, lang) : null]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </section>
      );
    }
    default:
      return null;
  }
}
