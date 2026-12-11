"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const ITEMS = [
  { href: "/admin", label: "Resumen", exact: true },
  { href: "/admin/hoteles", label: "Hoteles", exact: false },
  { href: "/admin/usuarios", label: "Usuarios", exact: false },
  { href: "/admin/auditoria", label: "Auditoría", exact: false },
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
        ? "bg-stone-900 text-white"
        : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
    }`;

  return (
    <>
      <aside className="fixed bottom-0 left-0 top-14 z-30 hidden w-60 flex-col border-r border-stone-200 bg-white lg:flex">
        <nav aria-label="Administración global" className="flex-1 space-y-1 px-3 py-4">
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
          <label className="text-xs font-medium text-stone-600" htmlFor="platform-hotel-switch">
            Entrar al panel de un hotel
          </label>
          <select
            id="platform-hotel-switch"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) router.push(`/dashboard/${e.target.value}/calendar`);
            }}
            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2 py-2 text-sm outline-none focus:border-stone-900"
          >
            <option value="" disabled>
              Elegí un hotel…
            </option>
            {hotels.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </div>
      </aside>

      <div className="sticky top-14 z-20 border-b border-stone-200 bg-white lg:hidden">
        <nav aria-label="Administración global" className="flex gap-1 overflow-x-auto px-3 py-2">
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
