import Link from "next/link";
import { redirect } from "next/navigation";

import { signOut } from "@/app/(app)/actions";
import { BrandLogo } from "@/components/brand-logo";
import { mfaRequirement } from "@/lib/auth/mfa-policy";
import { getMfaState, requirePlatformAdminPage } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";

import { bricolage, inter } from "@/app/(app)/dashboard/[hotelId]/reception/fonts";

import { PlatformNav } from "./platform-nav";
import "./administracion-tokens.css";

/**
 * Layout del panel del administrador global: grupo de rutas separado del
 * panel de hoteles, con identidad propia (oscuro) para no confundirlo nunca.
 * Acceso solo isPlatformAdmin verificado en servidor; el resto recibe 404.
 */
export default async function PlatformLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePlatformAdminPage();

  // Misma guarda MFA que el layout de hoteles (M14): con la exigencia
  // activada, el admin global sin factor enrolá y con factor desafía a aal2;
  // apagada, `mfaRequirement` devuelve "ok" y el comportamiento no cambia.
  const requirement = mfaRequirement(session, await getMfaState());
  if (requirement === "challenge") {
    redirect("/mfa");
  }
  if (requirement === "enroll") {
    redirect("/account/security?requerido=1");
  }

  const admin = createAdminClient();
  const { data: hotelsData } = await admin
    .from("hotels")
    .select("id, name")
    .eq("status", "active")
    .order("name", { ascending: true });
  const hotels = hotelsData ?? [];

  return (
    <div className={`${inter.variable} ${bricolage.variable} administracion-scope min-h-dvh`}>
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between gap-4 bg-stone-900 px-4 text-white sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <BrandLogo variant="dark" size="sm" className="shrink-0" />
          <span className="rounded-full bg-accent-300 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-tinta">
            Administración global
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <Link
            href="/dashboard"
            className="rounded-lg px-2 py-1 text-sm text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            Panel de hoteles
          </Link>
          <span className="hidden max-w-44 truncate text-sm text-white/70 md:inline">
            {session.user.fullName || session.user.email}
          </span>
          <Link
            href="/account/security"
            className="rounded-lg px-2 py-1.5 text-xs font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            Seguridad
          </Link>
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

      <PlatformNav hotels={hotels} />

      <main className="min-h-dvh pt-14 lg:pl-60">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">{children}</div>
      </main>
    </div>
  );
}
