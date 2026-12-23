import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { hotelToday } from "@/lib/hotel-today";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { ActionBar } from "@/components/ui/action-bar";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Tabs } from "@/components/ui/tabs";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";
import { SearchSelect } from "@/components/ui/search-select";

import { bricolage, inter } from "../reception/fonts";
import { createTicket, setTicketStatus } from "./actions";
import "./mantenimiento-tokens.css";

const inputClass =
  "mt-1 block min-h-[var(--man-control-h,44px)] w-full rounded-[var(--man-radius-btn,12px)] border border-[var(--man-line,#E4E4DF)] bg-white px-3 py-2 text-sm text-[var(--man-ink,#1C2624)] outline-none focus:border-[var(--man-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";


const STATUS_LABEL: Record<string, string> = {
  open: "Abierta",
  in_progress: "En curso",
  done: "Resuelta",
};

const PRIORITY_LABEL: Record<string, string> = {
  low: "Baja",
  normal: "Normal",
  high: "Alta",
};

type TicketRow = {
  id: string;
  description: string;
  status: string;
  priority: string;
  created_at: string;
  room_id: string | null;
  out_of_service: boolean;
  oos_from: string | null;
  oos_until: string | null;
  room_block_id: string | null;
  rooms: { code: string } | null;
};

