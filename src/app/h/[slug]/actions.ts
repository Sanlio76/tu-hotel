"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { getClientIp } from "@/lib/client-ip";
import { trustedIpRequired } from "@/lib/client-ip-address";
import { expectedGuests, parseGuestFields } from "@/lib/checkin";
import { parseAges } from "@/lib/occupancy";
import { sendEmail } from "@/lib/email";
import { createPaymentPreference } from "@/lib/payments";
import { consumeWebPaymentAttempt } from "@/lib/payment-attempt-limit";
import { isValidSlug } from "@/lib/slug";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAnonClient } from "@/lib/supabase/anon";
import { contactEmailFromCanvas } from "@/lib/website-contact";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Mensaje único para reserva inexistente, de otro hotel o token inválido. */
const WEB_PAYMENT_NOT_FOUND = "No encontramos esa reserva para este hotel.";

/** Comparación en tiempo constante (mismo patrón que `safeEqualHex` en payments.ts). */
function secureTokenEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function submitWebBooking(formData: FormData) {
  const slug = String(formData.get("slug") ?? "");
  const hotelId = String(formData.get("hotelId") ?? "");
  const honeypot = String(formData.get("website") ?? "");

  // El slug se valida antes de cualquier redirect: viene del cliente y se
  // interpola en la URL. Un valor inválido nunca debe convertirse en una ruta.
  if (!isValidSlug(slug)) {
    redirect(`/?error=${encodeURIComponent("Solicitud inválida.")}`);
  }

  // Honeypot: los bots lo rellenan. Fingimos éxito sin tocar la base.
  if (honeypot) {
    redirect(`/h/${slug}/reservar?ok=${encodeURIComponent("Solicitud recibida.")}`);
  }

  const checkIn = String(formData.get("checkIn") ?? "").trim();
  const checkOut = String(formData.get("checkOut") ?? "").trim();
  const categoryId = String(formData.get("categoryId") ?? "");
  const rooms = Number(formData.get("rooms") ?? "1");
  const adults = Number(formData.get("adults") ?? "1");
  const childAges = parseAges(formData.getAll("childAge").map(String));
  const guestName = String(formData.get("guestName") ?? "").trim();
  const guestEmail = String(formData.get("guestEmail") ?? "").trim();
  const guestPhone = String(formData.get("guestPhone") ?? "").trim();

  if (!checkIn || !checkOut || !categoryId || !guestName || !guestEmail) {
    redirect(
      `/h/${slug}/reservar?error=${encodeURIComponent("Completá los campos obligatorios.")}`,
    );
  }

  if (childAges === null) {
    redirect(`/h/${slug}/reservar?error=${encodeURIComponent("La edad de cada menor va de 0 a 17 años.")}`);
  }

  if (!UUID_RE.test(hotelId) || !UUID_RE.test(categoryId)) {
    redirect(`/h/${slug}/reservar?error=${encodeURIComponent("Solicitud inválida.")}`);
  }

  // IP verificada del borde (Cloudflare; con HMAC configurado, además firmada).
  // Solo el servidor puede crear reservas web (D-185, migración 0104): la RPC
  // recibe la IP como parámetro y aplica el límite por IP y hotel.
  const { ip } = await getClientIp();

  if (trustedIpRequired() && !ip) {
    redirect(
      `/h/${slug}/reservar?error=${encodeURIComponent("No se pudo verificar tu dirección. Intentalo de nuevo.")}`,
    );
  }

  const supabase = createAnonClient();
  const { data: bookingId, error } = await createAdminClient().rpc("create_web_booking_server", {
    p_hotel_id: hotelId,
    p_check_in: checkIn,
    p_check_out: checkOut,
    p_category_id: categoryId,
    p_rooms: rooms,
    p_guest_name: guestName,
    p_guest_email: guestEmail,
    p_guest_phone: guestPhone,
    p_adults: Number.isInteger(adults) && adults >= 1 ? adults : 1,
    p_ip: ip,
    p_children_ages: childAges.length > 0 ? childAges : null,
  });

  if (error) {
    redirect(`/h/${slug}/reservar?error=${encodeURIComponent(error.message)}`);
  }

  // Número de reserva para confirmárselo al huésped.
  let code: string | null = null;
  if (bookingId) {
    const { data: webCode } = await supabase.rpc("web_booking_code", {
      p_booking_id: bookingId,
    });
    code = typeof webCode === "string" ? webCode : null;
  }

  // Aviso por email al establecimiento (simulado si no hay Resend configurado).
  try {
    const { data: content } = await supabase
      .from("website_content")
      .select("published")
      .eq("hotel_id", hotelId)
      .maybeSingle();

    const contactEmail = contactEmailFromCanvas(content?.published);

    if (contactEmail) {
      await sendEmail({
        to: contactEmail,
        subject: "Nueva solicitud de reserva",
        text: `Llegó una solicitud de reserva de ${guestName} (${guestEmail}) para ${checkIn} → ${checkOut}.`,
      });
    }
  } catch {
    // Un fallo del email no debe romper la creación de la reserva.
  }

  const query = new URLSearchParams({ ok: "Solicitud recibida." });
  if (code) query.set("code", code);

  // Token del pase de check-in (no es el código secuencial de la reserva).
  if (bookingId) {
    const { data: created } = await createAdminClient()
      .from("bookings")
      .select("checkin_token")
      .eq("id", bookingId)
      .maybeSingle();
    if (typeof created?.checkin_token === "string") {
      query.set("t", created.checkin_token);
    }
  }

  redirect(`/h/${slug}/reservar?${query.toString()}`);
}

