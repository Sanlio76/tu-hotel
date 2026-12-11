import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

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
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { hotelId } = await params;
  const { error, ok } = await searchParams;

  const hotel = await requirePermission(hotelId, "housekeeping", "view");
  const canOperate = can(hotel.permissions, "housekeeping", "operate");

  const supabase = await createClient();
  const { data } = await supabase
    .from("rooms")
    .select("id, code, floor, status, clean_status")
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .order("code", { ascending: true });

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
