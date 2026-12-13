import type { createClient } from "@/lib/supabase/server";

/** Datos mínimos del contexto de sesión para elegir la pantalla de inicio. */
export type LandingContext = {
  is_platform_admin?: boolean;
  agenda_editor?: { active?: boolean } | null;
};

/**
 * Pantalla de inicio según el tipo de cuenta (Paquete 13): admin global →
 * /admin, editor de agenda → /editor, personal de hotel → /dashboard.
 */
export function landingPath(ctx: LandingContext | null | undefined): string {
  if (ctx?.is_platform_admin) return "/admin";
  if (ctx?.agenda_editor?.active) return "/editor";
  return "/dashboard";
}

/** Igual que `landingPath`, leyendo el contexto de la sesión actual en la base. */
export async function landingPathForSession(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<string> {
  const { data } = await supabase.rpc("get_session_context");
  return landingPath((data ?? null) as LandingContext | null);
}
