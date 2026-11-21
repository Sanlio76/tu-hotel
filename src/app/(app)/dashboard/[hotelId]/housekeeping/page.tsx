import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

import { setCleanStatus } from "./actions";

export const instant = false;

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
      <header className="space-y-1">
        <p className="text-sm text-stone-500">
          <Link href="/dashboard" className="hover:text-stone-900">
            Panel
          </Link>
          {" · "}
          <span className="text-stone-700">{hotel.hotelName}</span>
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Limpieza</h1>
        <p className="text-sm text-stone-600">
          Estado de cada habitación y si está ocupada.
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

      {withOccupancy.length === 0 ? (
        <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
          No hay habitaciones activas.
        </p>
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
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    room.clean_status === "clean"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {room.clean_status === "clean" ? "Limpia" : "Por limpiar"}
                </span>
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
