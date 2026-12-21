import { existsSync } from "node:fs";

import type { SupabaseClient } from "@supabase/supabase-js";

import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Al terminar la suite E2E, la cuenta de plataforma de las pruebas vuelve a
 * NO ser administrador global: solo lo es durante la corrida (el setup la
 * promueve). Si no quedara otro administrador global real, aborta sin tocar
 * nada (la base además lo impide con el trigger de la 0153).
 */
export type DemoteE2eResult = "demoted" | "already-not-global";

export async function demoteE2ePlatformAdmin(
  admin: SupabaseClient,
  email: string,
): Promise<DemoteE2eResult> {
  const { data: list, error: listError } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (listError) throw new Error(`E2E teardown: no se pudo listar usuarios: ${listError.message}`);
  const user = (list?.users ?? []).find((u) => u.email === email);
  if (!user) return "already-not-global";

  const { data: profile } = await admin
    .from("profiles")
    .select("is_platform_admin")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile?.is_platform_admin) return "already-not-global";

  const { count, error: countError } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("is_platform_admin", true);
  if (countError) {
    throw new Error(`E2E teardown: no se pudo contar administradores globales: ${countError.message}`);
  }
  if ((count ?? 0) <= 1) {
    throw new Error(
      "E2E teardown: la cuenta de plataforma es el único administrador global; no se degrada (promové otro global real primero).",
    );
  }

  const { error: updateError } = await admin
    .from("profiles")
    .update({ is_platform_admin: false })
    .eq("id", user.id);
  if (updateError) {
    throw new Error(`E2E teardown: no se pudo degradar la cuenta de plataforma: ${updateError.message}`);
  }
  return "demoted";
}

export default async function globalTeardown() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const email =
    process.env.E2E_PLATFORM_ADMIN_EMAIL ?? "e2e-platform@lagiraldilla.local";
  const result = await demoteE2ePlatformAdmin(createAdminClient(), email);
  console.warn(`[global-teardown] cuenta E2E de plataforma: ${result}`);
}
