import Link from "next/link";
import { redirect } from "next/navigation";

import { getSession } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { getUnreadNotificationCount } from "@/lib/notifications";
import { createClient } from "@/lib/supabase/server";

import { Sidebar } from "./sidebar";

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
        <Link href="/" className="text-sm text-amber-700 hover:underline">
          ← Volver al inicio
        </Link>
      </main>
    );
  }

  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  // 2FA: si el usuario tiene un factor verificado pero la sesión aún está en
  // aal1, lo mandamos a completar el desafío antes de entrar.
  const supabase = await createClient();
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.currentLevel === "aal1" && aal.nextLevel === "aal2") {
    redirect("/mfa");
  }

  const unread = await getUnreadNotificationCount();

  return (
    <div className="min-h-dvh">
      <Sidebar
        hotels={session.hotels.map((h) => ({
          hotelId: h.hotelId,
          hotelName: h.hotelName,
          permissions: h.permissions,
        }))}
        isPlatformAdmin={session.user.isPlatformAdmin}
        unread={unread}
        userName={session.user.fullName || session.user.email}
      />

      <main className="min-h-dvh pt-14 lg:pl-64">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">{children}</div>
      </main>
    </div>
  );
}
