import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { createBooking } from "../actions";

export const instant = false;

type RoomRow = { id: string; code: string; room_categories: { name: string } | null };

export default async function NewBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { hotelId } = await params;
  const { error } = await searchParams;

  const hotel = await requirePermission(hotelId, "bookings", "create");
  const supabase = await createClient();

  const { data: roomsData } = await supabase
    .from("rooms")
    .select("id, code, room_categories(name)")
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .order("sort_order", { ascending: true });

  const rooms = (roomsData ?? []) as unknown as RoomRow[];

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
        <h1 className="text-2xl font-semibold tracking-tight">Nueva reserva</h1>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      <form
        action={createBooking}
        className="grid gap-6 lg:grid-cols-2"
      >
        <input type="hidden" name="hotelId" value={hotelId} />

        <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="text-sm font-semibold uppercase text-stone-500">
            Huésped
          </h2>
          <input
            name="guestName"
            placeholder="Nombre completo"
            required
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />
          <input
            name="guestEmail"
            type="email"
            placeholder="Email (opcional)"
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />
          <input
            name="guestPhone"
            placeholder="Teléfono (opcional)"
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />

          <h2 className="pt-2 text-sm font-semibold uppercase text-stone-500">
            Estadía
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-stone-600">
              Ingreso
              <input
                name="checkIn"
                type="date"
                required
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
            </label>
            <label className="text-xs text-stone-600">
              Salida
              <input
                name="checkOut"
                type="date"
                required
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="text-xs text-stone-600">
              Adultos
              <input
                name="adults"
                type="number"
                min="1"
                defaultValue="1"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
            </label>
            <label className="text-xs text-stone-600">
              Menores
              <input
                name="children"
                type="number"
                min="0"
                defaultValue="0"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
            </label>
            <label className="text-xs text-stone-600">
              Origen
              <select
                name="origin"
                defaultValue="phone"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
              >
                <option value="phone">Teléfono</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="walk_in">Walk-in</option>
                <option value="web">Web</option>
                <option value="email">Email</option>
                <option value="ota">OTA</option>
              </select>
            </label>
          </div>

          <label className="block text-xs text-stone-600">
            Estado
            <select
              name="status"
              defaultValue="confirmed"
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
            >
              <option value="confirmed">Confirmada</option>
              <option value="pending">Pendiente (retiene y vence)</option>
            </select>
          </label>

          <label className="block text-xs text-stone-600">
            Notas (opcional)
            <textarea
              name="notes"
              rows={2}
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </label>
        </section>

        <section className="space-y-3 rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="text-sm font-semibold uppercase text-stone-500">
            Habitaciones
          </h2>

          {rooms.length === 0 ? (
            <p className="text-sm text-stone-600">
              No hay habitaciones activas. Creá una en{" "}
              <Link
                href={`/dashboard/${hotelId}/rooms`}
                className="text-amber-700 hover:underline"
              >
                Habitaciones
              </Link>
              .
            </p>
          ) : (
            <ul className="space-y-2">
              {rooms.map((room) => (
                <li
                  key={room.id}
                  className="flex items-center gap-3 rounded-lg border border-stone-200 px-3 py-2"
                >
                  <input
                    type="checkbox"
                    name="roomId"
                    id={`room-${room.id}`}
                    value={room.id}
                    className="h-4 w-4"
                  />
                  <label
                    htmlFor={`room-${room.id}`}
                    className="flex-1 text-sm"
                  >
                    <span className="font-medium">Habitación {room.code}</span>
                    <span className="text-stone-500">
                      {" "}
                      · {room.room_categories?.name ?? "Sin categoría"}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}

          <button
            type="submit"
            className="w-full rounded-lg bg-brand-800 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-700"
          >
            Crear reserva
          </button>
        </section>
      </form>
    </div>
  );
}