/** Guarda los datos de los huéspedes desde el pase público de check-in. */
export async function submitWebCheckin(formData: FormData) {
  const slug = String(formData.get("slug") ?? "");
  const token = String(formData.get("token") ?? "").trim();

  if (!isValidSlug(slug) || !UUID_RE.test(token)) {
    redirect(`/?error=${encodeURIComponent("Solicitud inválida.")}`);
  }

  const back = (params: string) => `/h/${slug}/checkin/${token}?${params}`;

  const admin = createAdminClient();
  const { data: booking } = await admin
    .from("bookings")
    .select("adults, children, status, hotel_id")
    .eq("checkin_token", token)
    .maybeSingle();

  if (!booking) {
    redirect(`/h/${slug}/reservar?error=${encodeURIComponent("No encontramos esa reserva.")}`);
  }

  if (!["pending", "confirmed", "checked_in"].includes(booking.status)) {
    redirect(
      back(`error=${encodeURIComponent("Esa reserva ya no admite cambios. Contactá al hotel.")}`),
    );
  }

  const count = expectedGuests(booking.adults, booking.children);
  const guests = parseGuestFields((name) => String(formData.get(name) ?? ""), count);

  if (guests.some((guest) => guest.fullName.length < 2)) {
    redirect(back(`error=${encodeURIComponent("Completá el nombre de todas las personas.")}`));
  }

  const supabase = createAnonClient();
  const { error } = await supabase.rpc("submit_web_checkin", {
    p_token: token,
    p_guests: guests.map((guest) => ({
      full_name: guest.fullName,
      document_type: guest.documentType,
      document_number: guest.documentNumber,
    })),
  });

  if (error) {
    redirect(back(`error=${encodeURIComponent(error.message)}`));
  }

  redirect(back("ok=1"));
}

/**
 * Inicia el pago online de una reserva pendiente (Mercado Pago del hotel).
 * Seguridad: el hotel se resuelve desde el slug en el servidor y la reserva se
 * busca por hotel + código; además se exige el `checkin_token` de la reserva
 * (comparación en tiempo constante). El código solo no alcanza: es secuencial.
 * No hallada, de otro hotel o token inválido devuelven el mismo mensaje.
 */
