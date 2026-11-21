import Image from "next/image";

import { getPublicHotel } from "@/lib/website";

export const instant = false;

export default async function HotelGalleryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const hotel = await getPublicHotel(slug);

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-12">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Galería</h1>
        <p className="text-stone-600">Un vistazo a {hotel.name}.</p>
      </header>

      {hotel.content.gallery.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
          Próximamente.
        </p>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {hotel.content.gallery.map((image) => (
            <li
              key={image.url}
              className="relative aspect-[3/2] overflow-hidden rounded-xl border border-stone-200 bg-stone-100"
            >
              <Image
                src={image.url}
                alt={image.alt}
                fill
                className="object-cover"
                sizes="(max-width: 640px) 100vw, 50vw"
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
