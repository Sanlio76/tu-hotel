"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { isValidPhotoUrl } from "@/lib/room-category";
import { roomCodeRange } from "@/lib/room-range";
import { createClient } from "@/lib/supabase/server";

// `tab`: pestaña de «Alojamiento y tarifas» a la que se vuelve (Paquete 20);
// sin ella, la primera (Habitaciones). Solo cambia el destino del aviso.
function fail(hotelId: string, message: string, tab?: "tipos"): never {
  const back = tab ? `tab=${tab}&` : "";
  redirect(`/dashboard/${hotelId}/rooms?${back}error=${encodeURIComponent(message)}`);
}

function ok(hotelId: string, message: string, tab?: "tipos"): never {
  revalidatePath(`/dashboard/${hotelId}/rooms`);
  const back = tab ? `tab=${tab}&` : "";
  redirect(`/dashboard/${hotelId}/rooms?${back}ok=${encodeURIComponent(message)}`);
}

function parseCents(raw: FormDataEntryValue | null): number | null {
  const value = Number(String(raw ?? "0"));
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

/** Precio especial opcional: vacío = el de su tarifa (null). */
function parseOptionalCents(raw: FormDataEntryValue | null): number | null | undefined {
  const text = String(raw ?? "").trim().replace(",", ".");
  if (!text) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0) return undefined;
  return Math.round(value * 100);
}

function parseOccupancy(raw: FormDataEntryValue | null): number | null {
  const value = Number(String(raw ?? ""));
  if (!Number.isInteger(value) || value < 1) return null;
  return value;
}

/**
 * Tarifa elegida en Habitaciones (D-203): usa la misma función auditada de
 * Tarifas (`assign_rate`), que vuelve a verificar el permiso (rooms.edit +
 * rates.view) y deja registro de la tarifa anterior y la nueva. Solo llama si
 * el formulario trae el campo y la tarifa cambió. Las reservas hechas no cambian.
 */
async function applyRateIfChanged(
  supabase: Awaited<ReturnType<typeof createClient>>,
  hotelId: string,
  formData: FormData,
  target: { categoryId?: string; roomId?: string },
  currentRateId: string | null,
): Promise<boolean> {
  if (!formData.has("rateId")) return false;
  const rateId = String(formData.get("rateId") ?? "").trim() || null;
  if (rateId === currentRateId) return false;
  const { error } = await supabase.rpc("assign_rate", {
    p_hotel_id: hotelId,
    p_rate_id: rateId,
    p_category_ids: target.categoryId ? [target.categoryId] : [],
    p_room_ids: target.roomId ? [target.roomId] : [],
  });
  if (error) fail(hotelId, error.message, target.categoryId ? "tipos" : undefined);
  return true;
}

/** URL de foto: vacía = null; inválida = error. */
function parsePhotoUrl(raw: FormDataEntryValue | null): { ok: true; value: string | null } | { ok: false } {
  const value = String(raw ?? "").trim();
  if (!value) return { ok: true, value: null };
  if (!isValidPhotoUrl(value)) return { ok: false };
  return { ok: true, value };
}

