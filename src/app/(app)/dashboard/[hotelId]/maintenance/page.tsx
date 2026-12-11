import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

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
  rooms: { code: string } | null;
};

export default async function MaintenancePage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { hotelId } = await params;
  const { error, ok } = await searchParams;

  const hotel = await requirePermission(hotelId, "maintenance", "view");
  const canCreate = can(hotel.permissions, "maintenance", "create");
  const canManage = can(hotel.permissions, "maintenance", "manage");

  const supabase = await createClient();

  const { data: tickets } = await supabase
    .from("maintenance_tickets")
    .select("id, description, status, priority, created_at, rooms(code)")
    .eq("hotel_id", hotelId)
    .neq("status", "done")
    .order("created_at", { ascending: false });

  const { data: rooms } = await supabase
    .from("rooms")
    .select("id, code")
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .order("code", { ascending: true });

  const ticketList = (tickets ?? []) as unknown as TicketRow[];
  const roomList = (rooms ?? []) as { id: string; code: string }[];

  return (
    <div className="space-y-8">
      <PageHeader
        breadcrumb={
          <>
            <Link href="/dashboard" className="hover:text-stone-900">
              Panel
            </Link>
            {" · "}
            <span className="text-stone-700">{hotel.hotelName}</span>
          </>
        }
        title="Mantenimiento"
        description="Incidencias a reparar en el establecimiento."
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      {canCreate && (
        <details className="rounded-2xl border border-stone-200 bg-white p-6">
          <summary className="cursor-pointer text-base font-semibold text-stone-900">
            Nueva incidencia
          </summary>
          <form action={createTicket} className="mt-4 grid gap-3 sm:grid-cols-4">
            <input type="hidden" name="hotelId" value={hotelId} />
            <select
              name="roomId"
              defaultValue=""
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
            >
              <option value="">Todo el hotel</option>
              {roomList.map((room) => (
                <option key={room.id} value={room.id}>
                  Habitación {room.code}
                </option>
              ))}
            </select>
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
          Pendientes ({ticketList.length})
        </h2>

        {ticketList.length === 0 ? (
          <EmptyState
            title="Sin incidencias pendientes"
            description="Cuando haya algo para reparar, lo registrás acá."
          />
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {ticketList.map((ticket) => (
              <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                  <p className="text-sm font-medium">{ticket.description}</p>
                  <p className="mt-1 text-xs text-stone-500">
                    {ticket.rooms ? `Habitación ${ticket.rooms.code}` : "Todo el hotel"} ·{" "}
                    {PRIORITY_LABEL[ticket.priority] ?? ticket.priority}
                  </p>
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
