"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { findPossibleDuplicates } from "@/lib/guest-duplicate";
import { parseAges } from "@/lib/occupancy";
import {
  isPaymentMode,
  isValidPaymentAmountCents,
  pesosToCents,
} from "@/lib/payment-registration";
import { can } from "@/lib/permissions";
import { registerPaymentForBooking } from "@/lib/register-payment";
import { attemptCheckIn, performCheckOut } from "@/lib/booking-transitions";
import { isValidStayRange, pickCheapestFreeRoom, unavailableRooms } from "@/lib/room-availability";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

function failNew(hotelId: string, message: string): never {
  redirect(
    `/dashboard/${hotelId}/bookings/new?error=${encodeURIComponent(message)}`,
  );
}

function failList(hotelId: string, message: string): never {
  redirect(
    `/dashboard/${hotelId}/bookings?error=${encodeURIComponent(message)}`,
  );
}

function ok(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/bookings`);
  redirect(`/dashboard/${hotelId}/bookings?ok=${encodeURIComponent(message)}`);
}

/** Reserva creada pero el pago no se pudo registrar: no se pierde la reserva. */
function createdButPaymentFailed(hotelId: string, bookingId: string): never {
  revalidatePath(`/dashboard/${hotelId}/bookings/cuenta/${bookingId}`);
  redirect(
    `/dashboard/${hotelId}/bookings/cuenta/${bookingId}?error=${encodeURIComponent(
      "La reserva se creó, pero el pago no se registró; registralo desde la cuenta.",
    )}`,
  );
}

export async function createBooking(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "bookings", "create");

  const checkIn = String(formData.get("checkIn") ?? "").trim();
  const checkOut = String(formData.get("checkOut") ?? "").trim();
  const roomIds = formData.getAll("roomId").map(String);
  const roomMode = String(formData.get("roomMode") ?? "manual");
  const isAuto = roomMode === "auto";
  const autoCategoryId = String(formData.get("categoryId") ?? "").trim();
  const guestName = String(formData.get("guestName") ?? "").trim();
  const guestEmail = String(formData.get("guestEmail") ?? "").trim();
  const guestPhone = String(formData.get("guestPhone") ?? "").trim();
  const guestDocument = String(formData.get("guestDocument") ?? "").trim();
  const adults = Number(formData.get("adults") ?? "1");
  const childAges = parseAges(formData.getAll("childAge").map(String));
  const childrenRaw = Number(formData.get("children") ?? "0");
  const children = childAges && childAges.length > 0 ? childAges.length : childrenRaw;
  const origin = String(formData.get("origin") ?? "phone");
  const notes = String(formData.get("notes") ?? "").trim();
  const status = String(formData.get("status") ?? "confirmed");

  if (!guestName) failNew(hotelId, "Completá el nombre del huésped.");
  if (!checkIn || !checkOut) failNew(hotelId, "Completá las fechas.");
  if (checkIn >= checkOut) failNew(hotelId, "La salida debe ser posterior al ingreso.");
  if (!isAuto && roomIds.length === 0) failNew(hotelId, "Seleccioná al menos una habitación.");
  if (isAuto && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(autoCategoryId)) {
    failNew(hotelId, "Elegí el tipo de habitación para asignar automáticamente.");
  }
  if (!["confirmed", "pending"].includes(status)) failNew(hotelId, "Estado inválido.");
  if (!Number.isInteger(adults) || adults < 1 || adults > 20) failNew(hotelId, "Revisá la cantidad de adultos.");
  if (childAges === null) failNew(hotelId, "La edad de cada menor va de 0 a 17 años.");

  const supabase = await createClient();
  const normalizedEmail = guestEmail.trim().toLowerCase();
  const forceNew = String(formData.get("forceNewGuest") ?? "") === "1";
  const useGuestIdRaw =
    String(formData.get("useGuestId") ?? "").trim() ||
    String(formData.get("guestId") ?? "").trim();
  const updateExisting = String(formData.get("updateExistingGuest") ?? "") === "1";

  let effectiveGuestId: string | null = null;

  if (useGuestIdRaw && !forceNew) {
    // El popup eligió una ficha existente: verificar que sea de este hotel.
    const { data: existing } = await supabase
      .from("guests")
      .select("id, email, phone")
      .eq("id", useGuestIdRaw)
      .eq("hotel_id", hotelId)
      .maybeSingle();
    if (!existing) {
      failNew(hotelId, "La ficha elegida ya no existe en este hotel. Revisá los datos e intentá de nuevo.");
    }
    effectiveGuestId = existing.id;

    if (updateExisting) {
      // La persona confirmó que cambió sus datos: actualizar la ficha.
      const { error: updateError } = await supabase
        .from("guests")
        .update({
          email: normalizedEmail || existing.email,
          phone: guestPhone || existing.phone,
        })
        .eq("id", existing.id)
        .eq("hotel_id", hotelId);
      if (updateError) {
        failNew(
          hotelId,
          updateError.code === "23505"
            ? "Ese email ya pertenece a otra ficha de este hotel. Usá esa ficha o creá un huésped nuevo."
            : updateError.message,
        );
      }
    }
  } else if (!forceNew) {
    // Aviso de posible duplicado: mismo nombre/teléfono con otro email.
    const candidates = await findPossibleDuplicates(supabase, hotelId, {
      fullName: guestName,
      email: normalizedEmail,
      phone: guestPhone,
    });
    if (candidates.length > 0) {
      const params = new URLSearchParams({
        guestName,
        guestEmail,
        guestPhone,
        guestDocument,
        checkIn,
        checkOut,
        adults: String(adults),
        children: String(children),
        childAge: (childAges ?? []).join(","),
        origin,
        status,
        notes,
        roomIds: roomIds.join(","),
        roomMode,
        categoryId: autoCategoryId,
        // El pago elegido al crear (M12) se preserva: sin esto, confirmar
        // el duplicado creaba la reserva SIN la seña/total (bug RG-000767).
        paymentMode: String(formData.get("paymentMode") ?? "none"),
        paymentAmountPesos: String(formData.get("paymentAmountPesos") ?? ""),
        paymentMethod: String(formData.get("paymentMethod") ?? "cash"),
        dup: candidates.map((c) => c.id).join(","),
      });
      redirect(`/dashboard/${hotelId}/bookings/new?${params.toString()}`);
    }
  }

  const attemptCreate = (ids: string[]) =>
    supabase.rpc("create_booking", {
      p_hotel_id: hotelId,
      p_check_in: checkIn,
      p_check_out: checkOut,
      p_room_ids: ids,
      p_guest_id: effectiveGuestId,
      p_guest_name: effectiveGuestId ? null : guestName,
      p_guest_email: effectiveGuestId ? null : normalizedEmail || null,
      p_guest_phone: effectiveGuestId ? null : guestPhone || null,
      p_adults: adults,
      p_children: children,
      p_children_ages: childAges && childAges.length > 0 ? childAges : null,
      p_origin: origin,
      p_status: status,
      p_notes: notes || null,
    });

  let autoRoomCode: string | null = null;
  let bookingId: string | null = null;
  if (isAuto) {
    // La exclusión de la base corta la carrera (23P01/40P01): se reintenta con
    // la siguiente habitación libre más barata (la RPC es atómica por intento).
    const excluded = new Set<string>();
    for (;;) {
      const resolved = await resolveAutoRoom(hotelId, autoCategoryId, checkIn, checkOut, adults, childAges ?? [], excluded);
      if (resolved.status === "no-free") {
        failNew(hotelId, "No hay habitaciones libres de ese tipo para esas fechas.");
      }
      if (resolved.status === "no-price") {
        failNew(hotelId, "La tarifa no tiene precio para esa cantidad de personas.");
      }
      if (resolved.status === "error") {
        failNew(hotelId, resolved.message);
      }
      const { data: createdId, error } = await attemptCreate([resolved.roomId]);
      if (!error) {
        autoRoomCode = resolved.code;
        bookingId = (createdId as string) ?? null;
        break;
      }
      if (error.code === "23P01" || error.code === "40P01") {
        excluded.add(resolved.roomId);
        continue;
      }
      failNew(hotelId, error.message);
    }
  } else {
    const { data: createdId, error } = await attemptCreate(roomIds);
    if (error) failNew(hotelId, error.message);
    bookingId = (createdId as string) ?? null;
  }

  // Huésped nuevo con documento cargado: completarlo en su ficha (la RPC no lo recibe).
  if (!effectiveGuestId && guestDocument && normalizedEmail) {
    await supabase
      .from("guests")
      .update({ document: guestDocument })
      .eq("hotel_id", hotelId)
      .eq("email", normalizedEmail)
      .is("document", null);
  }

  // Pago opcional al tomar la reserva (M12): ninguno (por defecto), seña o total.
  const paymentMode = String(formData.get("paymentMode") ?? "none");
  if (paymentMode !== "none" && isPaymentMode(paymentMode)) {
    const amountCents = pesosToCents(String(formData.get("paymentAmountPesos") ?? "0"));
    const method = String(formData.get("paymentMethod") ?? "cash");

    if (!bookingId || !isValidPaymentAmountCents(amountCents)) {
      createdButPaymentFailed(hotelId, bookingId ?? "");
    } else {
      const result = await registerPaymentForBooking({
        hotelId,
        bookingId,
        amountCents,
        method,
      });
      if (!result.ok) createdButPaymentFailed(hotelId, bookingId);
    }
  }

  ok(hotelId, autoRoomCode ? `Reserva creada · Habitación ${autoRoomCode} asignada automáticamente` : "Reserva creada");
}

export type GuestSuggestion = {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  document: string | null;
  visits: number;
};

/** Busca un huésped existente por email (normalizado) o documento exacto, para sugerirlo al crear la reserva. */
export async function findGuestSuggestion(
  hotelId: string,
  email: string,
  document: string,
): Promise<GuestSuggestion | null> {
  await requirePermission(hotelId, "bookings", "create");

  const normalizedEmail = email.trim().toLowerCase();
  const doc = document.trim();
  if (!normalizedEmail && doc.length < 3) return null;

  const supabase = await createClient();
  let query = supabase
    .from("guests")
    .select("id, full_name, email, phone, document")
    .eq("hotel_id", hotelId);
  query = normalizedEmail ? query.eq("email", normalizedEmail) : query.eq("document", doc);

  const { data: guest } = await query.maybeSingle();
  if (!guest) return null;

  const { count } = await supabase
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("hotel_id", hotelId)
    .eq("guest_id", guest.id)
    .eq("status", "checked_out");

  return {
    id: guest.id as string,
    fullName: guest.full_name as string,
    email: (guest.email as string | null) ?? null,
    phone: (guest.phone as string | null) ?? null,
    document: (guest.document as string | null) ?? null,
    visits: count ?? 0,
  };
}

async function transition(
  hotelId: string,
  fnName: string,
  module: string,
  action: string,
  formData: FormData,
  successMessage: string,
) {
  await requirePermission(hotelId, module, action);
  const bookingId = String(formData.get("bookingId") ?? "");
  if (!bookingId) failList(hotelId, "Reserva inválida.");

  const supabase = await createClient();
  const { error } = await supabase.rpc(fnName, { p_booking_id: bookingId });
  if (error) failList(hotelId, error.message);
  ok(hotelId, successMessage);
}

export async function confirmBooking(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await transition(
    hotelId, "confirm_booking", "bookings", "edit", formData, "Reserva confirmada",
  );
}

export async function cancelBooking(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await transition(
    hotelId, "cancel_booking", "bookings", "cancel", formData, "Reserva cancelada",
  );
}

export async function checkInBooking(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "reception", "operate");

  const bookingId = String(formData.get("bookingId") ?? "");
  const bookingCode = String(formData.get("bookingCode") ?? "").trim();
  if (!bookingId) failList(hotelId, "Reserva inválida.");

  // Mismo núcleo que Recepción (`attemptCheckIn`): con importe en el form
  // registra primero la seña por RPC; sin importe, directo al check-in.
  const result = await attemptCheckIn(formData);
  if ("error" in result) failList(hotelId, result.error);

  // El check-in emite el PIN de cargo: se sigue en Recepción con la tarjeta visible.
  revalidatePath(`/dashboard/${hotelId}/bookings`);
  const query = new URLSearchParams({ ok: "Check-in registrado", tab: "en-casa" });
  if (bookingCode) query.set("code", bookingCode);
  if (result.issuedPin) query.set("pin", result.issuedPin);
  redirect(`/dashboard/${hotelId}/reception?${query.toString()}`);
}

export async function checkOutBooking(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "reception", "operate");

  const bookingId = String(formData.get("bookingId") ?? "");
  if (!bookingId) failList(hotelId, "Reserva inválida.");

  // Mismo núcleo que Recepción: saldo/motivo y comprobante en la RPC (0152).
  const result = await performCheckOut({
    hotelId,
    bookingId,
    balanceReason: String(formData.get("balanceReason") ?? ""),
    invoiceNumber: String(formData.get("invoiceNumber") ?? ""),
  });
  if (!result.ok) failList(hotelId, result.error);
  ok(hotelId, "Check-out registrado");
}

/** Pide la reseña por WhatsApp al huésped (una sola vez) y abre WhatsApp con el mensaje armado. */
export async function requestReview(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "reception", "operate");

  const bookingId = String(formData.get("bookingId") ?? "");
  if (!bookingId) failList(hotelId, "Reserva inválida.");

  const supabase = await createClient();
  const { data: booking } = await supabase
    .from("bookings")
    .select(
      "id, code, status, review_requested_at, guests(phone, full_name, do_not_contact)",
    )
    .eq("id", bookingId)
    .eq("hotel_id", hotelId)
    .maybeSingle();
  if (!booking) failList(hotelId, "Reserva no encontrada.");
  if (booking.status !== "checked_out") {
    failList(hotelId, "La reseña se pide después del check-out.");
  }
  if (booking.review_requested_at) {
    failList(hotelId, "La reseña ya fue pedida para esta reserva.");
  }

  const guest = Array.isArray(booking.guests)
    ? booking.guests[0]
    : booking.guests;
  if (guest?.do_not_contact) {
    failList(hotelId, "Este huésped pidió no recibir mensajes.");
  }
  const phoneDigits = (guest?.phone ?? "").replace(/\D/g, "");
  if (phoneDigits.length < 8) {
    failList(hotelId, "El huésped no tiene un teléfono válido cargado.");
  }

  const { data: hotelRow } = await supabase
    .from("hotels")
    .select("settings")
    .eq("id", hotelId)
    .maybeSingle();
  const reviewUrl =
    ((hotelRow?.settings ?? {}) as { review_url?: string | null }).review_url ?? "";
  if (!reviewUrl) {
    failList(
      hotelId,
      "El hotel no tiene enlace de reseña configurado (Ajustes → Cobros).",
    );
  }

  const admin = createAdminClient();
  const nowIso = new Date().toISOString();
  await admin
    .from("bookings")
    .update({ review_requested_at: nowIso })
    .eq("id", bookingId);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await admin.from("audit_log").insert({
    hotel_id: hotelId,
    actor_user_id: user?.id ?? null,
    action: "review_requested",
    entity: "booking",
    entity_id: bookingId,
    detail: { code: booking.code, via: "whatsapp" },
  });

  const surname = (guest?.full_name ?? "").trim().split(/\s+/).pop() ?? "";
  const message =
    `Hola${surname ? ` ${surname}` : ""}, gracias por tu estadía en el hotel. ` +
    `Si querés dejarnos una reseña, nos ayuda mucho: ${reviewUrl}`;
  redirect(`https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`);
}

/** No-show con confirmación y motivo (D-190); se puede deshacer si la habitación sigue libre. */
export async function markNoShow(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await transitionWithReason(
    hotelId, "mark_no_show_with_reason", formData, "No-show registrado. Se puede deshacer mientras la habitación siga libre.",
  );
}

export async function undoNoShow(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await transitionWithReason(hotelId, "undo_no_show", formData, "No-show deshecho: la reserva vuelve a estar confirmada");
}

async function transitionWithReason(
  hotelId: string,
  fnName: string,
  formData: FormData,
  successMessage: string,
) {
  await requirePermission(hotelId, "reception", "operate");
  const bookingId = String(formData.get("bookingId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!bookingId) failList(hotelId, "Reserva inválida.");
  if (reason.length < 3) failList(hotelId, "Indicá el motivo.");

  const supabase = await createClient();
  const { error } = await supabase.rpc(fnName, { p_booking_id: bookingId, p_reason: reason });
  if (error) failList(hotelId, error.message);
  ok(hotelId, successMessage);
}

export type RoomAvailabilityEntry = { roomId: string; kind: "booked" | "blocked"; label: string };

/**
 * Habitaciones no disponibles para [checkIn, checkOut) en Nueva reserva (H16).
 * Mismas reglas que create_booking. Quien crea reservas necesita saber qué
 * está libre aunque no pueda ver reservas ni bloqueos: se consulta con el
 * cliente de servicio, filtrando siempre por hotel; el código de la reserva y
 * el motivo del bloqueo solo se muestran con el permiso de ver.
 */
export async function getRoomAvailability(
  hotelId: string,
  checkIn: string,
  checkOut: string,
): Promise<RoomAvailabilityEntry[]> {
  const hotel = await requirePermission(hotelId, "bookings", "create");
  if (!isValidStayRange(checkIn, checkOut)) return [];

  const admin = createAdminClient();
  const [roomsRes, linesRes, blocksRes] = await Promise.all([
    admin.from("rooms").select("id").eq("hotel_id", hotelId).eq("status", "active"),
    admin
      .from("booking_rooms")
      .select("room_id, check_in, check_out, bookings(code)")
      .eq("hotel_id", hotelId)
      .in("status", ["pending", "confirmed"])
      .lt("check_in", checkOut)
      .gt("check_out", checkIn),
    admin
      .from("room_blocks")
      .select("room_id, check_in, check_out, reason")
      .eq("hotel_id", hotelId)
      .lt("check_in", checkOut)
      .gt("check_out", checkIn),
  ]);
  if (roomsRes.error || linesRes.error || blocksRes.error) return [];

  const showCodes = can(hotel.permissions, "bookings", "view");
  const showReasons = can(hotel.permissions, "rooms", "view");
  const map = unavailableRooms(
    (roomsRes.data ?? []).map((r) => r.id as string),
    checkIn,
    checkOut,
    (linesRes.data ?? []).map((l) => {
      const booking = l.bookings as { code?: string } | Array<{ code?: string }> | null;
      const code = Array.isArray(booking) ? booking[0]?.code : booking?.code;
      return {
        roomId: l.room_id as string,
        checkIn: l.check_in as string,
        checkOut: l.check_out as string,
        bookingCode: showCodes ? (code ?? null) : null,
      };
    }),
    (blocksRes.data ?? []).map((b) => ({
      roomId: (b.room_id as string | null) ?? null,
      checkIn: b.check_in as string,
      checkOut: b.check_out as string,
      reason: showReasons ? ((b.reason as string | null) ?? null) : null,
    })),
  );
  return [...map.entries()].map(([roomId, info]) => ({ roomId, ...info }));
}

/**
 * Asignación automática (M8): la habitación libre más barata del tipo, a
 * igual precio la primera en el orden. La disponibilidad se lee con el
 * cliente de servicio (mismo criterio que `getRoomAvailability`, filtrando
 * siempre por hotel) y cada candidata se cotiza con `panel_booking_quote`
 * (una sola habitación = cobra por personas). La carrera la corta la base:
 * la restricción de exclusión de `booking_rooms` rechaza la segunda
 * inserción simultánea (23P01) y el llamador reintenta con la siguiente.
 */
type AutoResolve =
  | { status: "ok"; roomId: string; code: string }
  | { status: "no-free" }
  | { status: "no-price" }
  | { status: "error"; message: string };

async function resolveAutoRoom(
  hotelId: string,
  categoryId: string,
  checkIn: string,
  checkOut: string,
  adults: number,
  childAges: number[],
  excluded: Set<string>,
): Promise<AutoResolve> {
  const admin = createAdminClient();
  const [roomsRes, linesRes, blocksRes] = await Promise.all([
    admin
      .from("rooms")
      .select("id, code, sort_order")
      .eq("hotel_id", hotelId)
      .eq("category_id", categoryId)
      .eq("status", "active")
      .order("sort_order", { ascending: true })
      .order("code", { ascending: true }),
    admin
      .from("booking_rooms")
      .select("room_id, check_in, check_out")
      .eq("hotel_id", hotelId)
      .in("status", ["pending", "confirmed"])
      .lt("check_in", checkOut)
      .gt("check_out", checkIn),
    admin
      .from("room_blocks")
      .select("room_id, check_in, check_out")
      .eq("hotel_id", hotelId)
      .lt("check_in", checkOut)
      .gt("check_out", checkIn),
  ]);
  if (roomsRes.error || linesRes.error || blocksRes.error) {
    return { status: "error", message: roomsRes.error?.message ?? linesRes.error?.message ?? blocksRes.error?.message ?? "No se pudo revisar la disponibilidad." };
  }
  const roomRows = (roomsRes.data ?? []) as Array<{ id: string; code: string; sort_order: number }>;
  const unavailable = unavailableRooms(
    roomRows.map((r) => r.id),
    checkIn,
    checkOut,
    (linesRes.data ?? []).map((l) => ({
      roomId: l.room_id as string,
      checkIn: l.check_in as string,
      checkOut: l.check_out as string,
    })),
    (blocksRes.data ?? []).map((b) => ({
      roomId: (b.room_id as string | null) ?? null,
      checkIn: b.check_in as string,
      checkOut: b.check_out as string,
    })),
  );
  const free = roomRows.filter((r) => !unavailable.has(r.id) && !excluded.has(r.id));
  if (free.length === 0) return { status: "no-free" };

  const supabase = await createClient();
  const quoted = await Promise.all(
    free.map(async (r) => {
      const { data, error } = await supabase.rpc("panel_booking_quote", {
        p_hotel_id: hotelId,
        p_room_ids: [r.id],
        p_check_in: checkIn,
        p_check_out: checkOut,
        p_adults: adults,
        p_children_ages: childAges.length > 0 ? childAges : null,
      });
      const row = ((data ?? []) as Array<{ total_cents: number | null }>)[0];
      return {
        roomId: r.id,
        code: r.code,
        sortOrder: r.sort_order,
        totalCents: error ? null : (row?.total_cents ?? null),
      };
    }),
  );
  const picked = pickCheapestFreeRoom(quoted);
  if (!picked) return { status: "no-price" };
  return { status: "ok", roomId: picked.roomId, code: picked.code };
}

export type NewBookingQuote =
  | {
      ok: true;
      totalCents: number;
      /** Sin promo: normal nocturno + extras de cada habitación (0137). */
      withoutPromoCents: number;
      /** Habitación que asignaría el modo automático (M8), si aplica. */
      autoRoomCode: string | null;
      byGuests: boolean;
      rooms: Array<{
        code: string;
        totalCents: number | null;
        normalCents: number | null;
        promoName: string | null;
        extrasPerStayCents: number;
        extrasPerNightCents: number;
      }>;
    }
  | { ok: false; message: string };

/**
 * Precio en vivo de «Nueva reserva» (Paquete 23): lo calcula la base con la
 * misma función que cobra (`panel_booking_quote`), así lo mostrado es lo cobrado.
 */
export async function quoteNewBooking(input: {
  hotelId: string;
  checkIn: string;
  checkOut: string;
  roomIds: string[];
  adults: number;
  childAges: number[];
  /** Modo automático (M8): tipo del que se resolvería la habitación más barata libre. */
  autoCategoryId?: string;
}): Promise<NewBookingQuote> {
  await requirePermission(input.hotelId, "bookings", "create");
  if (!isValidStayRange(input.checkIn, input.checkOut)) {
    return { ok: false, message: "" };
  }
  let effectiveRoomIds = input.roomIds;
  let autoRoomCode: string | null = null;
  if (effectiveRoomIds.length === 0 && input.autoCategoryId) {
    const resolved = await resolveAutoRoom(
      input.hotelId,
      input.autoCategoryId,
      input.checkIn,
      input.checkOut,
      Math.max(1, Math.trunc(input.adults) || 1),
      input.childAges,
      new Set(),
    );
    if (resolved.status === "no-free") {
      return { ok: false, message: "No hay habitaciones libres de ese tipo para esas fechas." };
    }
    if (resolved.status === "no-price") {
      return { ok: false, message: "La tarifa no tiene precio para esa cantidad de personas." };
    }
    if (resolved.status === "error") {
      return { ok: false, message: resolved.message };
    }
    effectiveRoomIds = [resolved.roomId];
    autoRoomCode = resolved.code;
  }
  if (effectiveRoomIds.length === 0) {
    return { ok: false, message: "" };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_booking_quote", {
    p_hotel_id: input.hotelId,
    p_room_ids: effectiveRoomIds,
    p_check_in: input.checkIn,
    p_check_out: input.checkOut,
    p_adults: Math.max(1, Math.trunc(input.adults) || 1),
    p_children_ages: input.childAges.length > 0 ? input.childAges : null,
  });
  if (error) return { ok: false, message: error.message };
  const rows = (data ?? []) as Array<{
    room_code: string;
    total_cents: number | null;
    normal_cents: number | null;
    promo_name: string | null;
    by_guests: boolean;
    extras_per_stay_cents: number | null;
    extras_per_night_cents: number | null;
  }>;
  if (rows.some((r) => r.total_cents === null)) {
    return { ok: false, message: "La tarifa no tiene precio para esa cantidad de personas." };
  }
  return {
    ok: true,
    totalCents: rows.reduce((sum, r) => sum + (r.total_cents ?? 0), 0),
    withoutPromoCents: rows.reduce(
      (sum, r) => sum + (r.normal_cents ?? 0) + (r.extras_per_stay_cents ?? 0) + (r.extras_per_night_cents ?? 0),
      0,
    ),
    autoRoomCode,
    byGuests: rows[0]?.by_guests ?? false,
    rooms: rows.map((r) => ({
      code: r.room_code,
      totalCents: r.total_cents,
      normalCents: r.normal_cents,
      promoName: r.promo_name,
      extrasPerStayCents: r.extras_per_stay_cents ?? 0,
      extrasPerNightCents: r.extras_per_night_cents ?? 0,
    })),
  };
}
