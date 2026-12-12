import { requireAgendaEditorPage } from "@/lib/auth/session";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";

import { createEditorEvent } from "../actions";
import { EventForm } from "../event-form";

/** Alta de evento en borrador (municipal publica directo; privado va a revisión). */
export default async function NewEditorEventPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireAgendaEditorPage();
  const { error } = await searchParams;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Nuevo evento"
        description="Completá los datos; podés guardar en borrador y seguir después."
      />
      {error && <Alert tone="error">{error}</Alert>}
      <EventForm
        submitLabel="Crear evento"
        showOccurrences
        formAction={createEditorEvent}
        initial={{
          title: "",
          summary: "",
          description: "",
          category: "otro",
          venueName: "",
          address: "",
          latitude: "",
          longitude: "",
          isFree: false,
          priceText: "",
          ticketUrl: "",
          social: {},
          videoUrl: "",
          contactName: "",
          contactWhatsapp: "",
          contactPhone: "",
          contactEmail: "",
          showWhatsapp: false,
          showPhone: false,
          showEmail: false,
          titleEn: "",
          summaryEn: "",
          descriptionEn: "",
        }}
      />
    </div>
  );
}