export async function initiateWebPayment(formData: FormData) {
  const slug = String(formData.get("slug") ?? "");
  const code = String(formData.get("code") ?? "").trim();
  const token = String(formData.get("token") ?? "").trim();

  if (!isValidSlug(slug) || !code) {
    redirect(`/?error=${encodeURIComponent("Solicitud inválida.")}`);
  }

  // Kill switch global: sin esto, los cobros no se activan ni con token.
  if (process.env.PAYMENTS_ENABLED !== "true") {
    redirect(
      `/h/${slug}/reservar?error=${encodeURIComponent("Los pagos online no están disponibles todavía.")}`,
    );
  }

  const admin = createAdminClient();
  const notFound = (): never =>
    redirect(`/h/${slug}/reservar?error=${encodeURIComponent(WEB_PAYMENT_NOT_FOUND)}`);

  // El hotel sale del slug (público, activo y publicado), nunca del cliente.
  const { data: hotel, error: hotelError } = await admin
    .from("hotels")
    .select("id")
    .eq("slug", slug)
    .eq("status", "active")
    .eq("published", true)
    .maybeSingle();
  if (hotelError || !hotel) return notFound();

  // Límite de intentos (0154): se consume antes de buscar la reserva,
  // con el código tipeado y la IP del borde. Si no permite (tope
  // alcanzado o contador caído: fail-closed en el helper), responde el
  // mismo mensaje genérico que un código/token inválido.
  const { ip } = await getClientIp();
  const attemptAllowed = await consumeWebPaymentAttempt(admin, {
    hotelId: hotel.id,
    code,
    ip,
  });
  if (!attemptAllowed) return notFound();

  const { data: booking, error: bookingError } = await admin
    .from("bookings")
    .select("id, hotel_id, total_cents, deposit_cents, status, checkin_token")
    .eq("hotel_id", hotel.id)
    .eq("code", code)
    .maybeSingle();

  if (bookingError || !booking) return notFound();
  if (
    !booking.checkin_token ||
    !UUID_RE.test(token) ||
    !secureTokenEqual(token, booking.checkin_token)
  ) {
    return notFound();
  }
  if (booking.status !== "pending") {
    redirect(`/h/${slug}/reservar?error=${encodeURIComponent("Esa reserva ya no está pendiente de pago.")}`);
  }
  if (!booking.total_cents || booking.total_cents <= 0) {
    redirect(
      `/h/${slug}/reservar?error=${encodeURIComponent("La reserva no tiene un importe para cobrar. Contactá al hotel.")}`,
    );
  }
  // Se cobra la seña esperada (foto al crear); el resto queda como saldo.
  const amountDueCents = booking.deposit_cents ?? booking.total_cents;
  if (!amountDueCents || amountDueCents <= 0) {
    redirect(
      `/h/${slug}/reservar?error=${encodeURIComponent("La reserva no tiene un importe para cobrar. Contactá al hotel.")}`,
    );
  }

  const { data: account } = await admin
    .from("hotel_payment_accounts")
    .select("sandbox, connection, reconnect_reason")
    .eq("hotel_id", booking.hotel_id)
    .eq("enabled", true)
    .maybeSingle();

  // Conexión de Mercado Pago que dejó de servir (E.148, Fase 4): no se ofrece pagar online; la
  // reserva queda pendiente y el hotel la confirma por WhatsApp o email.
  if (account?.reconnect_reason) {
    redirect(
      `/h/${slug}/reservar?error=${encodeURIComponent("El pago online no está disponible en este momento. Tu reserva quedó registrada: el hotel se va a comunicar con vos.")}`,
    );
  }

  // El token vive cifrado en Vault: se lee solo con service_role vía RPC.
  const { data: secretsData, error: secretsError } = await admin.rpc(
    "payment_account_secrets",
    { p_hotel_id: booking.hotel_id },
  );
  if (secretsError) {
    console.error("No se pudieron leer los secretos de cobro:", secretsError.message);
  }
  const accessToken = (
    Array.isArray(secretsData) ? secretsData[0] : secretsData
  )?.access_token as string | undefined;

  if (!account || !accessToken) {
    redirect(
      `/h/${slug}/reservar?error=${encodeURIComponent("Este hotel no tiene cobros online habilitados.")}`,
    );
  }

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = host ? `https://${host}` : "";
  const back = (params: string) => `${origin}/h/${slug}/reservar?${params}`;
  // Después de pagar, el huésped cae directo en el formulario de check-in.
  const checkinUrl = booking.checkin_token
    ? `${origin}/h/${slug}/checkin/${booking.checkin_token}`
    : null;
  const afterPayment = (pago: string) =>
    checkinUrl ? `${checkinUrl}?pago=${pago}` : back(`ok=${encodeURIComponent("Pago recibido")}`);

  let initPoint: string;

  try {
    const result = await createPaymentPreference(
      {
        amountCents: amountDueCents,
        description: `Reserva ${code}`,
        externalReference: code,
        successUrl: afterPayment("ok"),
        pendingUrl: afterPayment("pendiente"),
        failureUrl: back(`error=${encodeURIComponent("Pago rechazado")}`),
        notificationUrl: `${origin}/api/payments/webhook?code=${encodeURIComponent(code)}&hotel=${booking.hotel_id}`,
      },
      accessToken,
      Boolean(account.sandbox),
    );
    initPoint = result.initPoint;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("No se pudo crear la preferencia de pago:", message);
    // Permiso de una cuenta conectada revocado desde Mercado Pago: «Hay que reconectar».
    if (account.connection === "oauth" && /\((401|403)\)/.test(message)) {
      await admin.rpc("mark_mp_reconnect", {
        p_hotel_id: booking.hotel_id,
        p_reason: "Mercado Pago rechazó el permiso al crear un cobro",
      });
    }
    redirect(
      `/h/${slug}/reservar?error=${encodeURIComponent("No se pudo iniciar el pago. Intentalo de nuevo.")}`,
    );
  }

  // Fuera del try/catch: `redirect()` de Next se implementa lanzando una
  // excepción; si se llama dentro del try, el catch la confunde con un fallo.
  redirect(initPoint);
}

