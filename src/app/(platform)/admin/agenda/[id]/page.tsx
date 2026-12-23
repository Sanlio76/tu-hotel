import { Fragment } from "react";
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

import { LocationMapButton } from "@/components/agenda/location-map";
import { Field, inputClass } from "@/components/ui/field";
import {
  AGENDA_CATEGORIES,
} from "@/lib/agenda/display";
import { KioskSettingsForm } from "@/components/agenda/kiosk-settings-form";
import {
  approveAgendaEvent,
  archiveAgendaEventAdmin,
  publishAgendaEventAdmin,
  rejectAgendaEvent,
  submitAgendaEventAdmin,
  updateAgendaEventAdmin,
  updateAgendaKioskAdmin,
} from "../../actions";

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
  title_en: string | null;
  summary_en: string | null;
  description_en: string | null;
  city: string;
  is_free: boolean;
  price_text: string | null;
  ticket_url: string | null;
  social_links: Record<string, string> | null;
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
      "id, title, summary, description, category, venue_name, address, latitude, longitude, title_en, summary_en, description_en, city, is_free, price_text, ticket_url, social_links, kiosk_layout, kiosk_description_pos, kiosk_bg_path, kiosk_logo_path, kiosk_video_url, kiosk_accent_color, video_url, contact_name, contact_whatsapp, contact_phone, contact_email, show_whatsapp, show_phone, show_email, status, rejection_reason, organizer:agenda_organizers(name, kind)",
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
                  className="aspect-[16/9] w-full rounded-lg border border-[var(--adm-line,#E4E4DF)] object-cover"
                />
                <p className="mt-1 text-xs text-stone-500">{img.alt_text}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Editar evento" description="Datos centrales, precio, entradas y redes. Para privados publicados, un cambio mayor vuelve a revisión.">
        <form action={updateAgendaEventAdmin} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="eventId" value={event.id} />
          <Field label="Título">
            <input name="title" required defaultValue={event.title} className={inputClass} />
          </Field>
          <Field label="Categoría">
            <select name="category" defaultValue={event.category} className={inputClass}>
              {AGENDA_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Resumen corto">
              <input name="summary" required defaultValue={event.summary} className={inputClass} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Descripción completa">
              <textarea name="description" required rows={5} defaultValue={event.description} className={inputClass} />
            </Field>
          </div>
          <Field label="Lugar">
            <input name="venueName" required defaultValue={event.venue_name} className={inputClass} />
          </Field>
          <Field label="Dirección">
            <input name="address" defaultValue={event.address ?? ""} className={inputClass} />
          </Field>
          <input type="hidden" name="latitude" value={event.latitude?.toString() ?? ""} />
          <input type="hidden" name="longitude" value={event.longitude?.toString() ?? ""} />
          <Field
            label="Ubicación en el mapa"
            help="Abre Google Maps con el lugar guardado (se actualiza al guardar cambios). El huésped ve «Cómo llegar desde tu ubicación»."
          >
            <LocationMapButton
              label="Ver en el mapa"
              venueName={event.venue_name}
              address={event.address}
              latitude={event.latitude}
              longitude={event.longitude}
            />
          </Field>
          <label className="flex items-end gap-2 pb-2 text-sm font-medium text-stone-900">
            <input type="checkbox" name="isFree" defaultChecked={event.is_free} className="h-4 w-4 accent-brand-800" />
            Es gratis
          </label>
          <Field label="Precio — texto libre">
            <input name="priceText" defaultValue={event.price_text ?? ""} className={inputClass} />
          </Field>
          <Field label="Link de entradas">
            <input name="ticketUrl" defaultValue={event.ticket_url ?? ""} className={inputClass} />
          </Field>
          <Field label="Instagram">
            <input name="social_instagram" defaultValue={social.instagram ?? ""} className={inputClass} />
          </Field>
          <Field label="Facebook">
            <input name="social_facebook" defaultValue={social.facebook ?? ""} className={inputClass} />
          </Field>
          <Field label="TikTok">
            <input name="social_tiktok" defaultValue={social.tiktok ?? ""} className={inputClass} />
          </Field>
          <Field label="Web">
            <input name="social_web" defaultValue={social.web ?? ""} className={inputClass} />
          </Field>
          <Field label="WhatsApp">
            <input name="social_whatsapp" defaultValue={social.whatsapp ?? ""} className={inputClass} />
          </Field>
          <Field label="YouTube">
            <input name="social_youtube" defaultValue={social.youtube ?? ""} className={inputClass} />
          </Field>
          <Field label="Spotify">
            <input name="social_spotify" defaultValue={social.spotify ?? ""} className={inputClass} />
          </Field>
          {[1, 2, 3].map((n) => (
            <Fragment key={n}>
              <Field label={`Otro enlace ${n}: título`}>
                <input
                  name={`social_other_${n}_label`}
                  defaultValue={social[`other_${n}_label`] ?? ""}
                  className={inputClass}
                />
              </Field>
              <Field label={`Otro enlace ${n}: URL`}>
                <input
                  name={`social_other_${n}`}
                  defaultValue={social[`other_${n}`] ?? ""}
                  className={inputClass}
                />
              </Field>
            </Fragment>
          ))}
          <div className="sm:col-span-2">
            <Field
              label="Video del evento (detalle público)"
              help="YouTube, Vimeo o archivo mp4/webm del bucket. Sin autoplay con sonido: se reproduce al tocar."
            >
              <input
                name="videoUrl"
                defaultValue={event.video_url ?? event.kiosk_video_url ?? ""}
                className={inputClass}
                placeholder="https://www.youtube.com/watch?v=…"
              />
            </Field>
          </div>
          <input type="hidden" name="initialAddress" value={event.address ?? ""} />
          <input type="hidden" name="initialLatitude" value={event.latitude?.toString() ?? ""} />
          <input type="hidden" name="initialLongitude" value={event.longitude?.toString() ?? ""} />
          <Field label="Nombre de contacto">
            <input name="contactName" defaultValue={event.contact_name ?? ""} className={inputClass} />
          </Field>
          <Field label="Email de contacto" help="Si se muestra, puede recibir spam.">
            <input name="contactEmail" type="email" defaultValue={event.contact_email ?? ""} className={inputClass} />
            <label className="mt-1 flex items-center gap-2 text-xs">
              <input type="checkbox" name="showEmail" defaultChecked={event.show_email} className="h-4 w-4 accent-brand-800" />
              Mostrar al público
            </label>
          </Field>
          <Field label="WhatsApp de contacto (solo números)">
            <input name="contactWhatsapp" inputMode="tel" defaultValue={event.contact_whatsapp ?? ""} className={inputClass} />
            <label className="mt-1 flex items-center gap-2 text-xs">
              <input type="checkbox" name="showWhatsapp" defaultChecked={event.show_whatsapp} className="h-4 w-4 accent-brand-800" />
              Mostrar al público
            </label>
          </Field>
          <Field label="Teléfono de contacto">
            <input name="contactPhone" inputMode="tel" defaultValue={event.contact_phone ?? ""} className={inputClass} />
            <label className="mt-1 flex items-center gap-2 text-xs">
              <input type="checkbox" name="showPhone" defaultChecked={event.show_phone} className="h-4 w-4 accent-brand-800" />
              Mostrar al público
            </label>
          </Field>
          <Field label="Título (EN, opcional)">
            <input name="titleEn" defaultValue={event.title_en ?? ""} className={inputClass} />
          </Field>
          <Field label="Resumen (EN, opcional)">
            <input name="summaryEn" defaultValue={event.summary_en ?? ""} className={inputClass} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Descripción (EN, opcional)">
              <textarea name="descriptionEn" rows={3} defaultValue={event.description_en ?? ""} className={inputClass} />
            </Field>
          </div>
          <div className="self-end">
            <Button type="submit">Guardar cambios</Button>
          </div>
        </form>
      </Card>

      <Card
        title="Diseño de pantalla (kiosco)"
        description="Cómo se ve este evento en las pantallas de los hoteles: diseño, fondo, logo, video y descripción."
      >
        <KioskSettingsForm
          eventId={event.id}
          formAction={updateAgendaKioskAdmin}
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

      <Card title="Revisión">
        <div className="flex flex-wrap items-center gap-2">
          {(event.status === "draft" || event.status === "rejected") && (
            <form action={submitAgendaEventAdmin}>
              <input type="hidden" name="eventId" value={event.id} />
              <Button type="submit">
                {organizer?.kind === "municipal" ? "Publicar" : "Enviar a revisión"}
              </Button>
            </form>
          )}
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
