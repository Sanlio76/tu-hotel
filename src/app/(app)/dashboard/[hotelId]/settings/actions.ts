"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { siteRootDomain } from "@/lib/site-domain";
import { createClient } from "@/lib/supabase/server";

const DAYS = [1, 2, 3, 4, 5, 6, 7] as const;

function parseOptionalInt(value: string): number | null {
  const v = value.trim();
  if (!v) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 ? n : null;
}

function parseDays(values: string[]): number[] | null {
  const days = [...new Set(values.map(Number))]
    .filter((n): n is number => (DAYS as readonly number[]).includes(n))
    .sort((a, b) => a - b);
  return days.length > 0 ? days : null;
}

function fail(hotelId: string, message: string): never {
  redirect(`/dashboard/${hotelId}/settings?error=${encodeURIComponent(message)}`);
}

function ok(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/settings`);
  redirect(`/dashboard/${hotelId}/settings?ok=${encodeURIComponent(message)}`);
}

export async function saveHotelRules(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const minStay = parseOptionalInt(String(formData.get("minStay") ?? ""));
  const maxStay = parseOptionalInt(String(formData.get("maxStay") ?? ""));
  const checkinDays = parseDays(formData.getAll("checkinDays").map(String));
  const checkoutDays = parseDays(formData.getAll("checkoutDays").map(String));

  if (minStay !== null && maxStay !== null && minStay > maxStay) {
    fail(hotelId, "La estadía mínima no puede superar a la máxima.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_stay_rules", {
    p_hotel_id: hotelId,
    p_min_stay: minStay,
    p_max_stay: maxStay,
    p_checkin_days: checkinDays,
    p_checkout_days: checkoutDays,
  });

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Reglas del hotel guardadas");
}

export async function saveHotelBilling(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const raw = String(formData.get("monthlyFee") ?? "").trim();
  let feeCents: number | null;
  if (!raw) {
    feeCents = null;
  } else {
    const amount = Number(raw);
    if (!Number.isFinite(amount) || amount < 0) {
      fail(hotelId, "La tarifa mensual debe ser un número mayor o igual a 0.");
    }
    feeCents = Math.round(amount * 100);
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_billing", {
    p_hotel_id: hotelId,
    p_monthly_fee_cents: feeCents,
  });

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Tarifa mensual guardada");
}

export async function saveCategoryRules(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const categoryId = String(formData.get("categoryId") ?? "");
  const minStay = parseOptionalInt(String(formData.get("minStay") ?? ""));
  const maxStay = parseOptionalInt(String(formData.get("maxStay") ?? ""));
  const checkinDays = parseDays(formData.getAll("checkinDays").map(String));
  const checkoutDays = parseDays(formData.getAll("checkoutDays").map(String));

  if (!categoryId) fail(hotelId, "Categoría inválida.");
  if (minStay !== null && maxStay !== null && minStay > maxStay) {
    fail(hotelId, "La estadía mínima no puede superar a la máxima.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_category_stay_rules", {
    p_hotel_id: hotelId,
    p_category_id: categoryId,
    p_min_stay: minStay,
    p_max_stay: maxStay,
    p_checkin_days: checkinDays,
    p_checkout_days: checkoutDays,
  });

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Reglas de la categoría guardadas");
}

const SUBDOMAIN_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

/** Crea un subdominio (`hotelx.{raíz}`) para el hotel. */
export async function requestSubdomain(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "staff", "manage");

  const label = String(formData.get("subdomain") ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
    .replace(/^-+|-+$/g, "");

  if (!SUBDOMAIN_RE.test(label)) {
    fail(hotelId, "El subdominio solo puede tener letras, números y guiones (sin espacios).");
  }

  const domain = `${label}.${siteRootDomain()}`;
  const supabase = await createClient();
  const { error } = await supabase.from("hotel_domains").insert({
    hotel_id: hotelId,
    domain,
    kind: "subdomain",
    verified: true,
    is_primary: false,
  });

  if (error) {
    if (/duplicate|unique|already/i.test(error.message)) {
      fail(hotelId, "Ese subdominio ya está en uso.");
    }
    fail(hotelId, error.message);
  }

  ok(hotelId, `Subdominio ${domain} creado`);
}

/** Quita un dominio del hotel (baja física de la fila de dominio). */
export async function removeDomain(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "staff", "manage");

  const domainId = String(formData.get("domainId") ?? "");
  const supabase = await createClient();
  const { error } = await supabase
    .from("hotel_domains")
    .delete()
    .eq("id", domainId)
    .eq("hotel_id", hotelId);

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Dominio quitado");
}

/** Guarda el contacto del hotel (email, teléfono, WhatsApp). */
export async function saveHotelContact(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const email = String(formData.get("contactEmail") ?? "").trim();
  const phone = String(formData.get("contactPhone") ?? "").trim();
  const whatsapp = String(formData.get("contactWhatsapp") ?? "").trim();

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_contact", {
    p_hotel_id: hotelId,
    p_email: email,
    p_phone: phone,
    p_whatsapp: whatsapp,
  });

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Contacto guardado");
}

/** Guarda si el check-in pide documento y con qué etiqueta. */
export async function saveHotelCheckinConfig(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const required = formData.get("checkinDocumentRequired") === "on";
  const label = String(formData.get("checkinDocumentLabel") ?? "").trim();

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_checkin_config", {
    p_hotel_id: hotelId,
    p_document_required: required,
    p_document_label: label,
  });

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Configuración de check-in guardada");
}

/** Guarda o quita la cuenta de Mercado Pago del hotel. */
export async function savePaymentAccount(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const token = String(formData.get("mpAccessToken") ?? "").trim();
  const webhookSecret = String(formData.get("mpWebhookSecret") ?? "").trim();
  const sandbox = formData.get("mpSandbox") === "on";
  const enabled = formData.get("mpEnabled") === "on";

  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("hotel_payment_accounts")
    .select("hotel_id, webhook_secret")
    .eq("hotel_id", hotelId)
    .maybeSingle();

  if (token) {
    const payload: Record<string, unknown> = {
      hotel_id: hotelId,
      provider: "mercadopago",
      access_token: token,
      sandbox,
      enabled,
    };
    // Vacío = conservar la clave actual (nunca se muestra de nuevo).
    if (webhookSecret) payload.webhook_secret = webhookSecret;

    const { error } = await supabase
      .from("hotel_payment_accounts")
      .upsert(payload);
    if (error) fail(hotelId, error.message);
    ok(hotelId, "Cuenta de cobro guardada");
    return;
  }

  // Sin token: si ya hay cuenta, solo se actualizan las flags (se conserva el token).
  if (existing) {
    const patch: Record<string, unknown> = { sandbox, enabled };
    if (webhookSecret) patch.webhook_secret = webhookSecret;

    const { error } = await supabase
      .from("hotel_payment_accounts")
      .update(patch)
      .eq("hotel_id", hotelId);
    if (error) fail(hotelId, error.message);
    ok(hotelId, "Cobros actualizados");
    return;
  }

  fail(hotelId, "Ingresá el token de acceso de Mercado Pago.");
}

/** Quita la cuenta de Mercado Pago del hotel. */
export async function removePaymentAccount(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const supabase = await createClient();
  const { error } = await supabase
    .from("hotel_payment_accounts")
    .delete()
    .eq("hotel_id", hotelId);

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Cuenta de cobro quitada");
}
