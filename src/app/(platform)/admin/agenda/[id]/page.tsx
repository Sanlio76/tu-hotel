import Link from "next/link";
import { notFound } from "next/navigation";

import { requirePlatformAdminPage } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import {
  AGENDA_STATUS_LABEL,
  agendaCategoryLabel,
  agendaImageUrl,
  agendaStatusTone,
  formatOccurrence,
} from "@/lib/agenda/display";

import {
  approveAgendaEvent,
  archiveAgendaEventAdmin,
  publishAgendaEventAdmin,
  rejectAgendaEvent,
} from "../../actions";

type EventDetail = {
  id: string;
  title: string;
  summary: string;
  description: string;
  category: string;
  venue_name: string;
  address: string | null;
  city: string;
  is_free: boolean;
  price_text: string | null;
  ticket_url: string | null;
  social_links: Record<string, string> | null;
  status: string;
  rejection_reason: string | null;
  organizer: { name: string; kind: string } | { name: string; kind: string }[] | null;
};

const SOCIAL_LABEL: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  web: "Web",
  whatsapp: "WhatsApp",
};

/** Detalle de revisión de un evento (admin global). */
export default async function AdminAgendaEventDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  await requirePlatformAdminPage();
  const { id } = await params;
  const { error, ok } = await searchParams;

  const admin = createAdminClient();
  const { data } = await admin
    .from("agenda_events")
    .select(
      "id, title, summary, description, category, venue_name, address, city, is_free, price_text, ticket_url, social_links, status, rejection_reason, organizer:agenda_organizers(name, kind)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const event = data as unknown as EventDetail;
  const organizer = Array.isArray(event.organizer) ? event.organizer[0] : event.organizer;

  const { data: occData } = await admin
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

  const { data: imgData } = await admin
    .from("agenda_event_images")
    .select("id, storage_path, alt_text")
    .eq("event_id", id)
    .order("sort_order", { ascending: true });
  const images = (imgData ?? []) as Array<{ id: string; storage_path: string; alt_text: string }>;

  const social = event.social_links ?? {};

  return (
    <div className="space-y-8">
      <PageHeader
        breadcrumb={
          <Link href="/admin/agenda" className="hover:text-stone-900">
            ← Agenda
          </Link>
        }
        title={event.title}
        description={`${agendaCategoryLabel(event.category)} · ${event.city}${
          organizer ? ` · ${organizer.name} (${organizer.kind === "municipal" ? "Municipal" : "Privado"})` : ""
        }`}
        actions={
          <Badge tone={agendaStatusTone(event.status)}>
            {AGENDA_STATUS_LABEL[event.status] ?? event.status}
          </Badge>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}
      {event.status === "rejected" && event.rejection_reason && (
        <Alert tone="warning">Rechazado: {event.rejection_reason}</Alert>
      )}

      <Card title="Contenido">
        <div className="space-y-3 text-sm">
          <p className="font-medium">{event.summary}</p>
          <p className="whitespace-pre-wrap text-stone-700">{event.description}</p>
          <dl className="grid gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Lugar</dt>
              <dd className="mt-0.5">
                {event.venue_name}
                {event.address ? ` · ${event.address}` : ""}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Precio</dt>
              <dd className="mt-0.5">
                {event.is_free ? "Gratis" : event.price_text ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Entradas</dt>
              <dd className="mt-0.5">
                {event.ticket_url ? (
                  <a
                    href={event.ticket_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="break-all text-brand-800 underline"
                  >
                    {event.ticket_url}
                  </a>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Redes</dt>
              <dd className="mt-0.5 space-y-0.5">
                {Object.entries(social).length === 0
                  ? "—"
                  : Object.entries(social).map(([key, value]) => (
                      <p key={key}>
                        <span className="text-stone-500">{SOCIAL_LABEL[key] ?? key}: </span>
                        <a
                          href={value}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="break-all text-brand-800 underline"
                        >
                          {value}
                        </a>
                      </p>
                    ))}
              </dd>
            </div>
          </dl>
        </div>
      </Card>

      <Card title="Fechas">
        {occurrences.length === 0 ? (
          <p className="text-sm text-stone-600">Sin fechas cargadas.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {occurrences.map((occ) => (
              <li key={occ.id}>
                {formatOccurrence(occ.starts_at, occ.ends_at, "America/Argentina/Buenos_Aires", "es-AR")}
                {occ.note && <span className="text-stone-500"> · {occ.note}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Fotos">
        {images.length === 0 ? (
          <p className="text-sm text-stone-600">Sin fotos.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-3">
            {images.map((img) => (
              <li key={img.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={agendaImageUrl(img.storage_path)}
                  alt={img.alt_text}
                  className="aspect-[16/9] w-full rounded-lg border border-stone-200 object-cover"
                />
                <p className="mt-1 text-xs text-stone-500">{img.alt_text}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Revisión">
        <div className="flex flex-wrap items-center gap-2">
          {event.status === "in_review" && (
            <>
              <form action={approveAgendaEvent}>
                <input type="hidden" name="eventId" value={event.id} />
                <Button type="submit">Aprobar</Button>
              </form>
              <form action={rejectAgendaEvent} className="flex items-center gap-2">
                <input type="hidden" name="eventId" value={event.id} />
                <input
                  name="reason"
                  required
                  placeholder="Motivo del rechazo"
                  aria-label="Motivo del rechazo"
                  className="w-56 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                />
                <Button type="submit" variant="secondary">
                  Rechazar
                </Button>
              </form>
            </>
          )}
          {event.status === "approved_unpaid" && (
            <form action={publishAgendaEventAdmin}>
              <input type="hidden" name="eventId" value={event.id} />
              <Button type="submit">Publicar ahora</Button>
            </form>
          )}
          {event.status !== "archived" && (
            <form action={archiveAgendaEventAdmin}>
              <input type="hidden" name="eventId" value={event.id} />
              <Button type="submit" variant="secondary">
                Archivar
              </Button>
            </form>
          )}
        </div>
      </Card>
    </div>
  );
}
