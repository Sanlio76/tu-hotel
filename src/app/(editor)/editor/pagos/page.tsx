import { requireAgendaEditorPage } from "@/lib/auth/session";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";

/** Pagos del editor (Parte D). */
export default async function EditorPaymentsPage() {
  await requireAgendaEditorPage();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Pagos"
        description="Historial de publicaciones y destacados pagados."
      />
      <Card>
        <p className="text-sm text-stone-600">
          El pago de publicaciones se habilita en la Parte D del módulo Agenda.
        </p>
      </Card>
    </div>
  );
}
