"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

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

const searchIcon = (
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m21 21-4.3-4.3" />
  </>
);

const logoutIcon = (
  <>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="m16 17 5-5-5-5M21 12H9" />
  </>
);

const menuIcon = (
  <>
    <path d="M4 7h16M4 12h16M4 17h10" />
  </>
);

const closeIcon = <path d="M6 6l12 12M18 6L6 18" />;

// --- Menú móvil compartido (botón en la franja o junto al título) ---
type AppMenuContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
  unread: number;
};

const AppMenuContext = createContext<AppMenuContextValue | null>(null);

export function AppMenuProvider({
  unread,
  children,
}: {
  unread: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [rawOpen, setRawOpen] = useState(false);
  const [openPath, setOpenPath] = useState(pathname);
  const setOpen = (next: boolean) => {
    if (next) setOpenPath(pathname);
    setRawOpen(next);
  };
  // Al cambiar de página el menú se cierra solo (también si la navegación
  // vino del buscador global): abierto solo vale en la ruta que lo abrió.
  const open = rawOpen && openPath === pathname;
  return (
    <AppMenuContext.Provider value={{ open, setOpen, unread }}>
      {children}
    </AppMenuContext.Provider>
  );
}

function useAppMenu(): AppMenuContextValue {
  const ctx = useContext(AppMenuContext);
  if (!ctx) throw new Error("AppMenuContext fuera de AppMenuProvider");
  return ctx;
}

/** Botón de menú para pantallas rediseñadas (junto al título, solo < lg). */
export function MobileMenuButton() {
  const { setOpen, unread } = useAppMenu();
  return (
    <button
      type="button"
      aria-label="Abrir menú"
      onClick={() => setOpen(true)}
      className="relative grid h-11 w-11 shrink-0 place-items-center rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] text-[var(--rec-ink,#1C2624)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 lg:hidden"
    >
      <SvgIcon className="h-5 w-5">{menuIcon}</SvgIcon>
      {unread > 0 ? (
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-[var(--rec-debt,#9A3B12)] ring-2 ring-white"
        />
      ) : null}
    </button>
  );
}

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
  const { open: menuOpen, setOpen: setMenuOpen } = useAppMenu();
  const pathname = usePathname();
  const router = useRouter();
  const closeMenuRef = useRef<HTMLButtonElement>(null);

  // Grupos plegables en escritorio (persistidos): el menú arranca abierto.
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

  // Preferencia de menú expandido (cookie del servidor + localStorage):
  // el servidor ya renderiza corrido si estaba expandida (sin salto).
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

  function toggleExpanded() {
    const next = !expanded;
    setExpandedOverride(next);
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
  const isReceptionRoot =
    hotelId !== null &&
    (pathname === `/dashboard/${hotelId}/reception` ||
      pathname.startsWith(`/dashboard/${hotelId}/reception/`));

  function changeHotel(id: string) {
    setMenuOpen(false);
    router.push(`/dashboard/${id}/inicio`);
  }

  // Menú a pantalla completa (celular): Escape y scroll del fondo bloqueado.
  useEffect(() => {
    if (!menuOpen) return;
    closeMenuRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen, setMenuOpen]);

  const visibleGroups = hotel
    ? GROUPS.map((group) => ({
        label: group.label,
        items: group.items.filter((item) => itemVisible(hotel, item)),
      })).filter((group) => group.items.length > 0)
    : [];

  const hotelSelector = (className: string) =>
    hotels.length > 1 ? (
      <select
        value={hotelId ?? ""}
        onChange={(e) => changeHotel(e.target.value)}
        aria-label="Hotel"
        className={className}
      >
        {hotels.map((h) => (
          <option key={h.hotelId} value={h.hotelId}>
            {h.hotelName}
          </option>
        ))}
      </select>
    ) : (
      <p className="truncate text-sm font-semibold text-[var(--rec-ink,#1C2624)]">
        {hotels[0]?.hotelName ?? "tuhotel"}
      </p>
    );

  const footerLinkClass =
    "flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-[11px] font-medium text-stone-600 outline-none transition-colors hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-brand-600/40";

  return (
    <>
      {/* Escritorio: lateral colapsable como antes (íconos, hover/foco
          expande, botón para fijarlo abierto) con la estética nueva */}
      <aside data-app-sidebar="" className="group fixed inset-y-0 left-0 z-30 hidden h-dvh w-16 flex-col overflow-x-hidden border-r border-[#E4E4DF] bg-white transition-all duration-150 [scrollbar-color:#d6d3d1_transparent] [scrollbar-width:thin] hover:w-[260px] hover:shadow-lg focus-within:w-[260px] lg:flex">
        <div className="px-3 pt-3 pb-2 group-hover:px-5 group-focus-within:px-5">
          <Link href="/dashboard" aria-label="tuhotel — Panel" className="inline-flex">
            <BrandLogo variant="light" size={expanded ? "md" : "sm"} showText={expanded} />
          </Link>
          <div className="mt-3 min-w-0">
            <div className={expanded ? "min-w-0" : "hidden group-hover:block group-focus-within:block"}>
              {hotelSelector(
                "w-full max-w-[220px] truncate rounded-lg border border-[#E4E4DF] bg-[#F7F7F5] px-2 py-1.5 text-sm font-medium text-[#1C2624] outline-none focus:border-[#134E48]",
              )}
            </div>
            <p
              className={`mt-1 truncate text-[13px] text-[var(--rec-muted,#5C6663)] ${expanded ? "" : "hidden group-hover:block group-focus-within:block"}`}
            >
              {userName}
            </p>
            {isPlatformAdmin ? (
              <Link
                href="/admin"
                aria-label="Administración global"
                title="Administración global"
                className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#134E48] underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-600/40"
              >
                <SvgIcon className="h-4 w-4 shrink-0">{shieldIcon}</SvgIcon>
                <span className={expanded ? "" : "hidden group-hover:inline group-focus-within:inline"}>
                  Administración global
                </span>
              </Link>
            ) : null}
          </div>
        </div>
        <nav aria-label="Módulos" className="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
          {hotel && (
            <ul className="mb-1 space-y-0.5">
              <li>
                <Link
                  href={`/dashboard/${hotelId}/inicio`}
                  title="Inicio"
                  aria-current={moduleKey === "inicio" ? "page" : undefined}
                  className={`flex items-center rounded-lg text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                    expanded
                      ? `gap-3 px-2.5 py-0 ${
                          moduleKey === "inicio"
                            ? "bg-[#E7EFED] font-semibold text-[#134E48]"
                            : "text-stone-700 hover:bg-stone-50 hover:text-stone-900"
                        }`
                      : `justify-center px-0 py-0 group-hover:bg-[#E7EFED] group-focus-within:bg-[#E7EFED] ${
                          moduleKey === "inicio"
                            ? "font-semibold text-[#134E48]"
                            : "text-stone-600 group-hover:hover:bg-stone-50 hover:text-stone-900"
                        }`
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      moduleKey === "inicio"
                        ? "bg-[#134E48] text-white"
                        : "bg-[#E7EFED] text-[#134E48]"
                    }`}
                  >
                    <SvgIcon className="h-5 w-5">
                      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                      <path d="M9 22V12h6v10" />
                    </SvgIcon>
                  </span>
                  <span
                    className={
                      expanded ? "whitespace-nowrap" : "hidden whitespace-nowrap group-hover:inline group-focus-within:inline"
                    }
                  >
                    Inicio
                  </span>
                </Link>
              </li>
            </ul>
          )}
          {hotel ? (
            visibleGroups.map((group) => {
              const groupCollapsed = collapsedGroups.has(group.label);
              return (
                <div key={group.label} className="mb-1">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.label)}
                    aria-expanded={!groupCollapsed}
                    title={groupCollapsed ? `Desplegar ${group.label}` : `Plegar ${group.label}`}
                    className={`w-full items-center gap-1 px-3 pt-4 pb-2 text-left text-[11px] font-semibold tracking-wider text-stone-400 uppercase outline-none transition-colors hover:text-stone-600 focus-visible:ring-2 focus-visible:ring-brand-600/40 ${expanded ? "flex" : "hidden group-hover:flex group-focus-within:flex"}`}
                  >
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
                  </button>
                  {!(groupCollapsed && expanded) ? (
                    <ul className="space-y-0.5">
                      {group.items.map((item) => {
                        const active = itemActive(item, moduleKey);
                        return (
                          <li key={item.key}>
                            <Link
                              href={`/dashboard/${hotelId}/${item.key}`}
                              title={item.label}
                              aria-current={active ? "page" : undefined}
                              className={`flex items-center rounded-lg text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                                expanded
                                  ? `gap-3 px-2.5 py-0 ${
                                      active
                                        ? "bg-[#E7EFED] font-semibold text-[#134E48]"
                                        : "text-stone-700 hover:bg-stone-50 hover:text-stone-900"
                                    }`
                                  : `justify-center px-0 py-0 group-hover:bg-[#E7EFED] group-focus-within:bg-[#E7EFED] ${
                                      active
                                        ? "font-semibold text-[#134E48]"
                                        : "text-stone-600 group-hover:hover:bg-stone-50 group-focus-within:hover:bg-stone-50 hover:text-stone-900"
                                    }`
                              }`}
                            >
                              <span
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                  active
                                    ? "bg-[#134E48] text-white"
                                    : "bg-[#E7EFED] text-[#134E48]"
                                }`}
                              >
                                <SvgIcon className="h-5 w-5">{item.icon}</SvgIcon>
                              </span>
                              <span
                                className={
                                  expanded ? "whitespace-nowrap" : "hidden whitespace-nowrap group-hover:inline group-focus-within:inline"
                                }
                              >
                                {item.label}
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </div>
              );
            })
          ) : (
            <p className="px-1 text-sm text-stone-500">—</p>
          )}
        </nav>
        <div className="shrink-0 border-t border-stone-200 px-2 py-1.5">
          <button
            type="button"
            onClick={toggleExpanded}
            aria-expanded={expanded}
            aria-label={expanded ? "Contraer menú lateral" : "Expandir menú lateral"}
            title={expanded ? "Contraer menú" : "Expandir menú"}
            className="flex w-full items-center justify-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-stone-600 outline-none transition-colors hover:bg-stone-100 hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-brand-600/40"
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
            <span className={expanded ? "" : "hidden group-hover:inline group-focus-within:inline"}>
              {expanded ? "Contraer" : "Expandir"}
            </span>
          </button>
        </div>
        <div
          className={`shrink-0 border-t border-[#E4E4DF] px-2 py-1.5 ${
            expanded
              ? "grid grid-cols-4"
              : "flex flex-col group-hover:grid group-hover:grid-cols-4 group-focus-within:grid group-focus-within:grid-cols-4"
          }`}
        >
          <GlobalSearch
            hotelId={hotelId}
            triggerClassName="flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-[11px] font-medium text-stone-600 outline-none transition-colors hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-brand-600/40"
            triggerContent={
              <>
                <SvgIcon className="h-5 w-5">{searchIcon}</SvgIcon>
                <span className={expanded ? "" : "hidden group-hover:inline group-focus-within:inline"}>Buscar</span>
              </>
            }
          />
          <Link
            href="/dashboard/notifications"
            aria-label={unread > 0 ? `Avisos (${unread} sin leer)` : "Avisos"}
            title={unread > 0 ? `Avisos (${unread} sin leer)` : "Avisos"}
            className={`${footerLinkClass} relative`}
          >
            <SvgIcon className="h-5 w-5">{bellIcon}</SvgIcon>
            {unread > 0 ? (
              <span className="absolute top-1 right-[calc(50%-18px)] flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FFF6E0] px-1 text-[10px] font-semibold text-[#5C4200] ring-1 ring-[#5C4200]/20">
                {unread}
              </span>
            ) : null}
            <span className={expanded ? "" : "hidden group-hover:inline group-focus-within:inline"}>Avisos</span>
          </Link>
          <Link
            href="/account/security"
            aria-label="Seguridad"
            title="Seguridad"
            className={footerLinkClass}
          >
            <SvgIcon className="h-5 w-5">{lockIcon}</SvgIcon>
            <span className={expanded ? "" : "hidden group-hover:inline group-focus-within:inline"}>Seguridad</span>
          </Link>
          <form action={signOut}>
            <button type="submit" className={`w-full ${footerLinkClass}`}>
              <SvgIcon className="h-5 w-5">{logoutIcon}</SvgIcon>
              <span className={expanded ? "" : "hidden group-hover:inline group-focus-within:inline"}>Salir</span>
            </button>
          </form>
        </div>
      </aside>

      {/* Celular: franja blanca fina (salvo en el «El día» rediseñado, donde
          el botón de menú va junto al título de la página) */}
      {!isReceptionRoot ? (
        <div className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-[#E4E4DF] bg-white px-4 lg:hidden">
          <MobileMenuButton />
          <div className="min-w-0 flex-1">
            {hotelSelector(
              "w-full max-w-[240px] truncate rounded-lg border border-[#E4E4DF] bg-[#F7F7F5] px-2 py-1.5 text-sm font-medium text-[#1C2624] outline-none focus:border-[#134E48]",
            )}
          </div>
        </div>
      ) : null}

      {/* Celular: menú a pantalla completa */}
      {menuOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menú"
          onClick={(e) => {
            // Un solo lugar: cualquier enlace del menú lo cierra al navegar
            // (incluido elegir la página actual y los resultados del buscador).
            if ((e.target as HTMLElement).closest("a")) setMenuOpen(false);
          }}
          className="fixed inset-0 z-50 flex flex-col bg-[#F7F7F5] lg:hidden"
        >
          <div className="flex items-center gap-3 px-4 pt-4">
            <button
              ref={closeMenuRef}
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Cerrar menú"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] border border-[#E4E4DF] bg-white text-[#1C2624] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
            >
              <SvgIcon className="h-5 w-5">{closeIcon}</SvgIcon>
            </button>
            <div className="min-w-0 flex-1">
              {hotels.length > 1 ? (
                <select
                  value={hotelId ?? ""}
                  onChange={(e) => changeHotel(e.target.value)}
                  aria-label="Hotel"
                  className="w-full max-w-[280px] truncate rounded-lg border border-[#E4E4DF] bg-white px-2 py-1.5 text-xl font-extrabold text-[#1C2624] outline-none focus:border-[#134E48]"
                >
                  {hotels.map((h) => (
                    <option key={h.hotelId} value={h.hotelId}>
                      {h.hotelName}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="truncate text-[22px] leading-tight font-extrabold text-[#1C2624]">
                  {hotels[0]?.hotelName ?? "tuhotel"}
                </p>
              )}
              <p className="truncate text-[13px] text-[#5C6663]">
                {userName} · tuhotel
              </p>
            </div>
          </div>
          <div className="px-4 pt-4">
            <GlobalSearch
              hotelId={hotelId}
              triggerClassName="flex min-h-14 w-full items-center gap-3 rounded-[18px] border border-[#E4E4DF] bg-white px-4 text-left text-[15px] text-stone-400 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
              triggerContent={
                <>
                  <SvgIcon className="h-5 w-5 shrink-0">{searchIcon}</SvgIcon>
                  <span>Buscar reserva o huésped</span>
                </>
              }
            />
          </div>
          <nav aria-label="Módulos" className="flex-1 overflow-y-auto px-4 py-4">
            {hotel && (
              <div className="mb-4">
                <Link
                  href={`/dashboard/${hotelId}/inicio`}
                  onClick={() => setMenuOpen(false)}
                  aria-current={moduleKey === "inicio" ? "page" : undefined}
                  className={`flex min-h-14 items-center gap-3 rounded-[18px] border px-4 py-2 text-[15px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                    moduleKey === "inicio"
                      ? "border-transparent bg-[#134E48] text-white"
                      : "border-[#E4E4DF] bg-white text-[#1C2624] hover:bg-stone-50"
                  }`}
                >
                  <SvgIcon
                    className={`h-6 w-6 shrink-0 ${moduleKey === "inicio" ? "text-white" : "text-[#134E48]"}`}
                  >
                    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                    <path d="M9 22V12h6v10" />
                  </SvgIcon>
                  <span className="min-w-0">Inicio</span>
                </Link>
              </div>
            )}
            {hotel ? (
              visibleGroups.map((group) => (
                <div key={group.label} className="mb-4">
                  <p className="pb-2 text-[11px] font-semibold tracking-wider text-stone-400 uppercase">
                    {group.label}
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    {group.items.map((item) => {
                      const active = itemActive(item, moduleKey);
                      return (
                        <Link
                          key={item.key}
                          href={`/dashboard/${hotelId}/${item.key}`}
                          onClick={() => setMenuOpen(false)}
                          aria-current={active ? "page" : undefined}
                          className={`flex min-h-14 items-center gap-3 rounded-[18px] border px-4 py-2 text-[15px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                            active
                              ? "border-transparent bg-[#134E48] text-white"
                              : "border-[#E4E4DF] bg-white text-[#1C2624] hover:bg-stone-50"
                          }`}
                        >
                          <SvgIcon
                            className={`h-6 w-6 shrink-0 ${active ? "text-white" : "text-[#134E48]"}`}
                          >
                            {item.icon}
                          </SvgIcon>
                          <span className="min-w-0">{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-stone-500">—</p>
            )}
            {isPlatformAdmin ? (
              <div className="mb-4">
                <div className="grid grid-cols-2 gap-2.5">
                  <Link
                    href="/admin"
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-14 items-center gap-3 rounded-[18px] border border-[#E4E4DF] bg-white px-4 py-2 text-[15px] font-semibold text-[#1C2624] outline-none transition-colors hover:bg-stone-50 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                  >
                    <SvgIcon className="h-6 w-6 shrink-0 text-[#134E48]">{shieldIcon}</SvgIcon>
                    <span className="min-w-0">Administración global</span>
                  </Link>
                </div>
              </div>
            ) : null}
          </nav>
          <div className="grid shrink-0 grid-cols-3 border-t border-[#E4E4DF] bg-white px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            <Link
              href="/dashboard/notifications"
              aria-label={unread > 0 ? `Avisos (${unread} sin leer)` : "Avisos"}
              title={unread > 0 ? `Avisos (${unread} sin leer)` : "Avisos"}
              className={`${footerLinkClass} relative`}
            >
              <SvgIcon className="h-6 w-6">{bellIcon}</SvgIcon>
              {unread > 0 ? (
                <span className="absolute top-1 right-[calc(50%-20px)] flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FFF6E0] px-1 text-[10px] font-semibold text-[#5C4200] ring-1 ring-[#5C4200]/20">
                  {unread}
                </span>
              ) : null}
              <span>Avisos</span>
            </Link>
            <Link href="/account/security" aria-label="Seguridad" title="Seguridad" className={footerLinkClass}>
              <SvgIcon className="h-6 w-6">{lockIcon}</SvgIcon>
              <span>Seguridad</span>
            </Link>
            <form action={signOut}>
              <button type="submit" className={`w-full ${footerLinkClass}`}>
                <SvgIcon className="h-6 w-6">{logoutIcon}</SvgIcon>
                <span>Salir</span>
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
