import { NextResponse } from "next/server";

import { requirePermission } from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import { toICS } from "@/lib/ical";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const hotelId = searchParams.get("hotelId") ?? "";

  if (!hotelId) {
    return NextResponse.json({ error: "Falta hotelId." }, { status: 400 });
  }

  try {
    await requirePermission(hotelId, "bookings", "view");
  } catch (error) {
    return NextResponse.json(
      { error: isAppError(error) ? error.message : "Sin permiso." },
      { status: isAppError(error) ? error.status : 403 },
    );
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("bookings")
    .select("id, code, check_in, check_out, guests(full_name)")
    .eq("hotel_id", hotelId)
    .in("status", ["confirmed", "checked_in"])
    .order("check_in", { ascending: true });

  const rows = (data ?? []) as unknown as Array<{
    id: string;
    code: string;
    check_in: string;
    check_out: string;
    guests: { full_name: string }[] | null;
  }>;

  const events = rows.map((b) => ({
    uid: b.id,
    summary: `${b.code} - ${b.guests?.[0]?.full_name ?? ""}`,
    start: b.check_in,
    end: b.check_out,
  }));

  return new NextResponse(toICS(events), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="reservas.ics"',
    },
  });
}
