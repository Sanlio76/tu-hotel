import { requireAgendaEditorPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";

import { EventPicker } from "./event-picker";

type StatsRow = {
  event_id: string;
  day: string;
  views: number;
  detail_opens: number;
  calendar_adds: number;
  shares: number;
  kiosk_views: number;
  hotels_count: number;
};

/**
 * Estadísticas del editor: totales por evento y por día, sin nombres de
 * hoteles (solo la cantidad de hoteles donde se mostró).
 */
export default async function EditorStatsPage({
  searchParams,
}: {
  searchParams: Promise<{ event?: string }>;
}) {
  const { organizerId } = await requireAgendaEditorPage();
  const { event: eventParam } = await searchParams;

  const supabase = await createClient();
  const { data: eventsData } = await supabase
    .from("agenda_events")
    .select("id, title")
    .eq("organizer_id", organizerId)
    .order("title", { ascending: true });
  const events = (eventsData ?? []) as Array<{ id: string; title: string }>;

  const selectedId =
    eventParam && events.some((e) => e.id === eventParam)
      ? eventParam
      : (events[0]?.id ?? null);

  let rows: StatsRow[] = [];
  if (selectedId) {
    const { data } = await supabase.rpc("agenda_editor_stats", {
      p_event_id: selectedId,
    });
    rows = (data ?? []) as StatsRow[];
  }

  const totals = rows.reduce(
    (acc, r) => ({
      views: acc.views + r.views,
      detail_opens: acc.detail_opens + r.detail_opens,
      calendar_adds: acc.calendar_adds + r.calendar_adds,
      shares: acc.shares + r.shares,
      kiosk_views: acc.kiosk_views + r.kiosk_views,
    }),
    { views: 0, detail_opens: 0, calendar_adds: 0, shares: 0, kiosk_views: 0 },
  );
  const hotelsCount = rows[0]?.hotels_count ?? 0;
  const maxViews = Math.max(1, ...rows.map((r) => r.views));

  return (
    <div className="space-y-8">
      <PageHeader
        title="Estadísticas"
        description="Vistas y acciones de tus eventos. Solo totales: nunca vas a ver nombres de hoteles."
      />

      {events.length === 0 ? (
        <EmptyState
          title="Todavía no hay eventos"
          description="Las estadísticas aparecen cuando tus eventos se muestran en los sitios de los hoteles."
        />
      ) : (
        <>
          <div className="max-w-md">
            <EventPicker events={events} selectedId={selectedId} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatCard label="Vistas en agendas" value={String(totals.views)} />
            <StatCard label="Aperturas del detalle" value={String(totals.detail_opens)} />
            <StatCard label="Agregados al calendario" value={String(totals.calendar_adds)} />
            <StatCard label="Compartidos" value={String(totals.shares)} />
            <StatCard label="Vistas en kiosco" value={String(totals.kiosk_views)} />
            <StatCard label="Hoteles donde se mostró" value={String(hotelsCount)} />
          </div>

          <Card title="Vistas por día" description="Últimos 30 días con movimiento.">
            {rows.length === 0 ? (
              <p className="text-sm text-stone-600">
                Este evento todavía no registró visitas.
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {rows.slice(0, 30).map((row) => (
                  <li key={`${row.event_id}-${row.day}`} className="flex items-center gap-3">
                    <span className="w-24 shrink-0 text-stone-600">{row.day}</span>
                    <span className="h-4 min-w-1 rounded bg-brand-700" style={{ width: `${Math.max(4, (row.views / maxViews) * 220)}px` }} />
                    <span className="text-stone-600">
                      {row.views} vistas · {row.detail_opens} aperturas ·{" "}
                      {row.calendar_adds} al calendario · {row.shares} compartidos ·{" "}
                      {row.kiosk_views} en kiosco
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
