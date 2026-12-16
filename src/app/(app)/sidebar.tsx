"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { BrandLogo } from "@/components/brand-logo";
import { can, type PermissionGrant } from "@/lib/permissions";
import { isModuleEnabled } from "@/lib/hotel-modules";

import { signOut } from "./actions";
import { GlobalSearch } from "./global-search";

export type SidebarHotel = {
  hotelId: string;
  hotelName: string;
  permissions: PermissionGrant[];
  enabledModules: string[];
  modulesConfigured: boolean;
};

function SvgIcon({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

type Item = {
  key: string;
  label: string;
  module: string;
  action: string;
  icon: React.ReactNode;
  /**
   * Otro permiso que también muestra el ítem (sin depender de módulos), y
   * otras rutas viejas en las que el ítem se ve activo. Paquete 20:
   * «Alojamiento y tarifas» reúne Habitaciones (rooms) y Tarifas (rates).
   */
  orModule?: string;
  activeAlso?: string[];
};

function itemVisible(hotel: SidebarHotel, item: Item): boolean {
  return (
    (can(hotel.permissions, item.module, item.action) && isModuleEnabled(hotel, item.key)) ||
    (item.orModule !== undefined && can(hotel.permissions, item.orModule, item.action))
  );
}

function itemActive(item: Item, moduleKey: string | null): boolean {
  return moduleKey === item.key || (moduleKey !== null && (item.activeAlso ?? []).includes(moduleKey));
}

type Group = { label: string; items: Item[] };

const GROUPS: Group[] = [
  {
    label: "Operación",
    items: [
      {
        key: "calendar",
        label: "Calendario",
        module: "bookings",
        action: "view",
        icon: (
          <>
            <rect x="3" y="4" width="18" height="17" rx="2" />
            <path d="M8 2v4M16 2v4M3 9h18" />
          </>
        ),
      },
      {
        key: "bookings",
        label: "Reservas",
        module: "bookings",
        action: "view",
        icon: (
          <>
            <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
            <rect x="9" y="3" width="6" height="4" rx="1" />
            <path d="M9 12h6M9 16h6" />
          </>
        ),
      },
      {
        key: "reception",
        label: "Recepción",
        module: "reception",
        action: "view",
        icon: (
          <>
            <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
          </>
        ),
      },
      {
        key: "guests",
        label: "Huéspedes",
        module: "guests",
        action: "view",
        icon: (
          <>
            <rect x="2" y="5" width="20" height="14" rx="2" />
            <circle cx="8" cy="11" r="2" />
            <path d="M5 17c.8-1.4 4.2-1.4 5 0M14 9h5M14 13h4" />
          </>
        ),
      },
      {
        key: "novedades",
        label: "Novedades",
        module: "notes",
        action: "view",
        icon: (
          <>
            <rect x="5" y="3" width="14" height="18" rx="2" />
            <path d="M9 8h6M9 12h6M9 16h4" />
          </>
        ),
      },
    ],
  },
  {
    label: "Servicios",
    items: [
      {
        key: "housekeeping",
        label: "Limpieza",
        module: "housekeeping",
        action: "view",
        icon: <path d="M12 3l1.7 4.6 4.8 1.4-4.8 1.7L12 15.5l-1.7-4.8-4.8-1.7 4.8-1.4z" />,
      },
      {
        key: "maintenance",
        label: "Mantenimiento",
        module: "maintenance",
        action: "view",
        icon: (
          <path d="M14.7 6.3a4.2 4.2 0 0 0-5.8 5L4 16.4V20h3.6l4.9-4.9a4.2 4.2 0 0 0 5.8-5L15.7 12l-2.5-.7-.7-2.5z" />
        ),
      },
      {
        key: "rooms",
        label: "Alojamiento y tarifas",
        module: "rooms",
        action: "view",
        orModule: "rates",
        activeAlso: ["rates"],
        icon: (
          <>
            <path d="M2 10v10M22 10v10M2 10h20M4 10V5h16v5" />
            <path d="M7 15h3M14 15h3" />
          </>
        ),
      },
    ],
  },
  {
    label: "Gestión",
    items: [
      {
        key: "comercio",
        label: "Comercio",
        module: "pos",
        action: "view",
        icon: (
          <>
            <path d="M6 7h12l1 13H5L6 7Z" />
            <path d="M9 7a3 3 0 0 1 6 0" />
          </>
        ),
      },
      {
        key: "agenda",
        label: "Agenda",
        module: "agenda",
        action: "view",
        icon: (
          <>
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M3 10h18M8 3v4M16 3v4" />
            <path d="M12 13l.9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3z" />
          </>
        ),
      },
      {
        key: "reports",
        label: "Reportes",
        module: "reports",
        action: "view",
        icon: (
          <>
            <path d="M3 3v18h18" />
            <path d="M8 17v-5M13 17V8M18 17v-3" />
          </>
        ),
      },
      {
        key: "website",
        label: "Sitio web",
        module: "website",
        action: "view",
        icon: (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
          </>
        ),
      },
      {
        key: "portal",
        label: "Portal del huésped",
        module: "settings",
        action: "view",
        icon: (
          <>
            <rect x="7" y="2.5" width="10" height="19" rx="2" />
            <path d="M10.5 18.5h3" />
          </>
        ),
      },
      {
        key: "settings",
        label: "Configuración",
        module: "settings",
        action: "view",
        icon: (
          <>
            <circle cx="12" cy="12" r="3" />
            <path d="M12 2.5V6M12 18v3.5M2.5 12H6M18 12h3.5M5 5l2.5 2.5M16.5 16.5L19 19M19 5l-2.5 2.5M7.5 16.5L5 19" />
          </>
        ),
      },
      {
        key: "team",
        label: "Equipo",
        module: "staff",
        action: "manage",
        icon: (
          <>
            <circle cx="9" cy="8" r="3.2" />
            <path d="M2.8 20a6.2 6.2 0 0 1 12.4 0" />
            <path d="M16.4 5.2a3.2 3.2 0 0 1 0 6.4M18 14.4a6.2 6.2 0 0 1 3.2 5.6" />
          </>
        ),
      },
    ],
  },
];

const bellIcon = (
  <>
    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
    <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
  </>
);

const shieldIcon = <path d="M12 3l7 3v5c0 4.4-3 7.4-7 9-4-1.6-7-4.6-7-9V6z" />;

const lockIcon = (
  <>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </>
);

export function Sidebar({
  hotels,
  isPlatformAdmin,
  unread,
  userName,
}: {
  hotels: SidebarHotel[];
  isPlatformAdmin: boolean;
  unread: number;
  userName: string;
}) {
  const pathname = usePathname();
  const router = useRouter();

  // Preferencia de menú expandido en localStorage (sin costo de hidratación:
  // el servidor asume contraído y el cliente lee el store externo).
  const storedExpanded = useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener("storage", onStoreChange);
      return () => window.removeEventListener("storage", onStoreChange);
    },
    () => {
      try {
        const cookie = document.cookie.match(
          /(?:^|;\s*)sidebar-expanded=(1|0)(?:;|$)/,
        );
        if (cookie) return cookie[1] === "1";
        return window.localStorage.getItem("sidebar-expanded") === "1";
      } catch {
        return false;
      }
    },
    () => false,
  );
  const [expandedOverride, setExpandedOverride] = useState<boolean | null>(null);
  const expanded = expandedOverride ?? storedExpanded;

  // Grupos plegables (persistidos): ayudan cuando el menú tiene muchos ítems.
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => {
    try {
      const raw = window.localStorage.getItem("sidebar-collapsed-groups");
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  });

  function toggleGroup(label: string) {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      try {
        window.localStorage.setItem(
          "sidebar-collapsed-groups",
          JSON.stringify([...next]),
        );
      } catch {
        // Sin persistencia: el estado vive solo en esta sesión.
      }
      return next;
    });
  }

  function toggleExpanded() {
    const next = !expanded;
    setExpandedOverride(next);
    // El layout resuelve el padding por CSS desde este atributo del contenedor.
    document
      .querySelector("[data-sidebar]")
      ?.setAttribute("data-sidebar", next ? "expanded" : "collapsed");
    try {
      document.cookie = `sidebar-expanded=${next ? "1" : "0"}; path=/; max-age=31536000; SameSite=Lax`;
    } catch {
      // Sin cookies disponibles: alcanza el atributo en esta sesión.
    }
    try {
      window.localStorage.setItem("sidebar-expanded", next ? "1" : "0");
    } catch {
      // Sin persistencia disponible: el estado vive solo en esta sesión.
    }
  }

  const match = pathname.match(/^\/dashboard\/([^/]+)(?:\/([^/]+))?/);
  const hotelId = match?.[1] ?? null;
  const moduleKey = match?.[2] ?? null;
  const hotel = hotels.find((h) => h.hotelId === hotelId) ?? null;

  function changeHotel(id: string) {
    router.push(`/dashboard/${id}/calendar`);
  }

  const renderItem = (item: Item, active: boolean) => (
    <Link
      key={item.key}
      href={`/dashboard/${hotelId}/${item.key}`}
      title={item.label}
      className={`flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
        active
          ? "bg-brand-50 text-brand-900"
          : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
      }`}
    >
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
          active ? "bg-brand-700 text-white" : "bg-brand-50 text-brand-700"
        }`}
      >
        <SvgIcon className="h-5 w-5">{item.icon}</SvgIcon>
      </span>
      <span
        className={
          expanded
            ? "whitespace-nowrap"
            : "hidden whitespace-nowrap group-hover:inline"
        }
      >
        {item.label}
      </span>
    </Link>
  );

  return (
    <>
      {/* Barra superior */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between gap-4 bg-brand-900 px-4 text-white sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/dashboard" className="shrink-0">
            <BrandLogo variant="dark" size="sm" />
          </Link>
          <span className="hidden h-5 w-px bg-white/20 sm:block" />
          {hotels.length > 0 && (
            <div className="min-w-0">
              {hotels.length > 1 ? (
                <select
                  value={hotelId ?? ""}
                  onChange={(e) => changeHotel(e.target.value)}
                  className="w-full max-w-[220px] truncate rounded-lg border border-white/20 bg-brand-800 px-2 py-1 text-sm text-white outline-none focus:border-accent-600"
                >
                  {hotels.map((h) => (
                    <option key={h.hotelId} value={h.hotelId}>
                      {h.hotelName}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="truncate text-sm font-medium text-white/90">
                  {hotels[0].hotelName}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <GlobalSearch hotelId={hotelId} />
          <Link
            href="/dashboard/notifications"
            className="relative rounded-lg p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            aria-label={unread > 0 ? `Notificaciones (${unread} sin leer)` : "Notificaciones"}
            title={unread > 0 ? `Notificaciones (${unread} sin leer)` : "Notificaciones"}
          >
            <SvgIcon className="h-5 w-5">{bellIcon}</SvgIcon>
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-500 px-1 text-[10px] font-semibold text-brand-900">
                {unread}
              </span>
            )}
          </Link>
          {isPlatformAdmin && (
            <Link
              href="/admin"
              className="rounded-lg p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Administración global"
              title="Administración global"
            >
              <SvgIcon className="h-5 w-5">{shieldIcon}</SvgIcon>
            </Link>
          )}
          <Link
            href="/account/security"
            className="rounded-lg p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Seguridad"
            title="Seguridad"
          >
            <SvgIcon className="h-5 w-5">{lockIcon}</SvgIcon>
          </Link>
          <span className="hidden max-w-[160px] truncate text-sm text-white/80 md:inline">
            {userName}
          </span>
          <form action={signOut}>
            <button
              type="submit"
              className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-medium text-white/90 transition-colors hover:bg-white/10"
            >
              Salir
            </button>
          </form>
        </div>
      </header>

      {/* Menú lateral (auto-ocultable: se expande al pasar el mouse) */}
      <aside data-app-sidebar className="group fixed bottom-0 left-0 top-14 z-30 hidden w-16 flex-col overflow-y-auto overflow-x-hidden border-r border-stone-200 bg-white transition-all duration-150 [scrollbar-color:#d6d3d1_transparent] [scrollbar-width:thin] hover:w-64 hover:shadow-lg lg:flex">
        <nav className="flex-1 px-2 py-4">
          {hotel ? (
            GROUPS.map((group) => {
              const items = group.items.filter((item) => itemVisible(hotel, item));
              if (items.length === 0) return null;
              const groupCollapsed = collapsedGroups.has(group.label);
              return (
                <div key={group.label} className="mb-5">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.label)}
                    aria-expanded={!groupCollapsed}
                    title={groupCollapsed ? `Desplegar ${group.label}` : `Plegar ${group.label}`}
                    className={`w-full px-3 pb-2 text-left text-[11px] font-semibold uppercase tracking-wider text-stone-400 transition-colors hover:text-stone-600 ${
                      expanded ? "block whitespace-nowrap" : "hidden whitespace-nowrap group-hover:block"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className={`h-3 w-3 transition-transform ${groupCollapsed ? "" : "rotate-90"}`}
                        aria-hidden="true"
                      >
                        <path d="m9 6 6 6-6 6" />
                      </svg>
                      {group.label}
                    </span>
                  </button>
                  {!(groupCollapsed && expanded) && (
                    <ul className="space-y-1">
                      {items.map((item) => renderItem(item, itemActive(item, moduleKey)))}
                    </ul>
                  )}
                </div>
              );
            })
          ) : (
            <p className="px-1 text-sm text-stone-500">
              {hotels.length > 0 ? "—" : "—"}
            </p>
          )}
        </nav>
        <div className="border-t border-stone-200 p-2">
          <button
            type="button"
            onClick={toggleExpanded}
            aria-expanded={expanded}
            aria-label={expanded ? "Contraer menú lateral" : "Expandir menú lateral"}
            title={expanded ? "Contraer menú" : "Expandir menú"}
            className="flex w-full items-center justify-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`h-4 w-4 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`}
              aria-hidden="true"
            >
              <path d="m9 6 6 6-6 6" />
            </svg>
            <span className={expanded ? "" : "hidden group-hover:inline"}>
              {expanded ? "Contraer" : "Expandir"}
            </span>
          </button>
        </div>
      </aside>

      {/* Navegación móvil */}
      <div className="sticky top-14 z-20 border-b border-stone-200 bg-white lg:hidden">
        {hotel && (
          <nav className="flex gap-1 overflow-x-auto px-3 py-2">
            {GROUPS.flatMap((g) => g.items)
              .filter((item) => itemVisible(hotel, item))
              .map((item) => {
                const active = itemActive(item, moduleKey);
                return (
                  <Link
                    key={item.key}
                    href={`/dashboard/${hotelId}/${item.key}`}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      active ? "bg-brand-800 text-white" : "bg-stone-100 text-stone-600"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
          </nav>
        )}
      </div>
    </>
  );
}
