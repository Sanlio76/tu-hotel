"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { SearchSelect } from "@/components/ui/search-select";

const ITEMS = [
  { href: "/admin", label: "Resumen", exact: true },
  { href: "/admin/hoteles", label: "Hoteles", exact: false },
  { href: "/admin/usuarios", label: "Usuarios", exact: false },
  { href: "/admin/agenda", label: "Agenda", exact: false },
  { href: "/admin/auditoria", label: "AuditorÃ­a", exact: false },
  { href: "/admin/sistema", label: "Sistema", exact: false },
];

export function PlatformNav({
  hotels,
}: {
  hotels: Array<{ id: string; name: string }>;
}) {
  const pathname = usePathname() ?? "";
  const router = useRouter();

  const linkClass = (active: boolean) =>
    `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      active
        ? "bg-brand-800 text-white"
        : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
    }`;

  return (
    <>
      <aside className="fixed bottom-0 left-0 top-14 z-30 hidden w-60 flex-col border-r border-stone-200 bg-white lg:flex">
        <nav aria-label="AdministraciÃ³n global" className="flex-1 space-y-1 px-3 py-4">
          {ITEMS.map((item) => {
            const active = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href} className={`${linkClass(active)} block`}>
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-stone-200 p-3">
          <SearchSelect
            id="platform-hotel-switch"
            label="Entrar al panel de un hotel"
            placeholder="ElegÃ­ un hotelâ€¦"
            aria-label="Entrar al panel de un hotel"
            options={hotels.map((h) => ({
              value: h.id,
              label: h.name,
              keywords: h.name,
            }))}
            onValueChange={(value) => {
              if (value) router.push(`/dashboard/${value}/calendar`);
            }}
          />
        </div>
      </aside>

      <div className="sticky top-14 z-20 border-b border-stone-200 bg-white lg:hidden">
        <nav aria-label="AdministraciÃ³n global" className="flex gap-1 overflow-x-auto px-3 py-2">
          {ITEMS.map((item) => {
            const active = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href} className={linkClass(active)}>
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </>
  );
}
