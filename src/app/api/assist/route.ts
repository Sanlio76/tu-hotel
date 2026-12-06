import { NextResponse } from "next/server";
import { z } from "zod";

import {
  AiProviderError,
  rewriteText,
  type AiProviderFailure,
} from "@/lib/ai/text-provider";
import { createRateLimiter } from "@/lib/ai/rate-limit";
import { requirePermission, requireSession } from "@/lib/auth/session";
import { aiEnabled, aiProvider, aiRealReady } from "@/lib/env";
import { isAppError } from "@/lib/errors";
import { TEXT_ASSIST_ACTION_VALUES } from "@/lib/site-assistant";

/**
 * Reescribe un texto del sitio con IA real.
 *
 * - Autoriza con `website.edit` antes de llamar al proveedor.
 * - No guarda ni publica nada: devuelve solo el texto propuesto.
 * - Si no hay clave o el proveedor falla, el editor cae al motor local.
 * - El texto del hotel no se registra en logs; solo se anota el uso.
 */

const bodySchema = z.object({
  hotelId: z.string().uuid("El hotel es inválido."),
  action: z.enum(TEXT_ASSIST_ACTION_VALUES),
  text: z
    .string()
    .min(1, "No hay texto para reescribir.")
    .max(1_500, "El texto es demasiado largo para el asistente."),
});

const limiter = createRateLimiter({ limit: 20, windowMs: 5 * 60_000 });

const statusByFailure: Record<AiProviderFailure, number> = {
  invalid_request: 400,
  unconfigured: 503,
  unauthorized: 502,
  rate_limit: 429,
  timeout: 504,
  upstream: 502,
  invalid_response: 502,
};

export async function POST(request: Request) {
  const started = Date.now();

  try {
    const json: unknown = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Pedido inválido para el asistente." },
        { status: 400 },
      );
    }

    const { hotelId, action, text } = parsed.data;

    const session = await requireSession();
    await requirePermission(hotelId, "website", "edit");

    if (!aiEnabled() || aiProvider() === "none") {
      return NextResponse.json(
        { ok: false, error: "El asistente está desactivado." },
        { status: 503 },
      );
    }

    if (!aiRealReady()) {
      return NextResponse.json(
        {
          ok: false,
          error: "La IA real no está configurada. Se puede seguir usando el motor local.",
        },
        { status: 503 },
      );
    }

    const decision = limiter.check(`${session.user.id}:${hotelId}`);
    if (!decision.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: "Hiciste muchos pedidos al asistente. Esperá unos minutos.",
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(Math.max(1, Math.ceil(decision.retryAfterMs / 1_000))),
          },
        },
      );
    }

    const result = await rewriteText(action, text);

    console.info("[ai] propuesta de texto", {
      provider: result.provider,
      model: result.model,
      action,
      inputChars: text.length,
      outputChars: result.text.length,
      ms: Date.now() - started,
    });

    return NextResponse.json({
      ok: true,
      text: result.text,
      model: result.model,
    });
  } catch (error) {
    if (error instanceof AiProviderError) {
      console.warn("[ai] fallo del proveedor", {
        code: error.code,
        ms: Date.now() - started,
      });
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: statusByFailure[error.code] },
      );
    }

    if (isAppError(error)) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: error.status },
      );
    }

    console.error("[ai] error inesperado", {
      ms: Date.now() - started,
      name: error instanceof Error ? error.name : "unknown",
    });
    return NextResponse.json(
      { ok: false, error: "No se pudo generar la propuesta." },
      { status: 500 },
    );
  }
}
