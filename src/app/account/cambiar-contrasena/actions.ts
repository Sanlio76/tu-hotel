"use server";

import { redirect } from "next/navigation";

import { MUST_CHANGE_PASSWORD_KEY, mustChangePassword } from "@/lib/auth/temp-password";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type ChangePasswordState = { error: string | null };

/**
 * Cambio obligatorio de la contraseña temporal (D-191). La nueva la elige el
 * dueño; después se quita la marca (solo el servidor puede escribirla) y queda
 * en la auditoría.
 */
export async function changeTemporaryPassword(
  _prev: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("passwordConfirm") ?? "");
  if (password.length < 12) return { error: "La contraseña debe tener al menos 12 caracteres." };
  if (password.length > 72) return { error: "La contraseña no puede superar 72 caracteres." };
  if (password !== confirm) return { error: "Las contraseñas no coinciden." };

  const { error: updateError } = await supabase.auth.updateUser({ password });
  if (updateError) {
    if (/different|same/i.test(updateError.message)) {
      return { error: "La nueva contraseña tiene que ser distinta de la temporal." };
    }
    return { error: "No se pudo cambiar la contraseña. Probá con otra." };
  }

  if (mustChangePassword(user)) {
    const admin = createAdminClient();
    const { error: metaError } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { ...user.app_metadata, [MUST_CHANGE_PASSWORD_KEY]: false },
    });
    if (metaError) return { error: "La contraseña cambió, pero no se pudo terminar. Probá de nuevo." };

    const { data: memberships } = await admin
      .from("memberships")
      .select("hotel_id")
      .eq("user_id", user.id)
      .limit(1);
    await admin.from("audit_log").insert({
      hotel_id: memberships?.[0]?.hotel_id ?? null,
      actor_user_id: user.id,
      action: "auth.temporary_password_changed",
      entity: "user",
      entity_id: user.id,
    });
  }

  // Token nuevo sin la marca vieja.
  await supabase.auth.refreshSession();
  redirect("/dashboard");
}
