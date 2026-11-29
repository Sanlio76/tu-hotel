import { connection, NextResponse } from "next/server";

import { appEnv, isSupabaseConfigured } from "@/lib/env";

export async function GET() {
  await connection();

  return NextResponse.json({
    ok: true,
    app: "la-giraldilla-plataforma",
    env: appEnv,
    supabaseConfigured: isSupabaseConfigured(),
    trustedIpHeaderConfigured: Boolean(process.env.TRUSTED_IP_HEADER?.trim()),
    timestamp: new Date().toISOString(),
  });
}
