import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Acción «Quitar 2FA» del admin global (M14): solo sobre otro usuario, con
// motivo, aal2 cuando la exigencia está activa, borrado solo en servidor vía
// cliente admin y auditoría sin datos personales.
const ADMIN_ID = "99000040-0040-4800-9900-000000000040";
const TARGET_ID = "99000041-0041-4800-9900-000000000041";
const HOTEL_ID = "99000042-0042-4800-9900-000000000042";

const h = vi.hoisted(() => ({
  session: vi.fn(),
  mfaState: vi.fn(),
  listFactors: vi.fn(),
  deleteFactor: vi.fn(),
  auditInserts: [] as Array<Record<string, unknown>>,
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
    from: (table: string) =>
      table === "memberships"
        ? {
            select: () => ({
              eq: () => ({
                limit: () => ({
                  maybeSingle: async () => ({ data: { hotel_id: HOTEL_ID } }),
                }),
              }),
            }),
          }
        : {
            insert: async (row: Record<string, unknown>) => {
              h.auditInserts.push(row);
              return { error: null };
            },
          },
  }),
}));

const { removeUserTotpFactor } = await import("@/app/(platform)/admin/actions");

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auditInserts.length = 0;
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
  it("quita todos los TOTP de otro usuario, audita sin datos personales y redirige ok", async () => {
    await expect(
      removeUserTotpFactor(
        formData({ userId: TARGET_ID, reason: "perdió el celular (QA)" }),
      ),
    ).rejects.toThrow(/REDIRECT:\/admin\/usuarios\?ok=/);

    expect(h.listFactors).toHaveBeenCalledWith({ userId: TARGET_ID });
    expect(h.deleteFactor).toHaveBeenCalledTimes(2);
    expect(h.deleteFactor).toHaveBeenCalledWith({ id: "factor-1", userId: TARGET_ID });
    expect(h.deleteFactor).toHaveBeenCalledWith({ id: "factor-2", userId: TARGET_ID });

    expect(h.auditInserts).toHaveLength(1);
    const row = h.auditInserts[0];
    expect(row).toMatchObject({
      hotel_id: HOTEL_ID,
      actor_user_id: ADMIN_ID,
      action: "staff.mfa_factor_removed",
      entity: "user",
      entity_id: TARGET_ID,
    });
    expect(row.detail).toMatchObject({
      reason: "perdió el celular (QA)",
      factors_removed: 2,
      verified_removed: 1,
      sessions_revoked: "via_delete_factor",
    });
    expect(JSON.stringify(row)).not.toContain("@");
    expect(JSON.stringify(row)).not.toContain("Celular principal");
  });

  it("nunca sobre uno mismo", async () => {
    await expect(
      removeUserTotpFactor(formData({ userId: ADMIN_ID, reason: "motivo válido" })),
    ).rejects.toThrow(/a%20vos%20mismo/);
    expect(h.deleteFactor).not.toHaveBeenCalled();
  });

  it("motivo demasiado corto: no ejecuta nada", async () => {
    await expect(
      removeUserTotpFactor(formData({ userId: TARGET_ID, reason: "ab" })),
    ).rejects.toThrow(/motivo/i); // el mensaje viaja codificado en el redirect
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

  it("sin ser admin global: la guarda de sesión frena todo", async () => {
    h.session.mockRejectedValue(new Error("FORBIDDEN"));

    await expect(
      removeUserTotpFactor(
        formData({ userId: TARGET_ID, reason: "perdió el celular (QA)" }),
      ),
    ).rejects.toThrow("FORBIDDEN");
    expect(h.deleteFactor).not.toHaveBeenCalled();
  });
});
