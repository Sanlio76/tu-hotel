/**
 * Verifica que `.env.local` esté completo SIN mostrar los valores.
 * Imprime solo el estado y el tipo de clave detectado.
 *
 * Uso: npm run env:check
 */
import { existsSync } from "node:fs";

import { isValidSupabaseKey } from "../src/lib/env-keys";
import { checkTrustedIpHeader } from "../src/lib/trusted-ip-env";

if (!existsSync(".env.local")) {
  console.error("No existe .env.local. Copiá .env.example a .env.local.");
  process.exit(1);
}

process.loadEnvFile(".env.local");

type Check = {
  name: string;
  required: boolean;
  test: (value: string) => boolean;
  hint: string;
};

const checks: Check[] = [
  {
    name: "NEXT_PUBLIC_SUPABASE_URL",
    required: true,
    test: (value) => /^https:\/\/[a-z0-9-]+\.supabase\.(co|in)\/?$/.test(value),
    hint: "debe verse como https://abcdefgh.supabase.co",
  },
  {
    name: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    required: true,
    test: (value) => isValidSupabaseKey(value, "anon"),
    hint: "debe empezar con sb_publishable_ o ser un JWT legacy con role=anon",
  },
  {
    name: "SUPABASE_SERVICE_ROLE_KEY",
    required: true,
    test: (value) => isValidSupabaseKey(value, "service"),
    hint: "debe empezar con sb_secret_ o ser un JWT legacy con role=service_role",
  },
  {
    name: "DATABASE_URL",
    required: true,
    test: (value) =>
      value.startsWith("postgresql://") &&
      value.includes(":5432/") &&
      !value.includes("[YOUR") &&
      !value.includes("TU_CLAVE"),
    hint: "debe ser postgresql://usuario:clave@host:5432/postgres sin placeholders",
  },
];

let failed = 0;

for (const check of checks) {
  const value = process.env[check.name] ?? "";
  const present = value.trim().length > 0;
  const valid = present && check.test(value.trim());

  if (!valid) failed += 1;

  const kind =
    check.name === "NEXT_PUBLIC_SUPABASE_ANON_KEY" && valid
      ? value.startsWith("sb_publishable_")
        ? " (publishable)"
        : " (anon legacy)"
      : check.name === "SUPABASE_SERVICE_ROLE_KEY" && valid
        ? value.startsWith("sb_secret_")
          ? " (secret)"
          : " (service_role legacy)"
        : "";

  const state = valid
    ? `OK${kind}`
    : present
      ? `FORMATO INVÁLIDO — ${check.hint}`
      : "FALTA";

  console.log(`${valid ? "✓" : "✗"} ${check.name}: ${state}`);
}

// Cuenta de cobro de la plataforma (Agenda): opcional en local/staging;
// sin ella no se pueden crear preferencias de pago de anunciantes.
for (const name of ["PLATFORM_MP_ACCESS_TOKEN", "PLATFORM_MP_WEBHOOK_SECRET"]) {
  const present = (process.env[name] ?? "").trim().length > 0;
  console.log(
    `${present ? "✓" : "⚠"} ${name}: ${present ? "OK" : "FALTA (los pagos de Agenda no van a funcionar)"}`,
  );
}

// Aviso opcional: no cuenta en el total ni bloquea el entorno local.
const trustedIp = checkTrustedIpHeader();
console.log(`${trustedIp.ok ? "✓" : "⚠"} ${trustedIp.message}`);

// Hardening obligatorio solo en producción (no bloquea staging/local).
if ((process.env.APP_ENV ?? "").trim() === "production") {
  const mfaOk = (process.env.MFA_ENFORCEMENT_ENABLED ?? "").trim() === "true";
  console.log(
    `${mfaOk ? "✓" : "✗"} MFA_ENFORCEMENT_ENABLED: ${mfaOk ? "OK" : 'debe ser "true" en producción'}`,
  );
  if (!mfaOk) failed += 1;

  const dsn = (process.env.SENTRY_DSN ?? "").trim();
  const sentryOk = dsn.startsWith("https://") && dsn.includes("@");
  console.log(
    `${sentryOk ? "✓" : "✗"} SENTRY_DSN: ${sentryOk ? "OK" : "falta o tiene formato inválido en producción"}`,
  );
  if (!sentryOk) failed += 1;
} else {
  console.log("✓ Chequeos de producción: omitidos (APP_ENV no es production)");
}

if (failed > 0) {
  console.error(`\n${failed} valor(es) por corregir. No se muestran los valores.`);
  process.exit(1);
}

console.log("\nTodo listo. El archivo está completo.");
