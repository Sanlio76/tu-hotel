import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;

async function main() {
  const admin = createClient(url, key, { auth: { persistSession: false } });

  const { data: hotel } = await admin
    .from("hotels")
    .select("id")
    .eq("slug", "demo-giraldilla")
    .single();

  if (!hotel) {
    console.error("No se encontró demo-giraldilla.");
    process.exit(1);
  }

  // Borra categorías obsoletas (código no perteneciente al seed actual).
  const { data: stale } = await admin
    .from("room_categories")
    .select("id, code, name")
    .eq("hotel_id", hotel.id)
    .not("code", "in", "(doble,triple,suite)");

  for (const c of stale ?? []) {
    const { error } = await admin.from("room_categories").delete().eq("id", c.id);
    console.log(`eliminada categoría obsoleta: ${c.name} (${c.code}) → ${error ? error.message : "ok"}`);
  }

  console.log("listo. Corré `npm run seed:demo` para restaurar las habitaciones.");
}

main();
