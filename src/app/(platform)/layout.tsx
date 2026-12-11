import Link from "next/link";
import { notFound } from "next/navigation";

import { signOut } from "@/app/(app)/actions";
import { getSession } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";

import { PlatformNav } from "./platform-nav";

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
  const session = await getSession();
  if (!session?.user.isPlatformAdmin) {
    notFound();
  }

  const admin = createAdminClient();
  const { data: hotelsData } = await admin
    .from("hotels")
    .select("id, name")
    .eq("status", "active")
    .order("name", { ascending: true });
  const hotels = hotelsData ?? [];

  return (
    <div className="min-h-dvh">
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between gap-4 bg-stone-900 px-4 text-white sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="shrink-0 text-base font-semibold tracking-tight">
            tuhotel
          </span>
          <span className="rounded-full bg-accent-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-white">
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
