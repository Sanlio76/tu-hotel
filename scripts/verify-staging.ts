/**
 * Verificación de aceptación de la Etapa 1 contra staging.
 * Entra como los usuarios ficticios y comprueba aislamiento y permisos
 * a través de la API real (PostgREST + RLS), no por SQL directo.
 *
 * Uso: npm run verify:staging
 * No imprime claves ni contraseñas.
 */
import { existsSync } from "node:fs";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.error("Faltan credenciales en .env.local.");
  process.exit(1);
}

const PASSWORD = "Demo1234!";

type Result = { name: string; ok: boolean; detail: string };
const results: Result[] = [];

function record(name: string, ok: boolean, detail: string) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "✓" : "✗"} ${name} — ${detail}`);
}

async function signIn(email: string): Promise<SupabaseClient> {
  const client = createClient(url!, anonKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { error } = await client.auth.signInWithPassword({
    email,
    password: PASSWORD,
  });

  if (error) throw new Error(`No se pudo entrar como ${email}: ${error.message}`);
  return client;
}

async function main() {
  const admin = createClient(url!, serviceKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: hotels, error: hotelsError } = await admin
    .from("hotels")
    .select("id, slug")
    .in("slug", ["demo-giraldilla", "demo-otro-hotel"]);

  if (hotelsError) throw hotelsError;

  const giraldilla = hotels?.find((h) => h.slug === "demo-giraldilla");
  const otro = hotels?.find((h) => h.slug === "demo-otro-hotel");

  if (!giraldilla || !otro) {
    throw new Error("No están los hoteles de demostración. Corré npm run seed:demo.");
  }

  // 1. La dueña de La Giraldilla solo ve su hotel.
  const duenia = await signIn("duenia.demo@lagiraldilla.local");
  const { data: suyos } = await duenia.from("hotels").select("slug");
  const slugs = (suyos ?? []).map((row) => row.slug as string);

  record(
    "Aislamiento de lectura",
    slugs.length === 1 && slugs[0] === "demo-giraldilla",
    `ve ${slugs.length} hotel(es): ${slugs.join(", ") || "ninguno"}`,
  );

  // 2. No ve las membresías del otro hotel.
  const { data: ajenas } = await duenia
    .from("memberships")
    .select("id")
    .eq("hotel_id", otro.id);

  record(
    "Membresías de otro hotel",
    (ajenas ?? []).length === 0,
    `filas visibles: ${(ajenas ?? []).length}`,
  );

  // 3. No puede crear un hotel (solo ADMIN global).
  const { error: insertError } = await duenia
    .from("hotels")
    .insert({ slug: "intento-no-autorizado", name: "Intento" });

  record(
    "Escritura no autorizada",
    Boolean(insertError),
    insertError ? "rechazada por la base" : "¡SE PERMITIÓ!",
  );

  // 4. El dueño del otro hotel solo ve el suyo.
  const otroDuenio = await signIn("otrohotel.demo@lagiraldilla.local");
  const { data: suyosOtro } = await otroDuenio.from("hotels").select("slug");
  const slugsOtro = (suyosOtro ?? []).map((row) => row.slug as string);

  record(
    "Aislamiento del segundo hotel",
    slugsOtro.length === 1 && slugsOtro[0] === "demo-otro-hotel",
    `ve ${slugsOtro.length} hotel(es): ${slugsOtro.join(", ") || "ninguno"}`,
  );

  // 5. El ADMIN global ve ambos.
  const adminUser = await signIn("admin.demo@lagiraldilla.local");
  const { data: todos } = await adminUser.from("hotels").select("slug");
  const slugsAdmin = (todos ?? []).map((row) => row.slug as string);

  record(
    "ADMIN global ve todos",
    slugsAdmin.includes("demo-giraldilla") && slugsAdmin.includes("demo-otro-hotel"),
    `ve ${slugsAdmin.length} hotel(es)`,
  );

  // 6. Recepción no puede administrar usuarios.
  const recepcion = await signIn("recepcion.demo@lagiraldilla.local");
  const { data: permiso } = await recepcion.rpc("has_permission", {
    target_hotel_id: giraldilla.id,
    target_module: "staff",
    target_action: "manage",
  });

  record(
    "Permisos de recepción",
    permiso === false,
    "no puede administrar usuarios (correcto)",
  );

  // 7. La dueña sí puede administrar usuarios.
  const { data: permisoDuenia } = await duenia.rpc("has_permission", {
    target_hotel_id: giraldilla.id,
    target_module: "staff",
    target_action: "manage",
  });

  record(
    "Permisos de la dueña",
    permisoDuenia === true,
    "puede administrar usuarios (correcto)",
  );

  const failed = results.filter((result) => !result.ok);
  console.log(
    `\n${results.length - failed.length}/${results.length} comprobaciones correctas.`,
  );

  if (failed.length > 0) process.exit(1);
}

main().catch((error) => {
  console.error("\nError en la verificación:", (error as Error).message);
  process.exit(1);
});