export async function createCategory(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rooms", "create");

  const name = String(formData.get("name") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim().toLowerCase();
  const baseCents = parseCents(formData.get("basePricePesos"));
  const extraCents = parseCents(formData.get("extraGuestPesos"));
  const defaultOccupancy = parseOccupancy(formData.get("defaultOccupancy"));
  const maxOccupancy = parseOccupancy(formData.get("maxOccupancy"));
  const photo = parsePhotoUrl(formData.get("photoUrl"));

  if (!name || !code) fail(hotelId, "Completá el nombre y el código del tipo de habitación.", "tipos");
  if (baseCents === null) fail(hotelId, "El precio base no es válido.", "tipos");
  if (extraCents === null) fail(hotelId, "El precio por persona extra no es válido.", "tipos");
  if (defaultOccupancy === null || maxOccupancy === null || maxOccupancy < defaultOccupancy) {
    fail(hotelId, "Revisá la ocupación: el máximo debe ser mayor o igual al valor por defecto.", "tipos");
  }
  if (!photo.ok) fail(hotelId, "La URL de la foto no es válida (http/https, hasta 500 caracteres).", "tipos");

  const supabase = await createClient();
  const { error } = await supabase.from("room_categories").insert({
    hotel_id: hotelId,
    name,
    code,
    base_price_cents: baseCents,
    extra_guest_cents: extraCents,
    default_occupancy: defaultOccupancy,
    max_occupancy: maxOccupancy,
    photo_url: photo.value,
  });

  if (error) fail(hotelId, error.message, "tipos");
  ok(hotelId, "Tipo de habitación creado", "tipos");
}

export async function updateCategory(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const categoryId = String(formData.get("categoryId") ?? "").trim();
  const hotel = await requirePermission(hotelId, "rooms", "edit");
  // Precio escrito en el tipo (D-205): solo con rates.edit y si cambió respecto
  // de lo que mostraba el formulario. Si no, vale la tarifa elegida.
  const rawNight = String(formData.get("basePricePesos") ?? "").trim();
  const rawExtra = String(formData.get("extraGuestPesos") ?? "").trim();
  const withPrices =
    can(hotel.permissions, "rates", "edit") &&
    rawNight !== "" &&
    (rawNight !== String(formData.get("basePriceOriginal") ?? "") ||
      rawExtra !== String(formData.get("extraGuestOriginal") ?? ""));

  const name = String(formData.get("name") ?? "").trim();
  const baseCents = parseCents(rawNight);
  const extraCents = parseCents(rawExtra || "0");
  const defaultOccupancy = parseOccupancy(formData.get("defaultOccupancy"));
  const maxOccupancy = parseOccupancy(formData.get("maxOccupancy"));
  const photo = parsePhotoUrl(formData.get("photoUrl"));

  if (!categoryId) fail(hotelId, "Tipo de habitación inválido.", "tipos");
  if (!name) fail(hotelId, "Completá el nombre del tipo de habitación.", "tipos");
  if (withPrices && baseCents === null) fail(hotelId, "El precio base no es válido.", "tipos");
  if (withPrices && extraCents === null) {
    fail(hotelId, "El precio por persona extra no es válido.", "tipos");
  }
  if (defaultOccupancy === null || maxOccupancy === null || maxOccupancy < defaultOccupancy) {
    fail(hotelId, "Revisá la ocupación: el máximo debe ser mayor o igual al valor por defecto.", "tipos");
  }
  if (!photo.ok) fail(hotelId, "La URL de la foto no es válida (http/https, hasta 500 caracteres).", "tipos");

  const supabase = await createClient();
  const { data: current } = await supabase
    .from("room_categories")
    .select("rate_id")
    .eq("id", categoryId)
    .eq("hotel_id", hotelId)
    .maybeSingle();
  const { error, count } = await supabase
    .from("room_categories")
    .update(
      {
        name,
        default_occupancy: defaultOccupancy,
        max_occupancy: maxOccupancy,
        photo_url: photo.value,
      },
      { count: "exact" },
    )
    .eq("id", categoryId)
    .eq("hotel_id", hotelId);

  if (error) fail(hotelId, error.message, "tipos");
  if (count !== 1) fail(hotelId, "El tipo de habitación ya no existe en este hotel.", "tipos");

  if (withPrices) {
    // Gana sobre el selector: el tipo queda con su propia tarifa a ese precio.
    const { error: priceError } = await supabase.rpc("set_category_own_price", {
      p_category_id: categoryId,
      p_night_cents: baseCents,
      p_extra_cents: extraCents,
    });
    if (priceError) fail(hotelId, priceError.message, "tipos");
    ok(
      hotelId,
      "Tipo de habitación actualizado, con su propia tarifa a ese precio. Las reservas ya hechas conservan su precio.",
      "tipos",
    );
  }

  const rateChanged = can(hotel.permissions, "rates", "view")
    ? await applyRateIfChanged(supabase, hotelId, formData, { categoryId }, (current?.rate_id as string | null) ?? null)
    : false;
  ok(
    hotelId,
    rateChanged
      ? "Tipo de habitación actualizado, con su nueva tarifa. Las reservas ya hechas conservan su precio."
      : "Tipo de habitación actualizado",
    "tipos",
  );
}

export async function createRoom(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rooms", "create");

  const code = String(formData.get("code") ?? "").trim();
  const categoryId = String(formData.get("categoryId") ?? "").trim() || null;
  const floor = String(formData.get("floor") ?? "").trim() || null;

  if (!code) fail(hotelId, "Completá el número o nombre de la habitación.");

  const supabase = await createClient();
  const { error } = await supabase.from("rooms").insert({
    hotel_id: hotelId,
    code,
    category_id: categoryId,
    floor,
  });

  if (error) {
    // Doble envío o código repetido: la unicidad (hotel_id, code) responde 23505.
    // Nada de mostrar el error crudo de la base.
    if (error.code === "23505") fail(hotelId, `La habitación ${code} ya estaba creada.`);
    fail(hotelId, error.message);
  }
  ok(hotelId, "Habitación creada");
}

/**
 * «Cargar varias a la vez» (E.137): crea las habitaciones de un rango numérico
 * (ej. 101 a 110), con el mismo piso y tipo. Todas o ninguna: un solo insert.
 * Si algún código ya existe en el hotel (activa o dada de baja), avisa cuál.
 */
export async function createRoomRange(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rooms", "create");

  const range = roomCodeRange(String(formData.get("from") ?? ""), String(formData.get("to") ?? ""));
  if (!range.ok) fail(hotelId, range.error);
  const codes = range.codes;
  const categoryId = String(formData.get("categoryId") ?? "").trim() || null;
  const floor = String(formData.get("floor") ?? "").trim() || null;

  const supabase = await createClient();
  const { data: existing, error: lookupError } = await supabase
    .from("rooms")
    .select("code")
    .eq("hotel_id", hotelId)
    .in("code", codes);
  if (lookupError) fail(hotelId, lookupError.message);
  const taken = (existing ?? []).map((r) => (r as { code: string }).code);
  if (taken.length > 0) {
    const list = taken.sort((a, b) => a.localeCompare(b, "es", { numeric: true })).join(", ");
    fail(
      hotelId,
      taken.length === 1
        ? `Ya existe la habitación ${list}. No se creó ninguna.`
        : `Ya existen las habitaciones ${list}. No se creó ninguna.`,
    );
  }

  const { error } = await supabase
    .from("rooms")
    .insert(codes.map((code) => ({ hotel_id: hotelId, code, category_id: categoryId, floor })));
  if (error) {
    // Carrera con el chequeo previo (o doble envío): mismo aviso claro, sin error crudo.
    if (error.code === "23505") fail(hotelId, "Alguna habitación del rango ya estaba creada. No se creó ninguna.");
    fail(hotelId, error.message);
  }
  ok(hotelId, codes.length === 1 ? "Habitación creada" : `${codes.length} habitaciones creadas (${codes[0]} a ${codes[codes.length - 1]})`);
}

/**
 * Edita una habitación: tarifa (D-203), precio especial (opcional; vacío = el
 * de su tarifa; RPC auditada set_room_prices, pide rates.edit), código, tipo,
 * piso y foto (opcional, 0125).
 */
export async function updateRoom(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const hotel = await requirePermission(hotelId, "rooms", "edit");
  const canEditRates = can(hotel.permissions, "rates", "edit");

  const roomId = String(formData.get("roomId") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim();
  const categoryId = String(formData.get("categoryId") ?? "").trim() || null;
  const floor = String(formData.get("floor") ?? "").trim() || null;
  const baseCents = parseOptionalCents(formData.get("basePricePesos"));
  const extraCents = parseOptionalCents(formData.get("extraGuestPesos"));
  // Foto propia (0125, E.136): solo si el formulario trae el campo.
  const photo = formData.has("photoUrl") ? parsePhotoUrl(formData.get("photoUrl")) : null;

  if (!roomId || !code) fail(hotelId, "Completá el código de la habitación.");
  if (photo && !photo.ok) fail(hotelId, "La foto debe ser un enlace http:// o https:// (máximo 500 caracteres).");
  if (baseCents === undefined) fail(hotelId, "El precio especial por noche no es válido.");
  if (extraCents === undefined) {
    fail(hotelId, "El precio especial por persona extra no es válido.");
  }

  const supabase = await createClient();
  const { data: current } = await supabase
    .from("rooms")
    .select("rate_id")
    .eq("id", roomId)
    .eq("hotel_id", hotelId)
    .maybeSingle();
  const { error, count } = await supabase
    .from("rooms")
    .update(
      {
        code,
        category_id: categoryId,
        floor,
        ...(photo?.ok ? { photo_url: photo.value } : {}),
      },
      { count: "exact" },
    )
    .eq("id", roomId)
    .eq("hotel_id", hotelId);
  if (error) fail(hotelId, error.message);
  if (count !== 1) fail(hotelId, "La habitación ya no existe en este hotel.");

  // El precio propio es un precio: pide rates.edit (0117).
  if (canEditRates) {
    const { error: priceError } = await supabase.rpc("set_room_prices", {
      p_room_id: roomId,
      p_base_cents: baseCents,
      p_extra_cents: extraCents,
    });
    if (priceError) fail(hotelId, priceError.message);
  }

  const rateChanged = can(hotel.permissions, "rates", "view")
    ? await applyRateIfChanged(supabase, hotelId, formData, { roomId }, (current?.rate_id as string | null) ?? null)
    : false;
  ok(
    hotelId,
    rateChanged
      ? "Habitación actualizada, con su nueva tarifa. Las reservas ya hechas conservan su precio."
      : "Habitación actualizada",
  );
}

export async function setRoomStatus(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rooms", "edit");

  const roomId = String(formData.get("roomId") ?? "");
  const status = String(formData.get("status") ?? "");

  if (!roomId || !["active", "inactive"].includes(status)) {
    fail(hotelId, "Datos inválidos.");
  }

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("rooms")
    .update({ status }, { count: "exact" })
    .eq("id", roomId)
    .eq("hotel_id", hotelId);

  if (error) fail(hotelId, error.message);
  if (count !== 1) fail(hotelId, "La habitación ya no existe en este hotel.");
  ok(hotelId, "Estado actualizado");
}
