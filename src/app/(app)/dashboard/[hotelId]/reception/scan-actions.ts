"use server";

import { requirePermission } from "@/lib/auth/session";
import { parseScannedText } from "@/lib/scan";
import { createClient } from "@/lib/supabase/server";

export type CreateScanSessionResult =
  | { sessionId: string }
  | { error: string };

export type SubmitScanResult = { code: string } | { error: string };

type ScanSupabase = Awaited<ReturnType<typeof createClient>>;

async function resolveCodeFromRaw(
  supabase: ScanSupabase,
  hotelId: string,
  rawText: string,
): Promise<SubmitScanResult> {
  const parsed = parseScannedText(rawText);
  if (parsed.kind === "invalid") {
    return { error: "Ese QR no es un pase de check-in ni un código de reserva." };
  }

  if (parsed.kind === "token") {
    const { data, error } = await supabase.rpc("reception_booking_code_by_token", {
      p_token: parsed.token,
    });
    if (error) return { error: error.message };
    const code = (data as string | null) ?? null;
    return code
      ? { code }
      : { error: "No encontramos una reserva con ese pase en este hotel." };
  }

  const { data: booking } = await supabase
    .from("bookings")
    .select("code")
    .eq("hotel_id", hotelId)
    .eq("code", parsed.code)
    .maybeSingle();
  const code = (booking?.code as string | undefined) ?? null;
  return code
    ? { code }
    : { error: "No encontramos una reserva con ese código en este hotel." };
}

/** Resuelve lo escaneado en el celular a un código de reserva de este hotel (recepción móvil). */
export async function resolveScannedBookingCode(
  hotelId: string,
  rawText: string,
): Promise<SubmitScanResult> {
  await requirePermission(hotelId, "reception", "operate");
  const supabase = await createClient();
  return resolveCodeFromRaw(supabase, hotelId, rawText);
}

/** Crea la sesión de escaneo PC↔celular (recepción operativa). Vence a los 5 minutos. */
export async function createScanSession(
  hotelId: string,
): Promise<CreateScanSessionResult> {
  await requirePermission(hotelId, "reception", "operate");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Se requiere iniciar sesión." };

  // Limpieza oportunista de sesiones vencidas propias.
  await supabase
    .from("reception_scan_sessions")
    .delete()
    .eq("hotel_id", hotelId)
    .eq("created_by", user.id)
    .lt("expires_at", new Date().toISOString());

  const { data, error } = await supabase
    .from("reception_scan_sessions")
    .insert({ hotel_id: hotelId, created_by: user.id })
    .select("id")
    .single();
  if (error || !data) {
    return { error: error?.message ?? "No se pudo crear la sesión de escaneo." };
  }
  return { sessionId: data.id as string };
}

/** Recibe lo escaneado en el celular, lo resuelve a un código de reserva y lo guarda en la sesión. */
export async function submitScan(
  sessionId: string,
  rawText: string,
): Promise<SubmitScanResult> {
  const supabase = await createClient();

  const { data: session } = await supabase
    .from("reception_scan_sessions")
    .select("hotel_id, expires_at, scanned_code")
    .eq("id", sessionId)
    .maybeSingle();
  if (!session) return { error: "La sesión de escaneo no existe." };
  if (session.scanned_code) {
    return { code: session.scanned_code as string };
  }
  if (new Date(session.expires_at as string).getTime() < Date.now()) {
    return { error: "La sesión venció. Pedí un QR nuevo en la computadora." };
  }

  const hotelId = session.hotel_id as string;
  await requirePermission(hotelId, "reception", "operate");

  const resolved = await resolveCodeFromRaw(supabase, hotelId, rawText);
  if ("error" in resolved) return resolved;
  const code = resolved.code;

  const { error, count } = await supabase
    .from("reception_scan_sessions")
    .update({ scanned_code: code, scanned_at: new Date().toISOString() }, { count: "exact" })
    .eq("id", sessionId);
  if (error) return { error: error.message };
  if (count !== 1) return { error: "La sesión de escaneo ya no existe." };

  return { code };
}
