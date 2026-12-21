import { createHmac } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import { trustedIpRequired } from "@/lib/client-ip-address";

/**
 * Límite de intentos del pago web público (propuesta 0154: conectado
 * en `initiateWebPayment` en esta rama; la migración todavía NO está
 * aplicada en la base compartida — debe aplicarse antes de desplegar
 * este cableado, o el contador responderá error y se cortará).
 *
 * El contador vive en la base (`consume_public_attempt`, solo
 * service_role) y se consume ANTES de validar código/token: cada
 * intento cuenta, acierte o no. Ante cualquier fallo del contador
 * (error de RPC, secreto de hash ausente con IP presente) se corta
 * (fail-closed) y la acción responde con su mensaje genérico habitual,
 * sin distinguir «no existe» de «demasiados intentos». Motivo: el
 * código y el token son la única credencial de este flujo público, y
 * abrir ante un fallo dejaría la enumeración sin freno justo cuando
 * el sistema está degradado. El costo es disponibilidad del pago
 * online ante una avería del contador (la reserva queda pendiente y
 * el hotel la confirma por otros canales, como ya pasa si Mercado
 * Pago no está disponible).
 *
 * La IP nunca llega a la base en claro: se hashea acá con HMAC-SHA256
 * y el secreto `IP_HASH_SECRET` (secreto del Worker, fuera del repo;
 * nunca en `wrangler.jsonc`). Un SHA-256 pelado no sirve: el espacio
 * IPv4 se enumera en segundos. Rotar el secreto invalida las claves
 * en curso, aceptable porque la ventana es de minutos.
 */

/** Topes por defecto propuestos (configurables; la RPC valida rangos). */
export const WEB_PAYMENT_ATTEMPT_LIMITS = {
  /** Intentos por hotel + código de reserva, por ventana. */
  codeLimit: 5,
  /** Intentos por hotel + IP hasheada, por ventana. Un huésped legítimo
   *  paga una vez; 20 deja reintentos y NAT compartida, y aun así frena
   *  la enumeración de muchos códigos desde una misma IP. */
  ipLimit: 20,
  /** Ventana fija en segundos (15 minutos). */
  windowSeconds: 900,
} as const;

export type WebPaymentAttemptLimits = {
  codeLimit: number;
  ipLimit: number;
  windowSeconds: number;
};

/** Código tal como se consume: sin espacios, en mayúsculas. */
export function normalizeBookingCode(code: string): string {
  return code.trim().toUpperCase();
}

/** Clave del contador por reserva: hotel + código normalizado. */
export function bookingCounterKey(hotelId: string, code: string): string {
  return `${hotelId}:${normalizeBookingCode(code)}`;
}

/** Clave del contador por IP: hotel + HMAC-SHA256(ip) en hex. */
export function ipCounterKey(hotelId: string, ip: string, secret: string): string {
  const digest = createHmac("sha256", secret).update(ip).digest("hex");
  return `${hotelId}:${digest}`;
}

export type ConsumeWebPaymentAttemptInput = {
  hotelId: string;
  code: string;
  /** IP ya verificada del borde (`getClientIp`), o null si no hay. */
  ip: string | null;
  /** Secreto HMAC; por defecto `IP_HASH_SECRET` del entorno. */
  ipHashSecret?: string | null;
  /** Si la IP es exigida (`TRUSTED_IP_REQUIRED`) y falta, se corta. */
  requireIp?: boolean;
  limits?: Partial<WebPaymentAttemptLimits>;
};

/**
 * Consume un intento de pago web. Devuelve true si sigue permitido.
 * Cualquier falla (RPC, secreto ausente con IP, IP exigida ausente)
 * devuelve false: fail-closed, sin registrar código, token ni IP.
 */
export async function consumeWebPaymentAttempt(
  admin: SupabaseClient,
  input: ConsumeWebPaymentAttemptInput,
): Promise<boolean> {
  const code = normalizeBookingCode(input.code);
  if (!input.hotelId || !code) return false;

  let ipKey: string | null = null;
  if (input.ip) {
    const secret = (input.ipHashSecret ?? process.env.IP_HASH_SECRET)?.trim() || null;
    if (!secret) {
      console.error("[payment-attempt-limit] falta el secreto de hash de IP");
      return false;
    }
    ipKey = ipCounterKey(input.hotelId, input.ip, secret);
  } else if (input.requireIp ?? trustedIpRequired()) {
    return false;
  }

  const limits = { ...WEB_PAYMENT_ATTEMPT_LIMITS, ...input.limits };
  try {
    const { data, error } = await admin.rpc("consume_public_attempt", {
      p_check_kind: "web_payment",
      p_booking_key: bookingCounterKey(input.hotelId, code),
      p_ip_key: ipKey,
      p_code_limit: limits.codeLimit,
      p_ip_limit: limits.ipLimit,
      p_window_seconds: limits.windowSeconds,
      p_now: null,
    });
    if (error) {
      console.error("[payment-attempt-limit] el contador no respondió");
      return false;
    }
    return data === true;
  } catch {
    console.error("[payment-attempt-limit] el contador no respondió");
    return false;
  }
}
