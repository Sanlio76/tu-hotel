import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { findPossibleDuplicates } from "@/lib/guest-duplicate";
import { parseAges, tiersSummary } from "@/lib/occupancy";
import { createClient } from "@/lib/supabase/server";
import { getRoomPrices, getWeekendConfig } from "@/lib/room-prices";
import { DuplicateGuestDialog } from "@/components/duplicate-guest-dialog";
import { PageHeader } from "@/components/ui/page-header";

import { createBooking } from "../actions";
import { CreateBookingSubmit } from "./create-booking-submit";
import { GuestFields } from "./guest-fields";
import { GuestsAndPrice } from "./guests-and-price";
import { PaymentNowFields } from "./payment-now-fields";
import { RoomCheckboxList } from "./room-list";


type RoomRow = {
  id: string;
  code: string;
  category_id: string | null;
  room_categories: { id: string; name: string } | null;
};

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
    guestDocument?: string;
    checkIn?: string;
    checkOut?: string;
    adults?: string;
    children?: string;
    childAge?: string;
    origin?: string;
    status?: string;
    notes?: string;
    roomIds?: string;
    dup?: string;
    roomId?: string;
    roomMode?: string;
    categoryId?: string;
    paymentMode?: string;
    paymentAmountPesos?: string;
    paymentMethod?: string;
  }>;
}) {
  const {
    error,
    guestName,
    guestEmail,
    guestPhone,
    guestDocument,
    checkIn,
    checkOut,
    adults,
    children,
    childAge,
    origin,
    status,
    notes,
    roomIds: roomIdsParam,
    dup,
    roomId: roomIdParam,
    roomMode: roomModeParam,
    categoryId: categoryIdParam,
    paymentMode,
    paymentAmountPesos,
    paymentMethod,
  } = await searchParams;

  const { hotelId } = await params;
  const hotel = await requirePermission(hotelId, "bookings", "create");
  const canPay = can(hotel.permissions, "payments", "create");
  const supabase = await createClient();

  const selectedRoomIds = Array.from(
    new Set([
      ...(roomIdsParam ?? "").split(",").filter(Boolean),
      ...(roomIdParam ? [roomIdParam] : []),
    ]),
  );
  const preserved: Record<string, string> = {
    guestName: guestName ?? "",
    guestEmail: guestEmail ?? "",
    guestPhone: guestPhone ?? "",
    guestDocument: guestDocument ?? "",
    checkIn: checkIn ?? "",
    checkOut: checkOut ?? "",
    adults: adults ?? "1",
    children: children ?? "0",
    childAge: childAge ?? "",
    origin: origin ?? "phone",
    status: status ?? "confirmed",
    notes: notes ?? "",
    roomIds: selectedRoomIds.join(","),
    roomMode: roomModeParam ?? "manual",
    categoryId: categoryIdParam ?? "",
    paymentMode: paymentMode ?? "none",
    paymentAmountPesos: paymentAmountPesos ?? "",
    paymentMethod: paymentMethod ?? "cash",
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
    .select("id, code, category_id, room_categories(id, name)")
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .order("sort_order", { ascending: true });

  const rooms = (roomsData ?? []) as unknown as RoomRow[];
  const prices = await getRoomPrices(supabase, hotelId);
  const weekendConfig = await getWeekendConfig(supabase, hotelId);
  const { count: childBandCount } = await supabase
    .from("child_age_bands")
    .select("id", { count: "exact", head: true })
    .eq("hotel_id", hotelId)
    .is("archived_at", null);
  const initialAges = parseAges(childAge ? [childAge] : []) ?? [];

  return (
    <div className="space-y-8">
      <PageHeader title="Nueva reserva" />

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

        <section className="space-y-4 rounded-2xl border border-stone-200 bg-white shadow-sm p-5">
          <h2 className="text-sm font-semibold uppercase text-stone-500">
            Huésped
          </h2>
          <GuestFields
            hotelId={hotelId}
            initial={{
              name: guestName ?? "",
              email: guestEmail ?? "",
              phone: guestPhone ?? "",
              document: guestDocument ?? "",
            }}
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

          <GuestsAndPrice
            hotelId={hotelId}
            initialAdults={Math.max(1, Number(adults ?? "1") || 1)}
            initialAges={initialAges}
            initialChildren={Math.max(0, Number(children ?? "0") || 0)}
            hasChildBands={(childBandCount ?? 0) > 0}
            weekendConfig={weekendConfig}
            roomsPricing={rooms.map((room) => {
              const p = prices.get(room.id);
              return {
                roomId: room.id,
                prices: {
                  weekdayNight: p?.night_cents ?? 0,
                  weekdayExtra: p?.extra_guest_cents ?? 0,
                  weekendNight: p?.weekend_night_cents ?? p?.night_cents ?? 0,
                  weekendExtra: p?.weekend_extra_cents ?? 0,
                  occupancy: p?.occupancy ?? null,
                },
              };
            })}
          />
          <div className="grid grid-cols-1 gap-3">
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

          {canPay && (
            <PaymentNowFields
              initialMode={paymentMode === "deposit" || paymentMode === "full" ? paymentMode : "none"}
              initialAmountPesos={paymentAmountPesos ?? ""}
              initialMethod={paymentMethod ?? "cash"}
            />
          )}
        </section>

        <section className="space-y-3 rounded-2xl border border-stone-200 bg-white shadow-sm p-5">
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
            <RoomCheckboxList
              hotelId={hotelId}
              categories={[...new Map(rooms.flatMap((r) => (r.room_categories ? [[r.room_categories.id, r.room_categories.name] as const] : []))).entries()].map(
                ([id, name]) => ({ id, name }),
              )}
              initialMode={roomModeParam === "auto" ? "auto" : "manual"}
              initialCategoryId={categoryIdParam ?? ""}
              rooms={rooms.map((room) => {
                const price = prices.get(room.id);
                const pesos = (c: number) => `$${(c / 100).toLocaleString("es-AR")}`;
                const amount = price?.occupancy && price.occupancy.length > 0
                  ? `${tiersSummary(price.occupancy)} / noche`
                  : price
                  ? `${pesos(price.night_cents)} / noche` +
                    (price.weekend_night_cents !== price.night_cents
                      ? ` · fin de semana ${pesos(price.weekend_night_cents)}`
                      : "")
                  : undefined;
                return {
                  id: room.id,
                  code: room.code,
                  categoryName: room.room_categories?.name ?? "Sin tipo",
                  priceText:
                    amount && price?.source === "room"
                      ? `${amount} (propio)`
                      : amount && price?.source === "room_rate"
                        ? `${amount} (${price.rate_name})`
                        : amount,
                };
              })}
              selectedIds={selectedRoomIds}
            />
          )}

          <CreateBookingSubmit />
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
