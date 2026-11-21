"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { can, type PermissionGrant } from "@/lib/permissions";

import { signOut } from "./actions";

export type SidebarHotel = {
  hotelId: string;
  hotelName: string;
  permissions: PermissionGrant[];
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
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

type Module = {
  key: string;
  label: string;
  module: string;
  action: string;
  icon: React.ReactNode;
};

const MODULES: Module[] = [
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
    key: "housekeeping",
    label: "Limpieza",
    module: "housekeeping",
    action: "view",
    icon: (
      <path d="M12 3l1.7 4.6 4.8 1.4-4.8 1.7L12 15.5l-1.7-4.8-4.8-1.7 4.8-1.4z" />
    ),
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
    key: "guests",
    label: "Huéspedes",
    module: "guests",
    action: "view",
    icon: (
      <>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
        <path d="M16 4.6a3 3 0 0 1 0 6.8M17 14.5a6.5 6.5 0 0 1 4.5 5.5" />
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
    key: "rooms",
    label: "Habitaciones",
    module: "rooms",
    action: "view",
    icon: (
      <>
        <path d="M2 10v10M22 10v10M2 10h20M4 10V5h16v5" />
        <path d="M7 15h3M14 15h3" />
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
];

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

  const match = pathname.match(/^\/dashboard\/([^/]+)(?:\/([^/]+))?/);
  const hotelId = match?.[1] ?? null;
  const moduleKey = match?.[2] ?? null;
  const hotel = hotels.find((h) => h.hotelId === hotelId) ?? null;

  const visibleModules = hotel
    ? MODULES.filter((m) => can(hotel.permissions, m.module, m.action))
    : [];

  function changeHotel(id: string) {
    router.push(`/dashboard/${id}/calendar`);
  }

  const navLink = (m: Module, active: boolean) => (
    <Link
      key={m.key}
      href={`/dashboard/${hotelId}/${m.key}`}
      className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
        active
          ? "bg-brand-700 text-white"
          : "text-brand-200 hover:bg-white/5 hover:text-white"
      }`}
    >
      <SvgIcon className="h-5 w-5 shrink-0">{m.icon}</SvgIcon>
      {m.label}
    </Link>
  );

  return (
    <>
      {/* Barra lateral (escritorio) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-brand-900 lg:flex">
        <div className="flex h-16 items-center border-b border-white/10 px-5">
          <Link href="/dashboard" className="text-lg font-semibold tracking-tight text-white">
            La Giraldilla
          </Link>
        </div>

        {hotels.length > 0 && (
          <div className="px-3 pt-4">
            {hotels.length > 1 ? (
              <select
                value={hotelId ?? ""}
                onChange={(e) => changeHotel(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-brand-800 px-3 py-2 text-sm text-white outline-none focus:border-accent-500"
              >
                {hotels.map((h) => (
                  <option key={h.hotelId} value={h.hotelId}>
                    {h.hotelName}
                  </option>
                ))}
              </select>
            ) : (
              <p className="truncate px-2 text-sm font-medium text-white">
                {hotels[0].hotelName}
              </p>
            )}
          </div>
        )}

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {hotel ? (
            <ul className="space-y-1">{visibleModules.map((m) => navLink(m, moduleKey === m.key))}</ul>
          ) : (
            <p className="px-2 text-sm text-brand-300">
              {hotels.length > 0
                ? "Seleccioná un establecimiento para ver sus módulos."
                : "No tenés acceso a ningún establecimiento."}
            </p>
          )}
        </nav>

        <div className="space-y-1 border-t border-white/10 px-3 py-3">
          <Link
            href="/dashboard/notifications"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-brand-200 transition-colors hover:bg-white/5 hover:text-white"
          >
            <SvgIcon className="h-5 w-5 shrink-0">
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
              <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
            </SvgIcon>
            Notificaciones
            {unread > 0 && (
              <span className="ml-auto rounded-full bg-accent-500 px-1.5 py-0.5 text-xs font-semibold text-brand-900">
                {unread}
              </span>
            )}
          </Link>

          {isPlatformAdmin && (
            <Link
              href="/admin"
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-brand-200 transition-colors hover:bg-white/5 hover:text-white"
            >
              <SvgIcon className="h-5 w-5 shrink-0">
                <path d="M12 3l7 3v5c0 4.4-3 7.4-7 9-4-1.6-7-4.6-7-9V6z" />
              </SvgIcon>
              Administración global
            </Link>
          )}

          <div className="flex items-center justify-between gap-2 rounded-lg px-3 py-2">
            <span className="truncate text-sm text-brand-200">{userName}</span>
            <form action={signOut}>
              <button
                type="submit"
                className="rounded-md px-2 py-1 text-xs font-medium text-brand-300 transition-colors hover:bg-white/5 hover:text-white"
              >
                Salir
              </button>
            </form>
          </div>
        </div>
      </aside>

      {/* Barra superior (móvil) */}
      <div className="sticky top-0 z-30 border-b border-stone-200 bg-white lg:hidden">
        <div className="flex items-center gap-3 px-4 py-2.5">
          <Link href="/dashboard" className="shrink-0 font-semibold tracking-tight text-brand-800">
            La Giraldilla
          </Link>
          {hotels.length > 1 && hotel && (
            <select
              value={hotelId ?? ""}
              onChange={(e) => changeHotel(e.target.value)}
              className="rounded-lg border border-stone-300 px-2 py-1 text-sm"
            >
              {hotels.map((h) => (
                <option key={h.hotelId} value={h.hotelId}>
                  {h.hotelName}
                </option>
              ))}
            </select>
          )}
        </div>
        {hotel && (
          <nav className="flex gap-1 overflow-x-auto px-3 pb-2">
            {visibleModules.map((m) => {
              const active = moduleKey === m.key;
              return (
                <Link
                  key={m.key}
                  href={`/dashboard/${hotelId}/${m.key}`}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    active ? "bg-brand-800 text-white" : "bg-stone-100 text-stone-600"
                  }`}
                >
                  {m.label}
                </Link>
              );
            })}
            <Link
              href="/dashboard/notifications"
              className="shrink-0 rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-600"
            >
              Notificaciones{unread > 0 ? ` (${unread})` : ""}
            </Link>
            {isPlatformAdmin && (
              <Link
                href="/admin"
                className="shrink-0 rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-600"
              >
                Admin
              </Link>
            )}
            <form action={signOut}>
              <button
                type="submit"
                className="shrink-0 rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-600"
              >
                Salir
              </button>
            </form>
          </nav>
        )}
      </div>
    </>
  );
}
