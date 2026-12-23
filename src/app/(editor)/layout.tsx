import { signOut } from "@/app/(app)/actions";
import { BrandLogo } from "@/components/brand-logo";
import { requireAgendaEditorPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { bricolage, inter } from "@/app/(app)/dashboard/[hotelId]/reception/fonts";

import { EditorMain, EditorNav, EditorRail } from "./editor-nav";
import "./editor-tokens.css";

/**
 * Portal propio del editor de agenda (Paquete 13, grupo (editor)), con el
 * formato del editor del sitio (D-197, H23): pantalla completa, barra superior
 * de 56 px y riel izquierdo. El editor nunca ve hoteles ni datos de hotel. La
 * guarda se repite al principio de cada page/route handler (nunca confiar solo
 * en el layout).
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

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} editor-scope flex h-dvh flex-col overflow-hidden bg-[var(--ed-bg,#F7F7F5)]`}
    >
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-[var(--ed-line,#E4E4DF)] bg-white px-3">
        <span className="flex min-w-0 items-center gap-2">
          <BrandLogo size="sm" showText={false} />
          <span className="text-sm font-semibold text-stone-800">Agenda</span>
          {organizer?.name && (
            <span className="hidden max-w-56 truncate rounded-full bg-stone-100 px-2.5 py-0.5 text-xs text-stone-600 md:inline">
              {organizer.name}
            </span>
          )}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-3">
          <span className="hidden max-w-44 truncate text-xs text-stone-500 md:inline">
            {session.user.fullName || session.user.email}
          </span>
          <form action={signOut}>
            <button
              type="submit"
              className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100"
            >
              Salir
            </button>
          </form>
        </div>
      </header>

      <EditorNav />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <EditorRail />
        <EditorMain>{children}</EditorMain>
      </div>
    </div>
  );
}
