"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { asMixedStayRule } from "@/lib/stay-price";
import { asUsdKind } from "@/lib/usd-alert";
import { createClient } from "@/lib/supabase/server";

/** Tarifas (D-199, E.129): todo pasa por funciones de la base, auditadas. */

function fail(hotelId: string, message: string): never {
  redirect(`/dashboard/${hotelId}/rates?error=${encodeURIComponent(message)}`);
}

function ok(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/rates`);
  revalidatePath(`/dashboard/${hotelId}/rooms`);
  redirect(`/dashboard/${hotelId}/rates?ok=${encodeURIComponent(message)}`);
}

/** Pesos con hasta dos decimales → centavos; vacío vale 0 solo si se permite. */
function parseCents(raw: FormDataEntryValue | null, emptyIsZero: boolean): number | null {
  const text = String(raw ?? "").trim().replace(",", ".");
  if (!text) return emptyIsZero ? 0 : null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0 || value > 100_000_000) return null;
  return Math.round(value * 100);
}

/** Precio de fin de semana opcional: vacío = igual que entre semana (null). */
function parseOptionalCents(raw: FormDataEntryValue | null): number | null | undefined {
  const text = String(raw ?? "").trim().replace(",", ".");
  if (!text) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0 || value > 100_000_000) return undefined;
  return Math.round(value * 100);
}

function ids(formData: FormData, key: string): string[] {
  return formData
    .getAll(key)
    .map((v) => String(v).trim())
    .filter(Boolean);
}

export async function createRate(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rates", "edit");

  const name = String(formData.get("name") ?? "").trim();
  const night = parseCents(formData.get("nightPesos"), false);
  const extra = parseCents(formData.get("extraPesos"), true);
  if (name.length < 2) fail(hotelId, "Poné un nombre a la tarifa.");
  if (night === null) fail(hotelId, "El precio por noche no es válido.");
  if (extra === null) fail(hotelId, "El precio por persona extra no es válido.");
  const weekendNight = parseOptionalCents(formData.get("weekendNightPesos"));
  const weekendExtra = parseOptionalCents(formData.get("weekendExtraPesos"));
  if (weekendNight === undefined || weekendExtra === undefined) {
    fail(hotelId, "El precio de fin de semana no es válido.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_rate", {
    p_hotel_id: hotelId,
    p_name: name,
    p_night_cents: night,
    p_extra_guest_cents: extra,
    p_weekend_night_cents: weekendNight,
    p_weekend_extra_guest_cents: weekendExtra,
  });
  if (error) fail(hotelId, error.message);
  ok(hotelId, `Tarifa «${name}» creada`);
}

export async function updateRate(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rates", "edit");

  const rateId = String(formData.get("rateId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const night = parseCents(formData.get("nightPesos"), false);
  const extra = parseCents(formData.get("extraPesos"), true);
  if (!rateId) fail(hotelId, "Tarifa inválida.");
  if (name.length < 2) fail(hotelId, "Poné un nombre a la tarifa.");
  if (night === null) fail(hotelId, "El precio por noche no es válido.");
  if (extra === null) fail(hotelId, "El precio por persona extra no es válido.");
  const weekendNight = parseOptionalCents(formData.get("weekendNightPesos"));
  const weekendExtra = parseOptionalCents(formData.get("weekendExtraPesos"));
  if (weekendNight === undefined || weekendExtra === undefined) {
    fail(hotelId, "El precio de fin de semana no es válido.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_rate", {
    p_rate_id: rateId,
    p_name: name,
    p_night_cents: night,
    p_extra_guest_cents: extra,
    p_weekend_night_cents: weekendNight,
    p_weekend_extra_guest_cents: weekendExtra,
  });
  if (error) fail(hotelId, error.message);
  ok(hotelId, `Tarifa «${name}» actualizada. Las reservas ya hechas conservan su precio.`);
}

export async function archiveRate(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rates", "edit");

  const rateId = String(formData.get("rateId") ?? "");
  if (!rateId) fail(hotelId, "Tarifa inválida.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("archive_rate", { p_rate_id: rateId });
  if (error) fail(hotelId, error.message);
  ok(hotelId, "Tarifa archivada");
}

export async function assignRate(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rates", "edit");

  const rateId = String(formData.get("rateId") ?? "").trim() || null;
  const categoryIds = ids(formData, "categoryIds");
  const roomIds = ids(formData, "roomIds");
  if (categoryIds.length === 0 && roomIds.length === 0) {
    fail(hotelId, "Elegí al menos un tipo de habitación o una habitación.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_rate", {
    p_hotel_id: hotelId,
    p_rate_id: rateId,
    p_category_ids: categoryIds,
    p_room_ids: roomIds,
  });
  if (error) fail(hotelId, error.message);
  ok(
    hotelId,
    rateId
      ? "Tarifa asignada"
      : "Las habitaciones elegidas vuelven a la tarifa de su tipo",
  );
}

export async function setWeekendSettings(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rates", "edit");

  const nights = formData
    .getAll("weekendNights")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7);
  const rule = asMixedStayRule(formData.get("mixedStayRule"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_weekend_settings", {
    p_hotel_id: hotelId,
    p_weekend_nights: nights,
    p_mixed_rule: rule,
  });
  if (error) fail(hotelId, error.message);
  ok(hotelId, "Fin de semana guardado. Las reservas ya hechas conservan su precio.");
}

/** Aviso por dólar (D-199, E.132): nada de esto cambia precios. */
export async function setRateReferenceUsd(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rates", "edit");
  const cents = parseOptionalCents(formData.get("referenceUsd"));
  if (cents === undefined || cents === 0) fail(hotelId, "El precio en dólares no es válido.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_rate_reference_usd", {
    p_rate_id: String(formData.get("rateId") ?? ""),
    p_usd_cents: cents,
  });
  if (error) fail(hotelId, error.message);
  ok(hotelId, "Precio de referencia en dólares guardado. Los precios no cambiaron.");
}

export async function setUsdAlertSettings(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rates", "edit");
  const margin = Number(formData.get("marginPercent"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_usd_alert_settings", {
    p_hotel_id: hotelId,
    p_kind: asUsdKind(formData.get("usdKind")),
    p_margin_percent: Number.isInteger(margin) ? margin : 0,
  });
  if (error) fail(hotelId, error.message);
  ok(hotelId, "Configuración del aviso por dólar guardada");
}

export async function setManualUsdQuote(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rates", "edit");
  const clear = formData.get("clear") === "1";
  const cents = clear ? null : parseOptionalCents(formData.get("manualPesos"));
  if (!clear && !cents) fail(hotelId, "Indicá la cotización en pesos por dólar.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_manual_usd_quote", { p_hotel_id: hotelId, p_cents: cents });
  if (error) fail(hotelId, error.message);
  ok(hotelId, clear ? "Cotización a mano quitada: se usa la de la fuente" : "Cotización a mano guardada");
}
