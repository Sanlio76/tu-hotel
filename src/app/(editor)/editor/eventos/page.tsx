import Link from "next/link";

import { requireAgendaEditorPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, inputClass } from "@/components/ui/field";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { PageHeader } from "@/components/ui/page-header";
import {
  AGENDA_CATEGORIES,
  AGENDA_EVENT_STATUSES,
  AGENDA_STATUS_LABEL,
  agendaCategoryLabel,
  agendaStatusTone,
} from "@/lib/agenda/display";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";

import { duplicateEditorEvent } from "./actions";

/** Mis eventos del organizador, con filtros por URL (ListToolbar). */
export default async function EditorEventsPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    ok?: string;
    q?: string;
    status?: string;
    category?: string;
    from?: string;
    to?: string;
    page?: string;
  }>;
}) {
  const { organizerId } = await requireAgendaEditorPage();
  const params = await searchParams;
  const { error, ok } = params;
  const pagination = parsePagination(params, 25);
  const statusFilter =
    params.status && (AGENDA_EVENT_STATUSES as readonly string[]).includes(params.status)
      ? params.status
      : "";
  const categoryFilter = params.category ?? "";
  const safeQ = sanitizeIlike(params.q ?? "");

  const supabase = await createClient();

  // Filtro por rango de fechas: eventos con alguna ocurrencia en el rango.
  let eventIdsInRange: string[] | null = null;
  if (params.from || params.to) {
    // occurrences no tiene organizer_id: se cruza con los eventos propios abajo.
    let occQuery = supabase
      .from("agenda_event_occurrences")
      .select("event_id")
      .limit(2000);
    if (params.from) occQuery = occQuery.gte("starts_at", `${params.from}T00:00:00Z`);
    if (params.to) occQuery = occQuery.lte("starts_at", `${params.to}T23:59:59Z`);
    const { data: occData } = await occQuery;
    const { data: ownEvents } = await supabase
      .from("agenda_events")
      .select("id")
      .eq("organizer_id", organizerId);
    const ownIds = new Set(((ownEvents ?? []) as Array<{ id: string }>).map((e) => e.id));
    eventIdsInRange = Array.from(
      new Set(
        ((occData ?? []) as Array<{ event_id: string }>)
          .map((o) => o.event_id)
          .filter((id) => ownIds.has(id)),
      ),
    );
  }

  const applyFilter = <T extends object>(query: T): T => {
    let next = query as unknown as {
      eq: (c: string, v: string) => typeof next;
      ilike: (c: string, v: string) => typeof next;
      in: (c: string, v: string[]) => typeof next;
    };
    next = next.eq("organizer_id", organizerId);
    if (statusFilter) next = next.eq("status", statusFilter);
    if (categoryFilter) next = next.eq("category", categoryFilter);
    if (safeQ) next = next.ilike("title", `%${safeQ}%`);
    if (eventIdsInRange) {
      next = eventIdsInRange.length
        ? next.in("id", eventIdsInRange)
        : next.eq("id", "00000000-0000-0000-0000-000000000000");
    }
    return next as T;
  };

  const { count } = await applyFilter(
    supabase.from("agenda_events").select("id", { count: "exact", head: true }),
  );
  const total = count ?? 0;

  const { data } = await applyFilter(
    supabase
      .from("agenda_events")
      .select(
        "id, title, category, venue_name, status, rejection_reason, created_at, updated_at, organizer:agenda_organizers(kind)",
      ),
  )
    .order("updated_at", { ascending: false })
    .range(pagination.from, pagination.to - 1);

  type EventRow = {
    id: string;
    title: string;
    category: string;
    venue_name: string;
    status: string;
    rejection_reason: string | null;
    organizer: { kind: string } | { kind: string }[] | null;
  };
  const events = (data ?? []) as unknown as EventRow[];

  // Próxima fecha de cada evento visible.
  const nextByEvent = new Map<string, string>();
  if (events.length > 0) {
    const { data: occs } = await supabase
      .from("agenda_event_occurrences")
      .select("event_id, starts_at")
      .in(
        "event_id",
        events.map((e) => e.id),
      )
      .gte("starts_at", new Date().toISOString())
      .order("starts_at", { ascending: true });
    for (const occ of (occs ?? []) as Array<{ event_id: string; starts_at: string }>) {
      if (!nextByEvent.has(occ.event_id)) nextByEvent.set(occ.event_id, occ.starts_at);
    }
  }

  return (
    <div className="space-y-6 pb-24 sm:pb-0">
      <PageHeader
        title="Mis eventos"
        description="Los eventos de tu organización, con su estado de publicación."
        actions={
          <span className="hidden sm:inline-block">
            <Button href="/editor/eventos/nuevo" size="sm">
              Nuevo evento
            </Button>
          </span>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      <ListToolbar
        params={params}
        total={total}
        page={pagination.page}
        totalPages={totalPagesFor(total, pagination.pageSize)}
        searchPlaceholder="Buscar por título…"
      >
        <label className="text-sm text-stone-600">
          <span className="sr-only">Estado</span>
          <select name="status" defaultValue={statusFilter} className={inputClass}>
            <option value="">Todos los estados</option>
            {AGENDA_EVENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {AGENDA_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-stone-600">
          <span className="sr-only">Categoría</span>
          <select name="category" defaultValue={categoryFilter} className={inputClass}>
            <option value="">Todas las categorías</option>
            {AGENDA_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <Field label="Desde">
          <input type="date" name="from" defaultValue={params.from ?? ""} className={inputClass} />
        </Field>
        <Field label="Hasta">
          <input type="date" name="to" defaultValue={params.to ?? ""} className={inputClass} />
        </Field>
      </ListToolbar>

      {events.length === 0 ? (
        <EmptyState
          title={
            params.q || statusFilter || categoryFilter || params.from || params.to
              ? "Sin coincidencias"
              : "Todavía no hay eventos"
          }
          description={
            params.q || statusFilter || categoryFilter || params.from || params.to
              ? "Probá con otros filtros o limpiá la búsqueda."
              : "Creá el primero con el botón de arriba."
          }
          action={
            <Button href="/editor/eventos/nuevo" size="sm">
              Nuevo evento
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {events.map((event) => (
            <li
              key={event.id}
              className="rounded-[var(--ed-radius-card,18px)] border border-[var(--ed-line,#E4E4DF)] bg-[var(--ed-surface,#FFFFFF)] p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/editor/eventos/${event.id}`}
                      className="font-medium text-stone-900 hover:text-brand-800 hover:underline"
                    >
                      {event.title}
                    </Link>
                    <Badge tone={agendaStatusTone(event.status)}>
                      {AGENDA_STATUS_LABEL[event.status] ?? event.status}
                    </Badge>
                    <span className="text-xs text-stone-500">
                      {agendaCategoryLabel(event.category)} · {event.venue_name}
                    </span>
                  </p>
                  {nextByEvent.get(event.id) && (
                    <p className="text-sm text-stone-600">
                      Próxima:{" "}
                      {new Date(nextByEvent.get(event.id)!).toLocaleString("es-AR", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  )}
                  {event.status === "rejected" && event.rejection_reason && (
                    <Alert tone="warning">
                      Motivo del rechazo: {event.rejection_reason}
                    </Alert>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <form action={duplicateEditorEvent}>
                    <input type="hidden" name="eventId" value={event.id} />
                    <Button type="submit" variant="secondary" size="sm">
                      Duplicar
                    </Button>
                  </form>
                  <Button href={`/editor/eventos/${event.id}`} variant="secondary" size="sm">
                    Editar
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ActionBar className="sm:hidden">
        <Link
          href="/editor/eventos/nuevo"
          className="flex min-h-[var(--ed-primary-h,56px)] w-full items-center justify-center rounded-[var(--ed-radius-btn-lg,16px)] bg-[var(--ed-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
        >
          Nuevo evento
        </Link>
      </ActionBar>
    </div>
  );
}
