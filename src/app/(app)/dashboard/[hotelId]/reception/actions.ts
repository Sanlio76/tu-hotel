"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { noticeChargeToGuest } from "@/lib/charge-notice";
import { chargePinFailureMessage } from "@/lib/charge-pin";
import { parseChargeRequest } from "@/lib/charge-request";
import { requirePermission } from "@/lib/auth/session";
import { registerPaymentForBooking } from "@/lib/register-payment";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

function fail(hotelId: string, message: string): never {
  redirect(
    `/dashboard/${hotelId}/reception?error=${encodeURIComponent(message)}`,
  );
}

const RECEPTION_TABS = ["llegadas", "pronto", "salidas", "en-casa"] as const;

/** Base de redirección: la pantalla móvil si el formulario vino de ahí; si no, Recepción de escritorio. */
function receptionBase(hotelId: string, formData: FormData): string {
  return String(formData.get("returnTo") ?? "") === "movil"
    ? `/dashboard/${hotelId}/reception/movil`
    : `/dashboard/${hotelId}/reception`;
}

/** Pestaña activa que envía el formulario (para volver a la misma vista tras la acción). */
function tabParam(formData: FormData): string | null {
  const tab = String(formData.get("tab") ?? "");
  return (RECEPTION_TABS as readonly string[]).includes(tab) ? tab : null;
}

/** Mensajes de la RPC ya redactados en español: se muestran tal cual. */
function saveGuestsErrorMessage(message: string): string {
  const known = [
    /^Iniciá sesión/,
    /^No tenés acceso/,
    /^Permiso insuficiente/,
    /^El módulo de Recepción/,
    /^Reserva inválida/,
    /^Reserva no encontrada/,
    /^La reserva está/,
    /^La reserva es para/,
    /^Datos de personas/,
    /^Posición/,
    /^El nombre de la persona/,
    /^El documento de la persona/,
  ];
  return known.some((pattern) => pattern.test(message))
    ? message
    : "No se pudieron guardar las personas. Intentá de nuevo.";
}

/**
 * Guarda nombres/documentos de las personas de una reserva desde Recepción.
 * La cantidad (adultos/menores y precio) se cambia en la Cuenta (Personas);
 * acá solo se completan las personas ya previstas, sin tocar llegadas.
 * La escritura va por la RPC `save_booking_guests` (0149) con el cliente del
 * usuario: valida sesión, membresía, permiso, hotel y estado en la base, es
 * atómica y audita sin datos personales (antes: cliente admin en la acción).
 */
export async function saveBookingGuests(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "reception", "operate");

  const bookingId = String(formData.get("bookingId") ?? "");
  const bookingCode = String(formData.get("bookingCode") ?? "").trim();
  if (!bookingId) fail(hotelId, "Reserva inválida.");

  const supabase = await createClient();
  const { data: booking, error: bookingError } = await supabase
    .from("bookings")
    .select("adults, children")
    .eq("id", bookingId)
    .eq("hotel_id", hotelId)
    .maybeSingle();
  if (bookingError) fail(hotelId, "No se pudieron guardar las personas. Intentá de nuevo.");
  if (!booking) fail(hotelId, "Reserva no encontrada.");

  const expected = (booking.adults ?? 1) + (booking.children ?? 0);
  const guests = Array.from({ length: expected }, (_, i) => {
    const pos = i + 1;
    return {
      position: pos,
      full_name: String(formData.get(`guestName${pos}`) ?? "").trim(),
      document_number:
        String(formData.get(`guestDoc${pos}`) ?? "").trim() || null,
    };
  });

  const { error } = await supabase.rpc("save_booking_guests", {
    p_hotel_id: hotelId,
    p_booking_id: bookingId,
    p_guests: guests,
  });
  if (error) fail(hotelId, saveGuestsErrorMessage(error.message));

  receptionRedirect(hotelId, bookingCode, "Personas actualizadas.", tabParam(formData));
}

/** Marca la llegada individual de un huésped declarado. */
export async function markGuestArrival(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "reception", "operate");

  const guestId = String(formData.get("guestId") ?? "");
  const arrived = String(formData.get("arrived") ?? "") === "1";
  const bookingCode = String(formData.get("bookingCode") ?? "").trim();

  if (!guestId) fail(hotelId, "Huésped inválido.");

  const supabase = await createClient();
  const { data: issuedPin, error } = await supabase.rpc("set_booking_guest_arrival", {
    p_guest_id: guestId,
    p_arrived: arrived,
  });

  if (error) fail(hotelId, error.message);

  revalidatePath(`/dashboard/${hotelId}/reception`);
  const query = new URLSearchParams({
    ok: arrived ? "Llegada registrada." : "Llegada desmarcada.",
  });
  if (bookingCode) query.set("code", bookingCode);
  const tab = tabParam(formData);
  if (tab) query.set("tab", tab);
  // La primera llegada emite el PIN de cargo: vuelve una sola vez para la tarjeta.
  if (typeof issuedPin === "string" && issuedPin) query.set("pin", issuedPin);
  redirect(`${receptionBase(hotelId, formData)}?${query.toString()}`);
}

