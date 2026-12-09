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
  color: string;
  icon: React.ReactNode;
};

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
        color: "bg-emerald-100 text-emerald-700",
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
        color: "bg-teal-100 text-teal-700",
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
        color: "bg-amber-100 text-amber-700",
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
        color: "bg-violet-100 text-violet-700",
        icon: (
          <>
            <circle cx="9" cy="8" r="3.5" />
            <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
            <path d="M16 4.6a3 3 0 0 1 0 6.8M17 14.5a6.5 6.5 0 0 1 4.5 5.5" />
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
        color: "bg-cyan-100 text-cyan-700",
        icon: <path d="M12 3l1.7 4.6 4.8 1.4-4.8 1.7L12 15.5l-1.7-4.8-4.8-1.7 4.8-1.4z" />,
      },
      {
        key: "maintenance",
        label: "Mantenimiento",
        module: "maintenance",
        action: "view",
        color: "bg-orange-100 text-orange-700",
        icon: (
          <path d="M14.7 6.3a4.2 4.2 0 0 0-5.8 5L4 16.4V20h3.6l4.9-4.9a4.2 4.2 0 0 0 5.8-5L15.7 12l-2.5-.7-.7-2.5z" />
        ),
      },
      {
        key: "rooms",
        label: "Habitaciones",
        module: "rooms",
        action: "view",
        color: "bg-brand-100 text-brand-700",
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
        key: "reports",
        label: "Reportes",
        module: "reports",
        action: "view",
        color: "bg-indigo-100 text-indigo-700",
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
        color: "bg-sky-100 text-sky-700",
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
        color: "bg-stone-200 text-stone-700",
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
        color: "bg-rose-100 text-rose-700",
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
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${item.color}`}
      >
        <SvgIcon className="h-5 w-5">{item.icon}</SvgIcon>
      </span>
      <span className="hidden whitespace-nowrap group-hover:inline">{item.label}</span>
    </Link>
  );

  return (
    <>
      {/* Barra superior */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between gap-4 bg-brand-900 px-4 text-white sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/dashboard" className="shrink-0 text-base font-semibold tracking-tight">
            La Giraldilla
          </Link>
          <span className="hidden h-5 w-px bg-white/20 sm:block" />
          {hotels.length > 0 && (
            <div className="min-w-0">
              {hotels.length > 1 ? (
                <select
                  value={hotelId ?? ""}
                  onChange={(e) => changeHotel(e.target.value)}
                  className="w-full max-w-[220px] truncate rounded-lg border border-white/20 bg-brand-800 px-2 py-1 text-sm text-white outline-none focus:border-accent-400"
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
          <Link
            href="/dashboard/notifications"
            className="relative rounded-lg p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Notificaciones"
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
      <aside className="group fixed bottom-0 left-0 top-14 z-30 hidden w-16 flex-col overflow-y-auto overflow-x-hidden border-r border-stone-200 bg-white transition-all duration-150 hover:w-64 lg:flex">
        <nav className="flex-1 px-2 py-4">
          {hotel ? (
            GROUPS.map((group) => {
              const items = group.items.filter((item) =>
                can(hotel.permissions, item.module, item.action),
              );
              if (items.length === 0) return null;
              return (
                <div key={group.label} className="mb-5">
                  <p className="hidden whitespace-nowrap px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-400 group-hover:block">
                    {group.label}
                  </p>
                  <ul className="space-y-1">
                    {items.map((item) => renderItem(item, moduleKey === item.key))}
                  </ul>
                </div>
              );
            })
          ) : (
            <p className="px-1 text-sm text-stone-500">
              {hotels.length > 0 ? "—" : "—"}
            </p>
          )}
        </nav>
      </aside>

      {/* Navegación móvil */}
      <div className="sticky top-14 z-20 border-b border-stone-200 bg-white lg:hidden">
        {hotel && (
          <nav className="flex gap-1 overflow-x-auto px-3 py-2">
            {GROUPS.flatMap((g) => g.items)
              .filter((item) => can(hotel.permissions, item.module, item.action))
              .map((item) => {
                const active = moduleKey === item.key;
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
