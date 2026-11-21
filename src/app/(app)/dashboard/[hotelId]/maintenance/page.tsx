import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

import { createTicket, setTicketStatus } from "./actions";

export const instant = false;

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
      <header className="space-y-1">
        <p className="text-sm text-stone-500">
          <Link href="/dashboard" className="hover:text-stone-900">
            Panel
          </Link>
          {" · "}
          <span className="text-stone-700">{hotel.hotelName}</span>
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Mantenimiento</h1>
        <p className="text-sm text-stone-600">
          Incidencias a reparar en el establecimiento.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </p>
      )}
      {ok && (
        <p className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800">
          {ok}
        </p>
      )}

      {canCreate && (
        <section className="rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="text-sm font-semibold uppercase text-stone-500">
            Nueva incidencia
          </h2>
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
              className="sm:col-span-4 rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-stone-700"
            >
              Registrar incidencia
            </button>
          </form>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase text-stone-500">
          Pendientes ({ticketList.length})
        </h2>

        {ticketList.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            No hay incidencias pendientes.
          </p>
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
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                      ticket.status === "open"
                        ? "bg-red-100 text-red-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {STATUS_LABEL[ticket.status] ?? ticket.status}
                  </span>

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
