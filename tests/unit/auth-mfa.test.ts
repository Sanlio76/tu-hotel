import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  isAdminSession,
  mfaRequirement,
  ownFactorRemovalBlock,
  totpEnrollmentAllowed,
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

  it("desafía también a un rol no administrador que tiene factor (aal1 → challenge)", () => {
    expect(
      mfaRequirement(
        session({ hotels: [{ roleCode: "reception" }] }),
        state("aal1", "aal2"),
        true,
      ),
    ).toBe("challenge");
  });
});

describe("rutas exentas de la guarda MFA (sin bucle de redirecciones)", () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

  it("el layout raíz no aplica mfaRequirement", () => {
    expect(read("src/app/layout.tsx")).not.toContain("mfaRequirement");
  });

  it("/account/security solo redirige a /mfa en challenge, nunca a sí misma", () => {
    const page = read("src/app/account/security/page.tsx");
    expect(page).toContain('redirect("/mfa")');
    expect(page).not.toContain('redirect("/account/security');
  });

  it("/mfa y /account/security no cuelgan de los layouts con guarda", () => {
    expect(read("src/app/mfa/page.tsx")).toContain("listFactors");
    expect(read("src/app/account/security/page.tsx")).toContain("requirement === \"enroll\"");
  });
});

describe("totpEnrollmentAllowed (máximo 2 factores)", () => {
  it("permite enrolar sin factores y con uno; no con dos o más", () => {
    expect(totpEnrollmentAllowed(0)).toBe(true);
    expect(totpEnrollmentAllowed(1)).toBe(true);
    expect(totpEnrollmentAllowed(2)).toBe(false);
    expect(totpEnrollmentAllowed(3)).toBe(false);
  });
});

describe("ownFactorRemovalBlock (quitar factor propio)", () => {
  it("sin aal2 siempre bloquea, aunque la exigencia esté apagada", () => {
    expect(
      ownFactorRemovalBlock({ mfaRequired: false, currentLevel: "aal1", verifiedRemaining: 1 }),
    ).toBe("needs-aal2");
    expect(
      ownFactorRemovalBlock({ mfaRequired: true, currentLevel: null, verifiedRemaining: 1 }),
    ).toBe("needs-aal2");
  });

  it("con exigencia activa y sin verificados restantes: bloquea (último factor)", () => {
    expect(
      ownFactorRemovalBlock({ mfaRequired: true, currentLevel: "aal2", verifiedRemaining: 0 }),
    ).toBe("last-factor-required");
  });

  it("con aal2 y otro verificado restante (o sin exigencia): permite", () => {
    expect(
      ownFactorRemovalBlock({ mfaRequired: true, currentLevel: "aal2", verifiedRemaining: 1 }),
    ).toBeNull();
    expect(
      ownFactorRemovalBlock({ mfaRequired: false, currentLevel: "aal2", verifiedRemaining: 0 }),
    ).toBeNull();
  });
});
