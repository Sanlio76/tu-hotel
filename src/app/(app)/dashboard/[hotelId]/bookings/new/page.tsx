import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { findPossibleDuplicates } from "@/lib/guest-duplicate";
import { createClient } from "@/lib/supabase/server";
import { DuplicateGuestDialog } from "@/components/duplicate-guest-dialog";

import { createBooking } from "../actions";


type RoomRow = { id: string; code: string; room_categories: { name: string } | null };

export default async function NewBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{
    error?: string;
    guestName?: string;
    guestEmail?: string;
    guestPhone?: string;
    checkIn?: string;
    checkOut?: string;
    adults?: string;
    children?: string;
    origin?: string;
    status?: string;
    notes?: string;
    roomIds?: string;
    dup?: string;
  }>;
}) {
  const {
    error,
    guestName,
    guestEmail,
    guestPhone,
    checkIn,
    checkOut,
    adults,
    children,
    origin,
    status,
    notes,
    roomIds: roomIdsParam,
    dup,
  } = await searchParams;

  const { hotelId } = await params;
  const hotel = await requirePermission(hotelId, "bookings", "create");
  const supabase = await createClient();

  const selectedRoomIds = (roomIdsParam ?? "").split(",").filter(Boolean);
  const preserved: Record<string, string> = {
    guestName: guestName ?? "",
    guestEmail: guestEmail ?? "",
    guestPhone: guestPhone ?? "",
    checkIn: checkIn ?? "",
    checkOut: checkOut ?? "",
    adults: adults ?? "1",
    children: children ?? "0",
    origin: origin ?? "phone",
    status: status ?? "confirmed",
    notes: notes ?? "",
    roomIds: selectedRoomIds.join(","),
  };

  // Pop-up de posible duplicado (mismo nombre/teléfono, otro email).
  const dupIds = (dup ?? "").split(",").filter(Boolean);
  let duplicateCandidates: Awaited<ReturnType<typeof findPossibleDuplicates>> = [];
  const visitsByGuest = new Map<string, number>();
  if (dupIds.length > 0) {
    const found = await findPossibleDuplicates(supabase, hotelId, {
      fullName: guestName ?? "",
      email: guestEmail ?? "",
      phone: guestPhone ?? "",
    });
    duplicateCandidates = found.filter((c) => dupIds.includes(c.id));

    if (can(hotel.permissions, "bookings", "view") && duplicateCandidates.length > 0) {
      const { data: bookingsData } = await supabase
        .from("bookings")
        .select("guest_id, status")
        .eq("hotel_id", hotelId)
        .in(
          "guest_id",
          duplicateCandidates.map((c) => c.id),
        );
      for (const row of (bookingsData ?? []) as Array<{
        guest_id: string | null;
        status: string;
      }>) {
        if (!row.guest_id) continue;
        if (row.status === "cancelled" || row.status === "expired") continue;
        visitsByGuest.set(row.guest_id, (visitsByGuest.get(row.guest_id) ?? 0) + 1);
      }
    }
  }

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
            defaultValue={guestName ?? ""}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />
          <input
            name="guestEmail"
            type="email"
            placeholder="Email (opcional)"
            defaultValue={guestEmail ?? ""}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />
          <input
            name="guestPhone"
            placeholder="Teléfono (opcional)"
            defaultValue={guestPhone ?? ""}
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
                defaultValue={checkIn ?? ""}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
            </label>
            <label className="text-xs text-stone-600">
              Salida
              <input
                name="checkOut"
                type="date"
                required
                defaultValue={checkOut ?? ""}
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
                defaultValue={adults ?? "1"}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
            </label>
            <label className="text-xs text-stone-600">
              Menores
              <input
                name="children"
                type="number"
                min="0"
                defaultValue={children ?? "0"}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
            </label>
            <label className="text-xs text-stone-600">
              Origen
              <select
                name="origin"
                defaultValue={origin ?? "phone"}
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
              defaultValue={status ?? "confirmed"}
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
              defaultValue={notes ?? ""}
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
                className="text-accent-700 hover:underline"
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
                    defaultChecked={selectedRoomIds.includes(room.id)}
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

      {duplicateCandidates.length > 0 && (
        <DuplicateGuestDialog
          candidates={duplicateCandidates.map((c) => ({
            ...c,
            visits: visitsByGuest.get(c.id) ?? null,
          }))}
          cancelHref={`/dashboard/${hotelId}/bookings/new?${new URLSearchParams(preserved).toString()}`}
          actionsForCandidate={(candidate) => (
            <form action={createBooking} className="space-y-2">
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="useGuestId" value={candidate.id} />
              {Object.entries(preserved).map(([name, value]) =>
                name === "roomIds" ? (
                  selectedRoomIds.map((roomId) => (
                    <input key={roomId} type="hidden" name="roomId" value={roomId} />
                  ))
                ) : (
                  <input key={name} type="hidden" name={name} value={value} />
                ),
              )}
              <label className="flex items-start gap-2 text-xs text-stone-600">
                <input
                  type="checkbox"
                  name="updateExistingGuest"
                  value="1"
                  className="mt-0.5 accent-stone-900"
                />
                <span>
                  ¿Cambió su email o teléfono? Actualizar la ficha existente con
                  los datos cargados.
                </span>
              </label>
              <button
                type="submit"
                className="w-full rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
              >
                Usar esta ficha para la reserva
              </button>
            </form>
          )}
          footer={
            <form action={createBooking}>
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="forceNewGuest" value="1" />
              {Object.entries(preserved).map(([name, value]) =>
                name === "roomIds" ? (
                  selectedRoomIds.map((roomId) => (
                    <input key={roomId} type="hidden" name="roomId" value={roomId} />
                  ))
                ) : (
                  <input key={name} type="hidden" name={name} value={value} />
                ),
              )}
              <button
                type="submit"
                className="w-full rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium transition-colors hover:bg-stone-100"
              >
                Crear reserva con un huésped nuevo
              </button>
            </form>
          }
        />
      )}
    </div>
  );
}
