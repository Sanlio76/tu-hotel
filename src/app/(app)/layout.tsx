import Link from "next/link";
import { redirect } from "next/navigation";

import { getSession } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { getUnreadNotificationCount } from "@/lib/notifications";

import { signOut } from "./actions";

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

  const unread = await getUnreadNotificationCount();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-6 py-3">
          <div className="flex items-center gap-6">
            <Link href="/dashboard" className="font-semibold tracking-tight text-brand-800">
              La Giraldilla
            </Link>
            <nav className="flex items-center gap-4 text-sm text-stone-600">
              <Link href="/dashboard" className="hover:text-stone-900">
                Panel
              </Link>
              <Link
                href="/dashboard/notifications"
                className="flex items-center gap-1.5 hover:text-stone-900"
              >
                Notificaciones
                {unread > 0 && (
                  <span className="rounded-full bg-accent-600 px-1.5 py-0.5 text-xs font-medium text-white">
                    {unread}
                  </span>
                )}
              </Link>
              {session.user.isPlatformAdmin && (
                <Link href="/admin" className="hover:text-stone-900">
                  Administración global
                </Link>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-stone-600 sm:inline">
              {session.user.fullName || session.user.email}
            </span>
            <form action={signOut}>
              <button
                type="submit"
                className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm transition-colors hover:bg-stone-100"
              >
                Salir
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8">{children}</main>

      <footer className="border-t border-stone-200 px-6 py-4 text-center text-xs text-stone-500">
        Entorno de demostración · datos ficticios · sin pagos ni envíos reales
      </footer>
    </div>
  );
}
