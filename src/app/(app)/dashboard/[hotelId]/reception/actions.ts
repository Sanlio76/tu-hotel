"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

function fail(hotelId: string, message: string): never {
  redirect(
    `/dashboard/${hotelId}/reception?error=${encodeURIComponent(message)}`,
  );
}

function ok(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/reception`);
  redirect(`/dashboard/${hotelId}/reception?ok=${encodeURIComponent(message)}`);
}

export async function checkIn(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "reception", "operate");

  const bookingId = String(formData.get("bookingId") ?? "");
  const amountPesos = Number(formData.get("amountPesos") ?? "0");
  const method = String(formData.get("method") ?? "cash");

  if (!bookingId) fail(hotelId, "Reserva inválida.");

  const supabase = await createClient();
  const { error: ciError } = await supabase.rpc("check_in_booking", {
    p_booking_id: bookingId,
  });
  if (ciError) fail(hotelId, ciError.message);

  const amountCents = Math.round(amountPesos * 100);
  if (amountCents > 0) {
    const { error: payError } = await supabase.from("payments").insert({
      hotel_id: hotelId,
      booking_id: bookingId,
      amount_cents: amountCents,
      method,
      type: "deposit",
    });
    if (payError) fail(hotelId, payError.message);
  }

  ok(hotelId, "Check-in registrado");
}

export async function checkOut(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "reception", "operate");

  const bookingId = String(formData.get("bookingId") ?? "");
  if (!bookingId) fail(hotelId, "Reserva inválida.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("check_out_booking", {
    p_booking_id: bookingId,
  });
  if (error) fail(hotelId, error.message);

  ok(hotelId, "Check-out registrado");
}

export async function registerPayment(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "payments", "create");

  const bookingId = String(formData.get("bookingId") ?? "");
  const amountPesos = Number(formData.get("amountPesos") ?? "0");
  const method = String(formData.get("method") ?? "cash");

  const amountCents = Math.round(amountPesos * 100);
  if (!bookingId || amountCents <= 0) fail(hotelId, "Importe inválido.");

  const supabase = await createClient();
  const { error } = await supabase.from("payments").insert({
    hotel_id: hotelId,
    booking_id: bookingId,
    amount_cents: amountCents,
    method,
    type: "partial",
  });
  if (error) fail(hotelId, error.message);

  ok(hotelId, "Pago registrado");
}
