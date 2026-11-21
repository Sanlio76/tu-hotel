import { NextResponse } from "next/server";

import { toICS } from "@/lib/ical";
import { createAnonClient } from "@/lib/supabase/anon";

/** Feed público de disponibilidad (bloqueos) en formato iCal. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const slug = searchParams.get("slug") ?? "";

  if (!slug) {
    return NextResponse.json({ error: "Falta slug." }, { status: 400 });
  }

  const supabase = createAnonClient();
  const { data: hotel } = await supabase
    .from("hotels")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();

  if (!hotel) {
    return NextResponse.json({ error: "No encontrado." }, { status: 404 });
  }

  const { data: blocks } = await supabase.rpc("hotel_blocks", {
    p_hotel_id: hotel.id,
  });

  const events = (blocks ?? []).map((b: { room_code: string; check_in: string; check_out: string; reason: string }) => ({
    uid: `${slug}-${b.room_code}-${b.check_in}`,
    summary: `${b.room_code}: ${b.reason}`,
    start: b.check_in,
    end: b.check_out,
  }));

  return new NextResponse(toICS(events), {
    headers: { "Content-Type": "text/calendar; charset=utf-8" },
  });
}
