"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

function fail(hotelId: string, message: string): never {
  redirect(`/dashboard/${hotelId}/withdrawals?error=${encodeURIComponent(message)}`);
}

function ok(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/withdrawals`);
  redirect(`/dashboard/${hotelId}/withdrawals?ok=${encodeURIComponent(message)}`);
}

/**
 * Resuelve un pedido del Botón de arrepentimiento: solo estado y nota, con
 * permiso `bookings.manage` (también lo exige la RPC 0159) y auditoría.
 * Nunca borra el pedido ni toca la reserva: la cancelación/devolución, si
 * corresponde, se procesa con las funciones existentes de reservas/cobros.
 */
export async function resolveWithdrawal(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "bookings", "manage");

  const requestId = String(formData.get("requestId") ?? "");
  const status = String(formData.get("status") ?? "");
  const note = String(formData.get("note") ?? "").trim();

  if (!requestId || !["received", "in_review", "resolved", "rejected"].includes(status)) {
    fail(hotelId, "Datos inválidos.");
  }
  if (note.length > 1000) fail(hotelId, "La nota es demasiado larga.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_withdrawal_request", {
    p_request_id: requestId,
    p_status: status,
    p_note: note || null,
  });
  if (error) fail(hotelId, error.message);

  ok(hotelId, "Pedido actualizado");
}
