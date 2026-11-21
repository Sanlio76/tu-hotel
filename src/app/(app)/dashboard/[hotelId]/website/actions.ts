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
