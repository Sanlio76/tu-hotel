import Link from "next/link";
import { cookies } from "next/headers";

import { publicBasePath } from "@/lib/site-domain";
import { parseLang, T } from "@/lib/translations";
import { contentPages, getPublicHotel } from "@/lib/website";

import { LanguageSwitcher } from "./language-switcher";
import { SiteNav } from "./site-nav";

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
        ? 'Georgia, "Times New Roman", serif'
        : undefined,
  } as React.CSSProperties;

  const pages = contentPages(hotel.content).map((page) => ({
    slug: page.slug,
    title: page.title,
  }));

  const basePath = await publicBasePath(slug);

  return (
    <div className="flex min-h-dvh flex-col" style={themeStyle}>
      <header className="sticky top-0 z-10 border-b border-stone-200/70 bg-[var(--site-background)]/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-3.5">
          <Link
            href={basePath || "/"}
            className="text-lg font-semibold tracking-tight text-[var(--site-primary)]"
          >
            {hotel.name}
          </Link>
          {pages.length > 1 && <SiteNav basePath={basePath} pages={pages} />}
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

      <main className="flex-1">{children}</main>

      <footer className="border-t border-stone-200/70 bg-[var(--site-background)] px-6 py-6 text-center text-xs text-stone-500">
        {hotel.name} · datos ficticios de demostración
      </footer>
    </div>
  );
}
