import { captureException } from "@sentry/cloudflare";
import { NextResponse } from "next/server";

/**
 * Recepción de errores de cliente (error boundaries) para reportarlos a
 * Sentry desde el servidor. Solo se guarda mensaje y stack truncados;
 * nunca se devuelve detalle al llamador.
 */
export async function POST(request: Request) {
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
