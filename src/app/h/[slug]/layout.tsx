import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";

import { guestScreensOf } from "@/lib/guest-screens";
import { isValidPhotoUrl } from "@/lib/room-category";
import { legalDataComplete } from "@/lib/legal-privacy-template";
import { legalTermsComplete } from "@/lib/legal-terms-template";
import { SITE_FONT_VARIABLES } from "@/lib/site-font-google";
import { publicBasePath } from "@/lib/site-domain";
import { parseLang, T } from "@/lib/translations";
import {
  contentPages,
  getPublicHotel,
  hotelFooterLine,
  navItems,
  siteHeaderEnabled,
} from "@/lib/website";
import type { WebsiteContent } from "@/lib/website";

import { GuestGaleriaHeader } from "./guest-galeria-header";
import { LanguageSwitcher } from "./language-switcher";
import { SiteHeaderGate } from "./site-header-gate";
import { SiteNav } from "./site-nav";

// Las fuentes self-hosted (Fraunces, Inter, …) se cargan en
// src/lib/site-font-google.ts y se aplican con SITE_FONT_VARIABLES abajo.
// El panel administrativo sigue con Geist (layout raíz), no se toca.

/** Primera imagen usable de la página de inicio (objeto imagen o carrusel). */
function coverImage(content: WebsiteContent): string | undefined {
  const home = contentPages(content)[0];
  for (const obj of home?.canvas.objects ?? []) {
    if (obj.type === "image" && obj.url && isValidPhotoUrl(obj.url)) return obj.url;
    if (obj.type === "carousel") {
      const first = obj.images?.find((img) => isValidPhotoUrl(img.url));
      if (first) return first.url;
    }
  }
  return undefined;
}

