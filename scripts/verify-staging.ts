/**
 * Verificación de aceptación contra staging (Etapas 1 y 2).
 * Entra como los usuarios ficticios y comprueba aislamiento, permisos y el
 * núcleo de reservas a través de la API real (PostgREST + RLS + funciones RPC).
 *
 * Uso: npm run verify:staging
 * No imprime claves ni contraseñas. Es idempotente: limpia los datos QA marcados
 * con prefijo "qa-" / "QA " al inicio y al final.
 */
import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.error("Faltan credenciales en .env.local.");
  process.exit(1);
}

// Credenciales del hotel admin del demo, fuera del repo (.env.local).
const OWNER_EMAIL = process.env.E2E_HOTEL_ADMIN_EMAIL;
const OWNER_PASSWORD = process.env.E2E_HOTEL_ADMIN_PASSWORD;

if (!OWNER_EMAIL || !OWNER_PASSWORD) {
  console.error(
    "Faltan E2E_HOTEL_ADMIN_EMAIL y E2E_HOTEL_ADMIN_PASSWORD en .env.local.",
  );
  process.exit(1);
}

type Result = { name: string; ok: boolean; detail: string };
const results: Result[] = [];

function record(name: string, ok: boolean, detail: string) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "✓" : "✗"} ${name} — ${detail}`);
}

async function signIn(email: string, password: string): Promise<SupabaseClient> {
  const client = createClient(url!, anonKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (error) throw new Error(`No se pudo entrar como ${email}: ${error.message}`);
  return client;
}

/** Crea un usuario temporal (con perfil y membresía) para probar permisos. */
async function createTempUser(
  admin: SupabaseClient,
  email: string,
  hotelId: string,
  roleCode: string,
  fullName: string,
): Promise<{ id: string; email: string; password: string }> {
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) {
    throw new Error(`No se pudo crear ${email}: ${error?.message ?? "sin datos"}`);
  }

  const { data: role, error: roleError } = await admin
    .from("roles")
    .select("id")
    .eq("hotel_id", hotelId)
    .eq("code", roleCode)
    .single();
  if (roleError || !role) {
    throw new Error(`Falta el rol ${roleCode}: ${roleError?.message ?? "-"}`);
  }

  const { error: profileError } = await admin
    .from("profiles")
    .insert({ id: data.user.id, full_name: fullName, is_platform_admin: false });
  if (profileError) throw profileError;

  const { error: membershipError } = await admin.from("memberships").insert({
    hotel_id: hotelId,
    user_id: data.user.id,
    role_id: role.id,
    status: "active",
  });
  if (membershipError) throw membershipError;

  return { id: data.user.id, email, password };
}

/** Borra los datos QA de una corrida anterior, sin tocar datos manuales del demo. */
async function cleanupQa(admin: SupabaseClient, hotelId: string) {
  const { data: qaGuests } = await admin
    .from("guests")
    .select("id")
    .eq("hotel_id", hotelId)
    .like("full_name", "QA %");
  const qaGuestIds = (qaGuests ?? []).map((g) => g.id as string);

  if (qaGuestIds.length > 0) {
    const { data: qaBookings } = await admin
      .from("bookings")
      .select("id")
      .eq("hotel_id", hotelId)
      .in("guest_id", qaGuestIds);
    const qaBookingIds = (qaBookings ?? []).map((b) => b.id as string);

    if (qaBookingIds.length > 0) {
      await admin
        .from("bookings")
        .delete()
        .eq("hotel_id", hotelId)
        .in("id", qaBookingIds);
    }
    await admin.from("guests").delete().eq("hotel_id", hotelId).in("id", qaGuestIds);
  }

  await admin.from("room_blocks").delete().eq("hotel_id", hotelId).like("reason", "QA %");
  await admin.from("rooms").delete().eq("hotel_id", hotelId).like("code", "qa-%");
  await admin
    .from("room_categories")
    .delete()
    .eq("hotel_id", hotelId)
    .like("code", "qa-%");
  await admin.from("notifications").delete().eq("hotel_id", hotelId);
}

async function main() {
  const admin = createClient(url!, serviceKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: hotels, error: hotelsError } = await admin
    .from("hotels")
    .select("id, slug")
    .in("slug", ["demo-giraldilla", "demo-otro-hotel"]);

  if (hotelsError) throw hotelsError;

  const giraldilla = hotels?.find((h) => h.slug === "demo-giraldilla");
  const otro = hotels?.find((h) => h.slug === "demo-otro-hotel");

  if (!giraldilla || !otro) {
    throw new Error("No están los hoteles de demostración. Corré npm run seed:demo.");
  }

  await cleanupQa(admin, giraldilla.id);

  const stamp = Date.now();
  const tempReception = await createTempUser(
    admin,
    `qa.recepcion.${stamp}@example.com`,
    giraldilla.id,
    "reception",
    "QA Recepción",
  );
  const tempOtroHotel = await createTempUser(
    admin,
    `qa.otrohotel.${stamp}@example.com`,
    otro.id,
    "hotel_admin",
    "QA Otro Hotel",
  );

  try {
    // ---- Etapa 1 ----
    const duenia = await signIn(OWNER_EMAIL!, OWNER_PASSWORD!);
    const otroDuenio = await signIn(tempOtroHotel.email, tempOtroHotel.password);
    const recepcion = await signIn(tempReception.email, tempReception.password);

    const { data: suyos } = await duenia.from("hotels").select("slug");
    const slugs = (suyos ?? []).map((row) => row.slug as string);
    record(
      "Etapa 1 · aislamiento de lectura",
      slugs.length === 1 && slugs[0] === "demo-giraldilla",
      `ve ${slugs.length} hotel(es)`,
    );

    const { data: ajenas } = await duenia
      .from("memberships")
      .select("id")
      .eq("hotel_id", otro.id);
    record(
      "Etapa 1 · membresías ajenas",
      (ajenas ?? []).length === 0,
      `filas visibles: ${(ajenas ?? []).length}`,
    );

    // ---- Etapa 2 · Habitaciones ----
    const cat = await duenia
      .from("room_categories")
      .insert({
        hotel_id: giraldilla.id,
        name: "QA Doble",
        code: "qa-doble",
        base_price_cents: 50000,
      })
      .select("id")
      .single();
    const catId = cat.data?.id as string;

    const roomA = await duenia
      .from("rooms")
      .insert({ hotel_id: giraldilla.id, code: "qa-101", category_id: catId })
      .select("id")
      .single();
    const roomB = await duenia
      .from("rooms")
      .insert({ hotel_id: giraldilla.id, code: "qa-102", category_id: catId })
      .select("id")
      .single();

    record(
      "Etapa 2 · crear categoría y habitaciones",
      Boolean(catId && roomA.data && roomB.data),
      "categoría y 2 habitaciones creadas por la dueña",
    );

    const dupRoom = await duenia
      .from("rooms")
      .insert({ hotel_id: giraldilla.id, code: "qa-101" });
    record(
      "Etapa 2 · número único por hotel",
      Boolean(dupRoom.error),
      dupRoom.error ? "duplicado rechazado" : "¡se permitió duplicar!",
    );

    const recRoom = await recepcion
      .from("rooms")
      .insert({ hotel_id: giraldilla.id, code: "qa-999" });
    record(
      "Etapa 2 · recepción no crea habitaciones",
      Boolean(recRoom.error),
      recRoom.error ? "rechazado" : "¡recepción pudo crear!",
    );

    const { data: roomsAjenas } = await otroDuenio
      .from("rooms")
      .select("id")
      .eq("hotel_id", giraldilla.id);
    record(
      "Etapa 2 · aislamiento de habitaciones",
      (roomsAjenas ?? []).length === 0,
      `el otro hotel ve ${(roomsAjenas ?? []).length}`,
    );

    // ---- Etapa 2 · Bloqueos ----
    const block = await duenia
      .from("room_blocks")
      .insert({
        hotel_id: giraldilla.id,
        room_id: roomB.data?.id,
        reason: "QA Mantenimiento",
        check_in: "2027-08-01",
        check_out: "2027-08-03",
      });
    record(
      "Etapa 2 · crear bloqueo",
      !block.error,
      block.error ? block.error.message : "bloqueo creado",
    );

    const recBlock = await recepcion.from("room_blocks").insert({
      hotel_id: giraldilla.id,
      reason: "QA Intento",
      check_in: "2027-08-05",
      check_out: "2027-08-06",
    });
    record(
      "Etapa 2 · recepción no bloquea",
      Boolean(recBlock.error),
      recBlock.error ? "rechazado" : "¡recepción pudo bloquear!",
    );

    // ---- Etapa 2 · Reservas ----
    const booking = await duenia.rpc("create_booking", {
      p_hotel_id: giraldilla.id,
      p_check_in: "2027-09-01",
      p_check_out: "2027-09-03",
      p_room_ids: [roomA.data?.id, roomB.data?.id],
      p_guest_name: "QA Huésped Reserva",
      p_origin: "phone",
      p_status: "confirmed",
    });
    const bookingId = booking.data as string;
    record(
      "Etapa 2 · crear reserva multi-habitación",
      Boolean(bookingId && !booking.error),
      booking.error ? booking.error.message : "creada",
    );

    const { data: bookingRow } = await duenia
      .from("bookings")
      .select("total_cents, booking_rooms(id)")
      .eq("id", bookingId)
      .single();
    const totalOk =
      Number(bookingRow?.total_cents) === 200000 &&
      (bookingRow?.booking_rooms ?? []).length === 2;
    record(
      "Etapa 2 · total calculado (2 habs × 2 noches × 50000)",
      totalOk,
      `total=${bookingRow?.total_cents}, líneas=${(bookingRow?.booking_rooms ?? []).length}`,
    );

    const overlap = await duenia.rpc("create_booking", {
      p_hotel_id: giraldilla.id,
      p_check_in: "2027-09-02",
      p_check_out: "2027-09-04",
      p_room_ids: [roomA.data?.id],
      p_guest_name: "QA Solapa",
      p_status: "confirmed",
    });
    record(
      "Etapa 2 · anti-sobreventa",
      Boolean(overlap.error),
      overlap.error ? "solapamiento rechazado" : "¡se permitió solapar!",
    );

    const recBooking = await recepcion.rpc("create_booking", {
      p_hotel_id: giraldilla.id,
      p_check_in: "2027-09-10",
      p_check_out: "2027-09-11",
      p_room_ids: [roomA.data?.id],
      p_guest_name: "QA Recepción",
      p_status: "confirmed",
    });
    record(
      "Etapa 2 · recepción crea reservas",
      Boolean(recBooking.data && !recBooking.error),
      recBooking.error ? recBooking.error.message : "creada",
    );

    const { data: bookingsAjenos } = await otroDuenio
      .from("bookings")
      .select("id")
      .eq("hotel_id", giraldilla.id);
    record(
      "Etapa 2 · aislamiento de reservas",
      (bookingsAjenos ?? []).length === 0,
      `el otro hotel ve ${(bookingsAjenos ?? []).length}`,
    );

    // ---- Etapa 2 · Reglas ----
    const minCat = await duenia
      .from("room_categories")
      .insert({
        hotel_id: giraldilla.id,
        name: "QA Min",
        code: "qa-min",
        min_stay: 3,
      })
      .select("id")
      .single();
    const minRoom = await duenia
      .from("rooms")
      .insert({ hotel_id: giraldilla.id, code: "qa-201", category_id: minCat.data?.id })
      .select("id")
      .single();
    const shortStay = await duenia.rpc("create_booking", {
      p_hotel_id: giraldilla.id,
      p_check_in: "2027-09-20",
      p_check_out: "2027-09-21",
      p_room_ids: [minRoom.data?.id],
      p_guest_name: "QA Corto",
      p_status: "confirmed",
    });
    record(
      "Etapa 2 · estadía mínima",
      Boolean(shortStay.error),
      shortStay.error ? shortStay.error.message : "¡se permitió una estadía corta!",
    );

    // ---- Etapa 2 · Pendiente + vencimiento ----
    const pending = await duenia.rpc("create_booking", {
      p_hotel_id: giraldilla.id,
      p_check_in: "2027-09-25",
      p_check_out: "2027-09-26",
      p_room_ids: [roomA.data?.id],
      p_guest_name: "QA Pendiente",
      p_status: "pending",
      p_expires_at: new Date(Date.now() - 60_000).toISOString(),
    });
    const pendingId = pending.data as string;
    const pendingRetains = await duenia.rpc("create_booking", {
      p_hotel_id: giraldilla.id,
      p_check_in: "2027-09-25",
      p_check_out: "2027-09-26",
      p_room_ids: [roomA.data?.id],
      p_guest_name: "QA Solapa Pendiente",
      p_status: "confirmed",
    });
    record(
      "Etapa 2 · pendiente retiene inventario",
      Boolean(pendingId && pendingRetains.error),
      pendingRetains.error ? "rechazado" : "¡no retuvo!",
    );

    // Desde 0037 el vencimiento global no es ejecutable por usuarios: se usa el wrapper por hotel.
    await duenia.rpc("expire_pending_bookings_for_hotel", {
      p_hotel_id: giraldilla.id,
    });
    const { data: pendingRow } = await duenia
      .from("bookings")
      .select("status")
      .eq("id", pendingId)
      .single();
    record(
      "Etapa 2 · vencimiento libera",
      pendingRow?.status === "expired",
      `estado: ${pendingRow?.status}`,
    );

    // ---- Etapa 2 · Transiciones ----
    const cycle = await duenia.rpc("create_booking", {
      p_hotel_id: giraldilla.id,
      p_check_in: "2027-10-01",
      p_check_out: "2027-10-02",
      p_room_ids: [roomA.data?.id],
      p_guest_name: "QA Ciclo",
      p_status: "pending",
    });
    const cycleId = cycle.data as string;

    const conf = await recepcion.rpc("confirm_booking", { p_booking_id: cycleId });
    const cin = await recepcion.rpc("check_in_booking", { p_booking_id: cycleId });
    const cout = await recepcion.rpc("check_out_booking", { p_booking_id: cycleId });

    const { data: cycleRow } = await duenia
      .from("bookings")
      .select("status")
      .eq("id", cycleId)
      .single();
    record(
      "Etapa 2 · ciclo pendiente → confirmada → en hotel → finalizada",
      !conf.error && !cin.error && !cout.error && cycleRow?.status === "checked_out",
      `estado final: ${cycleRow?.status}`,
    );

    const { data: aud } = await duenia
      .from("audit_log")
      .select("action")
      .eq("entity", "booking")
      .eq("entity_id", cycleId);
    const actions = (aud ?? []).map((a) => a.action as string);
    record(
      "Etapa 2 · auditoría de reservas",
      ["create", "confirm", "check_in", "check_out"].every((a) => actions.includes(a)),
      `acciones: [${actions.join(", ")}]`,
    );

    // ---- Etapa 3 · Web pública ----
    const anon = createClient(url!, anonKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: publicHotels } = await anon.from("hotels").select("slug");
    const publicSlugs = (publicHotels ?? []).map((h) => h.slug as string);
    record(
      "Etapa 3 · anon ve el hotel publicado",
      publicSlugs.includes("demo-giraldilla"),
      `ve [${publicSlugs.join(", ")}]`,
    );
    record(
      "Etapa 3 · anon no ve el hotel no publicado",
      !publicSlugs.includes("demo-otro-hotel"),
      "demo-otro-hotel oculto",
    );

    const { data: dobleCat } = await admin
      .from("room_categories")
      .select("id")
      .eq("hotel_id", giraldilla.id)
      .eq("code", "doble")
      .single();

    const avail = await anon.rpc("category_availability", {
      p_hotel_id: giraldilla.id,
      p_check_in: "2027-12-01",
      p_check_out: "2027-12-03",
    });
    record(
      "Etapa 3 · disponibilidad anónima",
      !avail.error && (avail.data?.length ?? 0) > 0,
      avail.error ? avail.error.message : `${(avail.data ?? []).length} categorías`,
    );

    const anonWrite = await anon
      .from("rooms")
      .insert({ hotel_id: giraldilla.id, code: "qa-hack" });
    record(
      "Etapa 3 · anon no escribe",
      Boolean(anonWrite.error),
      anonWrite.error ? "rechazado" : "¡anon pudo escribir!",
    );

    // Solo el servidor crea reservas web (0104, D-185): anon queda rechazado.
    const anonDirect = await anon.rpc("create_web_booking", {
      p_hotel_id: giraldilla.id,
      p_check_in: "2027-12-10",
      p_check_out: "2027-12-12",
      p_category_id: dobleCat?.id,
      p_rooms: 1,
      p_guest_name: "QA Web",
      p_guest_email: `qa-web-directo-${Date.now()}@demo.local`,
      p_guest_phone: "000",
    });
    record(
      "Antiabuso · anon no crea reservas web directo",
      Boolean(anonDirect.error),
      anonDirect.error ? "rechazado" : "¡anon pudo crear la reserva!",
    );

    // El servidor pasa la IP verificada del borde como parámetro.
    const webBooking = await admin.rpc("create_web_booking_server", {
      p_hotel_id: giraldilla.id,
      p_check_in: "2027-12-10",
      p_check_out: "2027-12-12",
      p_category_id: dobleCat?.id,
      p_rooms: 1,
      p_guest_name: "QA Web",
      p_guest_email: `qa-web-${Date.now()}@demo.local`,
      p_guest_phone: "000",
      p_notes: "QA Web",
      p_ip: "203.0.113.7",
    });
    record(
      "Etapa 3 · solicitud web crea pendiente",
      Boolean(webBooking.data && !webBooking.error),
      webBooking.error ? webBooking.error.message : "creada",
    );

    if (webBooking.data) {
      const { data: visibleWeb } = await duenia
        .from("bookings")
        .select("id")
        .eq("id", webBooking.data);
      record(
        "Etapa 3 · solicitud visible en el panel",
        (visibleWeb ?? []).length === 1,
        "visible para la dueña",
      );

      const { data: ipRow } = await duenia
        .from("bookings")
        .select("ip_address")
        .eq("id", webBooking.data)
        .single();
      record(
        "Antiabuso · IP registrada",
        ipRow?.ip_address === "203.0.113.7",
        ipRow?.ip_address ?? "sin IP",
      );

      const { data: notifs } = await duenia
        .from("notifications")
        .select("id")
        .eq("hotel_id", giraldilla.id);
      record(
        "Etapa 3 · notificación creada",
        (notifs ?? []).length >= 1,
        `${(notifs ?? []).length} notificación(es)`,
      );
    }

    // ---- Etapa 4-5 · Editor visual (Estudio) ----
    const { data: origContent } = await admin
      .from("website_content")
      .select("published")
      .eq("hotel_id", giraldilla.id)
      .single();
    const origPublished = origContent?.published ?? {};

    // El contenido del demo es un lienzo con objetos.
    const origCanvas = (origPublished as {
      canvas?: { objects?: unknown[] };
    }).canvas;
    record(
      "Etapa 5 · lienzo con objetos",
      Boolean(origCanvas?.objects?.length),
      `${origCanvas?.objects?.length ?? 0} objeto(s)`,
    );

    const origTheme = (origPublished as { theme?: { primary?: string } }).theme;
    record(
      "Etapa 5 · tema guardado",
      Boolean(origTheme?.primary),
      `primary: ${origTheme?.primary ?? "—"}`,
    );

    const newDraft = {
      theme: {
        primary: "#123456",
        accent: "#d97706",
        background: "#fafaf9",
        text: "#1c1917",
        font: "sans",
      },
      canvas: {
        width: 1000,
        height: 800,
        background: "#fafaf9",
        objects: [
          {
            id: "qa-text",
            type: "text",
            x: 10,
            y: 10,
            w: 300,
            h: 50,
            text: "QA Etapa 5",
            fontSize: 24,
            color: "#123456",
            align: "left",
          },
        ],
      },
    };

    const editDraft = await duenia
      .from("website_content")
      .update({ draft: newDraft })
      .eq("hotel_id", giraldilla.id);
    record(
      "Etapa 5 · editar bloques",
      !editDraft.error,
      editDraft.error ? editDraft.error.message : "borrador editado",
    );

    const publish = await duenia.rpc("publish_website_content", {
      p_hotel_id: giraldilla.id,
    });
    record(
      "Etapa 5 · publicar",
      !publish.error,
      publish.error ? publish.error.message : "publicado",
    );

    const { data: anonContent } = await anon
      .from("website_content")
      .select("published")
      .eq("hotel_id", giraldilla.id)
      .single();
    const pubCanvas = (anonContent?.published as {
      canvas?: { objects?: Array<{ text?: string }> };
    } | null)?.canvas;
    const hasQa = pubCanvas?.objects?.some((o) => o.text === "QA Etapa 5");
    record(
      "Etapa 5 · anon lee el lienzo publicado",
      hasQa === true,
      hasQa ? "texto QA Etapa 5" : "sin texto QA",
    );

    const recPublish = await recepcion.rpc("publish_website_content", {
      p_hotel_id: giraldilla.id,
    });
    record(
      "Etapa 5 · recepción no publica",
      Boolean(recPublish.error),
      recPublish.error ? "rechazado" : "¡recepción pudo publicar!",
    );

    // Restaurar el contenido publicado original.
    await admin
      .from("website_content")
      .update({ published: origPublished, draft: origPublished })
      .eq("hotel_id", giraldilla.id);

    // ---- Etapa 6 · Operación diaria ----
    // Limpieza.
    const cleanRoom = await duenia
      .from("rooms")
      .insert({ hotel_id: giraldilla.id, code: "qa-601" })
      .select("id")
      .single();
    const markDirty = await duenia.rpc("set_room_clean_status", {
      p_room_id: cleanRoom.data?.id,
      p_status: "dirty",
    });
    record(
      "Etapa 6 · marcar habitación sucia",
      !markDirty.error,
      markDirty.error ? markDirty.error.message : "marcada",
    );
    const { data: dirtyRoom } = await admin
      .from("rooms")
      .select("clean_status")
      .eq("id", cleanRoom.data?.id)
      .single();
    record(
      "Etapa 6 · estado de limpieza",
      dirtyRoom?.clean_status === "dirty",
      `estado: ${dirtyRoom?.clean_status}`,
    );

    // Mantenimiento.
    const ticket = await duenia
      .from("maintenance_tickets")
      .insert({ hotel_id: giraldilla.id, description: "QA Incidencia", priority: "high" })
      .select("id")
      .single();
    const setInProgress = await duenia
      .from("maintenance_tickets")
      .update({ status: "in_progress" })
      .eq("id", ticket.data?.id)
      .eq("hotel_id", giraldilla.id);
    record(
      "Etapa 6 · incidencia de mantenimiento",
      !ticket.error && !setInProgress.error,
      "creada y en curso",
    );

    // Huéspedes.
    const guest = await duenia
      .from("guests")
      .insert({ hotel_id: giraldilla.id, full_name: "QA Huésped Ficha", document: "DNI 999" })
      .select("id")
      .single();
    const editGuest = await duenia
      .from("guests")
      .update({ document: "DNI 888" })
      .eq("id", guest.data?.id)
      .eq("hotel_id", giraldilla.id);
    record(
      "Etapa 6 · ficha de huésped",
      !guest.error && !editGuest.error,
      "creada y editada",
    );

    // Pagos (idempotente: reutiliza la reserva QA si ya quedó de una corrida anterior).
    let payBookingId: string | undefined;
    const { data: existingPayGuest } = await admin
      .from("guests")
      .select("id")
      .eq("hotel_id", giraldilla.id)
      .eq("full_name", "PagoVerificacion")
      .maybeSingle();

    if (existingPayGuest) {
      const { data: existingPayBooking } = await admin
        .from("bookings")
        .select("id")
        .eq("hotel_id", giraldilla.id)
        .eq("guest_id", existingPayGuest.id)
        .maybeSingle();
      payBookingId = existingPayBooking?.id;
    } else {
      const { data: payRoom } = await admin
        .from("rooms")
        .select("id")
        .eq("hotel_id", giraldilla.id)
        .eq("code", "101")
        .single();
      const payBooking = await duenia.rpc("create_booking", {
        p_hotel_id: giraldilla.id,
        p_check_in: "2028-01-05",
        p_check_out: "2028-01-06",
        p_room_ids: [payRoom?.id],
        p_guest_name: "PagoVerificacion",
        p_status: "confirmed",
      });
      payBookingId = payBooking.data as string | undefined;
    }

    if (!payBookingId) {
      record("Etapa 6 · pagos", false, "no se pudo crear la reserva QA");
    } else {
      const { data: payBookingRow } = await admin
        .from("bookings")
        .select("total_cents")
        .eq("id", payBookingId)
        .single();
      const totalCents = Number(payBookingRow?.total_cents ?? 0);

      const { data: existingPayments } = await admin
        .from("payments")
        .select("id")
        .eq("booking_id", payBookingId);
      if ((existingPayments ?? []).length === 0) {
        const payAmount = Math.floor(totalCents / 2);
        const payInsert = await duenia.from("payments").insert({
          hotel_id: giraldilla.id,
          booking_id: payBookingId,
          amount_cents: payAmount,
          method: "cash",
          type: "deposit",
        });
        record(
          "Etapa 6 · registrar pago",
          !payInsert.error,
          payInsert.error ? payInsert.error.message : "registrado",
        );
      } else {
        record("Etapa 6 · registrar pago", true, "ya registrado");
      }

      const { data: balance } = await duenia.rpc("booking_balance", {
        p_booking_id: payBookingId,
      });
      const { data: paidSum } = await admin
        .from("payments")
        .select("amount_cents")
        .eq("booking_id", payBookingId);
      const paid = (paidSum ?? []).reduce((s, p) => s + p.amount_cents, 0);
      record(
        "Etapa 6 · saldo correcto",
        Number(balance) === totalCents - paid,
        `saldo: ${balance} (total ${totalCents}, pagado ${paid})`,
      );

      const payUpdate = await duenia
        .from("payments")
        .update({ amount_cents: 1 })
        .eq("booking_id", payBookingId);
      record(
        "Etapa 6 · pagos inmutables",
        Boolean(payUpdate.error),
        payUpdate.error ? "no se edita" : "¡se pudo editar!",
      );
    }

    // ---- Etapa 7 · Reportes e iCal ----
    const occ = await duenia.rpc("occupancy_report", {
      p_hotel_id: giraldilla.id,
      p_from: "2027-01-01",
      p_to: "2027-01-07",
    });
    record(
      "Etapa 7 · ocupación",
      !occ.error && Array.isArray(occ.data),
      occ.error ? occ.error.message : `${(occ.data ?? []).length} días`,
    );

    const rev = await duenia.rpc("revenue_report", {
      p_hotel_id: giraldilla.id,
      p_from: "2027-01-01",
      p_to: "2027-01-07",
    });
    record(
      "Etapa 7 · ingresos",
      !rev.error,
      rev.error ? rev.error.message : "calculados",
    );

    const adr = await duenia.rpc("adr_report", {
      p_hotel_id: giraldilla.id,
      p_from: "2027-01-01",
      p_to: "2027-01-07",
    });
    record(
      "Etapa 7 · tarifa media",
      !adr.error,
      adr.error ? adr.error.message : "calculada",
    );

    const blocks = await anon.rpc("hotel_blocks", { p_hotel_id: giraldilla.id });
    record(
      "Etapa 7 · feed iCal (bloqueos)",
      !blocks.error,
      blocks.error ? blocks.error.message : "funciona",
    );

    // Reglas de estadía (P-06): guardar y restaurar para no alterar la demo.
    const setRules = await duenia.rpc("set_hotel_stay_rules", {
      p_hotel_id: giraldilla.id,
      p_min_stay: 2,
      p_max_stay: null,
      p_checkin_days: null,
      p_checkout_days: null,
    });
    if (!setRules.error) {
      await duenia.rpc("set_hotel_stay_rules", {
        p_hotel_id: giraldilla.id,
        p_min_stay: null,
        p_max_stay: null,
        p_checkin_days: null,
        p_checkout_days: null,
      });
    }
    record(
      "Reglas · configurar estadía (P-06)",
      !setRules.error,
      setRules.error ? setRules.error.message : "guardadas y restauradas",
    );

    // Baja inmediata de membresía (P-04): desactivar y reactivar recepción.
    const recUser = await recepcion.auth.getUser();
    const recId = recUser.data.user?.id;
    if (recId) {
      const disableRec = await duenia.rpc("set_membership_status", {
        p_hotel_id: giraldilla.id,
        p_user_id: recId,
        p_status: "disabled",
      });
      if (!disableRec.error) {
        const recBlind = await recepcion
          .from("hotels")
          .select("id")
          .eq("id", giraldilla.id)
          .maybeSingle();
        record(
          "Baja inmediata · acceso bloqueado (P-04)",
          recBlind.data === null,
          "recepción ya no ve el hotel",
        );
        await duenia.rpc("set_membership_status", {
          p_hotel_id: giraldilla.id,
          p_user_id: recId,
          p_status: "active",
        });
      } else {
        record("Baja inmediata · acceso bloqueado (P-04)", false, disableRec.error.message);
      }
    } else {
      record("Baja inmediata · acceso bloqueado (P-04)", false, "sin id de recepción");
    }

    // ---- Resumen ----
    const failed = results.filter((result) => !result.ok);
    console.log(
      `\n${results.length - failed.length}/${results.length} comprobaciones correctas.`,
    );
    // No se usa process.exit(): así corre el `finally` y se borran los usuarios temporales.
    if (failed.length > 0) process.exitCode = 1;
  } finally {
    await cleanupQa(admin, giraldilla.id);
    for (const temp of [tempReception, tempOtroHotel]) {
      await admin.auth.admin.deleteUser(temp.id);
    }
  }
}

main().catch((error) => {
  console.error("\nError en la verificación:", (error as Error).message);
  process.exit(1);
});