/** Marca la llegada de todas las personas declaradas de una reserva, de una sola vez. */
export async function markAllGuestsArrived(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "reception", "operate");

  const bookingId = String(formData.get("bookingId") ?? "");
  const bookingCode = String(formData.get("bookingCode") ?? "").trim();
  if (!bookingId) fail(hotelId, "Reserva inválida.");

  const supabase = await createClient();
  const { data: pending } = await supabase
    .from("booking_guests")
    .select("id")
    .eq("hotel_id", hotelId)
    .eq("booking_id", bookingId)
    .is("arrived_at", null)
    .order("position", { ascending: true });

  let issuedPin: string | null = null;
  for (const guest of pending ?? []) {
    const { data: pin, error } = await supabase.rpc("set_booking_guest_arrival", {
      p_guest_id: guest.id,
      p_arrived: true,
    });
    if (error) fail(hotelId, error.message);
    // La primera llegada emite el PIN de cargo: vuelve una sola vez para la tarjeta.
    if (typeof pin === "string" && pin) issuedPin = pin;
  }

  revalidatePath(`/dashboard/${hotelId}/reception`);
  const query = new URLSearchParams({
    ok:
      (pending?.length ?? 0) > 0
        ? "Llegaron todos."
        : "Esas personas ya estaban marcadas como llegadas.",
  });
  if (bookingCode) query.set("code", bookingCode);
  const tab = tabParam(formData);
  if (tab) query.set("tab", tab);
  if (issuedPin) query.set("pin", issuedPin);
  redirect(`${receptionBase(hotelId, formData)}?${query.toString()}`);
}

export type CheckInState = { error: string | null };

/**
 * Núcleo del check-in con seña (M12/M15): si hay importe, primero registra el
 * pago por la RPC `register_booking_payment` (con la reserva todavía
 * confirmada, para que el tipo salga `deposit` —o `full` si cubre el saldo—)
 * y recién después hace el check-in. Si el pago es rechazado, no hay
 * check-in; si el pago entró y el check-in falla, el error lo dice para que
 * se reintente sin volver a cargar la seña.
 */
async function attemptCheckIn(
  formData: FormData,
): Promise<{ issuedPin?: string } | { error: string }> {
  const hotelId = String(formData.get("hotelId") ?? "");
  const bookingId = String(formData.get("bookingId") ?? "");
  if (!bookingId) return { error: "Reserva inválida." };

  const rawAmount = Number(formData.get("amountPesos") ?? "0");
  const amountCents = Number.isFinite(rawAmount) ? Math.round(rawAmount * 100) : 0;
  const method = String(formData.get("method") ?? "cash");

  let depositRegistered = false;
  if (amountCents > 0) {
    const pay = await registerPaymentForBooking({ hotelId, bookingId, amountCents, method });
    if (!pay.ok) return { error: pay.message };
    depositRegistered = true;
  }

  const supabase = await createClient();
  const { data: issuedPin, error: ciError } = await supabase.rpc("check_in_booking", {
    p_booking_id: bookingId,
  });
  if (ciError) {
    return {
      error: depositRegistered
        ? `La seña quedó registrada. Reintentá el check-in sin volver a cargarla. (${ciError.message})`
        : ciError.message,
    };
  }
  return { issuedPin: typeof issuedPin === "string" && issuedPin ? issuedPin : undefined };
}

function checkInSuccessRedirect(hotelId: string, formData: FormData, issuedPin?: string): never {
  revalidatePath(`/dashboard/${hotelId}/reception`);
  const query = new URLSearchParams({ ok: "Check-in registrado" });
  if (String(formData.get("returnTo") ?? "") !== "movil") {
    query.set("tab", tabParam(formData) ?? "en-casa");
  }
  const bookingCode = String(formData.get("bookingCode") ?? "").trim();
  if (bookingCode) query.set("code", bookingCode);
  // El PIN de cargo se emite con el check-in y vuelve una sola vez para la tarjeta.
  if (issuedPin) query.set("pin", issuedPin);
  redirect(`${receptionBase(hotelId, formData)}?${query.toString()}`);
}