/** Primer texto visible de la página de inicio, limpio y recortado para SEO/OG. */
function siteDescription(content: WebsiteContent): string | undefined {
  const home = contentPages(content)[0];
  const obj = (home?.canvas.objects ?? []).find(
    (o) => o.type === "text" && o.text?.trim(),
  );
  const raw = obj?.text?.replace(/[#>*`_]/g, " ").replace(/\s+/g, " ").trim();
  if (!raw) return undefined;
  return raw.length > 160 ? `${raw.slice(0, 157).trimEnd()}…` : raw;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  let hotel: Awaited<ReturnType<typeof getPublicHotel>>;
  try {
    hotel = await getPublicHotel(slug);
  } catch {
    return { title: "Hotel" };
  }

  const description =
    siteDescription(hotel.content) ??
    `${hotel.name}: sitio web oficial y reservas online.`;
  const cover = coverImage(hotel.content);

  return {
    title: hotel.name,
    description,
    openGraph: {
      title: hotel.name,
      description,
      type: "website",
      ...(cover ? { images: [{ url: cover }] } : {}),
    },
  };
}

export default async function HotelLayout({
  params,
  children,
}: {
  params: Promise<{ slug: string }>;
  children: React.ReactNode;
}) {
  const { slug } = await params;
  const hotel = await getPublicHotel(slug);

  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get("lang")?.value);
  const t = T[lang];

  const themeStyle = {
    "--site-primary": hotel.content.theme.primary,
    "--site-accent": hotel.content.theme.accent,
    "--site-background": hotel.content.theme.background,
    "--site-text": hotel.content.theme.text,
    backgroundColor: "var(--site-background)",
    color: "var(--site-text)",
    fontFamily:
      hotel.content.theme.font === "serif"
        ? 'var(--font-fraunces), Georgia, "Times New Roman", serif'
        : undefined,
  } as React.CSSProperties;

  const pages = navItems(hotel.content);
  const homeSlug = contentPages(hotel.content)[0]?.slug;

  const basePath = await publicBasePath(slug);
  const galeriaStyle = guestScreensOf(hotel.content)?.style === "galeria";
  const legalComplete = legalDataComplete(hotel.legal);
  const termsComplete = legalTermsComplete(hotel.settings, hotel.legal);
  const footerAddress =
    typeof hotel.settings.legal_address === "string" && hotel.settings.legal_address.trim()
      ? hotel.settings.legal_address.trim()
      : null;
  const footerEmail =
    (typeof hotel.settings.legal_email === "string" && hotel.settings.legal_email.trim()) ||
    hotel.contact?.email ||
    null;
  const footerPhone = hotel.contact?.phone?.trim() || null;
  const footerWhatsapp = hotel.contact?.whatsapp?.trim() || null;
  const footerArea = lang === "en" ? "Administration" : "Administración";
  const footerInfo = (
    <>
      <p>{hotelFooterLine(hotel.name, new Date().getFullYear(), slug)}</p>
      {footerAddress && <p className="mt-1">{footerAddress}</p>}
      {(footerEmail || footerPhone || footerWhatsapp) && (
        <p className="mt-1">
          {lang === "en" ? "Questions and complaints" : "Consultas y reclamos"} · {footerArea}:{" "}
          {footerEmail ? (
            <a href={`mailto:${footerEmail}`} className="underline">
              {footerEmail}
            </a>
          ) : footerPhone ? (
            <a href={`tel:${footerPhone.replace(/[^\d+]/g, "")}`} className="underline">
              {footerPhone}
            </a>
          ) : (
            <a
              href={`https://wa.me/${(footerWhatsapp ?? "").replace(/\D/g, "")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              {footerWhatsapp}
            </a>
          )}
        </p>
      )}
      <p className="mt-1">
        <Link href={`${basePath}/arrepentimiento`} className="underline hover:opacity-80">
          {lang === "en" ? "Withdrawal button" : "Botón de arrepentimiento"}
        </Link>
      </p>
      {(legalComplete || termsComplete) && (
        <p className="mt-1 flex flex-wrap justify-center gap-x-3 gap-y-1">
          {legalComplete && (
            <Link href={`${basePath}/privacidad`} className="underline hover:opacity-80">
              {lang === "en" ? "Privacy policy" : "Política de privacidad"}
            </Link>
          )}
          {termsComplete && (
            <Link href={`${basePath}/terminos`} className="underline hover:opacity-80">
              {lang === "en" ? "Terms and conditions" : "Términos y condiciones"}
            </Link>
          )}
        </p>
      )}
    </>
  );

  const hotelNameLink = (
    <Link
      href={basePath || "/"}
      className="text-lg font-semibold tracking-tight text-[var(--site-primary)]"
    >
      {hotel.name}
    </Link>
  );

  const header = (
    <header className="sticky top-0 z-10 border-b border-stone-200/70 bg-[var(--site-background)]/90 backdrop-blur">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-3.5">
        {hotelNameLink}
        {pages.length > 1 && <SiteNav basePath={basePath} pages={pages} homeSlug={homeSlug} />}
        <div className="flex items-center gap-3">
          <LanguageSwitcher lang={lang} />
          <Link
            href={`/h/${slug}/reservar`}
            className="rounded-lg bg-[var(--site-primary)] px-4 py-1.5 text-sm font-medium text-white transition-colors hover:opacity-90"
          >
            {t.reservar}
          </Link>
        </div>
      </div>
    </header>
  );

  // Portal del huésped (mi-estadia/checkin): SIN encabezado del sitio; la
  // franja de bienvenida de Mi Estadía lleva el nombre del hotel y el
  // selector de idioma (ver SiteHeaderGate).

  return (
    <div className={`${SITE_FONT_VARIABLES} flex min-h-dvh flex-col`} style={themeStyle}>
      {/* Botón de arrepentimiento (Disp. 954/2025 art. 1): línea fina arriba
          del encabezado, visible al entrar también en celular y aunque el
          hotel no tenga datos legales cargados. */}
      <div className="bg-[var(--site-primary)] px-4 py-1 text-center text-xs">
        <Link href={`${basePath}/arrepentimiento`} className="text-white underline hover:opacity-85">
          {lang === "en" ? "Withdrawal button" : "Botón de arrepentimiento"}
        </Link>
      </div>
      <SiteHeaderGate
        enabled={siteHeaderEnabled(hotel.content)}
        galeriaHeader={
          galeriaStyle ? (
            <GuestGaleriaHeader hotelName={hotel.name} lang={lang} homeHref={basePath || "/"} />
          ) : undefined
        }
      >
        {header}
      </SiteHeaderGate>

      <main className="flex-1">{children}</main>

      {galeriaStyle && hotel.contact?.whatsapp ? (
        <footer className="guest-galeria-footer px-6 py-5 text-center">
          <a
            href={`https://wa.me/${hotel.contact.whatsapp.replace(/\D/g, "")}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-semibold text-white hover:underline"
          >
            WhatsApp {hotel.contact.whatsapp}
          </a>
          <div className="mt-2 text-xs text-white/70">{footerInfo}</div>
        </footer>
      ) : (
        <footer className="border-t border-stone-200/70 bg-[var(--site-background)] px-6 py-6 text-center text-xs text-stone-500">
          {footerInfo}
        </footer>
      )}
    </div>
  );
}
