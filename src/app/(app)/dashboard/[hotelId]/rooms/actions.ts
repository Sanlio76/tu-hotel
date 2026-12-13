"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { isValidPhotoUrl } from "@/lib/room-category";
import { createClient } from "@/lib/supabase/server";

function fail(hotelId: string, message: string): never {
  redirect(`/dashboard/${hotelId}/rooms?error=${encodeURIComponent(message)}`);
}

function ok(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/rooms`);
  redirect(`/dashboard/${hotelId}/rooms?ok=${encodeURIComponent(message)}`);
}

function parseCents(raw: FormDataEntryValue | null): number | null {
  const value = Number(String(raw ?? "0"));
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

/** Precio propio opcional: vacío = hereda de la categoría (null). */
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

  if (!name || !code) fail(hotelId, "Completá el nombre y el código de la categoría.");
  if (baseCents === null) fail(hotelId, "El precio base no es válido.");
  if (extraCents === null) fail(hotelId, "El precio por persona extra no es válido.");
  if (defaultOccupancy === null || maxOccupancy === null || maxOccupancy < defaultOccupancy) {
    fail(hotelId, "Revisá la ocupación: el máximo debe ser mayor o igual al valor por defecto.");
  }
  if (!photo.ok) fail(hotelId, "La URL de la foto no es válida (http/https, hasta 500 caracteres).");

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

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Categoría creada");
}

export async function updateCategory(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const categoryId = String(formData.get("categoryId") ?? "").trim();
  const hotel = await requirePermission(hotelId, "rooms", "edit");
  // Los precios se editan acá solo si la categoría usa su tarifa automática y
  // quien edita puede cambiar tarifas (D-199); si no, el formulario no los manda.
  const withPrices = formData.has("basePricePesos") && can(hotel.permissions, "rates", "edit");

  const name = String(formData.get("name") ?? "").trim();
  const baseCents = parseCents(formData.get("basePricePesos"));
  const extraCents = parseCents(formData.get("extraGuestPesos"));
  const defaultOccupancy = parseOccupancy(formData.get("defaultOccupancy"));
  const maxOccupancy = parseOccupancy(formData.get("maxOccupancy"));
  const photo = parsePhotoUrl(formData.get("photoUrl"));

  if (!categoryId) fail(hotelId, "Categoría inválida.");
  if (!name) fail(hotelId, "Completá el nombre de la categoría.");
  if (withPrices && baseCents === null) fail(hotelId, "El precio base no es válido.");
  if (withPrices && extraCents === null) {
    fail(hotelId, "El precio por persona extra no es válido.");
  }
  if (defaultOccupancy === null || maxOccupancy === null || maxOccupancy < defaultOccupancy) {
    fail(hotelId, "Revisá la ocupación: el máximo debe ser mayor o igual al valor por defecto.");
  }
  if (!photo.ok) fail(hotelId, "La URL de la foto no es válida (http/https, hasta 500 caracteres).");

  const supabase = await createClient();
  const { error } = await supabase
    .from("room_categories")
    .update({
      name,
      ...(withPrices ? { base_price_cents: baseCents, extra_guest_cents: extraCents } : {}),
      default_occupancy: defaultOccupancy,
      max_occupancy: maxOccupancy,
      photo_url: photo.value,
    })
    .eq("id", categoryId)
    .eq("hotel_id", hotelId);

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Categoría actualizada");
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

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Habitación creada");
}

/**
 * Edita una habitación puntual: código, categoría, piso y precios propios
 * (opcionales; vacíos = hereda de la categoría). Los precios van por la RPC
 * auditada set_room_prices.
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

  if (!roomId || !code) fail(hotelId, "Completá el código de la habitación.");
  if (baseCents === undefined) fail(hotelId, "El precio propio por noche no es válido.");
  if (extraCents === undefined) {
    fail(hotelId, "El precio propio por persona extra no es válido.");
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("rooms")
    .update({ code, category_id: categoryId, floor })
    .eq("id", roomId)
    .eq("hotel_id", hotelId);
  if (error) fail(hotelId, error.message);

  // El precio propio es un precio: pide rates.edit (0117).
  if (canEditRates) {
    const { error: priceError } = await supabase.rpc("set_room_prices", {
      p_room_id: roomId,
      p_base_cents: baseCents,
      p_extra_cents: extraCents,
    });
    if (priceError) fail(hotelId, priceError.message);
  }

  ok(hotelId, "Habitación actualizada");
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
  const { error } = await supabase
    .from("rooms")
    .update({ status })
    .eq("id", roomId)
    .eq("hotel_id", hotelId);

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Estado actualizado");
}