/** Check-in clásico (formularios sin estado, p. ej. Recepción móvil): errores por redirect. */
export async function checkIn(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "reception", "operate");

  const result = await attemptCheckIn(formData);
  if ("error" in result) fail(hotelId, result.error);
  checkInSuccessRedirect(hotelId, formData, result.issuedPin);
}

/**
 * Check-in del escritorio con error en línea (`useActionState`, patrón M16):
 * si el pago o el check-in fallan, el error vuelve como estado y lo tipeado
 * (seña/método) se conserva en pantalla.
 */
export async function checkInAction(
  _prev: CheckInState,
  formData: FormData,
): Promise<CheckInState> {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "reception", "operate");

  const result = await attemptCheckIn(formData);
  if ("error" in result) return { error: result.error };
  checkInSuccessRedirect(hotelId, formData, result.issuedPin);
}

/** Reemite el código de cargo de una estadía (tarjeta perdida): el PIN anterior deja de servir. */
export async function issueChargePin(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "reception", "operate");

  const bookingId = String(formData.get("bookingId") ?? "");
  const bookingCode = String(formData.get("bookingCode") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!bookingId) fail(hotelId, "Reserva inválida.");
  if (reason.length < 3) fail(hotelId, "Indicá el motivo de la reemisión del código.");

  // Reemisión con motivo (0111): el PIN nuevo no vuelve a esta pantalla; el huésped
  // lo ve una sola vez en «Mi estadía».
  const supabase = await createClient();
  const { error } = await supabase.rpc("reissue_charge_pin", {
    p_booking_id: bookingId,
    p_reason: reason,
  });
  if (error) fail(hotelId, error.message);

  revalidatePath(`/dashboard/${hotelId}/reception`);
  const query = new URLSearchParams({
    ok: "Código de cargo reemitido: el huésped lo ve una sola vez en «Mi estadía».",
    reissued: bookingId,
  });
  if (String(formData.get("returnTo") ?? "") !== "movil") {
    query.set("tab", tabParam(formData) ?? "en-casa");
  }
  if (bookingCode) query.set("code", bookingCode);
  redirect(`${receptionBase(hotelId, formData)}?${query.toString()}`);
}

/**
 * Abre WhatsApp con el enlace de «Mi estadía»: al número tipeado en el momento
 * si se envió uno válido (el huésped puede no tener teléfono cargado), o al
 * teléfono de la ficha. `kind=stay` comparte el enlace en general; sin kind,
 * el mensaje es el de código reemitido.
 */
export async function whatsappStayPin(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const hotel = await requirePermission(hotelId, "reception", "operate");
  const bookingId = String(formData.get("bookingId") ?? "");

  const supabase = await createClient();
  const { data } = await supabase
    .from("bookings")
    .select("code, checkin_token, guests(phone)")
    .eq("id", bookingId)
    .eq("hotel_id", hotelId)
    .maybeSingle();
  const guest = (Array.isArray(data?.guests) ? data?.guests[0] : data?.guests) as
    | { phone: string | null }
    | null
    | undefined;
  const manualDigits = String(formData.get("phone") ?? "").replace(/\D/g, "");
  const digits =
    manualDigits.length >= 8 ? manualDigits : (guest?.phone ?? "").replace(/\D/g, "");
  if (!data?.checkin_token) fail(hotelId, "La reserva no tiene enlace de «Mi estadía».");
  if (digits.length < 8)
    fail(hotelId, "Escribí un celular válido para WhatsApp (o cargá el teléfono del huésped en Huéspedes).");

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const url = `https://${host}/h/${hotel.hotelSlug}/mi-estadia/${data.checkin_token}`;
  const message =
    String(formData.get("kind") ?? "") === "stay"
      ? `Hola, te compartimos el enlace de tu estadía (reserva ${data.code}). ` +
        `Ahí ves tu código de cargo y el resumen de tu cuenta: ${url}`
      : `Hola, te reemitimos el código para cargar consumos a tu habitación (reserva ${data.code}). ` +
        `Lo ves una sola vez en «Mi estadía»: ${url}`;
  redirect(`https://wa.me/${digits}?text=${encodeURIComponent(message)}`);
}

