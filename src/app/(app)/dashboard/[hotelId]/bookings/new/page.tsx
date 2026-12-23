import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { findPossibleDuplicates } from "@/lib/guest-duplicate";
import { parseAges, tiersSummary } from "@/lib/occupancy";
import { createClient } from "@/lib/supabase/server";
import { getRoomPrices, getWeekendConfig } from "@/lib/room-prices";
import { DuplicateGuestDialog } from "@/components/duplicate-guest-dialog";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";

import { bricolage, inter } from "../../reception/fonts";
import { createBooking } from "../actions";
import { CreateBookingSubmit } from "./create-booking-submit";
import { GuestFields } from "./guest-fields";
import { GuestsAndPriceProvider, GuestsCountFields } from "./guests-and-price";
import { PaymentNowFields } from "./payment-now-fields";
import { RoomCheckboxList } from "./room-list";
import "../bookings-tokens.css";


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

  const fieldClass =
    "mt-1 block min-h-[var(--res-control-h,44px)] w-full rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-white px-3 text-sm text-[var(--res-ink,#1C2624)] outline-none focus:border-[var(--res-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";
  const cardClass =
    "space-y-4 rounded-[var(--res-radius-card,18px)] border border-[var(--res-line,#E4E4DF)] bg-[var(--res-surface,#FFFFFF)] p-4 shadow-sm sm:p-5";
  const scopeClass = `${inter.variable} ${bricolage.variable} bookings-scope -mx-4 -mt-8 space-y-4 px-4 pt-3 pb-10 sm:-mx-6 sm:px-6`;

  return (
    <div className={scopeClass}>
      <header className="flex items-center gap-3">
        <Link
          href={`/dashboard/${hotelId}/bookings`}
          aria-label="Volver a Reservas"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-[var(--res-surface,#FFFFFF)] text-[var(--res-ink,#1C2624)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 6-6 6 6 6" />
          </svg>
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="res-display text-2xl font-extrabold text-[var(--res-ink,#1C2624)] sm:text-3xl">
            Nueva reserva
          </h1>
          <p className="text-[13px] text-[var(--res-muted,#5C6663)]">Huésped, estadía y pago</p>
        </div>
        <Link
          href={`/dashboard/${hotelId}/bookings`}
          className={`${buttonClass("accentOutline", "touch")} hidden shrink-0 sm:inline-flex`}
        >
          Volver
        </Link>
      </header>

      {error && <Alert tone="error">{error}</Alert>}

      <form action={createBooking}>
        <input type="hidden" name="hotelId" value={hotelId} />
        <GuestsAndPriceProvider
          hotelId={hotelId}
          initialAdults={Math.max(1, Number(adults ?? "1") || 1)}
          initialAges={initialAges}
          initialChildren={Math.max(0, Number(children ?? "0") || 0)}
          hasChildBands={(childBandCount ?? 0) > 0}
          weekendConfig={weekendConfig}
          roomCodes={rooms.map((room) => ({ id: room.id, code: room.code }))}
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
          paymentSlot={
            canPay ? (
              <PaymentNowFields
                initialMode={paymentMode === "deposit" || paymentMode === "full" ? paymentMode : "none"}
                initialAmountPesos={paymentAmountPesos ?? ""}
                initialMethod={paymentMethod ?? "cash"}
              />
            ) : undefined
          }
          submitSlot={<CreateBookingSubmit />}
        >
          <section className={cardClass}>
            <h2 className="res-display text-lg font-extrabold text-[var(--res-ink,#1C2624)]">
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
          </section>

          <section className={cardClass}>
            <h2 className="res-display text-lg font-extrabold text-[var(--res-ink,#1C2624)]">
              Estadía
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm font-medium text-stone-700">
                Ingreso
                <input
                  name="checkIn"
                  type="date"
                  required
                  defaultValue={checkIn ?? ""}
                  className={fieldClass}
                />
              </label>
              <label className="text-sm font-medium text-stone-700">
                Salida
                <input
                  name="checkOut"
                  type="date"
                  required
                  defaultValue={checkOut ?? ""}
                  className={fieldClass}
                />
              </label>
            </div>

            <GuestsCountFields />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium text-stone-700">
                Origen
                <select
                  name="origin"
                  defaultValue={origin ?? "phone"}
                  className={fieldClass}
                >
                  <option value="phone">Teléfono</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="walk_in">Walk-in</option>
                  <option value="web">Web</option>
                  <option value="email">Email</option>
                  <option value="ota">OTA</option>
                </select>
              </label>
              <label className="text-sm font-medium text-stone-700">
                Estado
                <select
                  name="status"
                  defaultValue={status ?? "confirmed"}
                  className={fieldClass}
                >
                  <option value="confirmed">Confirmada</option>
                  <option value="pending">Pendiente (retiene y vence)</option>
                </select>
              </label>
            </div>

            <label className="block text-sm font-medium text-stone-700">
              Notas (opcional)
              <textarea
                name="notes"
                rows={2}
                defaultValue={notes ?? ""}
                className={fieldClass}
              />
            </label>
          </section>

          <section className={cardClass}>
            <h2 className="res-display text-lg font-extrabold text-[var(--res-ink,#1C2624)]">
              Habitación
            </h2>
            <p className="text-sm text-[var(--res-muted,#5C6663)]">Se puede elegir más de una.</p>

            {rooms.length === 0 ? (
              <p className="text-sm text-stone-600">
                No hay habitaciones activas. Creá una en{" "}
                <Link
                  href={`/dashboard/${hotelId}/rooms`}
                  className="font-semibold text-[var(--res-accent,#134E48)] underline"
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
          </section>
        </GuestsAndPriceProvider>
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
