"use server";

import { requirePermission } from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { websiteContentSchema } from "@/lib/website-schema";

export type SavedTemplateResult =
  | { ok: true; id: string }
  | { ok: false; message: string };

/**
 * Plantillas propias del sitio (M10, migración 0139): guardar/borrar por
 * RPC auditadas (máx. 3 por hotel en la base). El contenido se valida acá
 * con el mismo esquema que el borrador del sitio antes de llamar a la base.
 */
export async function createSavedTemplate(input: {
  hotelId: string;
  name: string;
  content: unknown;
}): Promise<SavedTemplateResult> {
  try {
    await requirePermission(input.hotelId, "website", "edit");
  } catch (error) {
    return { ok: false, message: isAppError(error) ? error.message : "Sin permiso." };
  }
  const name = input.name.trim();
  if (name.length < 2 || name.length > 80) {
    return { ok: false, message: "El nombre de la plantilla debe tener entre 2 y 80 caracteres." };
  }
  const parsed = websiteContentSchema.safeParse(input.content);
  if (!parsed.success) {
    return { ok: false, message: "El diseño actual no es válido para guardar como plantilla." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_website_template", {
    p_hotel_id: input.hotelId,
    p_name: name,
    p_content: parsed.data,
  });
  if (error) return { ok: false, message: error.message };
  return { ok: true, id: data as string };
}

export async function deleteSavedTemplate(input: {
  hotelId: string;
  templateId: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    await requirePermission(input.hotelId, "website", "edit");
  } catch (error) {
    return { ok: false, message: isAppError(error) ? error.message : "Sin permiso." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_website_template", {
    p_template_id: input.templateId,
  });
  if (error) return { ok: false, message: error.message };
  return { ok: true };
}
