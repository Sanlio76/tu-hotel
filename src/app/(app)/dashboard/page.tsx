import Link from "next/link";
import { redirect } from "next/navigation";

import { requireSession } from "@/lib/auth/session";
import { onboardingState } from "@/lib/onboarding";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { PLATFORM_STATUS } from "@/lib/platform-status";

// Panel dinámico: lee sesión y cookies por request.

export default async function DashboardPage() {
  const session = await requireSession();

  // Con un solo establecimiento, entramos directo (los módulos se ven de una).
  if (session.hotels.length === 1) {
    const only = session.hotels[0];
    // Primer ingreso (D-191): con la configuración inicial pendiente, quien
    // administra el hotel entra al asistente (puede pausarlo y seguir después).
    if (can(only.permissions, "settings", "manage")) {
      const supabase = await createClient();
      const { data } = await supabase.from("hotels").select("settings").eq("id", only.hotelId).maybeSingle();
      if (onboardingState(data?.settings).pending) {
        redirect(`/dashboard/${only.hotelId}/inicio`);
      }
    }
    redirect(`/dashboard/${only.hotelId}/calendar`);
  }

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Panel</h1>
        <p className="text-sm text-stone-600">
          {session.hotels.length > 0
            ? "Elegí un establecimiento para empezar."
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
            <li key={hotel.hotelId}>
              <Link
                href={`/dashboard/${hotel.hotelId}/calendar`}
                className="group flex items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm transition-all hover:border-brand-300 hover:shadow-md"
              >
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-medium text-brand-900 transition-colors group-hover:text-brand-700">
                    {hotel.hotelName}
                  </h2>
                  <p className="mt-1 text-sm text-stone-600">
                    Rol:{" "}
                    {hotel.roles.length > 0
                      ? hotel.roles.map((r) => r.name).join(", ")
                      : hotel.roleName}{" "}
                    · {hotel.permissions.length} permisos
                  </p>
                  <p className="mt-2 font-mono text-xs text-stone-400">
                    {hotel.hotelSlug}
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className="shrink-0 text-2xl text-brand-400 transition-transform group-hover:translate-x-1"
                >
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <section className="rounded-2xl border border-stone-200 bg-white p-5 text-sm text-stone-600">
        <h2 className="font-medium text-brand-900">Estado de la plataforma</h2>
        <ul className="mt-2 list-inside list-disc space-y-1">
          {PLATFORM_STATUS.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
