"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import {
  MP_OAUTH_CALLBACK_PATH,
  MP_OAUTH_COOKIE,
  buildAuthorizeUrl,
  cookieValue,
  mpOAuthConfig,
  pkceChallenge,
  randomUrlToken,
  sha256Hex,
} from "@/lib/mp-oauth";
import { isAppError } from "@/lib/errors";
import {
  parseGuestRulesPdf,
  type GuestRulesPdf,
} from "@/lib/guest-rules-pdf";
import {
  guestPortalLayoutSchema,
  normalizeGuestPortalLayout,
} from "@/lib/guest-portal-layout";
import { MAX_PDF_BYTES } from "@/lib/pdf-upload";
import { siteRootDomain } from "@/lib/site-domain";
import { createAdminClient } from "@/lib/supabase/admin";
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

/** Pestaña de Configuración a la que vuelve cada acción (Paquete 20, Fase C). */
type SettingsTab = "general" | "reservas" | "cobros" | "contacto" | "web" | "checkin";

function settingsUrl(hotelId: string, tab: SettingsTab, key: "ok" | "error", message: string): string {
  return `/dashboard/${hotelId}/settings?tab=${tab}&${key}=${encodeURIComponent(message)}`;
}

function fail(hotelId: string, tab: SettingsTab, message: string): never {
  redirect(settingsUrl(hotelId, tab, "error", message));
}

