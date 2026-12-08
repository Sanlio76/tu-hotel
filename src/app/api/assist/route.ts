import { NextResponse } from "next/server";
import { z } from "zod";

import { createRateLimiter } from "@/lib/ai/rate-limit";
import {
  AiProviderError,
  rewriteText,
  type AiProviderFailure,
} from "@/lib/ai/text-provider";
import { requirePermission, requireSession } from "@/lib/auth/session";
import { aiEnabled, aiModel, aiProvider, aiRealReady } from "@/lib/env";
import { isAppError } from "@/lib/errors";
import { TEXT_ASSIST_ACTION_VALUES, type TextAssistAction } from "@/lib/site-assistant";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Reescribe un texto del sitio con IA real.
 *
 * - Autoriza con `website.edit` antes de llamar al proveedor.
 * - No guarda ni publica nada: devuelve solo el texto propuesto.
 * - Si no hay clave o el proveedor falla, el editor cae al motor local.
 * - El texto del hotel no se registra; sí se audita el uso (costo) en
 *   `audit_log` con `action = 'ai_assist'`, sin el contenido.
 */

const bodySchema = z.object({
  hotelId: z.string().uuid("El hotel es inválido."),
  action: z.enum(TEXT_ASSIST_ACTION_VALUES),
  text: z
    .string()
    .min(1, "No hay texto para reescribir.")
    .max(1_500, "El texto es demasiado largo para el asistente."),
});

// Límite en memoria: suficiente para una instancia de staging. Antes de
// producción hay que reemplazarlo por un almacén compartido (p. ej. Redis/Upstash).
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

type AiUsageDetail = {
  provider: string;
  model: string;
  action: string;
  input_chars: number;
  output_chars: number;
  duration_ms: number;
  status: "ok" | "error";
  error_code?: string;
};

/**
 * Registra el uso en `audit_log` con la clave de servicio. Es un write
 * administrativo del servidor; si falla, se loguea y no rompe la respuesta
 * (la auditoría no debe bloquear la edición).
 */
async function recordUsage(
  hotelId: string,
  actorId: string,
  detail: AiUsageDetail,
): Promise<void> {
  try {
    const admin = createAdminClient();
    const { error } = await admin.from("audit_log").insert({
      hotel_id: hotelId,
      actor_user_id: actorId,
      action: "ai_assist",
      entity: "website_assist",
      entity_id: hotelId,
      detail,
    });
    if (error) {
      console.warn("[ai] no se pudo auditar el uso", { error: error.message });
    }
  } catch (error) {
    console.warn("[ai] no se pudo auditar el uso", {
      name: error instanceof Error ? error.name : "unknown",
    });
  }
}

export async function POST(request: Request) {
  const started = Date.now();
  let hotelId = "";
  let action: TextAssistAction = "polish";
  let actorId: string | null = null;

  try {
    const json: unknown = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Pedido inválido para el asistente." },
        { status: 400 },
      );
    }

    hotelId = parsed.data.hotelId;
    action = parsed.data.action;
    const { text } = parsed.data;

    const session = await requireSession();
    actorId = session.user.id;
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

    await recordUsage(hotelId, actorId, {
      provider: result.provider,
      model: result.model,
      action,
      input_chars: text.length,
      output_chars: result.text.length,
      duration_ms: Date.now() - started,
      status: "ok",
    });

    return NextResponse.json({
      ok: true,
      text: result.text,
      model: result.model,
    });
  } catch (error) {
    if (error instanceof AiProviderError) {
      if (hotelId && actorId) {
        await recordUsage(hotelId, actorId, {
          provider: aiProvider(),
          model: aiModel(),
          action,
          input_chars: 0,
          output_chars: 0,
          duration_ms: Date.now() - started,
          status: "error",
          error_code: error.code,
        });
      }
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
