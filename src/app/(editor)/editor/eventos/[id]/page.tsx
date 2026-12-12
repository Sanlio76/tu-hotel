import { notFound } from "next/navigation";

import { requireAgendaEditorPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, inputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import {
  AGENDA_STATUS_LABEL,
  agendaImageUrl,
  agendaStatusTone,
  formatOccurrence,
} from "@/lib/agenda/display";

import { KioskSettingsForm } from "@/components/agenda/kiosk-settings-form";
import {
  addEditorImage,
  addEditorOccurrence,
  archiveEditorEvent,
  deleteEditorImage,
  deleteEditorOccurrence,
  duplicateEditorEvent,
  submitEditorEvent,
  updateEditorEvent,
  updateEditorKiosk,
} from "../actions";
import { startAgendaPayment } from "../../pagos/actions";
import { EventForm } from "../event-form";
import { AgendaImageUpload } from "../images-manager";

type EventDetail = {
  id: string;
  title: string;
  summary: string;
  description: string;
  category: string;
  venue_name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  is_free: boolean;
  price_text: string | null;
  ticket_url: string | null;
  social_links: Record<string, string> | null;
  title_en: string | null;
  summary_en: string | null;
  description_en: string | null;
  status: string;
  rejection_reason: string | null;
  kiosk_layout: string;
  kiosk_description_pos: string;
  kiosk_bg_path: string | null;
  kiosk_logo_path: string | null;
  kiosk_video_url: string | null;
  kiosk_accent_color: string | null;
  video_url: string | null;
  contact_name: string | null;
  contact_whatsapp: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  show_whatsapp: boolean;
  show_phone: boolean;
  show_email: boolean;
  organizer: { kind: string; name: string } | { kind: string; name: string }[] | null;
};

const EDITABLE = ["draft", "rejected", "published"];

/** Edición de un evento propio: datos, fechas, fotos y envío/publicación. */
export default async function EditEditorEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { organizerId } = await requireAgendaEditorPage();
  const { id } = await params;
  const { error, ok } = await searchParams;

  const supabase = await createClient();
  const { data } = await supabase
    .from("agenda_events")
    .select(
      "id, title, summary, description, category, venue_name, address, latitude, longitude, is_free, price_text, ticket_url, social_links, title_en, summary_en, description_en, status, rejection_reason, kiosk_layout, kiosk_description_pos, kiosk_bg_path, kiosk_logo_path, kiosk_video_url, kiosk_accent_color, video_url, contact_name, contact_whatsapp, contact_phone, contact_email, show_whatsapp, show_phone, show_email, organizer:agenda_organizers(kind, name)",
    )
    .eq("id", id)
    .eq("organizer_id", organizerId)
    .maybeSingle();
  if (!data) notFound();
  const event = data as unknown as EventDetail;
  const organizer = Array.isArray(event.organizer) ? event.organizer[0] : event.organizer;
  const kind = organizer?.kind ?? "private";
  const editable = EDITABLE.includes(event.status);

  const { data: occData } = await supabase
    .from("agenda_event_occurrences")
    .select("id, starts_at, ends_at, note")
    .eq("event_id", id)
    .order("starts_at", { ascending: true });
  const occurrences = (occData ?? []) as Array<{
    id: string;
    starts_at: string;
    ends_at: string;
    note: string | null;
  }>;

  const { data: imgData } = await supabase
    .from("agenda_event_images")
    .select("id, storage_path, alt_text, sort_order")
    .eq("event_id", id)
    .order("sort_order", { ascending: true });
  const images = (imgData ?? []) as Array<{
    id: string;
    storage_path: string;
    alt_text: string;
    sort_order: number;
  }>;

  async function updateAction(formData: FormData) {
    "use server";
    formData.set("eventId", id);
    return updateEditorEvent(formData);
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title={event.title}
        description="Datos, fechas y fotos del evento."
        actions={
          <Badge tone={agendaStatusTone(event.status)}>
            {AGENDA_STATUS_LABEL[event.status] ?? event.status}
          </Badge>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      {event.status === "rejected" && event.rejection_reason && (
        <Alert tone="warning">Motivo del rechazo: {event.rejection_reason}</Alert>
      )}
      {event.status === "in_review" && (
        <Alert tone="info">
          El evento está en revisión: no se puede editar hasta que el administrador lo apruebe o
          lo rechace.
        </Alert>
      )}
      {event.status === "approved_unpaid" && (
        <Alert tone="info">
          El evento fue aprobado. La publicación se completa con el pago (sección Pagos).
        </Alert>
      )}
      {event.status === "archived" && (
        <Alert tone="warning">Este evento está archivado y ya no se muestra.</Alert>
      )}

      {editable && (
        <EventForm
          submitLabel="Guardar cambios"
          showOccurrences={false}
          formAction={updateAction}
          initial={{
            title: event.title,
            summary: event.summary,
            description: event.description,
            category: event.category,
            venueName: event.venue_name,
            address: event.address ?? "",
            latitude: event.latitude?.toString() ?? "",
            longitude: event.longitude?.toString() ?? "",
            isFree: event.is_free,
            priceText: event.price_text ?? "",
            ticketUrl: event.ticket_url ?? "",
            social: event.social_links ?? {},
            videoUrl: event.video_url ?? event.kiosk_video_url ?? "",
            contactName: event.contact_name ?? "",
            contactWhatsapp: event.contact_whatsapp ?? "",
            contactPhone: event.contact_phone ?? "",
            contactEmail: event.contact_email ?? "",
            showWhatsapp: event.show_whatsapp,
            showPhone: event.show_phone,
            showEmail: event.show_email,
            titleEn: event.title_en ?? "",
            summaryEn: event.summary_en ?? "",
            descriptionEn: event.description_en ?? "",
          }}
        >
          <input type="hidden" name="eventId" value={id} />
        </EventForm>
      )}

      {editable && (
        <>
          <Card title="Fechas" description="Funciones o días del evento (mínimo una para publicar).">
            {occurrences.length === 0 ? (
              <p className="text-sm text-stone-600">Todavía no hay fechas cargadas.</p>
            ) : (
              <ul className="space-y-2">
                {occurrences.map((occ) => (
                  <li
                    key={occ.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 px-3 py-2 text-sm"
                  >
                    <span>
                      {formatOccurrence(occ.starts_at, occ.ends_at, "America/Argentina/Buenos_Aires", "es-AR")}
                      {occ.note && <span className="text-stone-500"> · {occ.note}</span>}
                    </span>
                    <form action={deleteEditorOccurrence}>
                      <input type="hidden" name="eventId" value={id} />
                      <input type="hidden" name="occurrenceId" value={occ.id} />
                      <Button type="submit" variant="ghost" size="sm">
                        Quitar
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <form action={addEditorOccurrence} className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <input type="hidden" name="eventId" value={id} />
              <Field label="Desde">
                <input type="datetime-local" name="startsAt" required className={inputClass} />
              </Field>
              <Field label="Hasta">
                <input type="datetime-local" name="endsAt" required className={inputClass} />
              </Field>
              <Field label="Nota (opcional)">
                <input name="note" className={inputClass} placeholder="Función 20 h" />
              </Field>
              <Button type="submit" variant="secondary" size="sm" className="self-end">
                Agregar fecha
              </Button>
            </form>
            {kind === "private" && event.status === "published" && (
              <p className="text-xs text-stone-500">
                Ojo: cambiar fechas o datos centrales de un evento privado publicado lo vuelve a
                revisión. Las fotos, el texto alternativo, las redes y el link de entradas no.
              </p>
            )}
          </Card>

          <Card title="Fotos" description="Hasta 6. La primera es la de la tarjeta.">
            {images.length > 0 && (
              <ul className="grid gap-3 sm:grid-cols-3">
                {images.map((img) => (
                  <li key={img.id} className="space-y-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={agendaImageUrl(img.storage_path)}
                      alt={img.alt_text}
                      className="aspect-[16/9] w-full rounded-lg border border-stone-200 object-cover"
                    />
                    <p className="text-xs text-stone-500">{img.alt_text || "(sin texto alternativo)"}</p>
                    <form action={deleteEditorImage}>
                      <input type="hidden" name="eventId" value={id} />
                      <input type="hidden" name="imageId" value={img.id} />
                      <Button type="submit" variant="ghost" size="sm">
                        Quitar foto
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <AgendaImageUpload uploadAction={addEditorImage} eventId={id} />
          </Card>

          <Card
            title="Diseño de pantalla (kiosco)"
            description="Cómo se ve este evento en las pantallas de los hoteles: diseño, fondo, logo, video y descripción."
          >
            <KioskSettingsForm
              eventId={id}
              formAction={updateEditorKiosk}
              initial={{
                layout: event.kiosk_layout,
                descriptionPos: event.kiosk_description_pos,
                bgPath: event.kiosk_bg_path,
                bgUrl: event.kiosk_bg_path ? agendaImageUrl(event.kiosk_bg_path) : null,
                logoPath: event.kiosk_logo_path,
                logoUrl: event.kiosk_logo_path ? agendaImageUrl(event.kiosk_logo_path) : null,
                videoUrl: event.kiosk_video_url,
                accentColor: event.kiosk_accent_color,
              }}
              preview={{
                title: event.title,
                imageUrl: images[0] ? agendaImageUrl(images[0].storage_path) : null,
                nextDateText: occurrences[0]
                  ? formatOccurrence(
                      occurrences[0].starts_at,
                      occurrences[0].ends_at,
                      "America/Argentina/Buenos_Aires",
                      "es-AR",
                    )
                  : null,
                venueName: event.venue_name,
                address: event.address,
                description: event.description,
                isFree: event.is_free,
                priceText: event.price_text,
              }}
            />
          </Card>
        </>
      )}

      {event.status === "approved_unpaid" && (
        <Card
          title="Pago de la publicación"
          description="El evento se aprueba primero y se paga después: al confirmarse el pago se publica."
        >
          <form action={startAgendaPayment} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="eventId" value={id} />
            <input type="hidden" name="kind" value="publication" />
            <Button type="submit">Pagar publicación</Button>
          </form>
          <form
            action={startAgendaPayment}
            className="mt-4 grid gap-3 border-t border-stone-100 pt-4 sm:grid-cols-[1fr_1fr_auto]"
          >
            <input type="hidden" name="eventId" value={id} />
            <input type="hidden" name="kind" value="featured" />
            <Field label="Destacado desde">
              <input type="date" name="featuredFrom" required className={inputClass} />
            </Field>
            <Field label="Destacado hasta">
              <input type="date" name="featuredTo" required className={inputClass} />
            </Field>
            <Button type="submit" variant="secondary" className="self-end">
              Crear orden de destacado
            </Button>
          </form>
          <p className="mt-2 text-xs text-stone-500">
            El destacado se paga con su propia orden desde Pagos y aparece
            primero en la agenda mientras esté vigente.
          </p>
        </Card>
      )}

      <Card title="Acciones">
        <div className="flex flex-wrap gap-2">
          {(event.status === "draft" || event.status === "rejected") && (
            <form action={submitEditorEvent}>
              <input type="hidden" name="eventId" value={id} />
              <Button type="submit">
                {kind === "municipal" ? "Publicar" : "Enviar a revisión"}
              </Button>
            </form>
          )}
          <form action={duplicateEditorEvent}>
            <input type="hidden" name="eventId" value={id} />
            <Button type="submit" variant="secondary">
              Duplicar evento
            </Button>
          </form>
          {event.status !== "archived" && (
            <form action={archiveEditorEvent}>
              <input type="hidden" name="eventId" value={id} />
              <Button type="submit" variant="secondary">
                Archivar
              </Button>
            </form>
          )}
        </div>
        {occurrences.length === 0 && (event.status === "draft" || event.status === "rejected") && (
          <p className="text-xs text-stone-500">
            Para {kind === "municipal" ? "publicar" : "enviar a revisión"} hace falta al menos una
            fecha.
          </p>
        )}
      </Card>
    </div>
  );
}
