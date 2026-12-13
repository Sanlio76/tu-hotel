"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

type Onboarding = { completed_at?: string | null } | null;

/** Vuelve al asistente; paso 0 = el primero que falte. */
function back(hotelId: string, paso: number, error?: string): never {
  const params = new URLSearchParams();
  if (paso > 0) params.set("paso", String(paso));
  if (error) params.set("error", error);
  const query = params.toString();
  redirect(`/dashboard/${hotelId}/inicio${query ? `?${query}` : ""}`);
}

/** Después de cada paso: al terminar los 4, al panel; si no, al paso siguiente. */
function next(hotelId: string, onboarding: Onboarding, paso: number): never {
  revalidatePath(`/dashboard/${hotelId}`, "layout");
  if (onboarding?.completed_at) {
    redirect(
      `/dashboard/${hotelId}/calendar?ok=${encodeURIComponent("Configuración inicial terminada: ya podés publicar el sitio y recibir reservas web.")}`,
    );
  }
  back(hotelId, paso);
}

/** Paso 1: datos, contacto y zona horaria. */
export async function saveBasicsStep(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_onboarding_basics", {
    p_hotel_id: hotelId,
    p_name: String(formData.get("name") ?? "").trim(),
    p_timezone: String(formData.get("timezone") ?? ""),
    p_email: String(formData.get("contactEmail") ?? "").trim(),
    p_phone: String(formData.get("contactPhone") ?? "").trim() || null,
    p_whatsapp: String(formData.get("contactWhatsapp") ?? "").trim() || null,
  });
  if (error) back(hotelId, 1, error.message);
  next(hotelId, data as Onboarding, 2);
}

/** Paso 2: confirma que hay habitaciones con precio (se cargan en Habitaciones). */
export async function confirmRoomsStep(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("complete_onboarding_step", {
    p_hotel_id: hotelId,
    p_step: "habitaciones",
  });
  if (error) back(hotelId, 2, error.message);
  next(hotelId, data as Onboarding, 3);
}

/** Paso 3: seña y vencimiento de las solicitudes web. */
export async function saveWebStep(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");

  const mode = String(formData.get("depositMode") ?? "total");
  const percentRaw = Math.trunc(Number(formData.get("depositPercent") ?? ""));
  const percent = mode === "percent" ? percentRaw : null;
  if (mode === "percent" && !(Number.isInteger(percent) && percent! >= 1 && percent! <= 99)) {
    back(hotelId, 3, "El porcentaje de seña debe estar entre 1 y 99.");
  }
  const minPesos = Number(formData.get("depositMinPesos") ?? "");
  const minCents = Number.isFinite(minPesos) && minPesos > 0 ? Math.round(minPesos * 100) : null;
  const ttl = Math.trunc(Number(formData.get("ttlHours") ?? ""));

  const supabase = await createClient();
  const { error: depositError } = await supabase.rpc("set_hotel_deposit_config", {
    p_hotel_id: hotelId,
    p_percent: percent,
    p_min_cents: minCents,
  });
  if (depositError) back(hotelId, 3, depositError.message);
  const { error: ttlError } = await supabase.rpc("set_web_booking_ttl", { p_hotel_id: hotelId, p_hours: ttl });
  if (ttlError) back(hotelId, 3, ttlError.message);
  const { error: payError } = await supabase.rpc("set_hotel_pay_at_hotel", {
    p_hotel_id: hotelId,
    p_allowed: formData.get("payAtHotel") === "on",
  });
  if (payError) back(hotelId, 3, payError.message);
  const { data, error } = await supabase.rpc("complete_onboarding_step", { p_hotel_id: hotelId, p_step: "reservas" });
  if (error) back(hotelId, 3, error.message);
  next(hotelId, data as Onboarding, 4);
}

/** Paso 4: cargos a la habitación (PIN y adulto). */
export async function saveChargesStep(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage");
  const supabase = await createClient();
  const { error: posError } = await supabase.rpc("set_hotel_pos_config", {
    p_hotel_id: hotelId,
    p_charge_requires_adult: formData.get("requiresAdult") === "on",
    p_charge_requires_pin: formData.get("requiresPin") === "on",
  });
  if (posError) back(hotelId, 4, posError.message);
  const { data, error } = await supabase.rpc("complete_onboarding_step", { p_hotel_id: hotelId, p_step: "cargos" });
  if (error) back(hotelId, 4, error.message);
  next(hotelId, data as Onboarding, 0);
}
