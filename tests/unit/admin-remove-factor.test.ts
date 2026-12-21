import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Acción «Quitar 2FA» del admin global (M14): solo sobre otro usuario, con
// motivo, aal2 cuando la exigencia está activa, auditoría previa (si falla,
// no se borra nada) y final con resultado parcial si algo falló a mitad.
// hotel_id null siempre (acción de plataforma), sin datos personales.
const ADMIN_ID = "99000040-0040-4800-9900-000000000040";
const TARGET_ID = "99000041-0041-4800-9900-000000000041";

const h = vi.hoisted(() => ({
  session: vi.fn(),
  mfaState: vi.fn(),
  listFactors: vi.fn(),
  deleteFactor: vi.fn(),
  auditInserts: [] as Array<Record<string, unknown>>,
  auditErrors: [] as Array<{ message: string } | null>,
  auditInsert: vi.fn(async (row: Record<string, unknown>) => {
    h.auditInserts.push(row);
    return { error: h.auditErrors.shift() ?? null };
  }),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/auth/session", () => ({
  requirePlatformAdminSession: h.session,
  getMfaState: h.mfaState,
}));
vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        mfa: { listFactors: h.listFactors, deleteFactor: h.deleteFactor },
      },
    },
    from: () => ({ insert: h.auditInsert }),
  }),
}));

const { removeUserTotpFactor } = await import("@/app/(platform)/admin/actions");

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const decoded = (error: unknown) =>
  decodeURIComponent(error instanceof Error ? error.message : String(error));

