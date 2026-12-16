"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import {
  asPricingMode,
  validateChildBands,
  validateTiers,
  type ChildAgeBand,
  type ChildCharge,
  type OccupancyTier,
  type PricingMode,
} from "@/lib/occupancy";
import { asMixedStayRule } from "@/lib/stay-price";
import { asUsdKind, deriveReferenceUsdCents, pickQuote } from "@/lib/usd-alert";
import { refreshUsdQuotesIfStale } from "@/lib/usd-quotes";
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

/**
 * Modo de cobro y tramos del formulario (Paquete 23). En modo por personas la
 * noche de la tarifa es la del primer tramo, para «desde» y los listados.
 */
type Pricing =
  | { mode: "extra_person" }
  | { mode: "by_occupancy"; tiers: OccupancyTier[] };

function parsePricing(formData: FormData): Pricing | string {
  const mode: PricingMode = asPricingMode(formData.get("pricingMode"));
  if (mode === "extra_person") return { mode };
  const mins = formData.getAll("tierMin").map(String);
  const maxs = formData.getAll("tierMax").map(String);
  const nights = formData.getAll("tierNight");
  const weekends = formData.getAll("tierWeekend");
  const tiers: OccupancyTier[] = [];
  for (let i = 0; i < mins.length; i++) {
    const night = parseCents(nights[i] ?? null, false);
    const weekend = parseOptionalCents(weekends[i] ?? null);
    if (night === null) return `Poné el precio entre semana del tramo ${i + 1}.`;
    if (weekend === undefined) return `El precio de fin de semana del tramo ${i + 1} no es válido.`;
    tiers.push({
      min_guests: Number(mins[i]),
      max_guests: Number(maxs[i]),
      night_cents: night,
      weekend_night_cents: weekend,
    });
  }
  const problem = validateTiers(tiers);
  if (problem) return problem;
  return { mode, tiers: tiers.sort((a, b) => a.min_guests - b.min_guests) };
}

/** Precios de noche + persona extra del formulario, o los del primer tramo. */
function parseNightPrices(formData: FormData, pricing: Pricing) {
  if (pricing.mode === "by_occupancy") {
    const first = pricing.tiers[0];
    return { night: first.night_cents, extra: 0, weekendNight: first.weekend_night_cents, weekendExtra: null };
  }
  const night = parseCents(formData.get("nightPesos"), false);
  const extra = parseCents(formData.get("extraPesos"), true);
  if (night === null) return "El precio por noche no es válido.";
  if (extra === null) return "El precio por persona extra no es válido.";
  const weekendNight = parseOptionalCents(formData.get("weekendNightPesos"));
  const weekendExtra = parseOptionalCents(formData.get("weekendExtraPesos"));
  if (weekendNight === undefined || weekendExtra === undefined) return "El precio de fin de semana no es válido.";
  return { night, extra, weekendNight, weekendExtra };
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
  if (name.length < 2) fail(hotelId, "Poné un nombre a la tarifa.");
  const pricing = parsePricing(formData);
  if (typeof pricing === "string") fail(hotelId, pricing);
  const prices = parseNightPrices(formData, pricing);
  if (typeof prices === "string") fail(hotelId, prices);

  const supabase = await createClient();
  const { data: rateId, error } = await supabase.rpc("create_rate", {
    p_hotel_id: hotelId,
    p_name: name,
    p_night_cents: prices.night,
    p_extra_guest_cents: prices.extra,
    p_weekend_night_cents: prices.weekendNight,
    p_weekend_extra_guest_cents: prices.weekendExtra,
  });
  if (error) fail(hotelId, error.message);
  if (pricing.mode === "by_occupancy") {
    const { error: pricingError } = await supabase.rpc("set_rate_pricing", {
      p_rate_id: rateId as string,
      p_mode: pricing.mode,
      p_tiers: pricing.tiers,
    });
    if (pricingError) fail(hotelId, `La tarifa se creó, pero sin los tramos: ${pricingError.message}`);
  }
  ok(hotelId, `Tarifa «${name}» creada`);
}

