"use server";

import { requireSession } from "@/lib/auth/session";
import { newPasswordError } from "@/lib/auth/temp-password";
import { isAppError } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAnonClient } from "@/lib/supabase/anon";
import { createClient } from "@/lib/supabase/server";

export type OwnPasswordState = { error: string | null; ok: string | null };

/**
 * Cambio de la propia contraseña (D-198, H25), para cualquier cuenta: hotel,
 * plataforma o editor de Agenda.
 *
 * - Pide la actual y la verifica con un cliente aparte, sin tocar la sesión
 *   abierta. Con 2FA, `requireSession` exige el mismo nivel que el resto del
 *   sistema (si falta el código, no se cambia nada).
 * - La nueva se guarda con la sesión del propio usuario (con la clave de
 *   servicio Supabase cerraría también esta sesión). Si Supabase pide volver
 *   a entrar por seguridad, se avisa.
 * - Cierra las demás sesiones y deja auditoría, nunca la contraseña.
 */
export async function changeOwnPassword(
  _prev: OwnPasswordState,
  formData: FormData,
): Promise<OwnPasswordState> {
  let userId: string;
  let email: string;
  try {
    const session = await requireSession();
    userId = session.user.id;
    email = session.user.email;
  } catch (error) {
    if (isAppError(error)) return { error: "Tu sesión terminó. Volvé a entrar.", ok: null };
    throw error;
  }

  const current = String(formData.get("currentPassword") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("passwordConfirm") ?? "");
  if (!current) return { error: "Escribí tu contraseña actual.", ok: null };
  const invalid = newPasswordError(password, confirm);
  if (invalid) return { error: invalid, ok: null };
  if (password === current) {
    return { error: "La nueva contraseña tiene que ser distinta de la actual.", ok: null };
  }

  // Verificación de la actual en un cliente sin cookies; esa sesión se cierra enseguida.
  const verifier = createAnonClient();
  const { error: verifyError } = await verifier.auth.signInWithPassword({ email, password: current });
  if (verifyError) return { error: "La contraseña actual no es correcta.", ok: null };
  await verifier.auth.signOut({ scope: "local" }).catch(() => undefined);

  const supabase = await createClient();
  const { error: updateError } = await supabase.auth.updateUser({ password });
  if (updateError) {
    if (/reauth|nonce|recent/i.test(updateError.message)) {
      return {
        error: "Por seguridad, salí y volvé a entrar; después cambiala de nuevo.",
        ok: null,
      };
    }
    if (/weak|pwned|leaked/i.test(updateError.message)) {
      return { error: "Esa contraseña es muy fácil de adivinar. Elegí otra.", ok: null };
    }
    return { error: "No se pudo cambiar la contraseña. Probá con otra.", ok: null };
  }

  // Fuera las demás sesiones (otros equipos); esta sigue abierta.
  await supabase.auth.signOut({ scope: "others" });

  const admin = createAdminClient();

  const { data: memberships } = await admin
    .from("memberships")
    .select("hotel_id")
    .eq("user_id", userId)
    .limit(1);
  await admin.from("audit_log").insert({
    hotel_id: memberships?.[0]?.hotel_id ?? null,
    actor_user_id: userId,
    action: "auth.password_changed",
    entity: "user",
    entity_id: userId,
    detail: { other_sessions_closed: true },
  });

  return {
    error: null,
    ok: "Contraseña cambiada. Cerramos tus sesiones en otros equipos.",
  };
}
