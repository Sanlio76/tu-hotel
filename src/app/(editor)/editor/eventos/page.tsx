import { requireAgendaEditorPage } from "@/lib/auth/session";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

/** Mis eventos del organizador (la lista completa llega en la Parte B). */
export default async function EditorEventsPage() {
  await requireAgendaEditorPage();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Mis eventos"
        description="Los eventos de tu organización, con su estado de publicación."
        actions={
          <Button href="/editor/eventos/nuevo" size="sm">
            Nuevo evento
          </Button>
        }
      />
      <EmptyState
        title="Todavía no hay eventos"
        description="Creá el primero con el botón de arriba."
        action={
          <Button href="/editor/eventos/nuevo" size="sm">
            Nuevo evento
          </Button>
        }
      />
    </div>
  );
}
