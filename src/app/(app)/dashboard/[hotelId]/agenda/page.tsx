import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { inputClass } from "@/components/ui/field";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { PageHeader } from "@/components/ui/page-header";
import { normalizeSearchText } from "@/lib/search-text";
import {
  AGENDA_CATEGORIES,
  agendaCategoryLabel,
  formatOccurrence,
} from "@/lib/agenda/display";
import { LocationMapButton } from "@/components/agenda/location-map";
import { eventImageUrl, fetchCityAgenda } from "@/lib/agenda/public";
import { hotelToday } from "@/lib/hotel-today";
import { can } from "@/lib/permissions";
import { parsePagination, totalPagesFor } from "@/lib/pagination";

import { setAgendaHighlight } from "./actions";

function prettyCity(city: string): string {
  return city
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** Agenda de la ciudad en el panel del hotel: destacados propios, QR y stats. */
export default async function HotelAgendaPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{
    error?: string;
    ok?: string;
    q?: string;
    category?: string;
    page?: string;
  }>;
}) {
  const { hotelId } = await params;
  const toolbarParams = await searchParams;
  const { error, ok } = toolbarParams;
  const hotel = await requirePermission(hotelId, "agenda", "view");
  const canHighlight = can(hotel.permissions, "agenda", "highlight");
  const pagination = parsePagination(toolbarParams, 25);

  const supabase = await createClient();
  const { data: hotelRow } = await supabase
    .from("hotels")
    .select("city, name, latitude, longitude")
    .eq("id", hotelId)
    .maybeSingle();
  const city = hotelRow?.city ?? null;

  const allEvents = city
    ? await fetchCityAgenda(supabase, {
        city,
        hotelId,
        timezone: hotel.timezone,
      })
    : [];

  const q = normalizeSearchText(toolbarParams.q ?? "");
  const filtered = allEvents.filter((event) => {
    if (toolbarParams.category && event.category !== toolbarParams.category) return false;
    if (!q) return true;
    return normalizeSearchText(
      `${event.title} ${event.venue_name} ${agendaCategoryLabel(event.category)}`,
    ).includes(q);
  });
  const total = filtered.length;
  const events = filtered.slice(pagination.from, pagination.to);

  // Estadísticas de este hotel en el último mes.
  const today = hotelToday(hotel.timezone);
  const fromDate = new Date(`${today}T12:00:00Z`);
  fromDate.setUTCDate(fromDate.getUTCDate() - 30);
  const fromStr = fromDate.toISOString().slice(0, 10);
  const { data: statsData } = await supabase
    .from("agenda_event_stats")
    .select("event_id, views, detail_opens, calendar_adds, shares, kiosk_views")
    .eq("hotel_id", hotelId)
    .gte("day", fromStr);
  type StatRow = {
    event_id: string;
    views: number;
    detail_opens: number;
    calendar_adds: number;
    shares: number;
    kiosk_views: number;
  };
  const stats = (statsData ?? []) as StatRow[];
  const statsByEvent = new Map<string, StatRow>();
  for (const row of stats) {
    const prev = statsByEvent.get(row.event_id);
    if (!prev) {
      statsByEvent.set(row.event_id, { ...row });
    } else {
      prev.views += row.views;
      prev.detail_opens += row.detail_opens;
      prev.calendar_adds += row.calendar_adds;
      prev.shares += row.shares;
      prev.kiosk_views += row.kiosk_views;
    }
  }
  const titleById = new Map(allEvents.map((e) => [e.id, e.title]));
  if (statsByEvent.size > 0) {
    const missing = [...statsByEvent.keys()].filter((id) => !titleById.has(id));
    if (missing.length > 0) {
      const { data: extra } = await supabase
        .from("agenda_events")
        .select("id, title")
        .in("id", missing);
      for (const row of (extra ?? []) as Array<{ id: string; title: string }>) {
        titleById.set(row.id, row.title);
      }
    }
  }

  return (
    <div className="space-y-8">
      <PageHeader
        breadcrumb={
          <>
            <Link href="/dashboard" className="hover:text-stone-900">
              Panel
            </Link>{" "}
            / Agenda
          </>
        }
        title="Agenda de eventos"
        description={
          city
            ? `Eventos de ${prettyCity(city)}, como los ve el huésped (destacados pagos primero).`
            : "Todavía no hay una ciudad cargada para este hotel: pedí al administrador global que complete la ciudad en el detalle del hotel."
        }
        actions={
          <>
            <Button href={`/h/${hotel.hotelSlug}/agenda/kiosco`} variant="secondary" size="sm">
              Abrir kiosco
            </Button>
            <Button href={`/dashboard/${hotelId}/agenda/qr?tipo=tarjeta`} size="sm">
              Imprimir QR
            </Button>
          </>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      <ListToolbar
        params={toolbarParams}
        total={total}
        page={pagination.page}
        totalPages={totalPagesFor(total, pagination.pageSize)}
        searchPlaceholder="Buscar por título o lugar…"
      >
        <label className="text-sm text-stone-600">
          <span className="sr-only">Categoría</span>
          <select
            name="category"
            defaultValue={toolbarParams.category ?? ""}
            className={inputClass}
          >
            <option value="">Todas las categorías</option>
            {AGENDA_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </ListToolbar>

      {events.length === 0 ? (
        <EmptyState
          title={
            toolbarParams.q || toolbarParams.category
              ? "Sin coincidencias"
              : "Todavía no hay eventos"
          }
          description={
            toolbarParams.q || toolbarParams.category
              ? "Probá con otros filtros o limpiá la búsqueda."
              : "Cuando haya eventos publicados en tu ciudad, van a aparecer acá."
          }
        />
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
          {events.map((event) => (
            <li key={event.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
              <div className="flex min-w-0 gap-4">
                {eventImageUrl(event) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={eventImageUrl(event)!}
                    alt={event.images[0]?.alt_text ?? ""}
                    className="hidden h-16 w-24 shrink-0 rounded-lg border border-stone-200 object-cover sm:block"
                  />
                )}
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/h/${hotel.hotelSlug}/agenda/${event.id}`}
                      className="font-medium text-stone-900 hover:text-brand-800 hover:underline"
                    >
                      {event.title}
                    </Link>
                    {event.featuredPaid && <Badge tone="info">Destacado pago</Badge>}
                    {event.highlightedByHotel && <Badge tone="success">Tu destacado</Badge>}
                    {event.is_free && <Badge tone="neutral">Gratis</Badge>}
                  </p>
                  <p className="text-sm text-stone-600">
                    {event.nextOccurrence
                      ? formatOccurrence(
                          event.nextOccurrence.starts_at,
                          event.nextOccurrence.ends_at,
                          hotel.timezone,
                          "es-AR",
                        )
                      : "Sin fecha próxima"}
                    {" · "}
                    {event.venue_name}
                    {" · "}
                    {agendaCategoryLabel(event.category)}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <LocationMapButton
                  label="Ver ubicación"
                  venueName={event.venue_name}
                  address={event.address}
                  latitude={event.latitude}
                  longitude={event.longitude}
                  hotel={{
                    name: hotelRow?.name ?? hotel.hotelName,
                    latitude: hotelRow?.latitude ?? null,
                    longitude: hotelRow?.longitude ?? null,
                  }}
                />
              {canHighlight && (
                <form action={setAgendaHighlight} className="shrink-0">
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <input type="hidden" name="eventId" value={event.id} />
                  <input
                    type="hidden"
                    name="highlight"
                    value={event.highlightedByHotel ? "false" : "true"}
                  />
                  <Button type="submit" variant="secondary" size="sm">
                    {event.highlightedByHotel ? "Quitar destacado" : "Destacar"}
                  </Button>
                </form>
              )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Card
        title="Tus estadísticas (último mes)"
        description="Vistas y acciones de los eventos en tu agenda. Solo las de tu hotel."
      >
        {statsByEvent.size === 0 ? (
          <p className="text-sm text-stone-600">
            Todavía no hay visitas registradas en el último mes.
          </p>
        ) : (
          <ul className="divide-y divide-stone-200 text-sm">
            {[...statsByEvent.entries()].map(([eventId, row]) => (
              <li key={eventId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-medium">{titleById.get(eventId) ?? "Evento"}</span>
                <span className="text-stone-600">
                  {row.views} vistas · {row.detail_opens} aperturas · {row.calendar_adds}{" "}
                  al calendario · {row.shares} compartidos · {row.kiosk_views} en kiosco
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
