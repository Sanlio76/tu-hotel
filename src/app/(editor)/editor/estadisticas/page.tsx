import { requireAgendaEditorPage } from "@/lib/auth/session";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";

/** Estadísticas del editor (Parte E). */
export default async function EditorStatsPage() {
  await requireAgendaEditorPage();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Estadísticas"
        description="Vistas y acciones de tus eventos, por día."
      />
      <Card>
        <p className="text-sm text-stone-600">
          Las estadísticas se habilitan al publicar los primeros eventos.
        </p>
      </Card>
    </div>
  );
}
