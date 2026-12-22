import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { mfaRequirement } from "@/lib/auth/mfa-policy";
import { getMfaState, getSession } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import {
  getImportantNotesCount,
  getUnreadNotificationCount,
} from "@/lib/notifications";

import { AppMenuProvider, Sidebar } from "./sidebar";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isSupabaseConfigured()) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center gap-4 px-6 py-16">
        <h1 className="text-2xl font-semibold">Entorno sin configurar</h1>
        <p className="text-stone-600">
          Copiá <code className="font-mono">.env.example</code> a{" "}
          <code className="font-mono">.env.local</code> y completá las
          credenciales del proyecto de staging con datos ficticios.
        </p>
        <Link href="/" className="text-sm text-accent-700 hover:underline">
          ← Volver al inicio
        </Link>
      </main>
    );
  }

  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  // Un editor de agenda nunca entra al panel de hoteles (Paquete 13): 404.
  if (session.user.agendaEditor?.active) {
    notFound();
  }

  // 2FA: el requerimiento está desactivado en local/staging (D-080). La ruta
  // sigue disponible por si se reactiva en producción.
  const requirement = mfaRequirement(session, await getMfaState());
  if (requirement === "challenge") {
    redirect("/mfa");
  }
  if (requirement === "enroll") {
    redirect("/account/security?requerido=1");
  }

  const unread =
    (await getUnreadNotificationCount()) +
    (await getImportantNotesCount(session.hotels.map((h) => h.hotelId)));
  const sidebarExpanded = (await cookies()).get("sidebar-expanded")?.value === "1";

  return (
    <AppMenuProvider unread={unread}>
      <div
        className="app-shell min-h-dvh"
        data-sidebar={sidebarExpanded ? "expanded" : "collapsed"}
      >
        <Sidebar
          hotels={session.hotels.map((h) => ({
            hotelId: h.hotelId,
            hotelName: h.hotelName,
            permissions: h.permissions,
            enabledModules: h.enabledModules,
            modulesConfigured: h.modulesConfigured,
          }))}
          isPlatformAdmin={session.user.isPlatformAdmin}
          unread={unread}
          userName={session.user.fullName || session.user.email}
        />

        <main className="min-h-dvh transition-[padding] duration-150 lg:pl-16">
          <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">{children}</div>
        </main>
      </div>
    </AppMenuProvider>
  );
}
