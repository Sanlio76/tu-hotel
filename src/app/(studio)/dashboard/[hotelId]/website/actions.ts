"use server";

import { imagesMissingAlt, missingAltMessage } from "@/lib/site-object-style";
import { requirePermission, getSession } from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { invalidDraftMessage, websiteContentSchema } from "@/lib/website-schema";
import { guestScreensSaveError } from "@/lib/guest-screens";

export type SaveResult = { ok: boolean; error?: string; proposed?: boolean };

export async function saveDraft(
  hotelId: string,
  draft: unknown,
): Promise<SaveResult> {
  try {
    await requirePermission(hotelId, "website", "edit");
  } catch (error) {
    return {
      ok: false,
      error: isAppError(error) ? error.message : "Sin permiso.",
    };
  }

  const parsed = websiteContentSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: invalidDraftMessage() };
  }
  const gsError = guestScreensSaveError(parsed.data.guestScreens);
  if (gsError) return { ok: false, error: gsError };

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("website_content")
    .update({ draft: parsed.data }, { count: "exact" })
    .eq("hotel_id", hotelId);

  if (error) return { ok: false, error: error.message };
  // Sin fila de contenido el update afecta 0 filas sin dar error: hay que
  // decirlo en vez de mostrar «Guardado» (bug hoteles nuevos, 0157).
  if (count !== 1) {
    return {
      ok: false,
      error: "No se pudo guardar el borrador: no se encontró el contenido del sitio para este hotel.",
    };
  }

  return { ok: true };
}

/**
 * Guarda el borrador y publica en un solo paso, para que "Publicar cambios"
 * publique exactamente lo que se ve en el editor y no el borrador anterior.
 *
 * Aprobación de publicación (M14, cuatro ojos): si quien edita es
 * administrador del hotel (o admin global) publica directo como antes; si
 * no, su versión queda como PROPUESTA pendiente y un administrador distinto
 * del autor debe aprobarla (RPCs 0145) para que llegue a la web.
 */
export async function saveAndPublish(
  hotelId: string,
  draft: unknown,
): Promise<SaveResult> {
  let hotel;
  try {
    hotel = await requirePermission(hotelId, "website", "edit");
  } catch (error) {
    return {
      ok: false,
      error: isAppError(error) ? error.message : "Sin permiso.",
    };
  }

  const session = await getSession();
  const canDirectPublish =
    hotel.roles.some((r) => r.code === "hotel_admin") ||
    session?.user.isPlatformAdmin === true;
  if (canDirectPublish) {
    try {
      await requirePermission(hotelId, "website", "publish");
    } catch (error) {
      return {
        ok: false,
        error: isAppError(error) ? error.message : "Sin permiso.",
      };
    }
  }

  const parsed = websiteContentSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: invalidDraftMessage() };
  }
  const gsError = guestScreensSaveError(parsed.data.guestScreens);
  if (gsError) return { ok: false, error: gsError };
  // Toda foto publicada necesita descripción (accesibilidad y buscadores).
  const missingAlt = imagesMissingAlt(parsed.data);
  if (missingAlt.length > 0) {
    return { ok: false, error: missingAltMessage(missingAlt.length) };
  }

  const supabase = await createClient();

  const { error: saveError, count: saveCount } = await supabase
    .from("website_content")
    .update({ draft: parsed.data }, { count: "exact" })
    .eq("hotel_id", hotelId);

  if (saveError) {
    return { ok: false, error: `No se pudo guardar: ${saveError.message}` };
  }
  if (saveCount !== 1) {
    return {
      ok: false,
      error: "No se pudo guardar: no se encontró el contenido del sitio para este hotel.",
    };
  }

  if (!canDirectPublish) {
    const { error: proposeError } = await supabase.rpc("propose_website_publication", {
      p_hotel_id: hotelId,
      p_content: parsed.data,
    });
    if (proposeError) {
      return { ok: false, error: `Se guardó, pero no se pudo enviar la propuesta: ${proposeError.message}` };
    }
    return { ok: true, proposed: true };
  }

  const { error: publishError } = await supabase.rpc("publish_website_content", {
    p_hotel_id: hotelId,
  });

  if (publishError) {
    return { ok: false, error: `Se guardó, pero no se pudo publicar: ${publishError.message}` };
  }

  return { ok: true };
}

/** Aprueba la propuesta de publicación pendiente (M14; la RPC exige admin distinto del autor). */
export async function approveWebsitePublication(hotelId: string): Promise<SaveResult> {
  try {
    await requirePermission(hotelId, "website", "publish");
  } catch (error) {
    return {
      ok: false,
      error: isAppError(error) ? error.message : "Sin permiso.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_website_publication", {
    p_hotel_id: hotelId,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/** Rechaza la propuesta de publicación pendiente con motivo (M14). */
export async function rejectWebsitePublication(
  hotelId: string,
  reason: string,
): Promise<SaveResult> {
  try {
    await requirePermission(hotelId, "website", "publish");
  } catch (error) {
    return {
      ok: false,
      error: isAppError(error) ? error.message : "Sin permiso.",
    };
  }

  const trimmed = reason.trim();
  if (trimmed.length < 3 || trimmed.length > 200) {
    return { ok: false, error: "Indicá el motivo del rechazo (entre 3 y 200 caracteres)." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("reject_website_publication", {
    p_hotel_id: hotelId,
    p_reason: trimmed,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function setSitePublished(
  hotelId: string,
  published: boolean,
): Promise<SaveResult> {
  try {
    await requirePermission(hotelId, "website", "publish");
  } catch (error) {
    return {
      ok: false,
      error: isAppError(error) ? error.message : "Sin permiso.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_site_published", {
    p_hotel_id: hotelId,
    p_published: published,
  });

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
