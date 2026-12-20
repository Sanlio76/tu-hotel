import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { publicBasePath } from "@/lib/site-domain";
import { parseLang, type Lang } from "@/lib/translations";
import {
  contentPages,
  getAvailability,
  getPublicCategories,
  getPublicHotel,
  pageBySlug,
} from "@/lib/website";

import { SiteCanvas } from "./site-block";

/**
 * Renderiza una página del sitio público (inicio u otra página).
 * `pageSlug` undefined → primera página (inicio); si no existe → 404.
 */
export async function renderSitePage(
  slug: string,
  pageSlug: string | undefined,
  searchParams: Promise<{
    checkin?: string;
    checkout?: string;
    error?: string;
    ok?: string;
    code?: string;
    t?: string;
  }>,
) {
  const { checkin, checkout, error, ok, code, t } = await searchParams;

  const cookieStore = await cookies();
  const lang: Lang = parseLang(cookieStore.get("lang")?.value);

  const hotel = await getPublicHotel(slug);
  const categories = await getPublicCategories(hotel.id);

  const allPages = contentPages(hotel.content);
  const page = pageSlug ? pageBySlug(hotel.content, pageSlug) : allPages[0];
  if (!page) notFound();

  const pages = allPages.map((p) => ({ slug: p.slug, title: p.title }));
  const basePath = await publicBasePath(slug);

  const hasDates = Boolean(checkin && checkout);
  const availability = hasDates
    ? await getAvailability(hotel.id, checkin!, checkout!)
    : [];
  const availabilityByCategory = new Map(
    availability.map((row) => [row.category_id, row]),
  );

  const canvas = page.canvas;

  return (
    <SiteCanvas
      hotelName={hotel.name}
      hotelId={hotel.id}
      slug={slug}
      lang={lang}
      categories={categories}
      availabilityByCategory={availabilityByCategory}
      checkin={checkin}
      checkout={checkout}
      error={error}
      ok={ok}
      width={canvas.width}
      height={canvas.height}
      background={canvas.background}
      objects={canvas.objects}
      pages={pages}
      activeSlug={page.slug}
      basePath={basePath}
      contact={hotel.contact}
      timezone={hotel.timezone}
      code={code}
      bookingToken={t}
    />
  );
}
