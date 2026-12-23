import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { RoomNumber } from "@/components/ui/room-number";
import { Tabs } from "@/components/ui/tabs";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";

import { bricolage, inter } from "../reception/fonts";
import { setCleanStatus } from "./actions";
import "./limpieza-tokens.css";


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
  const applyRoomFilter = <T extends object>(query: T, includeStatus = true): T => {
    let next = query as unknown as {
      eq: (c: string, v: string) => typeof next;
      ilike: (c: string, v: string) => typeof next;
    };
    next = next.eq("hotel_id", hotelId).eq("status", "active");
    if (includeStatus && statusFilter) next = next.eq("clean_status", statusFilter);
    if (safeQ) next = next.ilike("code", `%${safeQ}%`);
    return next as T;
  };
  const { count: totalRooms } = await applyRoomFilter(
    supabase.from("rooms").select("id", { count: "exact", head: true }),
  );
  const total = totalRooms ?? 0;

  // Conteos por estado para las pestañas (respeta la búsqueda, no el filtro de estado).
  const [{ count: dirtyTotalRooms }, { count: cleanTotalRooms }] = await Promise.all([
    applyRoomFilter(
      supabase.from("rooms").select("id", { count: "exact", head: true }).eq("clean_status", "dirty"),
      false,
    ),
    applyRoomFilter(
      supabase.from("rooms").select("id", { count: "exact", head: true }).eq("clean_status", "clean"),
      false,
    ),
  ]);
  const dirtyCount = dirtyTotalRooms ?? 0;
  const cleanCount = cleanTotalRooms ?? 0;

  const { data } = await applyRoomFilter(
    supabase.from("rooms").select("id, code, floor, status, clean_status"),
  )
    // Primero lo que falta limpiar (LEEME): sucias antes que limpias en la base.
    .order("clean_status", { ascending: false })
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
  // Adentro de cada grupo (sucias/limpias), por código de habitación.
  withOccupancy.sort((a, b) => {
    if (a.clean_status !== b.clean_status) return a.clean_status === "dirty" ? -1 : 1;
    return a.code.localeCompare(b.code, undefined, { numeric: true });
  });
  const dirtyRooms = withOccupancy.filter((r) => r.clean_status !== "clean");
  const cleanRooms = withOccupancy.filter((r) => r.clean_status === "clean");

  const tabHref = (status: string) => {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (hkParams.q) params.set("q", hkParams.q);
    const qs = params.toString();
    return `/dashboard/${hotelId}/housekeeping${qs ? `?${qs}` : ""}`;
  };

  const renderRoom = (room: RoomRow) => {
    const isClean = room.clean_status === "clean";
    return (
      <li
        key={room.id}
        className="flex items-center gap-3 rounded-[var(--lim-radius-card,18px)] border border-[var(--lim-line,#E4E4DF)] bg-[var(--lim-surface,#FFFFFF)] p-3 shadow-sm sm:flex-col sm:items-stretch sm:p-4"
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <RoomNumber label={room.code} />
          <div className="min-w-0">
            <p className="truncate font-bold text-[var(--lim-ink,#1C2624)]">
              {room.occupancy === "occupied" ? "Ocupada" : "Libre"}
            </p>
            <p className="truncate text-[13px] text-[var(--lim-muted,#5C6663)]">
              {room.floor ? `Piso ${room.floor}` : "Sin piso"}
              <span className="hidden sm:inline">
                {" "}
                · {isClean ? "Limpia" : "Por limpiar"}
              </span>
            </p>
          </div>
        </div>
        {canOperate && (
          <form action={setCleanStatus} className="shrink-0 sm:w-full">
            <input type="hidden" name="hotelId" value={hotelId} />
            <input type="hidden" name="roomId" value={room.id} />
            <input type="hidden" name="status" value={isClean ? "dirty" : "clean"} />
            <button
              type="submit"
              className={
                isClean
                  ? "flex min-h-[var(--lim-control-h,44px)] w-full items-center justify-center rounded-[var(--lim-radius-btn,12px)] border border-[var(--lim-line,#E4E4DF)] bg-white px-4 text-sm font-semibold text-[var(--lim-muted,#5C6663)] outline-none transition-colors hover:bg-stone-50 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                  : "flex min-h-[var(--lim-control-h,44px)] w-full items-center justify-center rounded-[var(--lim-radius-btn,12px)] bg-[var(--lim-accent,#134E48)] px-4 text-sm font-bold text-white shadow-sm outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-brand-600/40"
              }
            >
              {isClean ? "Marcar por limpiar" : "Marcar limpia"}
            </button>
          </form>
        )}
      </li>
    );
  };

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} limpieza-scope -mx-4 -mt-8 space-y-4 px-4 pt-3 pb-10 sm:-mx-6 sm:px-6`}
    >
      <header>
        <h1 className="lim-display text-[26px] leading-none font-extrabold text-[var(--lim-ink,#1C2624)] sm:text-3xl">
          Limpieza
        </h1>
        <p className="mt-1.5 text-[13px] text-[var(--lim-muted,#5C6663)]">
          <span className="sm:hidden">{dirtyCount} por limpiar</span>
          <span className="hidden sm:inline">
            Estado de cada habitación y si está ocupada.
          </span>
        </p>
      </header>

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      <Tabs
        tone="display"
        label="Estado de limpieza"
        activeId={statusFilter === "dirty" ? "por-limpiar" : statusFilter === "clean" ? "limpias" : "todas"}
        tabs={[
          { id: "todas", label: "Todas", count: dirtyCount + cleanCount, href: tabHref("") },
          { id: "por-limpiar", label: "Por limpiar", count: dirtyCount, href: tabHref("dirty") },
          { id: "limpias", label: "Limpias", count: cleanCount, href: tabHref("clean") },
        ]}
      />

      <ListToolbar
        params={hkParams}
        total={total}
        page={pagination.page}
        totalPages={totalPagesFor(total, pagination.pageSize)}
        searchPlaceholder="Número de habitación"
      />

      {withOccupancy.length === 0 ? (
        <EmptyState
          title="No hay habitaciones activas"
          description="Creá habitaciones desde Habitaciones para ver su estado de limpieza."
        />
      ) : (
        <>
          {dirtyRooms.length > 0 && (
            <section aria-label="Por limpiar" className="space-y-3">
              <h2 className="text-xs font-bold tracking-wider text-[var(--lim-muted,#5C6663)] uppercase">
                Por limpiar · {dirtyCount}
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{dirtyRooms.map(renderRoom)}</ul>
            </section>
          )}
          {cleanRooms.length > 0 && (
            <section aria-label="Limpias" className="space-y-3">
              <h2 className="text-xs font-bold tracking-wider text-[var(--lim-muted,#5C6663)] uppercase">
                Limpias · {cleanCount}
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cleanRooms.map(renderRoom)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
