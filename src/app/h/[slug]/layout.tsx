import Link from "next/link";

import { getPublicHotel } from "@/lib/website";

export default async function HotelLayout({
  params,
  children,
}: {
  params: Promise<{ slug: string }>;
  children: React.ReactNode;
}) {
  const { slug } = await params;
  const hotel = await getPublicHotel(slug);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-6 py-3">
          <Link href={`/h/${slug}`} className="font-semibold tracking-tight">
            {hotel.name}
          </Link>
          <a
            href="#rooms"
            className="rounded-lg bg-stone-900 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-stone-700"
          >
            Reservar
          </a>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-stone-200 px-6 py-4 text-center text-xs text-stone-500">
        {hotel.name} · datos ficticios de demostración
      </footer>
    </div>
  );
}