beforeEach(() => {
  vi.clearAllMocks();
  h.auditInserts.length = 0;
  h.auditErrors.length = 0;
  h.session.mockResolvedValue({
    user: { id: ADMIN_ID, isPlatformAdmin: true },
    hotels: [],
  });
  h.mfaState.mockResolvedValue({ currentLevel: "aal2", nextLevel: "aal2" });
  h.redirect.mockImplementation((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  });
  h.listFactors.mockResolvedValue({
    data: {
      factors: [
        { id: "factor-1", factor_type: "totp", status: "verified", friendly_name: "Celular principal" },
        { id: "factor-2", factor_type: "totp", status: "unverified", friendly_name: "Respaldo" },
      ],
    },
    error: null,
  });
  h.deleteFactor.mockResolvedValue({ data: { id: "x" }, error: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("removeUserTotpFactor", () => {
  it("audita la solicitud antes del primer borrado y el resultado al final, sin datos personales", async () => {
    await expect(
      removeUserTotpFactor(
        formData({ userId: TARGET_ID, reason: "perdió el celular (QA)" }),
      ),
    ).rejects.toThrow(/REDIRECT:\/admin\/usuarios\?ok=/);

    expect(h.deleteFactor).toHaveBeenCalledTimes(2);
    expect(h.deleteFactor).toHaveBeenCalledWith({ id: "factor-1", userId: TARGET_ID });
    expect(h.deleteFactor).toHaveBeenCalledWith({ id: "factor-2", userId: TARGET_ID });

    // Orden: la auditoría previa va antes del primer deleteFactor.
    expect(h.auditInsert.mock.invocationCallOrder[0]).toBeLessThan(
      h.deleteFactor.mock.invocationCallOrder[0] ?? Infinity,
    );

    expect(h.auditInserts).toHaveLength(2);
    const [requested, removed] = h.auditInserts;
    expect(requested).toMatchObject({
      hotel_id: null,
      actor_user_id: ADMIN_ID,
      action: "staff.mfa_factor_removal_requested",
      entity: "user",
      entity_id: TARGET_ID,
      detail: { reason: "perdió el celular (QA)", factors_count: 2 },
    });
    expect(removed).toMatchObject({
      hotel_id: null,
      actor_user_id: ADMIN_ID,
      action: "staff.mfa_factor_removed",
      entity: "user",
      entity_id: TARGET_ID,
      detail: {
        reason: "perdió el celular (QA)",
        factors_removed: 2,
        verified_removed: 1,
        factors_failed: 0,
        partial: false,
        sessions_revoked: "via_delete_factor",
      },
    });
    for (const row of h.auditInserts) {
      expect(JSON.stringify(row)).not.toContain("@");
      expect(JSON.stringify(row)).not.toContain("Celular principal");
      expect(JSON.stringify(row)).not.toContain("Respaldo");
    }
  });

  it("nunca sobre uno mismo", async () => {
    await expect(
      removeUserTotpFactor(formData({ userId: ADMIN_ID, reason: "motivo válido" })),
    ).rejects.toThrow(/a%20vos%20mismo/);
    expect(h.deleteFactor).not.toHaveBeenCalled();
    expect(h.auditInserts).toHaveLength(0);
  });

  it("motivo demasiado corto: no ejecuta nada", async () => {
    await expect(
      removeUserTotpFactor(formData({ userId: TARGET_ID, reason: "ab" })),
    ).rejects.toThrow(/motivo/i);
    expect(h.deleteFactor).not.toHaveBeenCalled();
    expect(h.auditInserts).toHaveLength(0);
  });

  it("con la exigencia activa y sesión aal1: frena antes de borrar", async () => {
    vi.stubEnv("MFA_ENFORCEMENT_ENABLED", "true");
    h.mfaState.mockResolvedValue({ currentLevel: "aal1", nextLevel: "aal2" });

    await expect(
      removeUserTotpFactor(
        formData({ userId: TARGET_ID, reason: "perdió el celular (QA)" }),
      ),
    ).rejects.toThrow(/aal2/);
    expect(h.deleteFactor).not.toHaveBeenCalled();
    expect(h.auditInserts).toHaveLength(0);
  });

  it("sin factores TOTP: informa y no audita baja", async () => {
    h.listFactors.mockResolvedValue({ data: { factors: [] }, error: null });

    await expect(
      removeUserTotpFactor(
        formData({ userId: TARGET_ID, reason: "perdió el celular (QA)" }),
      ),
    ).rejects.toThrow(/no%20tiene%20factores%20TOTP/);
    expect(h.deleteFactor).not.toHaveBeenCalled();
    expect(h.auditInserts).toHaveLength(0);
  });

  it("fallo a mitad del bucle: auditoría final parcial con quitados y restantes", async () => {
    h.deleteFactor
      .mockResolvedValueOnce({ data: { id: "factor-1" }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "boom del proveedor" } });

    const error = await removeUserTotpFactor(
      formData({ userId: TARGET_ID, reason: "perdió el celular (QA)" }),
    ).catch((e: unknown) => e);

    expect(decoded(error)).toContain("Se quitaron 1 de 2 factor(es); quedan 1 por quitar.");
    expect(decoded(error)).not.toContain("boom del proveedor");
    expect(h.auditInserts).toHaveLength(2);
    expect(h.auditInserts[1]).toMatchObject({
      action: "staff.mfa_factor_removed",
      detail: { factors_removed: 1, verified_removed: 1, factors_failed: 1, partial: true },
    });
  });

  it("si la auditoría previa falla: no se borra nada", async () => {
    h.auditErrors.push({ message: "db caída" });

    await expect(
      removeUserTotpFactor(
        formData({ userId: TARGET_ID, reason: "perdió el celular (QA)" }),
      ),
    ).rejects.toThrow(/registrar%20la%20solicitud/);
    expect(h.deleteFactor).not.toHaveBeenCalled();
  });

  it("si la auditoría final falla: avisa con el userId pero el borrado ya ocurrió", async () => {
    h.auditErrors.push(null, { message: "db caída" });

    const error = await removeUserTotpFactor(
      formData({ userId: TARGET_ID, reason: "perdió el celular (QA)" }),
    ).catch((e: unknown) => e);

    expect(h.deleteFactor).toHaveBeenCalledTimes(2);
    expect(decoded(error)).toContain("auditoría final falló");
    expect(decoded(error)).toContain(TARGET_ID);
    expect(decoded(error)).not.toContain("db caída");
  });

  it("actor hotel_admin rechazado por la guarda de admin global", async () => {
    h.session.mockRejectedValue(new Error("FORBIDDEN: no es admin global (hotel_admin)"));

    await expect(
      removeUserTotpFactor(
        formData({ userId: TARGET_ID, reason: "perdió el celular (QA)" }),
      ),
    ).rejects.toThrow("FORBIDDEN");
    expect(h.deleteFactor).not.toHaveBeenCalled();
  });

  it("actor con staff.manage rechazado por la guarda de admin global", async () => {
    h.session.mockRejectedValue(new Error("FORBIDDEN: no es admin global (staff.manage)"));

    await expect(
      removeUserTotpFactor(
        formData({ userId: TARGET_ID, reason: "perdió el celular (QA)" }),
      ),
    ).rejects.toThrow("FORBIDDEN");
    expect(h.deleteFactor).not.toHaveBeenCalled();
  });

  it("afectado administrador global: permitido, hotel null y sin datos extra", async () => {
    await expect(
      removeUserTotpFactor(
        formData({ userId: TARGET_ID, reason: "recuperación de global (QA)" }),
      ),
    ).rejects.toThrow(/REDIRECT:\/admin\/usuarios\?ok=/);

    expect(h.deleteFactor).toHaveBeenCalledTimes(2);
    for (const row of h.auditInserts) {
      expect(row.hotel_id).toBeNull();
      expect(Object.keys(row.detail as object).sort()).toEqual(
        row.action === "staff.mfa_factor_removal_requested"
          ? ["factors_count", "reason"]
          : [
              "factors_failed",
              "factors_removed",
              "partial",
              "reason",
              "sessions_revoked",
              "verified_removed",
            ],
      );
      expect(JSON.stringify(row)).not.toContain("@");
    }
  });
});
