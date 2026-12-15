import { captureException } from "@sentry/cloudflare";
import { NextResponse } from "next/server";

import { createFixedWindowLimiter } from "@/lib/simple-rate-limit";

// Endpoint público por diseño (lo llaman las error boundaries sin sesión):
// se frena el spam sostenido por IP para que no se pueda inundar Sentry.
const limiter = createFixedWindowLimiter(30, 60_000);

/**
 * Recepción de errores de cliente (error boundaries) para reportarlos a
 * Sentry desde el servidor. Solo se guarda mensaje y stack truncados;
 * nunca se devuelve detalle al llamador.
 */
export async function POST(request: Request) {
  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "anon";
  if (!limiter.take(ip)) {
    return NextResponse.json({ ok: false }, { status: 429 });
  }

  const body = (await request.json().catch(() => null)) as {
    message?: unknown;
    stack?: unknown;
  } | null;

  const message =
    typeof body?.message === "string" ? body.message.slice(0, 500) : "";
  const stack = typeof body?.stack === "string" ? body.stack.slice(0, 4000) : "";

  if (!message) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const error = new Error(message);
  if (stack) error.stack = stack;
  captureException(error);

  return NextResponse.json({ ok: true });
}
