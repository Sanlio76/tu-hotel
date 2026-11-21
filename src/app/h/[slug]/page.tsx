import Image from "next/image";
import Link from "next/link";

import { getPublicHotel } from "@/lib/website";

export const instant = false;

export default async function HotelHomePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const hotel = await getPublicHotel(slug);
  const hero = hotel.content.gallery[0];

  return (
    <div>
      <section className="relative overflow-hidden bg-stone-900 text-white">
        {hero ? (
          <Image
            src={hero.url}
            alt={hero.alt}
            fill
            priority
            className="object-cover opacity-40"
            sizes="100vw"
          />
        ) : null}
        <div className="relative mx-auto flex w-full max-w-5xl flex-col gap-4 px-6 py-24">
          <h1 className="text-4xl font-semibold tracking-tight">{hotel.name}</h1>
          {hotel.content.tagline ? (
            <p className="max-w-xl text-lg text-stone-200">{hotel.content.tagline}</p>
          ) : null}
          <div>
            <Link
              href={`/h/${slug}/habitaciones`}
              className="inline-block rounded-lg bg-amber-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-amber-500"
            >
              Ver habitaciones
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-5xl px-6 py-12">
        {hotel.content.description ? (
          <p className="max-w-2xl text-stone-600">{hotel.content.description}</p>
        ) : null}

        {hotel.content.services.length > 0 ? (
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {hotel.content.services.slice(0, 3).map((service) => (
              <div
                key={service.title}
                className="rounded-xl border border-stone-200 bg-white p-5"
              >
                <h3 className="font-medium">{service.title}</h3>
                <p className="mt-1 text-sm text-stone-600">{service.description}</p>
              </div>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
