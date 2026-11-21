"use server";

import { requirePermission } from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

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

  if (typeof draft !== "object" || draft === null) {
    return { ok: false, error: "Borrador inválido." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("website_content")
    .update({ draft })
    .eq("hotel_id", hotelId);

  if (error) return { ok: false, error: error.message };

  return { ok: true };
}

export async function publishContent(hotelId: string): Promise<SaveResult> {
  try {
    await requirePermission(hotelId, "website", "publish");
  } catch (error) {
    return {
      ok: false,
      error: isAppError(error) ? error.message : "Sin permiso.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("publish_website_content", {
    p_hotel_id: hotelId,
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
