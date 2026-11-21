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
              className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
            >
              <h2 className="text-lg font-medium text-brand-900">{hotel.hotelName}</h2>
              <p className="mt-1 text-sm text-stone-600">
                Rol: {hotel.roleName} · {hotel.permissions.length} permisos
              </p>
              <p className="mt-3 font-mono text-xs text-stone-400">
                {hotel.hotelSlug}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={`/dashboard/${hotel.hotelId}/calendar`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-brand-50 hover:border-brand-300"
                >
                  Calendario →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/bookings`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-brand-50 hover:border-brand-300"
                >
                  Reservas →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/reception`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-brand-50 hover:border-brand-300"
                >
                  Recepción →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/housekeeping`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-brand-50 hover:border-brand-300"
                >
                  Limpieza →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/maintenance`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-brand-50 hover:border-brand-300"
                >
                  Mantenimiento →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/guests`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-brand-50 hover:border-brand-300"
                >
                  Huéspedes →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/reports`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-brand-50 hover:border-brand-300"
                >
                  Reportes →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/rooms`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-brand-50 hover:border-brand-300"
                >
                  Habitaciones →
                </Link>
                <Link
                  href={`/dashboard/${hotel.hotelId}/website`}
                  className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-brand-50 hover:border-brand-300"
                >
                  Sitio web →
                </Link>
                {can(hotel.permissions, "settings", "view") && (
                  <Link
                    href={`/dashboard/${hotel.hotelId}/settings`}
                    className="inline-block rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium transition-colors hover:bg-brand-50 hover:border-brand-300"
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
          className="inline-block rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium transition-colors hover:bg-brand-50 hover:border-brand-300"
        >
          Ir a administración global
        </Link>
      )}

      <section className="rounded-2xl border border-stone-200 bg-white p-5 text-sm text-stone-600">
        <h2 className="font-medium text-brand-900">Estado de la plataforma</h2>
        <ul className="mt-2 list-inside list-disc space-y-1">
          <li>Etapas 0–7 completas y verificadas en staging.</li>
          <li>Multi-hotel con aislamiento (RLS), permisos y auditoría.</li>
          <li>Reservas, web pública, editor, operación diaria y reportes.</li>
          <li>Datos 100 % ficticios · sin pagos ni envíos reales.</li>
        </ul>
      </section>
    </div>
  );
}
