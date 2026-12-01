import { describe, expect, it } from "vitest";

import { isValidSupabaseKey } from "@/lib/env-keys";

function legacyJwt(role: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ role, iss: "supabase", ref: "demo" })).toString("base64url");
  return `${header}.${payload}.firma-ficticia`;
}

describe("isValidSupabaseKey", () => {
  it("acepta las claves de la nueva generación según su prefijo", () => {
    expect(isValidSupabaseKey("sb_publishable_demo", "anon")).toBe(true);
    expect(isValidSupabaseKey("sb_secret_demo", "service")).toBe(true);
    expect(isValidSupabaseKey("sb_secret_demo", "anon")).toBe(false);
    expect(isValidSupabaseKey("sb_publishable_demo", "service")).toBe(false);
  });

  it("acepta claves legacy solo si el role JWT coincide", () => {
    expect(isValidSupabaseKey(legacyJwt("anon"), "anon")).toBe(true);
    expect(isValidSupabaseKey(legacyJwt("service_role"), "service")).toBe(true);
    expect(isValidSupabaseKey(legacyJwt("service_role"), "anon")).toBe(false);
    expect(isValidSupabaseKey(legacyJwt("anon"), "service")).toBe(false);
  });

  it("rechaza JWT malformados y valores sin prefijo conocido", () => {
    expect(isValidSupabaseKey("eyJ", "anon")).toBe(false);
    expect(isValidSupabaseKey("eyJhbGciOiJIUzI1NiJ9.e30.firma", "service")).toBe(false);
    expect(isValidSupabaseKey("otra-clave", "anon")).toBe(false);
    expect(isValidSupabaseKey("", "service")).toBe(false);
  });
});
