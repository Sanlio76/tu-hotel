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

  const links = [
    { href: `/h/${slug}`, label: "Inicio" },
    { href: `/h/${slug}/habitaciones`, label: "Habitaciones" },
    { href: `/h/${slug}/servicios`, label: "Servicios" },
    { href: `/h/${slug}/galeria`, label: "Galería" },
    { href: `/h/${slug}/contacto`, label: "Contacto" },
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-6 py-3">
          <Link href={`/h/${slug}`} className="font-semibold tracking-tight">
            {hotel.name}
          </Link>
          <nav className="flex flex-wrap items-center gap-4 text-sm text-stone-600">
            {links.map((link) => (
              <Link key={link.href} href={link.href} className="hover:text-stone-900">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-stone-200 px-6 py-4 text-center text-xs text-stone-500">
        {hotel.name} · datos ficticios de demostración
      </footer>
    </div>
  );
}
