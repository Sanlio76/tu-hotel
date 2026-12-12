import { NextResponse, type NextRequest } from "next/server";

import { createClient } from "@/lib/supabase/server";

/** Estado de una venta para el polling del QR en el ticket (RLS: pos.view). */
export async function GET(request: NextRequest) {
  const saleId = request.nextUrl.searchParams.get("saleId") ?? "";
  if (!saleId) {
    return NextResponse.json({ error: "Falta la venta." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("pos_sales")
    .select("status")
    .eq("id", saleId)
    .maybeSingle();
  if (!data) {
    return NextResponse.json({ error: "No encontrada." }, { status: 404 });
  }

  return NextResponse.json({ status: data.status });
}