export type WebStayQuote =
  | {
      ok: true;
      totalCents: number;
      normalCents: number;
      promoName: string | null;
      extrasPerStayCents: number;
      extrasPerNightCents: number;
    }
  | { ok: false; message: string };

/**
 * Precio exacto de la reserva web con menores (Paquete 23): lo calcula la base
 * con la misma función que cobra, para la habitación que se asignaría.
 */
export async function quoteWebStay(input: {
  hotelId: string;
  categoryId: string;
  checkIn: string;
  checkOut: string;
  adults: number;
  childAges: number[];
}): Promise<WebStayQuote> {
  if (!UUID_RE.test(input.hotelId) || !UUID_RE.test(input.categoryId)) return { ok: false, message: "" };
  const ages = parseAges(input.childAges.map(String));
  if (ages === null || ages.length > 20) return { ok: false, message: "" };
  const { data, error } = await createAnonClient().rpc("public_category_quote", {
    p_hotel_id: input.hotelId,
    p_category_id: input.categoryId,
    p_check_in: input.checkIn,
    p_check_out: input.checkOut,
    p_adults: Math.min(20, Math.max(1, Math.trunc(input.adults) || 1)),
    p_children_ages: ages.length > 0 ? ages : null,
  });
  if (error) return { ok: false, message: error.message };
  const row = ((data ?? []) as Array<{
    total_cents: number | null;
    normal_cents: number | null;
    promo_name: string | null;
    extras_per_stay_cents: number | null;
    extras_per_night_cents: number | null;
  }>)[0];
  if (!row) return { ok: false, message: "" };
  if (row.total_cents === null) return { ok: false, message: "no-price" };
  return {
    ok: true,
    totalCents: row.total_cents,
    normalCents: row.normal_cents ?? row.total_cents,
    promoName: row.promo_name,
    extrasPerStayCents: row.extras_per_stay_cents ?? 0,
    extrasPerNightCents: row.extras_per_night_cents ?? 0,
  };
}
