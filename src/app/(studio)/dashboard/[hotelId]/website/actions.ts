"use server";

import { imagesMissingAlt, missingAltMessage } from "@/lib/site-object-style";
import { requirePermission } from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { invalidDraftMessage, websiteContentSchema } from "@/lib/website-schema";

export type SaveResult = { ok: boolean; error?: string };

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

  const supabase = await createClient();
  const { error } = await supabase
    .from("website_content")
    .update({ draft: parsed.data })
    .eq("hotel_id", hotelId);

  if (error) return { ok: false, error: error.message };

  return { ok: true };
}

/**
 * Guarda el borrador y publica en un solo paso, para que "Publicar cambios"
 * publique exactamente lo que se ve en el editor y no el borrador anterior.
 */
export async function saveAndPublish(
  hotelId: string,
  draft: unknown,
): Promise<SaveResult> {
  try {
    await requirePermission(hotelId, "website", "edit");
    await requirePermission(hotelId, "website", "publish");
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
  // Toda foto publicada necesita descripción (accesibilidad y buscadores).
  const missingAlt = imagesMissingAlt(parsed.data);
  if (missingAlt.length > 0) {
    return { ok: false, error: missingAltMessage(missingAlt.length) };
  }

  const supabase = await createClient();

  const { error: saveError } = await supabase
    .from("website_content")
    .update({ draft: parsed.data })
    .eq("hotel_id", hotelId);

  if (saveError) {
    return { ok: false, error: `No se pudo guardar: ${saveError.message}` };
  }

  const { error: publishError } = await supabase.rpc("publish_website_content", {
    p_hotel_id: hotelId,
  });

  if (publishError) {
    return { ok: false, error: `Se guardó, pero no se pudo publicar: ${publishError.message}` };
  }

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
