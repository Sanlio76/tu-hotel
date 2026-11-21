import Link from "next/link";

import { requireSession } from "@/lib/auth/session";
import { can } from "@/lib/permissions";

// Panel dinámico: lee sesión y cookies por request.
export const instant = false;

export default async function DashboardPage() {
  const session = await requireSession();

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Panel</h1>
        <p className="text-sm text-stone-600">
          {session.hotels.length > 0
            ? "Establecimientos a los que tenés acceso."
            : "Todavía no tenés acceso a ningún establecimiento."}
        </p>
      </header>

      {session.hotels.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
          Un administrador del hotel debe asignarte una membresía activa.
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {session.hotels.map((hotel) => (
            <li
              key={hotel.hotelId}
              className="rounded-xl border border-stone-200 bg-white p-5"
            >
              <h2 className="text-lg font-medium">{hotel.hotelName}</h2>
              <p className="mt-1 text-sm text-stone-600">
                Rol: {hotel.roleName} · {hotel.permissions.length} permisos
              </p>
              <p className="mt-3 font-mono text-xs text-stone-400">
                {hotel.hotelSlug}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={`/dashboard/${hotel.hotelId}/calendar`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-stone-100"
                >
                  Calendario →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/bookings`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-stone-100"
                >
                  Reservas →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/reception`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-stone-100"
                >
                  Recepción →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/housekeeping`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-stone-100"
                >
                  Limpieza →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/maintenance`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-stone-100"
                >
                  Mantenimiento →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/guests`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-stone-100"
                >
                  Huéspedes →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/reports`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-stone-100"
                >
                  Reportes →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/rooms`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-stone-100"
                >
                  Habitaciones →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/website`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-stone-100"
                >
                  Sitio web →
                </Link>
                {can(hotel.permissions, "settings", "view") && (
                  <Link
                    href={`/dashboard/${hotel.hotelId}/settings`}
                    className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-stone-100"
                  >
                    Configuración →
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {session.user.isPlatformAdmin && (
        <Link
          href="/admin"
          className="inline-block rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium transition-colors hover:bg-stone-100"
        >
          Ir a administración global
        </Link>
      )}

      <section className="rounded-xl border border-stone-200 bg-white p-5 text-sm text-stone-600">
        <h2 className="font-medium text-stone-900">Estado de la Etapa 1</h2>
        <ul className="mt-2 list-inside list-disc space-y-1">
          <li>Esquema multi-hotel y RLS implementados.</li>
          <li>Permisos por módulo y acción verificados en el servidor.</li>
          <li>Auditoría inmutable de acciones sensibles.</li>
          <li>Pendiente: conectar el proyecto de staging con datos ficticios.</li>
        </ul>
      </section>
    </div>
  );
}
