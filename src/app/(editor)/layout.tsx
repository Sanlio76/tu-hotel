import Link from "next/link";

import { signOut } from "@/app/(app)/actions";
import { BrandLogo } from "@/components/brand-logo";
import { requireAgendaEditorPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { EditorNav } from "./editor-nav";

/**
 * Portal propio del editor de agenda (Paquete 13, grupo (editor)):
 * encabezado "tuhotel · Agenda" y navegación propia. El editor nunca ve
 * hoteles ni datos de hotel. La guarda se repite al principio de cada
 * page/route handler (nunca confiar solo en el layout).
 */
export default async function EditorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session, organizerId } = await requireAgendaEditorPage();

  const supabase = await createClient();
  const { data: organizer } = await supabase
    .from("agenda_organizers")
    .select("name")
    .eq("id", organizerId)
    .maybeSingle();

  const itemClass =
    "rounded-lg px-3 py-2 text-sm font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white";

  return (
    <div className="min-h-dvh bg-stone-50">
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between gap-4 bg-stone-900 px-4 text-white sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex shrink-0 items-center gap-2 text-base font-semibold tracking-tight">
            <BrandLogo variant="dark" size="sm" />
            <span className="text-white/50" aria-hidden="true">·</span>
            <span>Agenda</span>
          </span>
          {organizer?.name && (
            <span className="hidden max-w-56 truncate rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-white/80 md:inline">
              {organizer.name}
            </span>
          )}
        </div>
        <nav aria-label="Agenda" className="hidden items-center gap-1 lg:flex">
          <Link href="/editor/eventos" className={itemClass}>
            Mis eventos
          </Link>
          <Link href="/editor/eventos/nuevo" className={itemClass}>
            Nuevo evento
          </Link>
          <Link href="/editor/estadisticas" className={itemClass}>
            Estadísticas
          </Link>
          <Link href="/editor/pagos" className={itemClass}>
            Pagos
          </Link>
          <Link href="/editor/cuenta" className={itemClass}>
            Mi cuenta
          </Link>
        </nav>
        <div className="flex shrink-0 items-center gap-3">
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

      <EditorNav />

      <main className="lg:pt-14">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">{children}</div>
      </main>
    </div>
  );
}
