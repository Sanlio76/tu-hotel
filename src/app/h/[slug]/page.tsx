import { cookies } from "next/headers";

import {
  getAvailability,
  getPublicCategories,
  getPublicHotel,
} from "@/lib/website";
import { parseLang, type Lang } from "@/lib/translations";

import { SiteBlock } from "./site-block";

export const instant = false;

export default async function HotelHomePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    checkin?: string;
    checkout?: string;
    error?: string;
    ok?: string;
  }>;
}) {
  const { slug } = await params;
  const { checkin, checkout, error, ok } = await searchParams;

  const cookieStore = await cookies();
  const lang: Lang = parseLang(cookieStore.get("lang")?.value);

  const hotel = await getPublicHotel(slug);
  const categories = await getPublicCategories(hotel.id);

  const hasDates = Boolean(checkin && checkout);
  const availability = hasDates
    ? await getAvailability(hotel.id, checkin!, checkout!)
    : [];
  const availabilityByCategory = new Map(
    availability.map((row) => [row.category_id, row]),
  );

  return (
    <div>
      {hotel.content.blocks.map((block, i) => (
        <SiteBlock
          key={i}
          block={block}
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
        />
      ))}
    </div>
  );
}
