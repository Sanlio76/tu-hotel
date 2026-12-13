import { NextResponse, type NextRequest } from "next/server";

import { requirePermission } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Mueve una línea de reserva (fecha/habitación) vía move_booking_room.
 * La validación final (reglas de estadía, superposición, pagos) es la base.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    lineId?: string;
    roomId?: string;
    checkIn?: string;
    checkOut?: string;
    acceptPriceChange?: boolean;
  } | null;

  const lineId = body?.lineId ?? "";
  const roomId = body?.roomId ?? "";
  const checkIn = body?.checkIn ?? "";
  const checkOut = body?.checkOut ?? "";
  if (!lineId || !roomId || !checkIn || !checkOut) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  // Hotel de la línea (service role solo para resolver; el permiso va abajo).
  const admin = createAdminClient();
  const { data: line } = await admin
    .from("booking_rooms")
    .select("id, booking_id, bookings(hotel_id)")
    .eq("id", lineId)
    .maybeSingle();
  const bookingRel = line?.bookings as { hotel_id: string } | { hotel_id: string }[] | null;
  const hotelId = Array.isArray(bookingRel) ? bookingRel[0]?.hotel_id : bookingRel?.hotel_id;
  if (!line || !hotelId) {
    return NextResponse.json({ error: "Reserva no encontrada." }, { status: 404 });
  }

  // Modificar reservas es `bookings.edit` (0116; antes pedía un `update` inexistente).
  await requirePermission(hotelId, "bookings", "edit", { screen: "calendar" });

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("move_booking_room", {
    p_line_id: lineId,
    p_new_room_id: roomId,
    p_new_check_in: checkIn,
    p_new_check_out: checkOut,
    p_accept_price_change: body?.acceptPriceChange ?? false,
  });
  if (error) {
    // Choque con otra persona (D-200): la base lo frena; se explica y el calendario se actualiza.
    const message =
      error.code === "23P01"
        ? `${error.message}. Puede que otra persona la haya ocupado recién: actualizamos el calendario.`
        : error.message;
    return NextResponse.json({ error: message }, { status: error.code === "23P01" ? 409 : 400 });
  }

  const row = Array.isArray(data) ? data[0] : data;
  return NextResponse.json({
    ok: true,
    oldTotalCents: (row as { old_total_cents?: number })?.old_total_cents ?? null,
    newTotalCents: (row as { new_total_cents?: number })?.new_total_cents ?? null,
  });
}