export async function checkOut(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "reception", "operate");

  const bookingId = String(formData.get("bookingId") ?? "");
  const bookingCode = String(formData.get("bookingCode") ?? "").trim();
  const balanceReason = String(formData.get("balanceReason") ?? "").trim();
  const invoiceNumber = String(formData.get("invoiceNumber") ?? "").trim().slice(0, 40);
  if (!bookingId) fail(hotelId, "Reserva inválida.");

  const supabase = await createClient();

  // El saldo y su motivo los controla la base (0072): con saldo > 0 sin motivo, rechaza.
  const { error } = await supabase.rpc("check_out_booking", {
    p_booking_id: bookingId,
    p_balance_reason: balanceReason || null,
  });
  if (error) fail(hotelId, error.message);

  if (invoiceNumber) {
    const admin = createAdminClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    await admin
      .from("bookings")
      .update({ invoice_number: invoiceNumber })
      .eq("id", bookingId);
    await admin.from("audit_log").insert({
      hotel_id: hotelId,
      actor_user_id: user?.id ?? null,
      action: "booking.invoice_number",
      entity: "booking",
      entity_id: bookingId,
      detail: { invoice_number: invoiceNumber },
    });
  }

  receptionRedirect(
    hotelId,
    bookingCode,
    "Check-out registrado",
    tabParam(formData) ?? "salidas",
  );
}

function receptionRedirect(
  hotelId: string,
  bookingCode: string,
  message: string,
  tab?: string | null,
): never {
  const query = new URLSearchParams({ ok: message });
  if (bookingCode) query.set("code", bookingCode);
  if (tab) query.set("tab", tab);
  redirect(`/dashboard/${hotelId}/reception?${query.toString()}`);
}

/** Cargo manual a la cuenta (lavandería, etc.): solo reservas en curso. */
export async function addBookingCharge(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "charges", "add", { screen: "reception" });

  const bookingId = String(formData.get("bookingId") ?? "");
  const bookingCode = String(formData.get("bookingCode") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const amountCents = Math.round(Number(formData.get("amountPesos") ?? "0") * 100);

  if (!bookingId || description.length < 2 || amountCents <= 0) {
    fail(hotelId, "Completá concepto e importe del cargo.");
  }
  const request = parseChargeRequest(formData);
  if (!request) fail(hotelId, "Indicá quién pidió el cargo y por qué canal.");

  const supabase = await createClient();
  const { data: chargeId, error } = await supabase.rpc("add_booking_charge", {
    p_booking_id: bookingId,
    p_description: description,
    p_amount_cents: amountCents,
    p_adult_confirmed: String(formData.get("adultConfirmed") ?? "") === "1",
    p_charge_pin: String(formData.get("chargePin") ?? "").trim() || null,
    p_requested_by: request.requestedBy,
    p_request_channel: request.channel,
    p_request_note: request.note,
  });
  if (error) fail(hotelId, error.message);

  const pinFailure = chargePinFailureMessage(chargeId);
  if (pinFailure) fail(hotelId, pinFailure);

  const notice = await noticeChargeToGuest(supabase, bookingId, description, amountCents);
  receptionRedirect(hotelId, bookingCode, `Cargo registrado. ${notice}`, tabParam(formData));
}

/** Anula un cargo manual con motivo obligatorio. */
export async function voidBookingCharge(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "charges", "void", { screen: "reception" });

  const chargeId = String(formData.get("chargeId") ?? "");
  const bookingCode = String(formData.get("bookingCode") ?? "").trim();
  const reason = String(formData.get("voidReason") ?? "").trim();
  if (!chargeId || reason.length < 2) {
    fail(hotelId, "El motivo de anulación es obligatorio.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("void_booking_charge", {
    p_charge_id: chargeId,
    p_reason: reason,
  });
  if (error) fail(hotelId, error.message);

  receptionRedirect(hotelId, bookingCode, "Cargo anulado", tabParam(formData));
}

export async function registerPayment(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "payments", "create");

  const bookingId = String(formData.get("bookingId") ?? "");
  const amountPesos = Number(formData.get("amountPesos") ?? "0");
  const method = String(formData.get("method") ?? "cash");
  const bookingCode = String(formData.get("bookingCode") ?? "").trim();

  const amountCents = Math.round(amountPesos * 100);
  if (!bookingId || amountCents <= 0) return { error: "Importe inválido." };

  // Mismo registro que la Cuenta (M12): RPC con validación de saldo y tipo calculado.
  const result = await registerPaymentForBooking({
    hotelId,
    bookingId,
    amountCents,
    method,
  });
  if (!result.ok) return { error: result.message };

  receptionRedirect(hotelId, bookingCode, "Pago registrado", tabParam(formData));
}
