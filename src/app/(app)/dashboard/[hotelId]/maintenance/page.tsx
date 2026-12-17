import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { hotelToday } from "@/lib/hotel-today";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";
import { SearchSelect } from "@/components/ui/search-select";

import { createTicket, setTicketStatus } from "./actions";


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

  const applyTicketFilter = <T extends object>(query: T): T => {
    let next = query as unknown as {
      eq: (c: string, v: string) => typeof next;
      neq: (c: string, v: string) => typeof next;
      or: (f: string) => typeof next;
      ilike: (c: string, v: string) => typeof next;
    };
    next = next.eq("hotel_id", hotelId);
    if (statusFilter === "open" || statusFilter === "in_progress" || statusFilter === "done") {
      next = next.eq("status", statusFilter);
    } else if (statusFilter !== "all") {
      next = next.neq("status", "done");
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
  const roomList = (rooms ?? []) as { id: string; code: string }[];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Mantenimiento"
        description="Incidencias a reparar en el establecimiento."
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      {canCreate && (
        <details className="rounded-2xl border border-stone-200 bg-white shadow-sm p-6">
          <summary className="cursor-pointer text-base font-semibold text-stone-900">
            Nueva incidencia
          </summary>
          <form action={createTicket} className="mt-4 grid gap-3 sm:grid-cols-4">
            <input type="hidden" name="hotelId" value={hotelId} />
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
            <input
              name="description"
              placeholder="Descripción"
              required
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 sm:col-span-2"
            />
            <select
              name="priority"
              defaultValue="normal"
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
            >
              <option value="low">Baja</option>
              <option value="normal">Normal</option>
              <option value="high">Alta</option>
            </select>
            <fieldset className="grid gap-3 rounded-2xl border border-stone-200 p-3 text-sm sm:col-span-4 sm:grid-cols-3">
              <label className="flex items-center gap-2 sm:col-span-3">
                <input type="checkbox" name="outOfService" />
                <span>
                  Deja la habitación <strong>fuera de servicio</strong> (se bloquea en el Calendario y en la web hasta
                  resolverla)
                </span>
              </label>
              <label className="grid gap-1">
                <span className="text-stone-600">Desde</span>
                <input
                  type="date"
                  name="oosFrom"
                  defaultValue={today}
                  min={today}
                  className="rounded-lg border border-stone-300 px-3 py-2 outline-none focus:border-stone-900"
                />
              </label>
              <label className="grid gap-1">
                <span className="text-stone-600">Hasta (estimado)</span>
                <input
                  type="date"
                  name="oosUntil"
                  min={today}
                  className="rounded-lg border border-stone-300 px-3 py-2 outline-none focus:border-stone-900"
                />
              </label>
              <p className="self-end text-xs text-stone-500">
                Al resolver la incidencia la habitación se libera desde ese día.
              </p>
            </fieldset>
            <button
              type="submit"
              className="sm:col-span-4 rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
            >
              Registrar incidencia
            </button>
          </form>
        </details>
      )}

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-stone-900">
          {statusFilter ? "Incidencias" : "Pendientes"} ({total})
        </h2>

        <ListToolbar
          params={maintParams}
          total={total}
          page={pagination.page}
          totalPages={totalPagesFor(total, pagination.pageSize)}
          searchPlaceholder="Buscar por descripción o habitación…"
        >
          <label className="text-sm text-stone-600">
            <span className="sr-only">Estado</span>
            <select
              name="status"
              defaultValue={statusFilter}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-base outline-none focus:border-stone-900 sm:text-sm"
            >
              <option value="">Pendientes (abiertas y en curso)</option>
              <option value="open">Abiertas</option>
              <option value="in_progress">En curso</option>
              <option value="done">Resueltas</option>
              <option value="all">Todas</option>
            </select>
          </label>
        </ListToolbar>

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
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
            {ticketList.map((ticket) => (
              <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                  <p className="text-sm font-medium">{ticket.description}</p>
                  <p className="mt-1 text-xs text-stone-500">
                    {ticket.rooms ? `Habitación ${ticket.rooms.code}` : "Todo el hotel"} ·{" "}
                    {PRIORITY_LABEL[ticket.priority] ?? ticket.priority}
                  </p>
                  {ticket.status !== "done" && ticket.room_id && occupiedLine.has(ticket.room_id) && (
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-amber-900" data-testid="occupied-room">
                      Habitación ocupada por huéspedes en casa.
                      <Link
                        href={`/dashboard/${hotelId}/reception/traslado/${occupiedLine.get(ticket.room_id)}?ticket=${ticket.id}`}
                        className="rounded-lg border border-amber-400 bg-amber-50 px-2 py-1 font-medium hover:bg-amber-100"
                      >
                        Trasladar huéspedes
                      </Link>
                    </p>
                  )}
                  {ticket.out_of_service && (
                    <p className="mt-1 text-xs font-medium text-red-800" data-testid="oos-label">
                      {ticket.status === "done"
                        ? `Estuvo fuera de servicio (estimado ${ticket.oos_from} → ${ticket.oos_until}); liberada al resolver`
                        : `Fuera de servicio ${ticket.oos_from} → ${ticket.oos_until} (estimado)`}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <Badge tone={ticket.status === "open" ? "danger" : "warning"}>
                    {STATUS_LABEL[ticket.status] ?? ticket.status}
                  </Badge>

                  {canManage && (
                    <form action={setTicketStatus}>
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="ticketId" value={ticket.id} />
                      <input
                        type="hidden"
                        name="status"
                        value={ticket.status === "open" ? "in_progress" : "done"}
                      />
                      <button
                        type="submit"
                        className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                      >
                        {ticket.status === "open" ? "En curso" : "Resolver"}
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
  );
}
