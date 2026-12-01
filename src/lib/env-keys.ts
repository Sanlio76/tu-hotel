/** Valida las dos generaciones de claves de Supabase sin imprimir su valor. */

type KeyKind = "anon" | "service";

function legacyJwtRole(value: string): string | null {
  const parts = value.split(".");
  if (parts.length !== 3) return null;

  try {
    const payload: unknown = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (typeof payload !== "object" || payload === null || !("role" in payload)) return null;
    const role = (payload as { role: unknown }).role;
    return typeof role === "string" ? role : null;
  } catch {
    return null;
  }
}

export function isValidSupabaseKey(value: string, kind: KeyKind): boolean {
  const key = value.trim();

  if (kind === "anon" && key.startsWith("sb_publishable_")) return true;
  if (kind === "service" && key.startsWith("sb_secret_")) return true;
  if (!key.startsWith("eyJ")) return false;

  return legacyJwtRole(key) === (kind === "anon" ? "anon" : "service_role");
}
