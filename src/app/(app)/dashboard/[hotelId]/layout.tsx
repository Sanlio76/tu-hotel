import Link from "next/link";

import { getSession } from "@/lib/auth/session";
import { onboardingState } from "@/lib/onboarding";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

/**
 * Aviso de configuración inicial pendiente (D-191) en todas las pantallas del
 * hotel. Solo aparece en hoteles creados con el alta nueva.
 */
export default async function HotelLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ hotelId: string }>;
}) {
  const { hotelId } = await params;
  // El acceso lo controla cada pantalla; acá solo se decide si va el aviso.
  const session = await getSession();
  const hotel = session?.hotels.find((h) => h.hotelId === hotelId);
  if (!hotel) return <>{children}</>;

  const supabase = await createClient();
  const { data } = await supabase.from("hotels").select("settings").eq("id", hotelId).maybeSingle();
  const state = onboardingState(data?.settings);
  const canManage = can(hotel.permissions, "settings", "manage");

  return (
    <>
      {state.pending && (
        <div
          role="status"
          data-testid="onboarding-banner"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <p>
            <strong>Configuración inicial: faltan {state.missingCount} de 4 pasos.</strong> Hasta terminarla no se
            puede publicar el sitio ni recibir reservas web.
          </p>
          {canManage ? (
            <Link
              href={`/dashboard/${hotelId}/inicio`}
              className="rounded-lg bg-amber-900 px-3 py-1.5 font-medium text-white hover:bg-amber-800"
            >
              Continuar
            </Link>
          ) : (
            <span className="text-amber-900">La completa quien administra el hotel.</span>
          )}
        </div>
      )}
      {children}
    </>
  );
}
