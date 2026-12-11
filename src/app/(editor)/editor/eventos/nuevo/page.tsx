import { requireAgendaEditorPage } from "@/lib/auth/session";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";

/** Alta de evento (el formulario completo llega en la Parte B). */
export default async function NewEditorEventPage() {
  await requireAgendaEditorPage();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Nuevo evento"
        description="El formulario de alta se habilita en la próxima etapa."
      />
      <Card>
        <p className="text-sm text-stone-600">
          Todavía no está disponible: la carga de eventos llega con la Parte B
          del módulo Agenda.
        </p>
      </Card>
    </div>
  );
}
