import { existsSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

// Solo lectura: cantidades de administradores globales y si la cuenta E2E de
// plataforma lo es. Sin correos ni credenciales. Correr después de cada E2E:
//   npm run check:globals
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
const admin = createClient(url, key, { auth: { persistSession: false } });
const e2eEmail =
  process.env.E2E_PLATFORM_ADMIN_EMAIL ?? "e2e-platform@lagiraldilla.local";

const { count: total, error } = await admin
  .from("profiles")
  .select("id", { count: "exact", head: true })
  .eq("is_platform_admin", true);
if (error) {
  console.error(`No se pudo contar globales: ${error.message}`);
  process.exit(1);
}

const { data: users } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
const e2eUser = (users?.users ?? []).find((u) => u.email === e2eEmail);
let e2eIsGlobal: boolean | "sin-cuenta" = "sin-cuenta";
if (e2eUser) {
  const { data: profile } = await admin
    .from("profiles")
    .select("is_platform_admin")
    .eq("id", e2eUser.id)
    .maybeSingle();
  e2eIsGlobal = profile?.is_platform_admin ?? false;
}

console.log(`administradores globales: ${total ?? 0}`);
console.log(
  `cuenta E2E de plataforma es global: ${e2eIsGlobal === "sin-cuenta" ? "sin cuenta" : e2eIsGlobal ? "SÍ (no debería fuera de la corrida)" : "no"}`,
);
