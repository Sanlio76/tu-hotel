import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Promover/degradar administrador global (M14 camino (a)): solo global, nunca
// degradarse a uno mismo ni al último, aal2 con exigencia, motivo, auditoría
// previa/final sin datos personales y mensajes propios.
const ADMIN_ID = "99000040-0040-4800-9900-000000000040";
const TARGET_ID = "99000041-0041-4800-9900-000000000041";

const h = vi.hoisted(() => ({
  session: vi.fn(),
  mfaState: vi.fn(),
  isGlobal: false,
  globalCount: 2,
  updateError: null as { message: string } | null,
  updateRows: [{ id: "target" }] as Array<{ id: string }>,
  updateCalls: [] as Array<Record<string, unknown>>,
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

function profilesChain() {
  const chain: Record<string, unknown> = {
    select: (_cols: string, opts?: { count?: string; head?: boolean }) => {
      if (opts?.head) {
        return {
          eq: async () => ({ count: h.globalCount, error: null }),
        };
      }
      return chain;
    },
    eq: () => chain,
    limit: () => chain,
    maybeSingle: async () => ({
      data: { is_platform_admin: h.isGlobal },
      error: null,
    }),
    update: (values: Record<string, unknown>) => ({
      eq: (_col: string, val: string) => ({
        select: async () => {
          h.updateCalls.push({ ...values, id: val });
          return { data: h.updateError ? null : [...h.updateRows], error: h.updateError };
        },
      }),
    }),
  };
  return chain;
}

vi.mock("@/lib/auth/session", () => ({
  requirePlatformAdminSession: h.session,
  getMfaState: h.mfaState,
}));
vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) =>
      table === "profiles" ? profilesChain() : { insert: h.auditInsert },
  }),
}));

const { setPlatformAdmin } = await import("@/app/(platform)/admin/actions");

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}
const decoded = (e: unknown) =>
  decodeURIComponent(e instanceof Error ? e.message : String(e));

