import Link from "next/link";
import { redirect } from "next/navigation";

import { requireSession } from "@/lib/auth/session";
import { onboardingState } from "@/lib/onboarding";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

import { bricolage, inter } from "./[hotelId]/reception/fonts";
import "./[hotelId]/inicio/inicio-tokens.css";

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
    <div
      className={`${inter.variable} ${bricolage.variable} inicio-scope -mx-4 -mt-8 space-y-6 px-4 pt-3 pb-10 sm:-mx-6 sm:px-6`}
    >
      <header>
        <h1 className="ini-display text-[26px] leading-none font-extrabold text-[var(--ini-ink,#1C2624)] sm:text-3xl">
          Tus hoteles
        </h1>
        <p className="mt-1.5 text-[13px] text-[var(--ini-muted,#5C6663)]">
          {session.hotels.length > 0 ? (
            <>
              <span className="sm:hidden">Elegí uno para empezar.</span>
              <span className="hidden sm:inline">Elegí un establecimiento para empezar.</span>
            </>
          ) : (
            <>
              <span className="sm:hidden">
                Todavía no tenés acceso a ningún hotel. Un administrador del hotel tiene que darte acceso.
              </span>
              <span className="hidden sm:inline">Todavía no tenés acceso a ningún establecimiento.</span>
            </>
          )}
        </p>
      </header>

      {session.hotels.length === 0 ? (
        <div className="hidden rounded-[var(--ini-radius-card,18px)] border border-dashed border-[var(--ini-line,#E4E4DF)] bg-[var(--ini-surface,#FFFFFF)] p-6 text-sm text-[var(--ini-muted,#5C6663)] sm:block">
          Un administrador del hotel debe asignarte una membresía activa.
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {session.hotels.map((hotel) => (
            <li key={hotel.hotelId}>
              <Link
                href={`/dashboard/${hotel.hotelId}/calendar`}
                className="group flex items-center gap-3 rounded-[var(--ini-radius-card,18px)] border border-[var(--ini-line,#E4E4DF)] bg-[var(--ini-surface,#FFFFFF)] p-4 shadow-sm outline-none transition-all hover:border-brand-300 hover:shadow-md focus-visible:ring-2 focus-visible:ring-brand-600/40"
              >
                <span
                  aria-hidden="true"
                  className="ini-display grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[var(--ini-accent-soft,#E7EFED)] text-xl font-extrabold text-[var(--ini-accent,#134E48)]"
                >
                  {(hotel.hotelName.trim().charAt(0) || "?").toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-extrabold text-[var(--ini-ink,#1C2624)]">
                    {hotel.hotelName}
                  </span>
                  <span className="block truncate text-sm text-[var(--ini-muted,#5C6663)]">
                    {hotel.roles.length > 0
                      ? hotel.roles.map((r) => r.name).join(", ")
                      : hotel.roleName}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="shrink-0 text-xl font-bold text-[var(--ini-accent,#134E48)] transition-transform group-hover:translate-x-1"
                >
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
