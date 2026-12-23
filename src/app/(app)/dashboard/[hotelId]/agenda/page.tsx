import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { Tabs } from "@/components/ui/tabs";
import { normalizeSearchText } from "@/lib/search-text";

import { bricolage, inter } from "../reception/fonts";
import "./agenda-tokens.css";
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
    tab?: string;
  }>;
}) {
  const { hotelId } = await params;
  const toolbarParams = await searchParams;
  const { error, ok } = toolbarParams;
  const activeTab = toolbarParams.tab === "estadisticas" ? "estadisticas" : "eventos";
  const categoryHref = (category: string) => {
    const params = new URLSearchParams();
    if (toolbarParams.q) params.set("q", toolbarParams.q);
    if (category) params.set("category", category);
    const qs = params.toString();
    return `/dashboard/${hotelId}/agenda${qs ? `?${qs}` : ""}`;
  };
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

  const kioscoHref = `/h/${hotel.hotelSlug}/agenda/kiosco`;
  const qrHref = `/dashboard/${hotelId}/agenda/qr?tipo=tarjeta`;
  const statsRows = [...statsByEvent.entries()];

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} agenda-scope -mx-4 -mt-8 space-y-6 px-4 pt-3 pb-28 sm:-mx-6 sm:px-6 sm:pb-10`}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="age-display text-[26px] leading-none font-extrabold text-[var(--age-ink,#1C2624)] sm:text-3xl">
            Agenda<span className="hidden sm:inline"> de eventos</span>
          </h1>
          <p className="mt-1.5 text-[13px] text-[var(--age-muted,#5C6663)]">
            <span className="sm:hidden">
              {activeTab === "estadisticas"
                ? "Último mes"
                : city
                  ? `Eventos de ${prettyCity(city)}`
                  : "Sin ciudad cargada"}
            </span>
            <span className="hidden sm:inline">
              {city
                ? `Eventos de ${prettyCity(city)}, como los ve el huésped (destacados pagos primero).`
                : "Todavía no hay una ciudad cargada para este hotel: pedí al administrador global que complete la ciudad en el detalle del hotel."}
            </span>
          </p>
        </div>
        <div className="hidden items-center gap-2 sm:flex">
          <Button href={kioscoHref} variant="secondary" size="sm">
            Abrir kiosco
          </Button>
          <Button href={qrHref} size="sm">
            Imprimir QR
          </Button>
        </div>
      </header>

      {!city && (
        <Alert tone="info">
          Todavía no hay una ciudad cargada para este hotel: pedí al administrador global que complete la ciudad en el
          detalle del hotel.
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      <Tabs
        activeId={activeTab}
        tabs={[
          {
            id: "eventos",
            label: "Eventos",
            href: categoryHref(toolbarParams.category ?? ""),
          },
          {
            id: "estadisticas",
            label: "Estadísticas",
            href: `/dashboard/${hotelId}/agenda?tab=estadisticas`,
          },
        ]}
      />

      {activeTab === "eventos" && (
        <>
          <nav aria-label="Categorías" className="flex gap-2 overflow-x-auto pb-1">
            {[{ value: "", label: "Todas" }, ...AGENDA_CATEGORIES].map((c) => {
              const active = (toolbarParams.category ?? "") === c.value;
              return (
                <Link
                  key={c.value || "todas"}
                  href={categoryHref(c.value)}
                  scroll={false}
                  aria-current={active ? "true" : undefined}
                  className={`inline-flex min-h-[var(--age-control-h,44px)] shrink-0 items-center rounded-full px-4 text-sm font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                    active
                      ? "bg-[var(--age-accent,#134E48)] text-white"
                      : "border border-[var(--age-line,#E4E4DF)] bg-[var(--age-surface,#FFFFFF)] text-[var(--age-ink,#1C2624)] hover:bg-[var(--age-accent-soft,#E7EFED)]"
                  }`}
                >
                  {c.label}
                </Link>
              );
            })}
          </nav>

          <ListToolbar
            params={toolbarParams}
            total={total}
            page={pagination.page}
            totalPages={totalPagesFor(total, pagination.pageSize)}
            searchPlaceholder="Buscar por título o lugar…"
          />
        </>
      )}

      {activeTab === "eventos" && (events.length === 0 ? (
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
        <ul className="space-y-3">
          {events.map((event) => {
            const imageUrl = eventImageUrl(event);
            const day = event.nextOccurrence
              ? new Intl.DateTimeFormat("es-AR", { timeZone: hotel.timezone, day: "2-digit" }).format(
                  new Date(event.nextOccurrence.starts_at),
                )
              : "—";
            const month = event.nextOccurrence
              ? new Intl.DateTimeFormat("es-AR", { timeZone: hotel.timezone, month: "short" })
                  .format(new Date(event.nextOccurrence.starts_at))
                  .replace(".", "")
                  .toUpperCase()
              : "";
            return (
              <li
                key={event.id}
                className="overflow-hidden rounded-[var(--age-radius-card,18px)] border border-[var(--age-line,#E4E4DF)] bg-[var(--age-surface,#FFFFFF)] shadow-sm"
              >
                {imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={imageUrl}
                    alt={event.images[0]?.alt_text ?? ""}
                    className="h-44 w-full object-cover sm:hidden"
                  />
                )}
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4">
                  <div className="flex min-w-0 flex-1 gap-3 sm:gap-4">
                    <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[var(--age-accent-soft,#E7EFED)] text-center">
                      <span>
                        <span className="age-display block text-2xl leading-none font-extrabold tabular-nums text-[var(--age-accent,#134E48)]">
                          {day}
                        </span>
                        <span className="mt-0.5 block text-[11px] font-bold tracking-wider text-[var(--age-accent,#134E48)]">
                          {month}
                        </span>
                      </span>
                    </span>
                    {imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={imageUrl}
                        alt={event.images[0]?.alt_text ?? ""}
                        className="hidden h-16 w-24 shrink-0 rounded-lg border border-[var(--age-line,#E4E4DF)] object-cover sm:block"
                      />
                    ) : (
                      <span className="hidden h-16 w-24 shrink-0 items-center justify-center rounded-lg bg-[#F6F3EC] text-xs text-[var(--age-muted,#5C6663)] sm:flex">
                        Sin foto
                      </span>
                    )}
                    <div className="min-w-0 space-y-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/h/${hotel.hotelSlug}/agenda/${event.id}`}
                          className="font-bold text-[var(--age-ink,#1C2624)] hover:text-brand-800 hover:underline"
                        >
                          {event.title}
                        </Link>
                        {event.featuredPaid && <Badge tone="info">Destacado pago</Badge>}
                        {event.highlightedByHotel && <Badge tone="success">Tu destacado</Badge>}
                        {event.is_free && <Badge tone="neutral">Gratis</Badge>}
                      </p>
                      <p className="text-sm text-[var(--age-muted,#5C6663)]">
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
                  <div className="flex items-center justify-between gap-2 border-t border-[var(--age-line,#E4E4DF)] pt-3 sm:border-0 sm:pt-0 sm:shrink-0">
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
                </div>
              </li>
            );
          })}
        </ul>
      ))}

      {activeTab === "eventos" && (
        <p className="text-[13px] text-[var(--age-muted,#5C6663)]">
          Así los ve el huésped: los destacados pagos van primero. Tocar un evento abre su página.
        </p>
      )}

      {activeTab === "estadisticas" && (
        <section className="space-y-3">
          <h2 className="sr-only">Tus estadísticas (último mes)</h2>
          {statsByEvent.size === 0 ? (
            <p className="text-sm text-[var(--age-muted,#5C6663)]">
              Todavía no hay visitas registradas en el último mes.
            </p>
          ) : (
            <>
              <ul className="space-y-3 sm:hidden">
                {statsRows.map(([eventId, row]) => (
                  <li
                    key={eventId}
                    className="rounded-[var(--age-radius-card,18px)] border border-[var(--age-line,#E4E4DF)] bg-[var(--age-surface,#FFFFFF)] p-4 shadow-sm"
                  >
                    <p className="font-bold text-[var(--age-ink,#1C2624)]">
                      {titleById.get(eventId) ?? "Evento"}
                    </p>
                    <p className="mt-1">
                      <span className="age-display text-3xl font-extrabold tabular-nums text-[var(--age-accent,#134E48)]">
                        {row.views}
                      </span>{" "}
                      <span className="text-sm text-[var(--age-muted,#5C6663)]">vistas</span>
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--age-line,#E4E4DF)] pt-3 text-sm">
                      <p>
                        <span className="font-extrabold tabular-nums">{row.detail_opens}</span>{" "}
                        <span className="text-[var(--age-muted,#5C6663)]">aperturas</span>
                      </p>
                      <p>
                        <span className="font-extrabold tabular-nums">{row.calendar_adds}</span>{" "}
                        <span className="text-[var(--age-muted,#5C6663)]">al calendario</span>
                      </p>
                      <p>
                        <span className="font-extrabold tabular-nums">{row.shares}</span>{" "}
                        <span className="text-[var(--age-muted,#5C6663)]">compartidos</span>
                      </p>
                      <p>
                        <span className="font-extrabold tabular-nums">{row.kiosk_views}</span>{" "}
                        <span className="text-[var(--age-muted,#5C6663)]">en kiosco</span>
                      </p>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="hidden overflow-hidden rounded-[var(--age-radius-card,18px)] border border-[var(--age-line,#E4E4DF)] bg-[var(--age-surface,#FFFFFF)] shadow-sm sm:block">
                <table className="w-full border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr className="text-left text-[11px] font-bold tracking-wider text-[var(--age-muted,#5C6663)] uppercase">
                      <th className="px-4 py-2.5">Evento · Último mes</th>
                      <th className="px-4 py-2.5 text-right">Vistas</th>
                      <th className="px-4 py-2.5 text-right">Aperturas</th>
                      <th className="px-4 py-2.5 text-right">Al calendario</th>
                      <th className="px-4 py-2.5 text-right">Compartidos</th>
                      <th className="px-4 py-2.5 text-right">En kiosco</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--age-line,#E4E4DF)]">
                    {statsRows.map(([eventId, row]) => (
                      <tr key={eventId}>
                        <td className="px-4 py-3 font-bold text-[var(--age-ink,#1C2624)]">
                          {titleById.get(eventId) ?? "Evento"}
                        </td>
                        <td className="age-display px-4 py-3 text-right text-lg font-extrabold tabular-nums text-[var(--age-accent,#134E48)]">
                          {row.views}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">{row.detail_opens}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">{row.calendar_adds}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">{row.shares}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">{row.kiosk_views}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <p className="text-sm text-[var(--age-muted,#5C6663)]">
            Vistas y acciones de los eventos en tu agenda. Solo las de tu hotel.
          </p>
        </section>
      )}

      {activeTab === "eventos" && (
        <ActionBar className="sm:hidden">
          <div className="grid grid-cols-2 gap-2">
            <Link
              href={kioscoHref}
              className="flex min-h-[var(--age-primary-h,56px)] items-center justify-center rounded-[var(--age-radius-btn-lg,16px)] border border-[var(--age-accent,#134E48)] bg-white px-4 text-base font-bold text-[var(--age-accent,#134E48)] shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
            >
              Abrir kiosco
            </Link>
            <Link
              href={qrHref}
              className="flex min-h-[var(--age-primary-h,56px)] items-center justify-center rounded-[var(--age-radius-btn-lg,16px)] bg-[var(--age-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
            >
              Imprimir QR
            </Link>
          </div>
        </ActionBar>
      )}
    </div>
  );
}