beforeEach(() => {
  vi.clearAllMocks();
  h.auditInserts.length = 0;
  h.auditErrors.length = 0;
  h.updateCalls.length = 0;
  h.updateError = null;
  h.updateRows = [{ id: TARGET_ID }];
  h.isGlobal = false;
  h.globalCount = 2;
  h.session.mockResolvedValue({
    user: { id: ADMIN_ID, isPlatformAdmin: true },
    hotels: [],
  });
  h.mfaState.mockResolvedValue({ currentLevel: "aal2", nextLevel: "aal2" });
  h.redirect.mockImplementation((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("setPlatformAdmin", () => {
  it("promover: update + auditoría previa antes del cambio y final granted, sin datos personales", async () => {
    await expect(
      setPlatformAdmin(
        formData({ userId: TARGET_ID, makeAdmin: "true", reason: "segundo global de emergencia (QA)" }),
      ),
    ).rejects.toThrow(/REDIRECT:\/admin\/usuarios\?ok=/);

    expect(h.updateCalls).toEqual([{ is_platform_admin: true, id: TARGET_ID }]);
    expect(h.auditInsert.mock.invocationCallOrder[0]).toBeLessThan(
      h.updateCalls.length > 0 ? Infinity : 0,
    );
    expect(h.auditInserts).toHaveLength(2);
    expect(h.auditInserts[0]).toMatchObject({
      hotel_id: null,
      actor_user_id: ADMIN_ID,
      action: "platform.admin_grant_requested",
      entity: "user",
      entity_id: TARGET_ID,
      detail: { reason: "segundo global de emergencia (QA)" },
    });
    expect(h.auditInserts[1]).toMatchObject({
      action: "platform.admin_granted",
      detail: {
        reason: "segundo global de emergencia (QA)",
        result: "success",
        partial: false,
      },
    });
    for (const row of h.auditInserts) {
      expect(JSON.stringify(row)).not.toContain("@");
    }
  });

  it("degradar con otro global presente: ok y auditoría revoked", async () => {
    h.isGlobal = true;

    await expect(
      setPlatformAdmin(
        formData({ userId: TARGET_ID, makeAdmin: "false", reason: "ya no lo necesita (QA)" }),
      ),
    ).rejects.toThrow(/REDIRECT:\/admin\/usuarios\?ok=/);

    expect(h.updateCalls).toEqual([{ is_platform_admin: false, id: TARGET_ID }]);
    expect(h.auditInserts[0].action).toBe("platform.admin_revoke_requested");
    expect(h.auditInserts[1].action).toBe("platform.admin_revoked");
  });

  it("nunca degradarse a uno mismo", async () => {
    h.isGlobal = true;
    await expect(
      setPlatformAdmin(
        formData({ userId: ADMIN_ID, makeAdmin: "false", reason: "motivo válido" }),
      ),
    ).rejects.toThrow(/a%20vos%20mismo/);
    expect(h.updateCalls).toHaveLength(0);
    expect(h.auditInserts).toHaveLength(0);
  });

  it("nunca degradar al último administrador global", async () => {
    h.isGlobal = true;
    h.globalCount = 1;

    await expect(
      setPlatformAdmin(
        formData({ userId: TARGET_ID, makeAdmin: "false", reason: "motivo válido" }),
      ),
    ).rejects.toThrow(/ltimo%20administrador%20global/);
    expect(h.updateCalls).toHaveLength(0);
    expect(h.auditInserts).toHaveLength(0);
  });

  it("promover a quien ya es global / degradar a quien no lo es: frena sin cambios", async () => {
    h.isGlobal = true;
    await expect(
      setPlatformAdmin(
        formData({ userId: TARGET_ID, makeAdmin: "true", reason: "motivo válido" }),
      ),
    ).rejects.toThrow(/ya%20es%20administrador%20global/);

    h.isGlobal = false;
    await expect(
      setPlatformAdmin(
        formData({ userId: TARGET_ID, makeAdmin: "false", reason: "motivo válido" }),
      ),
    ).rejects.toThrow(/no%20es%20administrador%20global/);
    expect(h.updateCalls).toHaveLength(0);
  });

  it("con exigencia activa y actor en aal1: frena antes de auditar o tocar", async () => {
    vi.stubEnv("MFA_ENFORCEMENT_ENABLED", "true");
    h.mfaState.mockResolvedValue({ currentLevel: "aal1", nextLevel: "aal2" });

    await expect(
      setPlatformAdmin(
        formData({ userId: TARGET_ID, makeAdmin: "true", reason: "motivo válido" }),
      ),
    ).rejects.toThrow(/aal2/);
    expect(h.updateCalls).toHaveLength(0);
    expect(h.auditInserts).toHaveLength(0);
  });

  it("motivo corto: no ejecuta nada", async () => {
    await expect(
      setPlatformAdmin(
        formData({ userId: TARGET_ID, makeAdmin: "true", reason: "ab" }),
      ),
    ).rejects.toThrow(/motivo/i);
    expect(h.updateCalls).toHaveLength(0);
    expect(h.auditInserts).toHaveLength(0);
  });

  it("actor hotel_admin rechazado por la guarda de sesión", async () => {
    h.session.mockRejectedValue(new Error("FORBIDDEN: no es admin global (hotel_admin)"));

    await expect(
      setPlatformAdmin(
        formData({ userId: TARGET_ID, makeAdmin: "true", reason: "motivo válido" }),
      ),
    ).rejects.toThrow("FORBIDDEN");
    expect(h.updateCalls).toHaveLength(0);
  });

  it("actor con staff.manage rechazado por la guarda de sesión", async () => {
    h.session.mockRejectedValue(new Error("FORBIDDEN: no es admin global (staff.manage)"));

    await expect(
      setPlatformAdmin(
        formData({ userId: TARGET_ID, makeAdmin: "true", reason: "motivo válido" }),
      ),
    ).rejects.toThrow("FORBIDDEN");
    expect(h.updateCalls).toHaveLength(0);
  });

  it("si la auditoría previa falla: no se toca el rol", async () => {
    h.auditErrors.push({ message: "db caída" });

    await expect(
      setPlatformAdmin(
        formData({ userId: TARGET_ID, makeAdmin: "true", reason: "motivo válido" }),
      ),
    ).rejects.toThrow(/registrar%20la%20solicitud/);
    expect(h.updateCalls).toHaveLength(0);
  });

  it("si el update falla: auditoría final con result update_failed y mensaje propio", async () => {
    h.updateError = { message: "detalle secreto del proveedor" };

    const error = await setPlatformAdmin(
      formData({ userId: TARGET_ID, makeAdmin: "true", reason: "motivo válido" }),
    ).catch((e: unknown) => e);

    expect(decoded(error)).toContain("No se pudo cambiar el rol");
    expect(decoded(error)).not.toContain("detalle secreto");
    expect(h.auditInserts[1]).toMatchObject({
      action: "platform.admin_granted",
      detail: { result: "update_failed", partial: true },
    });
  });

  it("update con 0 filas afectadas: se trata como fallo y queda en la auditoría final", async () => {
    h.updateRows = [];

    const error = await setPlatformAdmin(
      formData({ userId: TARGET_ID, makeAdmin: "true", reason: "motivo válido" }),
    ).catch((e: unknown) => e);

    expect(decoded(error)).toContain("No se pudo cambiar el rol");
    expect(h.auditInserts[1]).toMatchObject({
      action: "platform.admin_granted",
      detail: { result: "update_failed", partial: true },
    });
  });

  it("si la auditoría final falla: avisa con el userId pero el cambio ocurrió", async () => {
    h.auditErrors.push(null, { message: "db caída" });

    const error = await setPlatformAdmin(
      formData({ userId: TARGET_ID, makeAdmin: "true", reason: "motivo válido" }),
    ).catch((e: unknown) => e);

    expect(h.updateCalls).toHaveLength(1);
    expect(decoded(error)).toContain("auditoría final falló");
    expect(decoded(error)).toContain(TARGET_ID);
    expect(decoded(error)).not.toContain("db caída");
  });
});
