import { afterEach, describe, expect, it, vi } from "vitest";

import {
  isAdminSession,
  mfaRequirement,
  type MfaSession,
  type MfaState,
} from "@/lib/auth/mfa-policy";

function session(overrides: Partial<MfaSession> = {}): MfaSession {
  return {
    user: { isPlatformAdmin: false },
    hotels: [],
    ...overrides,
  };
}

function state(currentLevel: string | null, nextLevel: string | null): MfaState {
  return { currentLevel, nextLevel };
}

describe("isAdminSession", () => {
  it("reconoce al administrador de plataforma", () => {
    expect(isAdminSession(session({ user: { isPlatformAdmin: true } }))).toBe(
      true,
    );
  });

  it("reconoce al dueño/administrador de hotel", () => {
    expect(isAdminSession(session({ hotels: [{ roleCode: "hotel_admin" }] }))).toBe(
      true,
    );
  });

  it("no considera administradores a los demás roles", () => {
    expect(
      isAdminSession(
        session({ hotels: [{ roleCode: "reception" }, { roleCode: "housekeeping" }] }),
      ),
    ).toBe(false);
  });
});

describe("mfaRequirement con el requerimiento desactivado", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("deja pasar a cualquier rol, incluso a un administrador sin factor", () => {
    expect(
      mfaRequirement(
        session({ hotels: [{ roleCode: "hotel_admin" }] }),
        state("aal1", "aal1"),
      ),
    ).toBe("ok");
    expect(
      mfaRequirement(
        session({ user: { isPlatformAdmin: true } }),
        state("aal1", "aal2"),
      ),
    ).toBe("ok");
  });

  it("deja pasar también una sesión aal2", () => {
    expect(mfaRequirement(session(), state("aal2", "aal2"))).toBe("ok");
  });

  it("se activa por variable de entorno en producción", () => {
    vi.stubEnv("MFA_ENFORCEMENT_ENABLED", "true");
    expect(
      mfaRequirement(
        session({ hotels: [{ roleCode: "hotel_admin" }] }),
        state("aal1", "aal1"),
      ),
    ).toBe("enroll");

    vi.stubEnv("MFA_ENFORCEMENT_ENABLED", "false");
    expect(
      mfaRequirement(
        session({ hotels: [{ roleCode: "hotel_admin" }] }),
        state("aal1", "aal1"),
      ),
    ).toBe("ok");
  });
});

describe("mfaRequirement si se reactiva en producción", () => {
  it("deja pasar una sesión aal2", () => {
    expect(mfaRequirement(session(), state("aal2", "aal2"), true)).toBe("ok");
  });

  it("pide el desafío si hay factor verificado y la sesión está en aal1", () => {
    expect(mfaRequirement(session(), state("aal1", "aal2"), true)).toBe("challenge");
  });

  it("pide enrolar al administrador sin factor", () => {
    expect(
      mfaRequirement(
        session({ hotels: [{ roleCode: "hotel_admin" }] }),
        state("aal1", "aal1"),
        true,
      ),
    ).toBe("enroll");
  });

  it("pide el desafío al administrador con factor antes de enrolar", () => {
    expect(
      mfaRequirement(
        session({ user: { isPlatformAdmin: true } }),
        state("aal1", "aal2"),
        true,
      ),
    ).toBe("challenge");
  });

  it("no exige 2FA a roles no administradores sin factor", () => {
    expect(
      mfaRequirement(
        session({ hotels: [{ roleCode: "reception" }] }),
        state("aal1", "aal1"),
        true,
      ),
    ).toBe("ok");
  });

  it("trata un estado desconocido como aal1", () => {
    expect(
      mfaRequirement(
        session({ user: { isPlatformAdmin: true } }),
        state(null, null),
        true,
      ),
    ).toBe("enroll");
  });
});