export async function updateRate(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rates", "edit");

  const rateId = String(formData.get("rateId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!rateId) fail(hotelId, "Tarifa inválida.");
  if (name.length < 2) fail(hotelId, "Poné un nombre a la tarifa.");
  const pricing = parsePricing(formData);
  if (typeof pricing === "string") fail(hotelId, pricing);
  const prices = parseNightPrices(formData, pricing);
  if (typeof prices === "string") fail(hotelId, prices);

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_rate", {
    p_rate_id: rateId,
    p_name: name,
    p_night_cents: prices.night,
    p_extra_guest_cents: prices.extra,
    p_weekend_night_cents: prices.weekendNight,
    p_weekend_extra_guest_cents: prices.weekendExtra,
  });
  if (error) fail(hotelId, error.message);
  const { error: pricingError } = await supabase.rpc("set_rate_pricing", {
    p_rate_id: rateId,
    p_mode: pricing.mode,
    p_tiers: pricing.mode === "by_occupancy" ? pricing.tiers : [],
  });
  if (pricingError) fail(hotelId, pricingError.message);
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

/**
 * Deriva la referencia en dólares desde el precio actual de la tarifa
 * (opción A de la etapa de pruebas): usa la cotización vigente del aviso
 * (fuente o manual, la más nueva) y guarda el equivalente redondeado al
 * dólar entero. Cambia la REFERENCIA, nunca el precio.
 */
export async function deriveRateReferenceUsd(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rates", "edit");
  const rateId = String(formData.get("rateId") ?? "");

  await refreshUsdQuotesIfStale();

  const supabase = await createClient();
  const [{ data: hotelRow }, { data: rateRow }] = await Promise.all([
    supabase
      .from("hotels")
      .select("usd_rate_kind, usd_manual_cents, usd_manual_at")
      .eq("id", hotelId)
      .single(),
    supabase
      .from("rates")
      .select("night_cents")
      .eq("id", rateId)
      .eq("hotel_id", hotelId)
      .maybeSingle(),
  ]);
  if (!rateRow || !(rateRow.night_cents > 0)) {
    fail(hotelId, "La tarifa no tiene un precio por noche para derivar la referencia.");
  }

  const kind = asUsdKind(hotelRow?.usd_rate_kind);
  const { data: autoQuote } = await supabase
    .from("usd_quotes")
    .select("sell_cents, quoted_at")
    .eq("kind", kind)
    .maybeSingle();
  const quote = pickQuote(
    autoQuote
      ? {
          sell_cents: autoQuote.sell_cents as number,
          quoted_at: autoQuote.quoted_at as string,
        }
      : null,
    {
      cents: (hotelRow?.usd_manual_cents as number | null) ?? null,
      at: (hotelRow?.usd_manual_at as string | null) ?? null,
    },
  );
  if (!quote) {
    fail(hotelId, "No hay cotización del dólar para derivar la referencia. Cargá una a mano en el aviso por dólar.");
  }

  const usdCents = deriveReferenceUsdCents(rateRow!.night_cents, quote!.sellCents);
  if (usdCents <= 0) {
    fail(hotelId, "No se pudo derivar la referencia desde el precio actual.");
  }
  const { error } = await supabase.rpc("set_rate_reference_usd", {
    p_rate_id: rateId,
    p_usd_cents: usdCents,
  });
  if (error) fail(hotelId, error.message);
  ok(
    hotelId,
    `Referencia derivada del precio actual: US$ ${(usdCents / 100).toLocaleString("es-AR")}. El precio no cambió.`,
  );
}

/**
 * Extras de una tarifa (M6, migración 0137): todo por las RPC auditadas.
 * La vuelta conserva el panel de la tarifa abierto (`edit`), directo a la
 * pestaña (la ruta legada `/rates` solo conserva ok/error).
 */
function extrasRedirect(hotelId: string, rateId: string, key: "ok" | "error", message: string, extraId?: string): never {
  const params = new URLSearchParams({ tab: "tarifas", [key]: message });
  if (rateId) params.set("edit", rateId);
  if (extraId) params.set("extra", extraId);
  redirect(`/dashboard/${hotelId}/rooms?${params.toString()}`);
}

function extrasFail(hotelId: string, rateId: string, message: string, extraId?: string): never {
  extrasRedirect(hotelId, rateId, "error", message, extraId);
}

function extrasOk(hotelId: string, rateId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/rates`);
  revalidatePath(`/dashboard/${hotelId}/rooms`);
  extrasRedirect(hotelId, rateId, "ok", message);
}

type ExtraInput = { name: string; amountCents: number; mode: string };

function parseExtraInput(formData: FormData, hotelId: string, rateId: string, extraId?: string): ExtraInput {
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 80) {
    extrasFail(hotelId, rateId, "El nombre del extra debe tener entre 2 y 80 caracteres.", extraId);
  }
  const amountCents = parseCents(formData.get("amountPesos"), false);
  if (amountCents === null) {
    extrasFail(hotelId, rateId, "Poné el importe del extra en pesos.", extraId);
  }
  const mode = String(formData.get("mode") ?? "");
  if (mode !== "per_stay" && mode !== "per_night") {
    extrasFail(hotelId, rateId, "Elegí si el extra es por estadía o por noche.", extraId);
  }
  return { name, amountCents: amountCents!, mode };
}

export async function createRateExtra(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rates", "edit");
  const rateId = String(formData.get("rateId") ?? "");
  const input = parseExtraInput(formData, hotelId, rateId);
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_rate_extra", {
    p_rate_id: rateId,
    p_name: input.name,
    p_amount_cents: input.amountCents,
    p_mode: input.mode,
  });
  if (error) extrasFail(hotelId, rateId, error.message);
  extrasOk(hotelId, rateId, `Extra «${input.name}» agregado a la tarifa`);
}

export async function updateRateExtra(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rates", "edit");
  const rateId = String(formData.get("rateId") ?? "");
  const extraId = String(formData.get("extraId") ?? "");
  const input = parseExtraInput(formData, hotelId, rateId, extraId);
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_rate_extra", {
    p_extra_id: extraId,
    p_name: input.name,
    p_amount_cents: input.amountCents,
    p_mode: input.mode,
  });
  if (error) extrasFail(hotelId, rateId, error.message, extraId);
  extrasOk(hotelId, rateId, `Extra «${input.name}» actualizado`);
}

export async function archiveRateExtra(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rates", "edit");
  const rateId = String(formData.get("rateId") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("archive_rate_extra", {
    p_extra_id: String(formData.get("extraId") ?? ""),
  });
  if (error) extrasFail(hotelId, rateId, error.message);
  extrasOk(hotelId, rateId, "Extra archivado. Deja de sumarse a las reservas nuevas.");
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

/**
 * Menores por edad (Paquete 23): tramos del hotel con su cobro. Vacío = los
 * menores no cambian el precio. Valores a confirmar por el hotel (A-74).
 */
export async function setChildAgeBands(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rates", "edit");

  const mins = formData.getAll("bandMin").map(String);
  const maxs = formData.getAll("bandMax").map(String);
  const charges = formData.getAll("bandCharge").map(String);
  const amounts = formData.getAll("bandNight");
  const bands: ChildAgeBand[] = [];
  for (let i = 0; i < mins.length; i++) {
    if (!mins[i].trim() && !maxs[i].trim()) continue;
    const charge = (["free", "fixed", "as_adult"].includes(charges[i]) ? charges[i] : "free") as ChildCharge;
    const amount = charge === "fixed" ? parseCents(amounts[i] ?? null, false) : null;
    if (charge === "fixed" && amount === null) fail(hotelId, `Poné el monto por noche del tramo ${i + 1}.`);
    bands.push({ min_age: Number(mins[i]), max_age: Number(maxs[i]), charge, night_cents: amount });
  }
  const problem = validateChildBands(bands);
  if (problem) fail(hotelId, problem);

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_child_age_bands", { p_hotel_id: hotelId, p_bands: bands });
  if (error) fail(hotelId, error.message);
  ok(
    hotelId,
    bands.length === 0
      ? "Sin tramos de edad: los menores no cambian el precio."
      : "Tramos de edad guardados. Las reservas ya hechas conservan su precio.",
  );
}
