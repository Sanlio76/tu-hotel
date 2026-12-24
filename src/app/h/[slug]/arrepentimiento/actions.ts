"use server";

import { redirect } from "next/navigation";

import { getClientIp } from "@/lib/client-ip";
import { trustedIpRequired } from "@/lib/client-ip-address";
import { ipCounterKey } from "@/lib/payment-attempt-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  normalizeWithdrawalContact,
  type WithdrawalContactKind,
} from "@/lib/withdrawal";

/**
 * Registra un pedido del Botón de arrepentimiento. La RPC es solo
 * service_role (0159): este servidor valida el hotel (activo y publicado),
 * arma la clave del límite con la IP en HMAC (como en 0154) y responde
 * siempre igual: el código ARR llega por redirect tanto si la reserva existe
 * como si no. Nunca se confirma a un extraño si la reserva existe.
 */
export async function submitWithdrawal(formData: FormData) {
  const slug = String(formData.get("slug") ?? "").trim();
  const code = String(formData.get("bookingCode") ?? "").trim().toUpperCase();
  const kind: WithdrawalContactKind =
    String(formData.get("contactKind") ?? "email") === "phone" ? "phone" : "email";
  const value = normalizeWithdrawalContact(kind, String(formData.get("contactValue") ?? ""));

  const back = (query: string) =>
    redirect(`/h/${encodeURIComponent(slug)}/arrepentimiento?${query}`);

  if (!slug || code.length < 4 || code.length > 20 || value.length < 5 || value.length > 254) {
    back("error=invalid");
  }

  const admin = createAdminClient();
  const { data: hotel, error: hotelError } = await admin
    .from("hotels")
    .select("id")
    .eq("slug", slug)
    .eq("status", "active")
    .eq("published", true)
    .maybeSingle();
  if (hotelError || !hotel) back("error=invalid");

  const hotelId = hotel!.id;
  const { ip } = await getClientIp();
  const secret = process.env.IP_HASH_SECRET?.trim() || null;
  let ipKey: string;
  if (ip && secret) {
    ipKey = ipCounterKey(hotelId, ip, secret);
  } else if (trustedIpRequired()) {
    back("error=invalid");
    throw new Error("unreachable");
  } else {
    ipKey = `${hotelId}:sin-ip`;
  }

  const { data, error } = await admin.rpc("submit_withdrawal_request", {
    p_hotel_id: hotelId,
    p_booking_code: code,
    p_contact_kind: kind,
    p_contact_value: value,
    p_ip_key: ipKey,
  });

  if (error) {
    if (error.message?.includes("rate_limited")) back("error=rate");
    back("error=invalid");
  }

  const registrationCode = data?.[0]?.registration_code as string | undefined;
  if (!registrationCode) back("error=invalid");
  back(`arr=${encodeURIComponent(registrationCode!)}`);
}
