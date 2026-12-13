import { describe, expect, it } from "vitest";

import {
  allowedWhilePasswordChangePending,
  CHANGE_PASSWORD_PATH,
  generateTempPassword,
  mustChangePassword,
  newPasswordError,
} from "@/lib/auth/temp-password";

describe("contraseña temporal (D-191)", () => {
  it("tiene 4 grupos de 4, sin caracteres que se confunden, y supera el mínimo de 12", () => {
    for (let i = 0; i < 200; i++) {
      const value = generateTempPassword();
      expect(value).toMatch(/^[a-zA-Z2-9]{4}(-[a-zA-Z2-9]{4}){3}$/);
      expect(value).not.toMatch(/[01OIl]/);
      expect(value.length).toBeGreaterThanOrEqual(12);
    }
  });

  it("no se repite", () => {
    const values = new Set(Array.from({ length: 500 }, () => generateTempPassword()));
    expect(values.size).toBe(500);
  });

  it("la marca solo cuenta si es exactamente true en app_metadata", () => {
    expect(mustChangePassword({ app_metadata: { must_change_password: true } })).toBe(true);
    expect(mustChangePassword({ app_metadata: { must_change_password: false } })).toBe(false);
    expect(mustChangePassword({ app_metadata: { must_change_password: "true" } })).toBe(false);
    expect(mustChangePassword({ app_metadata: {} })).toBe(false);
    expect(mustChangePassword(null)).toBe(false);
  });

  it("con el cambio pendiente solo deja pasar el cambio, el login, el sitio público y APIs públicas", () => {
    for (const path of [CHANGE_PASSWORD_PATH, "/login", "/", "/h/demo", "/api/agenda/track", "/api/payments/webhook", "/api/health"]) {
      expect(allowedWhilePasswordChangePending(path), path).toBe(true);
    }
    for (const path of ["/dashboard", "/dashboard/x/bookings", "/admin", "/account/security", "/api/upload", "/api/reports/export", "/api/bookings/move", "/pos"]) {
      expect(allowedWhilePasswordChangePending(path), path).toBe(false);
    }
  });
});

describe("newPasswordError (D-198)", () => {
  it("exige 12 a 72 caracteres y que coincidan", () => {
    expect(newPasswordError("corta", "corta")).toMatch(/12/);
    expect(newPasswordError("a".repeat(73), "a".repeat(73))).toMatch(/72/);
    expect(newPasswordError("a".repeat(12), "b".repeat(12))).toMatch(/no coinciden/);
    expect(newPasswordError("a".repeat(12), "a".repeat(12))).toBeNull();
  });
});
