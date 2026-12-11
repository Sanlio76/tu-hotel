/**
 * Crea el bucket público de imágenes del sitio en Supabase Storage.
 * Idempotente: si ya existe, no hace nada.
 *
 * Uso: npm run setup:storage
 */
import { existsSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!url || !serviceKey) {
  console.error("Faltan credenciales en .env.local.");
  process.exit(1);
}

async function main() {
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  for (const bucket of ["website", "agenda"] as const) {
    const { data, error } = await admin.storage.createBucket(bucket, {
      public: true,
    });

    if (error) {
      if (error.message.toLowerCase().includes("already")) {
        console.log(`Bucket '${bucket}' ya existe.`);
        continue;
      }
      throw error;
    }

    console.log(`Bucket '${bucket}' creado:`, data);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
