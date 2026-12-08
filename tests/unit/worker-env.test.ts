import { describe, expect, it } from "vitest";

import {
  findLeakedWorkerVars,
  isSensitiveWorkerVar,
  parseWorkerEnvModule,
  sanitizeWorkerEnvModule,
  serialiseWorkerEnvModule,
} from "../../scripts/worker-env";

function buildSource(): string {
  return serialiseWorkerEnvModule({
    production: {
      NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_demo",
      SUPABASE_SERVICE_ROLE_KEY: "sb_secret_demo",
      DATABASE_URL: "postgresql://demo:demo@localhost:5432/demo",
      TRUSTED_IP_HMAC_SECRET: "hmac-demo",
      AI_API_KEY: "sk-demo",
      APP_ENV: "staging",
    },
    development: {
      NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_demo",
      SUPABASE_SERVICE_ROLE_KEY: "sb_secret_demo",
      DATABASE_URL: "postgresql://demo:demo@localhost:5432/demo",
      APP_ENV: "staging",
    },
    test: {},
  });
}

describe("saneado del entorno del Worker", () => {
  it("conserva las variables públicas y la configuración no secreta", () => {
    expect(isSensitiveWorkerVar("NEXT_PUBLIC_SUPABASE_ANON_KEY")).toBe(false);
    expect(isSensitiveWorkerVar("NEXT_PUBLIC_SUPABASE_URL")).toBe(false);
    expect(isSensitiveWorkerVar("APP_ENV")).toBe(false);
    expect(isSensitiveWorkerVar("REPORT_PDF_ENABLED")).toBe(false);
  });

  it("marca como sensibles las credenciales de servidor", () => {
    expect(isSensitiveWorkerVar("DATABASE_URL")).toBe(true);
    expect(isSensitiveWorkerVar("SUPABASE_SERVICE_ROLE_KEY")).toBe(true);
    expect(isSensitiveWorkerVar("TRUSTED_IP_HMAC_SECRET")).toBe(true);
    expect(isSensitiveWorkerVar("AI_API_KEY")).toBe(true);
    expect(isSensitiveWorkerVar("SUPABASE_SECRET_KEY")).toBe(true);
    expect(isSensitiveWorkerVar("RESEND_API_TOKEN")).toBe(true);
  });

  it("quita los secretos de todos los modos y respeta el resto", () => {
    const { source, removed } = sanitizeWorkerEnvModule(buildSource());

    expect(removed.map((item) => item.key)).toEqual([
      "SUPABASE_SERVICE_ROLE_KEY",
      "DATABASE_URL",
      "TRUSTED_IP_HMAC_SECRET",
      "AI_API_KEY",
      "SUPABASE_SERVICE_ROLE_KEY",
      "DATABASE_URL",
    ]);

    const modes = parseWorkerEnvModule(source);
    expect(modes.production).toEqual({
      NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_demo",
      APP_ENV: "staging",
    });
    expect(modes.development).toEqual({
      NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_demo",
      APP_ENV: "staging",
    });
    expect(modes.test).toEqual({});
  });

  it("detecta secretos embebidos y deja de verlos tras sanear", () => {
    const source = buildSource();
    expect(findLeakedWorkerVars(source)).toEqual([
      "AI_API_KEY",
      "DATABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
      "TRUSTED_IP_HMAC_SECRET",
    ]);

    const { source: clean } = sanitizeWorkerEnvModule(source);
    expect(findLeakedWorkerVars(clean)).toEqual([]);
  });

  it("el formato saneado vuelve a ser parseable por el adapter", () => {
    const { source } = sanitizeWorkerEnvModule(buildSource());
    expect(source).toContain("export const production = {");
    expect(source).toContain("export const development = {");
    expect(source).toContain("export const test = {};");
    expect(() => parseWorkerEnvModule(source)).not.toThrow();
  });
});