export default async function MaintenancePage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{
    error?: string;
    ok?: string;
    q?: string;
    status?: string;
    page?: string;
    nueva?: string;
  }>;
}) {
  const { hotelId } = await params;
  const maintParams = await searchParams;
  const { error, ok } = maintParams;
  const pagination = parsePagination(maintParams, 25);
  const statusFilter = maintParams.status ?? "";

  const hotel = await requirePermission(hotelId, "maintenance", "view");
  const today = hotelToday(hotel.timezone);
  const canCreate = can(hotel.permissions, "maintenance", "create");
  const canManage = can(hotel.permissions, "maintenance", "manage");

  const supabase = await createClient();

  const safeQ = sanitizeIlike(maintParams.q ?? "");
  let roomIdsForQuery: string[] = [];
  if (safeQ) {
    const { data: roomHits } = await supabase
      .from("rooms")
      .select("id")
      .eq("hotel_id", hotelId)
      .ilike("code", `%${safeQ}%`)
      .limit(50);
    roomIdsForQuery = ((roomHits ?? []) as Array<{ id: string }>).map((r) => r.id);
  }

  const applyTicketFilter = <T extends object>(query: T, ignoreStatus = false): T => {
    let next = query as unknown as {
      eq: (c: string, v: string) => typeof next;
      neq: (c: string, v: string) => typeof next;
      or: (f: string) => typeof next;
      ilike: (c: string, v: string) => typeof next;
    };
    next = next.eq("hotel_id", hotelId);
    if (!ignoreStatus) {
      if (statusFilter === "open" || statusFilter === "in_progress" || statusFilter === "done") {
        next = next.eq("status", statusFilter);
      } else if (statusFilter !== "all") {
        next = next.neq("status", "done");
      }
    }
    if (safeQ) {
      next = next.or(
        roomIdsForQuery.length > 0
          ? `description.ilike.%${safeQ}%,room_id.in.(${roomIdsForQuery.join(",")})`
          : `description.ilike.%${safeQ}%`,
      );
    }
    return next as T;
  };

  const { count: totalTickets } = await applyTicketFilter(
    supabase.from("maintenance_tickets").select("id", { count: "exact", head: true }),
  );
  const total = totalTickets ?? 0;

  // Cantidades por pestaña (respetan la búsqueda, ignoran el filtro de estado).
  const countStatus = async (status: string) => {
    const { count } = await applyTicketFilter(
      supabase
        .from("maintenance_tickets")
        .select("id", { count: "exact", head: true })
        .eq("status", status),
      true,
    );
    return count ?? 0;
  };
  const [openCount, inProgressCount, doneCount] = await Promise.all([
    countStatus("open"),
    countStatus("in_progress"),
    countStatus("done"),
  ]);
  const pendingTabCount = openCount + inProgressCount;
  const nuevaMobile = maintParams.nueva === "1";

  const { data: tickets } = await applyTicketFilter(
    supabase
      .from("maintenance_tickets")
      .select("id, room_id, description, status, priority, created_at, out_of_service, oos_from, oos_until, room_block_id, rooms(code)"),
  )
    .order("created_at", { ascending: false })
    .range(pagination.from, pagination.to - 1);

  const { data: rooms } = await supabase
    .from("rooms")
    .select("id, code")
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .order("code", { ascending: true });

  const ticketList = (tickets ?? []) as unknown as TicketRow[];

  // Huéspedes en casa en las habitaciones de incidencias abiertas: se ofrece trasladarlos (D-188, H21).
  const canTransfer = can(hotel.permissions, "reception", "operate");
  const openRoomIds = [
    ...new Set(ticketList.filter((t) => t.status !== "done" && t.room_id).map((t) => t.room_id as string)),
  ];
  const occupiedLine = new Map<string, string>();
  if (canTransfer && openRoomIds.length > 0) {
    const { data: occupied } = await supabase
      .from("booking_rooms")
      .select("id, room_id, bookings!inner(status)")
      .eq("hotel_id", hotelId)
      .in("room_id", openRoomIds)
      .eq("status", "confirmed")
      .eq("bookings.status", "checked_in")
      .lte("check_in", today)
      .gt("check_out", today);
    for (const row of (occupied ?? []) as { id: string; room_id: string }[]) {
      occupiedLine.set(row.room_id, row.id);
    }
  }
  // Aviso destacado: reservas en las fechas de incidencias fuera de servicio (misma RPC que al crear).
  const oosConflictCodes: string[] = [];
  for (const t of ticketList) {
    if (t.status === "done" || !t.out_of_service) continue;
    const { data: conflicts } = await supabase.rpc("maintenance_ticket_conflicts", {
      p_ticket_id: t.id,
    });
    for (const c of (conflicts ?? []) as Array<{ code: string | null }>) {
      if (c.code && !oosConflictCodes.includes(c.code)) oosConflictCodes.push(c.code);
    }
  }

  const roomList = (rooms ?? []) as { id: string; code: string }[];

  const tabHref = (status: string) => {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (maintParams.q) params.set("q", maintParams.q);
    const qs = params.toString();
    return `/dashboard/${hotelId}/maintenance${qs ? `?${qs}` : ""}`;
  };
  const nuevaParams = new URLSearchParams();
  for (const [key, value] of Object.entries(maintParams)) {
    if (value) nuevaParams.set(key, Array.isArray(value) ? value[0] : value);
  }
  nuevaParams.set("nueva", "1");
  nuevaParams.delete("page");
  const nuevaHref = `/dashboard/${hotelId}/maintenance?${nuevaParams.toString()}`;

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} mantenimiento-scope -mx-4 -mt-8 space-y-4 px-4 pt-3 pb-28 sm:-mx-6 sm:px-6 sm:pb-10`}
    >
      <header>
        <h1 className="man-display text-[26px] leading-none font-extrabold text-[var(--man-ink,#1C2624)] sm:text-3xl">
          {nuevaMobile ? "Nueva incidencia" : "Mantenimiento"}
        </h1>
        <p className="mt-1.5 text-[13px] text-[var(--man-muted,#5C6663)]">
          {nuevaMobile ? "Habitación o todo el hotel" : "Incidencias a reparar en el establecimiento."}
        </p>
      </header>

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      {oosConflictCodes.length > 0 && (
        <section
          aria-label="Reservas a reubicar"
          className="rounded-[var(--man-radius-card,18px)] border border-amber-200 bg-[var(--man-warn-bg,#FDF3E0)] p-4 shadow-sm print:hidden"
        >
          <h2 className="font-bold text-[var(--man-ink,#1C2624)]">
            Habitación fuera de servicio y bloqueada en el Calendario.
          </h2>
          <p className="mt-0.5 text-sm text-[var(--man-ink,#1C2624)]">
            Tiene reservas en esas fechas que hay que reubicar: {oosConflictCodes.join(", ")}.
          </p>
        </section>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">

      {canCreate && (
        <form
          action={createTicket}
          className={`grid gap-3 rounded-[var(--man-radius-card,18px)] border border-[var(--man-line,#E4E4DF)] bg-[var(--man-surface,#FFFFFF)] p-4 shadow-sm sm:p-5 lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1 ${nuevaMobile ? "block" : "hidden lg:block"}`}
        >
          <div className="flex items-center gap-3">
            <Link
              href={`/dashboard/${hotelId}/maintenance`}
              aria-label="Volver a Mantenimiento"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--man-radius-btn,12px)] border border-[var(--man-line,#E4E4DF)] bg-[var(--man-surface,#FFFFFF)] text-[var(--man-ink,#1C2624)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 sm:hidden"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m15 6-6 6 6 6" />
              </svg>
            </Link>
            <h2 className="man-display text-xl font-extrabold text-[var(--man-ink,#1C2624)]">
              Nueva incidencia
            </h2>
          </div>
          <input type="hidden" name="hotelId" value={hotelId} />
          <Field label="Habitación">
            <SearchSelect
              name="roomId"
              allowEmpty
              emptyLabel="Todo el hotel"
              placeholder="Todo el hotel"
              aria-label="Habitación de la incidencia"
              options={roomList.map((room) => ({
                value: room.id,
                label: `Habitación ${room.code}`,
                keywords: room.code,
              }))}
            />
          </Field>
          <Field label="¿Qué hay que reparar?" required>
            <textarea
              name="description"
              placeholder="Descripción"
              required
              rows={3}
              className={inputClass}
            />
          </Field>
          <div>
            <p className="text-sm font-medium text-stone-700">Prioridad</p>
            <div
              role="radiogroup"
              aria-label="Prioridad"
              className="mt-1 flex rounded-full border border-[var(--man-line,#E4E4DF)] bg-[var(--man-surface,#FFFFFF)] p-1"
            >
              {(
                [
                  ["low", "Baja"],
                  ["normal", "Normal"],
                  ["high", "Alta"],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={value}
                  className="relative flex min-h-[var(--man-control-h,44px)] flex-1 cursor-pointer items-center justify-center rounded-full px-3 text-sm font-semibold text-[var(--man-muted,#5C6663)] has-checked:bg-[var(--man-accent-soft,#E7EFED)] has-checked:text-[var(--man-accent,#134E48)]"
                >
                  <input
                    type="radio"
                    name="priority"
                    value={value}
                    defaultChecked={value === "normal"}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
            <fieldset className="grid gap-3 rounded-[var(--man-radius-btn,12px)] border border-[var(--man-line,#E4E4DF)] p-3 text-sm">
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  name="outOfService"
                  className="mt-0.5 h-5 w-5 shrink-0 accent-[#134E48]"
                />
                <span>
                  <span className="block font-bold text-[var(--man-ink,#1C2624)]">
                    Dejar fuera de servicio
                  </span>
                  <span className="block text-[var(--man-muted,#5C6663)]">
                    Se bloquea en el Calendario y en la web hasta resolverla.
                  </span>
                </span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1 font-medium text-stone-700">
                  Desde
                  <input
                    type="date"
                    name="oosFrom"
                    defaultValue={today}
                    min={today}
                    className={inputClass}
                  />
                </label>
                <label className="grid gap-1 font-medium text-stone-700">
                  Hasta (estimado)
                  <input
                    type="date"
                    name="oosUntil"
                    min={today}
                    className={inputClass}
                  />
                </label>
              </div>
              <p className="text-xs text-[var(--man-muted,#5C6663)]">
                Al resolver la incidencia la habitación se libera desde ese día.
              </p>
            </fieldset>
            <button
              type="submit"
              className="flex min-h-[var(--man-primary-h,56px)] w-full items-center justify-center rounded-[var(--man-radius-btn-lg,16px)] bg-[var(--man-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-2"
            >
              Registrar incidencia
            </button>
        </form>
      )}

      <div
        className={
          nuevaMobile
            ? "hidden space-y-4 lg:col-start-1 lg:row-start-1 lg:block"
            : "space-y-4 lg:col-start-1 lg:row-start-1"
        }
      >
      <section className="space-y-3">
        <h2 className="sr-only">
          {statusFilter ? "Incidencias" : "Pendientes"} ({total})
        </h2>

        <Tabs
          tone="display"
          label="Estado de la incidencia"
          activeId={
            statusFilter === "open"
              ? "abiertas"
              : statusFilter === "in_progress"
                ? "en-curso"
                : statusFilter === "done"
                  ? "resueltas"
                  : statusFilter === "all"
                    ? "todas"
                    : "pendientes"
          }
          tabs={[
            { id: "pendientes", label: "Pendientes", count: pendingTabCount, href: tabHref("") },
            { id: "abiertas", label: "Abiertas", count: openCount, href: tabHref("open") },
            { id: "en-curso", label: "En curso", count: inProgressCount, href: tabHref("in_progress") },
            { id: "resueltas", label: "Resueltas", count: doneCount, href: tabHref("done") },
            { id: "todas", label: "Todas", count: pendingTabCount + doneCount, href: tabHref("all") },
          ]}
        />

        <ListToolbar
          params={maintParams}
          total={total}
          page={pagination.page}
          totalPages={totalPagesFor(total, pagination.pageSize)}
          searchPlaceholder="Descripción o habitación"
        />

        {ticketList.length === 0 ? (
          <EmptyState
            title={maintParams.q || statusFilter ? "Sin coincidencias" : "Sin incidencias pendientes"}
            description={
              maintParams.q || statusFilter
                ? "Probá con otro texto o limpiá los filtros."
                : "Cuando haya algo para reparar, lo registrás acá."
            }
          />
        ) : (
          <ul className="space-y-3">
            {ticketList.map((ticket) => (
              <li
                key={ticket.id}
                className="relative overflow-hidden rounded-[var(--man-radius-card,18px)] border border-[var(--man-line,#E4E4DF)] bg-[var(--man-surface,#FFFFFF)] p-4 shadow-sm"
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-0 bottom-0 left-0 w-1.5 ${
                    ticket.status === "done"
                      ? "bg-stone-300"
                      : ticket.priority === "high"
                        ? "bg-red-700"
                        : "bg-amber-500"
                  }`}
                />
                <div className="pl-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-[var(--man-accent-soft,#E7EFED)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--man-accent,#134E48)]">
                      {ticket.rooms ? `Hab. ${ticket.rooms.code}` : "Todo el hotel"}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        ticket.priority === "high"
                          ? "bg-[#FDE4DC] text-[#8A2414]"
                          : "bg-stone-100 text-stone-600"
                      }`}
                    >
                      Prioridad {PRIORITY_LABEL[ticket.priority]?.toLowerCase() ?? ticket.priority}
                    </span>
                    <span className="ml-auto">
                      <Badge
                        tone={
                          ticket.status === "open"
                            ? "danger"
                            : ticket.status === "in_progress"
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {STATUS_LABEL[ticket.status] ?? ticket.status}
                      </Badge>
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-medium whitespace-pre-wrap text-[var(--man-ink,#1C2624)]">
                    {ticket.description}
                  </p>
                  {ticket.status !== "done" && ticket.room_id && occupiedLine.has(ticket.room_id) && (
                    <div
                      className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[var(--man-radius-btn,12px)] bg-[var(--man-warn-bg,#FDF3E0)] px-3 py-2 text-sm text-[var(--man-ink,#1C2624)]"
                      data-testid="occupied-room"
                    >
                      <span>Hay huéspedes en casa</span>
                      <Link
                        href={`/dashboard/${hotelId}/reception/traslado/${occupiedLine.get(ticket.room_id)}?ticket=${ticket.id}`}
                        className="font-bold text-[var(--man-accent,#134E48)] underline-offset-2 hover:underline"
                      >
                        Trasladar huéspedes
                      </Link>
                    </div>
                  )}
                  {ticket.out_of_service && (
                    <p
                      className={`mt-1.5 text-xs font-bold ${
                        ticket.status === "done" ? "text-[var(--man-muted,#5C6663)]" : "text-red-800"
                      }`}
                      data-testid="oos-label"
                    >
                      {ticket.status === "done"
                        ? `Estuvo fuera de servicio (estimado ${ticket.oos_from} → ${ticket.oos_until}); liberada al resolver`
                        : `Fuera de servicio ${ticket.oos_from} → ${ticket.oos_until} (estimado)`}
                    </p>
                  )}
                  {canManage && ticket.status !== "done" && (
                    <form action={setTicketStatus} className="mt-3">
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="ticketId" value={ticket.id} />
                      <input
                        type="hidden"
                        name="status"
                        value={ticket.status === "open" ? "in_progress" : "done"}
                      />
                      <button
                        type="submit"
                        className={
                          ticket.status === "open"
                            ? "flex min-h-[var(--man-control-h,44px)] w-full items-center justify-center rounded-full border border-[var(--man-accent,#134E48)] bg-white px-4 font-semibold text-[var(--man-accent,#134E48)] outline-none transition-colors hover:bg-[var(--man-accent-soft,#E7EFED)] focus-visible:ring-2 focus-visible:ring-brand-600/40 sm:w-auto"
                            : "flex min-h-[var(--man-control-h,44px)] w-full items-center justify-center rounded-[var(--man-radius-btn,12px)] bg-[var(--man-accent,#134E48)] px-4 font-bold text-white shadow-sm outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-brand-600/40 sm:w-auto"
                        }
                      >
                        {ticket.status === "open" ? "Pasar a en curso" : "Resolver"}
                      </button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
      </div>

      {canCreate && !nuevaMobile && (
        <ActionBar className="sm:hidden">
          <Link
            href={nuevaHref}
            className="flex min-h-[var(--man-primary-h,56px)] w-full items-center justify-center gap-2 rounded-[var(--man-radius-btn-lg,16px)] bg-[var(--man-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Nueva incidencia
          </Link>
        </ActionBar>
      )}
    </div>
  );
}
