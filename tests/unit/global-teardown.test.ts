import { describe, expect, it, vi } from "vitest";

import { demoteE2ePlatformAdmin } from "../../e2e/global-teardown";

// La cuenta E2E de plataforma solo es global durante la corrida: el teardown
// la degrada siempre, salvo que no quede otro global real (ahí aborta).
const E2E_ID = "e2e-platform-user-id";
const EMAIL = "e2e-platform@lagiraldilla.local";

function fakeAdmin(opts: {
  exists?: boolean;
  isGlobal?: boolean;
  totalGlobals?: number;
  updateError?: string | null;
}) {
  const update = vi.fn(async () => ({ error: opts.updateError ? { message: opts.updateError } : null }));
  const client = {
    auth: {
      admin: {
        listUsers: async () => ({
          data: {
            users: opts.exists === false ? [] : [{ id: E2E_ID, email: EMAIL }],
          },
          error: null,
        }),
      },
    },
    from: () => ({
      select: (_cols: string, o?: { count?: string; head?: boolean }) =>
        o?.head
          ? { eq: async () => ({ count: opts.totalGlobals ?? 2, error: null }) }
          : {
              eq: () => ({
                maybeSingle: async () => ({
                  data: { is_platform_admin: opts.isGlobal ?? true },
                  error: null,
                }),
              }),
            },
      update: () => ({ eq: async () => update() }),
    }),
    update,
  };
  return client;
}

describe("demoteE2ePlatformAdmin (global-teardown E2E)", () => {
  it("degrada a la cuenta E2E cuando hay otro global real", async () => {
    const admin = fakeAdmin({ isGlobal: true, totalGlobals: 2 });
    expect(await demoteE2ePlatformAdmin(admin as never, EMAIL)).toBe("demoted");
    expect((admin as unknown as { update: ReturnType<typeof vi.fn> }).update).toHaveBeenCalledTimes(1);
  });

  it("si ya no es global (o no existe), no toca nada", async () => {
    const admin = fakeAdmin({ isGlobal: false, totalGlobals: 1 });
    expect(await demoteE2ePlatformAdmin(admin as never, EMAIL)).toBe("already-not-global");
    expect((admin as unknown as { update: ReturnType<typeof vi.fn> }).update).not.toHaveBeenCalled();

    const missing = fakeAdmin({ exists: false });
    expect(await demoteE2ePlatformAdmin(missing as never, EMAIL)).toBe("already-not-global");
  });

  it("si es el único global, aborta sin degradar", async () => {
    const admin = fakeAdmin({ isGlobal: true, totalGlobals: 1 });
    await expect(demoteE2ePlatformAdmin(admin as never, EMAIL)).rejects.toThrow(
      /único administrador global/,
    );
    expect((admin as unknown as { update: ReturnType<typeof vi.fn> }).update).not.toHaveBeenCalled();
  });
});
