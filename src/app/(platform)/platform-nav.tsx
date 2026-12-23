"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { signOut } from "@/app/(app)/actions";
import { SearchSelect } from "@/components/ui/search-select";

const ITEMS = [
  { href: "/admin", label: "Resumen", exact: true },
  { href: "/admin/hoteles", label: "Hoteles", exact: false },
  { href: "/admin/usuarios", label: "Usuarios", exact: false },
  { href: "/admin/agenda", label: "Agenda", exact: false },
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
  const [menuOpen, setMenuOpen] = useState(false);

  const isActive = (item: (typeof ITEMS)[number]) =>
    item.exact ? pathname === item.href : pathname.startsWith(item.href);

  const linkClass = (active: boolean) =>
    `whitespace-nowrap rounded-[var(--adm-radius-btn,12px)] px-3 py-2 text-sm font-bold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
      active
        ? "bg-[var(--adm-accent,#134E48)] text-white"
        : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
    }`;

  const hotelSelector = (id: string) => (
    <SearchSelect
      id={id}
      label="Entrar al panel de un hotel"
      placeholder="Elegí un hotel…"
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
  );

  return (
    <>
      <aside className="fixed bottom-0 left-0 top-14 z-30 hidden w-60 flex-col border-r border-[var(--adm-line,#E4E4DF)] bg-white lg:flex">
        <nav aria-label="Administración global" className="flex-1 space-y-1 px-3 py-4">
          {ITEMS.map((item) => (
            <Link key={item.href} href={item.href} className={`${linkClass(isActive(item))} block`}>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-[var(--adm-line,#E4E4DF)] p-3">{hotelSelector("platform-hotel-switch")}</div>
      </aside>

      <div className="sticky top-14 z-20 border-b border-[var(--adm-line,#E4E4DF)] bg-white lg:hidden">
        <button
          type="button"
          aria-label="Abrir menú"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(true)}
          className="flex min-h-11 w-full items-center gap-2 px-4 text-sm font-bold text-[var(--adm-ink,#1C2624)]"
        >
          <span aria-hidden="true">☰</span> Menú
        </button>
      </div>

      {menuOpen && (
        <div role="dialog" aria-modal="true" aria-label="Menú" className="fixed inset-0 z-50 overflow-y-auto bg-[var(--adm-bg,#F7F7F5)] p-4 lg:hidden">
          <div className="mb-4 flex items-start gap-3">
            <button
              type="button"
              aria-label="Cerrar menú"
              onClick={() => setMenuOpen(false)}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--adm-radius-btn,12px)] border border-[var(--adm-line,#E4E4DF)] bg-white text-lg font-bold"
            >
              ‹
            </button>
            <div>
              <p className="adm-display text-2xl leading-tight font-extrabold text-[var(--adm-ink,#1C2624)]">
                tuhotel
              </p>
              <p className="text-[13px] text-[var(--adm-muted,#5C6663)]">Administración global</p>
            </div>
          </div>

          <nav aria-label="Administración global" className="space-y-2">
            {ITEMS.map((item) => {
              const active = isActive(item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-[var(--adm-primary-h,56px)] items-center rounded-[var(--adm-radius-card,18px)] border px-4 text-base font-bold shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                    active
                      ? "border-[var(--adm-accent,#134E48)] bg-[var(--adm-accent-soft,#E7EFED)] text-[var(--adm-accent,#134E48)]"
                      : "border-[var(--adm-line,#E4E4DF)] bg-[var(--adm-surface,#FFFFFF)] text-[var(--adm-ink,#1C2624)]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="mt-5">{hotelSelector("platform-hotel-switch-mobile")}</div>

          <div className="mt-6 space-y-2">
            <Link
              href="/account/security"
              className="inline-flex min-h-11 items-center text-sm font-bold text-[var(--adm-accent,#134E48)] underline-offset-2 hover:underline"
            >
              Seguridad
            </Link>
            <form action={signOut}>
              <button
                type="submit"
                className="inline-flex min-h-11 items-center text-sm font-bold text-[var(--adm-muted,#5C6663)] underline-offset-2 hover:underline"
              >
                Salir
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
