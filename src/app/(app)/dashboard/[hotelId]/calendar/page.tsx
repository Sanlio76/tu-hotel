import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

import { createBlock, deleteBlock } from "./actions";

export const instant = false;

const DAYS = 14;
const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(d: Date, n: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + n);
  return next;
}

function parseISO(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

type RoomRow = { id: string; code: string; status: string };
type BlockRow = {
  id: string;
  room_id: string | null;
  reason: string;
  check_in: string;
  check_out: string;
};

export default async function CalendarPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ error?: string; ok?: string; start?: string }>;
}) {
  const { hotelId } = await params;
  const { error, ok, start } = await searchParams;

  const hotel = await requirePermission(hotelId, "rooms", "view");
  const canEdit = can(hotel.permissions, "rooms", "edit");

  const today = new Date();
  const startDate = start ? parseISO(start) : today;
  const endDate = addDays(startDate, DAYS);

  const supabase = await createClient();

  const { data: roomsData } = await supabase
    .from("rooms")
    .select("id, code, status")
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .order("sort_order", { ascending: true });

  const { data: blocksData } = await supabase
    .from("room_blocks")
    .select("id, room_id, reason, check_in, check_out")
    .eq("hotel_id", hotelId)
    .lt("check_in", toISO(endDate))
    .gt("check_out", toISO(startDate))
    .order("check_in", { ascending: true });

  const rooms = (roomsData ?? []) as unknown as RoomRow[];
  const blocks = (blocksData ?? []) as unknown as BlockRow[];

  const dayStrings = Array.from({ length: DAYS }, (_, i) =>
    toISO(addDays(startDate, i)),
  );

  // Mapa de bloqueo por habitación y por hotel (room_id NULL).
  const roomBlocked = new Map<string, boolean[]>(
    rooms.map((room) => [room.id, new Array(DAYS).fill(false)]),
  );
  const hotelBlocked = new Array(DAYS).fill(false);

  for (const block of blocks) {
    for (let i = 0; i < DAYS; i++) {
      const day = dayStrings[i];
      if (day >= block.check_in && day < block.check_out) {
        if (block.room_id == null) {
          hotelBlocked[i] = true;
        } else {
          const arr = roomBlocked.get(block.room_id);
          if (arr) arr[i] = true;
        }
      }
    }
  }

  const prev = toISO(addDays(startDate, -7));
  const next = toISO(addDays(startDate, 7));
  const todayIso = toISO(today);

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
        <h1 className="text-2xl font-semibold tracking-tight">Calendario</h1>
        <p className="text-sm text-stone-600">
          Disponibilidad por habitación y bloqueos.
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      {ok && (
        <p className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800">
          {ok}
        </p>
      )}

      {canEdit && (
        <section className="rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="text-sm font-semibold uppercase text-stone-500">
            Nuevo bloqueo
          </h2>
          <form
            action={createBlock}
            className="mt-4 grid gap-3 sm:grid-cols-5"
          >
            <input type="hidden" name="hotelId" value={hotelId} />
            <select
              name="roomId"
              defaultValue=""
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
            >
              <option value="">Todo el hotel</option>
              {rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  Habitación {room.code}
                </option>
              ))}
            </select>
            <input
              name="reason"
              placeholder="Motivo (ej. mantenimiento)"
              required
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
            <input
              name="checkIn"
              type="date"
              required
              defaultValue={todayIso}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
            <input
              name="checkOut"
              type="date"
              required
              defaultValue={toISO(addDays(today, 1))}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
            <button
              type="submit"
              className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
            >
              Bloquear
            </button>
          </form>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase text-stone-500">
            {toISO(startDate)} — {toISO(addDays(startDate, DAYS - 1))}
          </h2>
          <div className="flex items-center gap-2 text-sm">
            <Link
              href={`/dashboard/${hotelId}/calendar?start=${prev}`}
              className="rounded-lg border border-stone-300 px-3 py-1.5 transition-colors hover:bg-stone-100"
            >
              ←
            </Link>
            <Link
              href={`/dashboard/${hotelId}/calendar`}
              className="rounded-lg border border-stone-300 px-3 py-1.5 transition-colors hover:bg-stone-100"
            >
              Hoy
            </Link>
            <Link
              href={`/dashboard/${hotelId}/calendar?start=${next}`}
              className="rounded-lg border border-stone-300 px-3 py-1.5 transition-colors hover:bg-stone-100"
            >
              →
            </Link>
          </div>
        </div>

        {rooms.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            No hay habitaciones activas. Creá una desde{" "}
            <Link
              href={`/dashboard/${hotelId}/rooms`}
              className="text-amber-700 hover:underline"
            >
              Habitaciones
            </Link>
            .
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
            <table className="w-full min-w-max text-sm">
              <thead>
                <tr className="border-b border-stone-200 bg-brand-50">
                  <th className="sticky left-0 bg-brand-50 px-4 py-2 text-left font-medium text-stone-600">
                    Habitación
                  </th>
                  {dayStrings.map((day) => {
                    const d = parseISO(day);
                    return (
                      <th
                        key={day}
                        className="px-2 py-2 text-center font-medium text-stone-500"
                      >
                        <div className="text-xs">
                          {WEEKDAYS[d.getDay()]}
                        </div>
                        <div>{d.getDate()}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rooms.map((room) => (
                  <tr key={room.id} className="border-b border-stone-100">
                    <td className="sticky left-0 bg-white px-4 py-2 font-medium">
                      {room.code}
                    </td>
                    {dayStrings.map((_, i) => {
                      const blocked = hotelBlocked[i] || roomBlocked.get(room.id)?.[i];
                      return (
                        <td key={i} className="px-2 py-2 text-center">
                          {blocked ? (
                            <span
                              title="Bloqueado"
                              className="inline-block h-6 w-8 rounded bg-stone-300"
                            />
                          ) : (
                            <span className="inline-block h-6 w-8 rounded bg-emerald-50" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="text-xs text-stone-500">
          <span className="mr-3 inline-flex items-center gap-1">
            <span className="inline-block h-3 w-4 rounded bg-emerald-50 ring-1 ring-stone-200" />
            Disponible
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-3 w-4 rounded bg-stone-300" />
            Bloqueado
          </span>
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase text-stone-500">
          Bloqueos activos ({blocks.length})
        </h2>

        {blocks.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            No hay bloqueos en este período.
          </p>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {blocks.map((block) => (
              <li
                key={block.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
              >
                <div>
                  <p className="font-medium">
                    {block.room_id == null
                      ? "Todo el hotel"
                      : `Habitación ${
                          rooms.find((r) => r.id === block.room_id)?.code ?? "?"
                        }`}
                  </p>
                  <p className="text-sm text-stone-500">
                    {block.reason} · {block.check_in} → {block.check_out}
                  </p>
                </div>
                {canEdit && (
                  <form action={deleteBlock}>
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <input type="hidden" name="blockId" value={block.id} />
                    <button
                      type="submit"
                      className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50"
                    >
                      Eliminar
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
