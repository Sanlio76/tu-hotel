"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/** Promos, combos y estadía mínima (D-199, E.131): todo por funciones auditadas. */

function fail(hotelId: string, message: string): never {
  redirect(`/dashboard/${hotelId}/rates/promos?error=${encodeURIComponent(message)}`);
}

function ok(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/rates/promos`);
  revalidatePath(`/dashboard/${hotelId}/rates`);
  redirect(`/dashboard/${hotelId}/rates/promos?ok=${encodeURIComponent(message)}`);
}

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function optionalInt(formData: FormData, key: string): number | null | undefined {
  const raw = text(formData, key);
  if (!raw) return null;
  const value = Number(raw);
  return Number.isInteger(value) ? value : undefined;
}

function optionalCents(formData: FormData, key: string): number | null | undefined {
  const raw = text(formData, key).replace(",", ".");
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > 100_000_000) return undefined;
  return Math.round(value * 100);
}

function optionalDate(formData: FormData, key: string): string | null {
  const raw = text(formData, key);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

export async function savePromo(formData: FormData) {
  const hotelId = text(formData, "hotelId");
  await requirePermission(hotelId, "rates", "edit");

  const kind = text(formData, "kind") === "discount" ? "discount" : "package";
  const nights = optionalInt(formData, "packageNights");
  const price = optionalCents(formData, "packagePricePesos");
  const percent = optionalInt(formData, "discountPercent");
  const priority = optionalInt(formData, "priority");
  const minNights = optionalInt(formData, "minNights");
  if ([nights, price, percent, priority, minNights].some((v) => v === undefined)) {
    fail(hotelId, "Revisá los números de la promo.");
  }
  if (typeof priority === "number" && (priority < 0 || priority > 10)) {
    fail(hotelId, "La prioridad va de 0 a 10");
  }
  const name = text(formData, "name");

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_promo", {
    p_hotel_id: hotelId,
    p_promo_id: text(formData, "promoId") || null,
    p_name: name,
    p_kind: kind,
    p_package_nights: kind === "package" ? nights : null,
    p_package_price_cents: kind === "package" ? price : null,
    p_extra_nights: text(formData, "extraNights") || "extra_at_rate",
    p_discount_percent: kind === "discount" ? percent : null,
    p_date_basis: text(formData, "dateBasis") === "booking" ? "booking" : "stay",
    p_starts_on: optionalDate(formData, "startsOn"),
    p_ends_on: optionalDate(formData, "endsOn"),
    p_priority: priority ?? 0,
    p_min_nights: minNights,
    p_rate_ids: formData.getAll("rateIds").map(String).filter(Boolean),
  });
  if (error) fail(hotelId, error.message);
  ok(hotelId, `Promo «${name}» guardada. Las reservas ya hechas conservan su precio.`);
}

export async function archivePromo(formData: FormData) {
  const hotelId = text(formData, "hotelId");
  await requirePermission(hotelId, "rates", "edit");
  const supabase = await createClient();
  const { error } = await supabase.rpc("archive_promo", { p_promo_id: text(formData, "promoId") });
  if (error) fail(hotelId, error.message);
  ok(hotelId, "Promo archivada: vuelve la tarifa normal");
}

export async function setRateMinNights(formData: FormData) {
  const hotelId = text(formData, "hotelId");
  await requirePermission(hotelId, "rates", "edit");
  const minNights = optionalInt(formData, "minNights");
  if (minNights === undefined) fail(hotelId, "La estadía mínima no es válida.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_rate_min_nights", {
    p_rate_id: text(formData, "rateId"),
    p_min_nights: minNights,
  });
  if (error) fail(hotelId, error.message);
  ok(hotelId, "Estadía mínima de la tarifa guardada");
}

export async function createStayRestriction(formData: FormData) {
  const hotelId = text(formData, "hotelId");
  await requirePermission(hotelId, "rates", "edit");
  const minNights = optionalInt(formData, "minNights");
  if (!minNights) fail(hotelId, "Indicá la estadía mínima.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_stay_restriction", {
    p_hotel_id: hotelId,
    p_name: text(formData, "name"),
    p_starts_on: optionalDate(formData, "startsOn"),
    p_ends_on: optionalDate(formData, "endsOn"),
    p_min_nights: minNights,
  });
  if (error) fail(hotelId, error.message);
  ok(hotelId, "Fecha especial creada");
}

export async function archiveStayRestriction(formData: FormData) {
  const hotelId = text(formData, "hotelId");
  await requirePermission(hotelId, "rates", "edit");
  const supabase = await createClient();
  const { error } = await supabase.rpc("archive_stay_restriction", { p_id: text(formData, "id") });
  if (error) fail(hotelId, error.message);
  ok(hotelId, "Fecha especial quitada");
}