function ok(hotelId: string, tab: SettingsTab, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/settings`);
  redirect(settingsUrl(hotelId, tab, "ok", message));
}

export async function saveHotelRules(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const minStay = parseOptionalInt(String(formData.get("minStay") ?? ""));
  const maxStay = parseOptionalInt(String(formData.get("maxStay") ?? ""));
  const checkinDays = parseDays(formData.getAll("checkinDays").map(String));
  const checkoutDays = parseDays(formData.getAll("checkoutDays").map(String));

  if (minStay !== null && maxStay !== null && minStay > maxStay) {
    fail(hotelId, "reservas", "La estadía mínima no puede superar a la máxima.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_stay_rules", {
    p_hotel_id: hotelId,
    p_min_stay: minStay,
    p_max_stay: maxStay,
    p_checkin_days: checkinDays,
    p_checkout_days: checkoutDays,
  });

  if (error) fail(hotelId, "reservas", error.message);
  ok(hotelId, "reservas", "Reglas del hotel guardadas");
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
      fail(hotelId, "general", "El precio del Plan del servicio debe ser un número mayor o igual a 0.");
    }
    feeCents = Math.round(amount * 100);
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_billing", {
    p_hotel_id: hotelId,
    p_monthly_fee_cents: feeCents,
  });

  if (error) fail(hotelId, "general", error.message);
  ok(hotelId, "general", "Plan del servicio guardado");
}

export async function saveCategoryRules(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const categoryId = String(formData.get("categoryId") ?? "");
  const minStay = parseOptionalInt(String(formData.get("minStay") ?? ""));
  const maxStay = parseOptionalInt(String(formData.get("maxStay") ?? ""));
  const checkinDays = parseDays(formData.getAll("checkinDays").map(String));
  const checkoutDays = parseDays(formData.getAll("checkoutDays").map(String));

  if (!categoryId) fail(hotelId, "reservas", "Tipo de habitación inválido.");
  if (minStay !== null && maxStay !== null && minStay > maxStay) {
    fail(hotelId, "reservas", "La estadía mínima no puede superar a la máxima.");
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

  if (error) fail(hotelId, "reservas", error.message);
  ok(hotelId, "reservas", "Reglas del tipo de habitación guardadas");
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
    fail(hotelId, "web", "El subdominio solo puede tener letras, números y guiones (sin espacios).");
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
      fail(hotelId, "web", "Ese subdominio ya está en uso.");
    }
    fail(hotelId, "web", error.message);
  }

  ok(hotelId, "web", `Subdominio ${domain} creado`);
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

  if (error) fail(hotelId, "web", error.message);
  ok(hotelId, "web", "Dominio quitado");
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

  if (error) fail(hotelId, "contacto", error.message);
  ok(hotelId, "contacto", "Contacto guardado");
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

  if (error) fail(hotelId, "checkin", error.message);
  ok(hotelId, "checkin", "Configuración de check-in guardada");
}

/** Guarda si cargar consumos a la habitación requiere confirmación de un adulto. */
export async function saveHotelPosConfig(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const chargeRequiresAdult = formData.get("posChargeRequiresAdult") === "on";
  const chargeRequiresPin = formData.get("posChargeRequiresPin") === "on";

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_pos_config", {
    p_hotel_id: hotelId,
    p_charge_requires_adult: chargeRequiresAdult,
    p_charge_requires_pin: chargeRequiresPin,
  });

  if (error) fail(hotelId, "cobros", error.message);

  const addModeRaw = String(formData.get("posAddMode") ?? "tap").trim();
  const { error: addModeError } = await supabase.rpc("set_hotel_pos_add_mode", {
    p_hotel_id: hotelId,
    p_add_mode: addModeRaw === "bulk" ? "bulk" : "tap",
  });
  if (addModeError) fail(hotelId, "cobros", addModeError.message);
  ok(hotelId, "cobros", "Configuración de Comercio guardada");
}

/** Interruptor M15: ¿el huésped puede renovar su PIN desde Mi Estadía? (default true en la RPC). */
export async function saveHotelGuestPinRenewalConfig(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const enabled = formData.get("guestPinRenewalEnabled") === "on";

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_guest_pin_renewal_config", {
    p_hotel_id: hotelId,
    p_enabled: enabled,
  });

  if (error) fail(hotelId, "cobros", error.message);
  ok(hotelId, "cobros", "Renovación del código guardada");
}

/** Guarda wifi, indicaciones de llegada y enlace de reseña del portal del huésped. */
export async function saveHotelGuestPortalConfig(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_guest_portal_config", {
    p_hotel_id: hotelId,
    p_wifi_ssid: String(formData.get("wifiSsid") ?? "").trim() || null,
    p_wifi_password: String(formData.get("wifiPassword") ?? "").trim() || null,
    p_arrival_instructions:
      String(formData.get("arrivalInstructions") ?? "").trim() || null,
    p_review_url: String(formData.get("reviewUrl") ?? "").trim() || null,
  });

  if (error) fail(hotelId, "checkin", error.message);
  ok(hotelId, "checkin", "Portal del huésped guardado");
}

/** Guarda información para huéspedes, reglas cortas y horarios de «Mi estadía» (Paquete 24, Paso 1). */
export async function saveHotelGuestPortalContent(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_guest_portal_content", {
    p_hotel_id: hotelId,
    p_guest_info_es: String(formData.get("guestInfoEs") ?? "").trim() || null,
    p_guest_info_en: String(formData.get("guestInfoEn") ?? "").trim() || null,
    p_guest_rules_es: String(formData.get("guestRulesEs") ?? "").trim() || null,
    p_guest_rules_en: String(formData.get("guestRulesEn") ?? "").trim() || null,
    p_checkin_time: String(formData.get("guestCheckinTime") ?? "").trim() || null,
    p_checkout_time: String(formData.get("guestCheckoutTime") ?? "").trim() || null,
  });

  if (error) fail(hotelId, "checkin", error.message);
  ok(hotelId, "checkin", "Información para huéspedes guardada");
}

/** Tope de enlaces de acompañantes activos por reserva (Paquete 26, M6): 0 = apagado, máx. 10. */
export async function saveGuestCompanionsLimit(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const max = Number(String(formData.get("companionsMax") ?? ""));
  if (!Number.isInteger(max) || max < 0 || max > 10) {
    fail(hotelId, "checkin", "El tope de enlaces debe estar entre 0 y 10.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_guest_companions_limit", {
    p_hotel_id: hotelId,
    p_max: max,
  });

  if (error) fail(hotelId, "checkin", error.message);
  ok(hotelId, "checkin", "Tope de enlaces para acompañantes guardado");
}

/**
 * Guarda el diseño por bloques del portal «Mi estadía» (Paquete 26, M2).
 * El editor manda el layout completo en JSON; acá se valida con el mismo
 * esquema del portal, se normaliza (PIN fijo) y se exige el bloque PIN.
 */
/** Códigos de un solo uso para autorizar pedidos (Paquete 26, M7): encendido, vencimiento y tope. */
export async function saveOneTimeChargeCodeConfig(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const enabled = formData.get("oneTimeCodesEnabled") === "on";
  const ttl = Number(String(formData.get("oneTimeCodeTtlMinutes") ?? ""));
  if (!Number.isInteger(ttl) || ttl < 30 || ttl > 240) {
    fail(hotelId, "cobros", "El vencimiento del código debe estar entre 30 y 240 minutos.");
  }
  const maxRaw = String(formData.get("oneTimeCodeMaxPesos") ?? "").trim();
  const maxCents = maxRaw === "" ? null : Math.round(Number(maxRaw) * 100);
  if (maxCents !== null && (!Number.isInteger(maxCents) || maxCents <= 0)) {
    fail(hotelId, "cobros", "El tope del código debe ser mayor a cero o quedar vacío (sin tope).");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_one_time_charge_code_config", {
    p_hotel_id: hotelId,
    p_enabled: enabled,
    p_ttl_minutes: ttl,
    p_max_cents: maxCents,
  });

  if (error) fail(hotelId, "cobros", error.message);
  ok(hotelId, "cobros", "Códigos de un solo uso guardados");
}

export async function saveGuestPortalLayout(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  // El editor vive en su módulo propio (/portal): los avisos vuelven ahí.
  const portalFail = (message: string): never => {
    redirect(
      `/dashboard/${hotelId}/portal?error=${encodeURIComponent(message)}`,
    );
  };

  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("layout") ?? ""));
  } catch {
    portalFail("El diseño recibido no es válido. Recargá la página e intentá de nuevo.");
  }

  const parsed = guestPortalLayoutSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    portalFail(`Revisá el diseño: ${issue?.message ?? "hay datos inválidos"}.`);
  }

  const layout = normalizeGuestPortalLayout(parsed.data!);

  for (const page of layout.pages) {
    const ids = page.blocks.map((b) => b.id);
    if (new Set(ids).size !== ids.length) {
      portalFail("Hay bloques con el mismo identificador. Recargá la página e intentá de nuevo.");
    }
  }

  // El PIN existe una sola vez en todo el layout (M4): si faltara, vuelve a
  // la primera página; si hay más de uno, no se guarda.
  const pinCount = layout.pages.reduce(
    (n, page) => n + page.blocks.filter((b) => b.type === "pin").length,
    0,
  );
  if (pinCount > 1) {
    portalFail("El código de cargo (PIN) debe estar una sola vez en todo el diseño.");
  }
  const first = layout.pages[0];
  if (first && pinCount === 0) {
    first.blocks.splice(1, 0, {
      id: "pin",
      type: "pin",
      visible: true,
      for_companions: false,
      title_es: "Código de cargo",
      title_en: "Room charge code",
    });
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_guest_portal_layout", {
    p_hotel_id: hotelId,
    p_layout: layout,
  });

  if (error) portalFail(error.message);
  revalidatePath(`/dashboard/${hotelId}/portal`);
  redirect(`/dashboard/${hotelId}/portal?ok=${encodeURIComponent("Diseño del portal guardado")}`);
}

export type GuestRulesPdfResult = { ok: true } | { error: string };

function rulesPdfKey(lang: "es" | "en"): string {
  return lang === "es" ? "guest_rules_pdf_es" : "guest_rules_pdf_en";
}

async function currentRulesPdf(hotelId: string, lang: "es" | "en"): Promise<GuestRulesPdf | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("hotels")
    .select("settings")
    .eq("id", hotelId)
    .maybeSingle();
  const settings = (data?.settings ?? {}) as Record<string, unknown>;
  return parseGuestRulesPdf(settings[rulesPdfKey(lang)]);
}

/**
 * Registra el PDF de reglas recién subido (Paquete 24, Paso 1b). Lo llama el
 * componente cliente después de subir el archivo a storage; la auditoría de
 * quién sube/reemplaza la hace la función SQL, sin guardar el contenido.
 */
export async function setGuestRulesPdf(
  hotelId: string,
  lang: "es" | "en",
  pdf: GuestRulesPdf,
): Promise<GuestRulesPdfResult> {
  try {
    await requirePermission(hotelId, "settings", "manage");
    const parsed = parseGuestRulesPdf(pdf);
    if (
      !parsed ||
      parsed.size > MAX_PDF_BYTES ||
      !parsed.path.startsWith(`${hotelId}/reglas/`)
    ) {
      return { error: "Datos del PDF inválidos." };
    }

    const prev = await currentRulesPdf(hotelId, lang);
    const supabase = await createClient();
    const { error } = await supabase.rpc("set_hotel_guest_rules_pdf", {
      p_hotel_id: hotelId,
      p_lang: lang,
      p_pdf: parsed,
    });
    if (error) return { error: error.message };

    if (prev && prev.path !== parsed.path && prev.path.startsWith(`${hotelId}/reglas/`)) {
      try {
        await createAdminClient().storage.from("website").remove([prev.path]);
      } catch {
        // El archivo viejo queda huérfano en storage; la referencia ya cambió.
      }
    }
    revalidatePath(`/dashboard/${hotelId}/settings`);
    return { ok: true };
  } catch (error) {
    if (isAppError(error)) return { error: error.message };
    return { error: "No se pudo guardar el PDF." };
  }
}

/** Quita el PDF de reglas de un idioma (audita la baja en la función SQL). */
export async function removeGuestRulesPdf(
  hotelId: string,
  lang: "es" | "en",
): Promise<GuestRulesPdfResult> {
  try {
    await requirePermission(hotelId, "settings", "manage");
    const prev = await currentRulesPdf(hotelId, lang);
    const supabase = await createClient();
    const { error } = await supabase.rpc("set_hotel_guest_rules_pdf", {
      p_hotel_id: hotelId,
      p_lang: lang,
      p_pdf: null,
    });
    if (error) return { error: error.message };

    if (prev && prev.path.startsWith(`${hotelId}/reglas/`)) {
      try {
        await createAdminClient().storage.from("website").remove([prev.path]);
      } catch {
        // La referencia ya se quitó; el archivo puede quedar huérfano.
      }
    }
    revalidatePath(`/dashboard/${hotelId}/settings`);
    return { ok: true };
  } catch (error) {
    if (isAppError(error)) return { error: error.message };
    return { error: "No se pudo quitar el PDF." };
  }
}

/** Guarda la seña online: porcentaje (o total) y mínimo en pesos. */
export async function saveHotelDepositConfig(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const mode = String(formData.get("depositMode") ?? "total");
  const percentRaw = Number(formData.get("depositPercent") ?? "");
  const minPesos = Number(formData.get("depositMinPesos") ?? "");
  const percent =
    mode === "percent" && Number.isFinite(percentRaw)
      ? Math.trunc(percentRaw)
      : null;
  if (mode === "percent" && (percent === null || percent < 1 || percent > 99)) {
    fail(hotelId, "cobros", "El porcentaje de seña debe estar entre 1 y 99.");
  }
  const minCents =
    Number.isFinite(minPesos) && minPesos > 0 ? Math.round(minPesos * 100) : null;

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_deposit_config", {
    p_hotel_id: hotelId,
    p_percent: percent,
    p_min_cents: minCents,
  });

  if (error) fail(hotelId, "cobros", error.message);
  ok(hotelId, "cobros", "Seña al reservar guardada");
}

/** Opción del hotel «paga en el hotel»: habilita el pase de las confirmadas sin seña (D-186). */
export async function saveHotelPayAtHotel(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_pay_at_hotel", {
    p_hotel_id: hotelId,
    p_allowed: formData.get("payAtHotel") === "on",
  });
  if (error) fail(hotelId, "cobros", error.message);
  ok(hotelId, "cobros", "Opción «paga en el hotel» guardada");
}

/** Umbral desde el que anular un cargo exige encargado (D-189, 0111). Vacío = sin regla de monto. */
export async function saveChargeVoidThreshold(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");
  const raw = String(formData.get("thresholdPesos") ?? "").trim();
  const pesos = raw === "" ? null : Number(raw);
  if (pesos !== null && (!Number.isFinite(pesos) || pesos <= 0)) {
    fail(hotelId, "cobros", "El monto tiene que ser mayor a cero, o dejalo vacío para no usar umbral.");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_charge_void_threshold", {
    p_hotel_id: hotelId,
    p_cents: pesos === null ? null : Math.round(pesos * 100),
  });
  if (error) fail(hotelId, "cobros", error.message);
  ok(hotelId, "cobros", "Umbral de anulación de cargos guardado");
}

/** Reglas de Recepción (D-190): check-out deja «Por limpiar» y días para cargos posteriores. */
export async function saveReceptionRules(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");
  const days = Number(String(formData.get("postCheckoutDays") ?? "7"));
  if (!Number.isInteger(days) || days < 0 || days > 60) {
    fail(hotelId, "cobros", "Los días para cargos posteriores van de 0 a 60.");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_reception_rules", {
    p_hotel_id: hotelId,
    p_checkout_marks_dirty: formData.get("checkoutMarksDirty") === "on",
    p_post_checkout_days: days,
  });
  if (error) fail(hotelId, "cobros", error.message);
  ok(hotelId, "cobros", "Reglas de Recepción guardadas");
}

/** Guarda el ancho del ticket térmico (58 u 80 mm) en la configuración del hotel. */
export async function saveTicketWidth(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const widthMm = Number(formData.get("ticketWidth") ?? "80");
  if (widthMm !== 58 && widthMm !== 80) {
    fail(hotelId, "cobros", "El ancho del ticket debe ser 58 u 80 mm.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_ticket_width", {
    p_hotel_id: hotelId,
    p_width_mm: widthMm,
  });

  if (error) fail(hotelId, "cobros", error.message);
  ok(hotelId, "cobros", "Ancho de ticket guardado");
}

/** Guarda los datos legales del hotel para su política de privacidad publicada. */
export async function saveHotelLegalData(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_legal_data", {
    p_hotel_id: hotelId,
    p_name: String(formData.get("legalName") ?? "").trim(),
    p_cuit: String(formData.get("legalCuit") ?? "").trim(),
    p_address: String(formData.get("legalAddress") ?? "").trim(),
    p_email: String(formData.get("legalEmail") ?? "").trim(),
  });

  if (error) fail(hotelId, "web", error.message);
  ok(hotelId, "web", "Datos legales guardados");
}

/** Guarda los textos de términos y condiciones del hotel (misma idea que los datos legales). */
export async function saveHotelTermsTexts(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const field = (name: string) => String(formData.get(name) ?? "").trim();
  const fields = {
    p_cancellation_es: field("termsCancellationEs"),
    p_cancellation_en: field("termsCancellationEn"),
    p_minors_es: field("termsMinorsEs"),
    p_minors_en: field("termsMinorsEn"),
    p_pets_es: field("termsPetsEs"),
    p_pets_en: field("termsPetsEn"),
    p_rules_es: field("termsRulesEs"),
    p_rules_en: field("termsRulesEn"),
  };
  if (Object.values(fields).some((v) => v.length > 4000)) {
    fail(hotelId, "web", "Los textos de términos son demasiado largos.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_terms_texts", {
    p_hotel_id: hotelId,
    ...fields,
  });

  if (error) fail(hotelId, "web", error.message);
  ok(hotelId, "web", "Términos guardados");
}

/** Guarda la cuenta de Mercado Pago del hotel (secretos cifrados en Vault vía RPC). */
export async function savePaymentAccount(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const token = String(formData.get("mpAccessToken") ?? "").trim();
  const webhookSecret = String(formData.get("mpWebhookSecret") ?? "").trim();
  const sandbox = formData.get("mpSandbox") === "on";
  const enabled = formData.get("mpEnabled") === "on";

  const supabase = await createClient();

  // Producción activa exige clave de webhook (también lo valida el RPC).
  const { data: statusData } = await supabase.rpc("payment_account_status", {
    p_hotel_id: hotelId,
  });
  const status = (Array.isArray(statusData) ? statusData[0] : statusData) as
    | { has_webhook_secret?: boolean; connection?: string | null }
    | undefined;

  // Una cuenta conectada con «Conectar con Mercado Pago» no se edita a mano (E.148).
  if (status?.connection === "oauth") {
    fail(hotelId, "cobros", "La cuenta está conectada con Mercado Pago. Para cargar claves a mano, desconectala primero.");
  }
  const hasWebhook =
    webhookSecret !== "" || status?.has_webhook_secret === true;

  if (enabled && !sandbox && !hasWebhook) {
    fail(hotelId, "cobros",
      "Para activar cobros en producción cargá primero la clave secreta del webhook.",
    );
  }

  // Vacío = conservar el valor actual (el RPC no registra los valores).
  const { error } = await supabase.rpc("set_payment_account", {
    p_hotel_id: hotelId,
    p_access_token: token || null,
    p_webhook_secret: webhookSecret || null,
    p_sandbox: sandbox,
    p_enabled: enabled,
  });

  if (error) fail(hotelId, "cobros", error.message);
  ok(hotelId, "cobros", "Cuenta de cobro guardada");
}

/** Quita la cuenta de Mercado Pago del hotel (también borra los secretos de Vault). */
export async function removePaymentAccount(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_payment_account", {
    p_hotel_id: hotelId,
  });

  if (error) fail(hotelId, "cobros", error.message);
  ok(hotelId, "cobros", "Cuenta de cobro quitada");
}

/**
 * «Conectar con Mercado Pago» (E.148, Fase 3): registra el intento y manda al administrador a
 * autorizar la aplicación desde su propia cuenta. Solo modo prueba por ahora.
 */
export async function startMpConnect(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const scheme = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? "http" : "https";
  const config = mpOAuthConfig(`${scheme}://${host}`);
  if (!config) fail(hotelId, "cobros", "«Conectar con Mercado Pago» todavía no está configurado en la plataforma.");

  const state = randomUrlToken();
  const verifier = randomUrlToken();

  const supabase = await createClient();
  const { error } = await supabase.rpc("begin_mp_connect", {
    p_hotel_id: hotelId,
    p_state_hash: await sha256Hex(state),
    p_code_verifier: verifier,
    p_sandbox: true,
  });
  if (error) fail(hotelId, "cobros", error.message);

  // Ata el intento a este navegador: la ruta de regreso compara el state con la cookie.
  (await cookies()).set(MP_OAUTH_COOKIE, cookieValue(hotelId, state), {
    httpOnly: true,
    secure: scheme === "https",
    sameSite: "lax",
    path: MP_OAUTH_CALLBACK_PATH,
    maxAge: 600,
  });

  redirect(
    buildAuthorizeUrl({
      clientId: config.clientId,
      redirectUri: config.redirectUri,
      state,
      codeChallenge: await pkceChallenge(verifier),
    }),
  );
}
