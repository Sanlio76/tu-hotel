import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";

import { setCleanStatus } from "./actions";


type RoomRow = {
  id: string;
  code: string;
  floor: string | null;
  status: string;
  clean_status: string;
  occupancy: string;
};

export default async function HousekeepingPage({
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
  const hkParams = await searchParams;
  const { error, ok } = hkParams;
  const pagination = parsePagination(hkParams, 25);
  const statusFilter =
    hkParams.status === "clean" || hkParams.status === "dirty" ? hkParams.status : "";

  const hotel = await requirePermission(hotelId, "housekeeping", "view");
  const canOperate = can(hotel.permissions, "housekeeping", "operate");

  const supabase = await createClient();
  const safeQ = sanitizeIlike(hkParams.q ?? "");
  const applyRoomFilter = <T extends object>(query: T): T => {
    let next = query as unknown as {
      eq: (c: string, v: string) => typeof next;
      ilike: (c: string, v: string) => typeof next;
    };
    next = next.eq("hotel_id", hotelId).eq("status", "active");
    if (statusFilter) next = next.eq("clean_status", statusFilter);
    if (safeQ) next = next.ilike("code", `%${safeQ}%`);
    return next as T;
  };
  const { count: totalRooms } = await applyRoomFilter(
    supabase.from("rooms").select("id", { count: "exact", head: true }),
  );
  const total = totalRooms ?? 0;

  const { data } = await applyRoomFilter(
    supabase.from("rooms").select("id, code, floor, status, clean_status"),
  )
    .order("code", { ascending: true })
    .range(pagination.from, pagination.to - 1);

  const rooms = (data ?? []) as unknown as Omit<RoomRow, "occupancy">[];

  const withOccupancy: RoomRow[] = await Promise.all(
    rooms.map(async (room) => {
      const { data: occupancy } = await supabase.rpc("room_occupancy", {
        p_room_id: room.id,
      });
      return { ...room, occupancy: (occupancy as string) ?? "vacant" };
    }),
  );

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
        title="Limpieza"
        description="Estado de cada habitación y si está ocupada."
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      <ListToolbar
        params={hkParams}
        total={total}
        page={pagination.page}
        totalPages={totalPagesFor(total, pagination.pageSize)}
        searchPlaceholder="Buscar por código de habitación…"
      >
        <label className="text-sm text-stone-600">
          <span className="sr-only">Estado de limpieza</span>
          <select
            name="status"
            defaultValue={statusFilter}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-base outline-none focus:border-stone-900 sm:text-sm"
          >
            <option value="">Todas</option>
            <option value="clean">Limpias</option>
            <option value="dirty">Por limpiar</option>
          </select>
        </label>
      </ListToolbar>

      {withOccupancy.length === 0 ? (
        <EmptyState
          title="No hay habitaciones activas"
          description="Creá habitaciones desde Habitaciones para ver su estado de limpieza."
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {withOccupancy.map((room) => (
            <li key={room.id} className="rounded-xl border border-stone-200 bg-white p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-medium">
                    Habitación {room.code}
                    {room.floor ? <span className="font-normal text-stone-500"> · Piso {room.floor}</span> : null}
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    {room.occupancy === "occupied" ? "Ocupada" : "Libre"}
                  </p>
                </div>
                <Badge
                  tone={room.clean_status === "clean" ? "success" : "warning"}
                >
                  {room.clean_status === "clean" ? "Limpia" : "Por limpiar"}
                </Badge>
              </div>

              {canOperate && (
                <form action={setCleanStatus} className="mt-3">
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <input type="hidden" name="roomId" value={room.id} />
                  <input
                    type="hidden"
                    name="status"
                    value={room.clean_status === "clean" ? "dirty" : "clean"}
                  />
                  <button
                    type="submit"
                    className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                  >
                    {room.clean_status === "clean" ? "Marcar por limpiar" : "Marcar limpia"}
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
