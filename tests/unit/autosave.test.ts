import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  autosaveLabel,
  createAutosave,
  type AutosaveStatus,
  type SaveOutcome,
} from "@/lib/autosave";

function setup(save: (content: string) => Promise<SaveOutcome>) {
  const statuses: AutosaveStatus[] = [];
  const autosave = createAutosave<string>({
    save,
    onStatus: (s) => statuses.push(s),
    delayMs: 1500,
    retryMs: 5000,
    now: () => Date.now(),
  });
  return { autosave, statuses, last: () => statuses[statuses.length - 1] };
}

describe("createAutosave", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-12T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("guarda 1,5 s después del último cambio, con el contenido más nuevo", async () => {
    const save = vi.fn(async () => ({ ok: true as const }));
    const { autosave, last } = setup(save);

    autosave.notify("a");
    await vi.advanceTimersByTimeAsync(1000);
    autosave.notify("b");
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).not.toHaveBeenCalled();
    expect(last()).toEqual({ kind: "pending" });
    expect(autosave.hasUnsaved()).toBe(true);

    await vi.advanceTimersByTimeAsync(600);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("b");
    // se guardó a los 2,5 s del primer cambio (1 s + 1,5 s desde el último)
    expect(last()).toEqual({ kind: "saved", at: new Date("2026-12-12T12:00:02.500Z").getTime() });
    expect(autosave.hasUnsaved()).toBe(false);
  });

  it("no guarda dos veces a la vez: un cambio durante el guardado se guarda después", async () => {
    let resolve: (v: SaveOutcome) => void = () => {};
    const save = vi
      .fn<(c: string) => Promise<SaveOutcome>>()
      .mockImplementationOnce(() => new Promise((r) => (resolve = r)))
      .mockResolvedValue({ ok: true });
    const { autosave, last } = setup(save);

    autosave.notify("a");
    await vi.advanceTimersByTimeAsync(1500);
    expect(last()).toEqual({ kind: "saving" });
    autosave.notify("b");
    await vi.advanceTimersByTimeAsync(1500);
    expect(save).toHaveBeenCalledTimes(1);

    resolve({ ok: true });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1500);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith("b");
    expect(last().kind).toBe("saved");
  });

  it("sin conexión avisa y reintenta solo", async () => {
    const save = vi
      .fn<(c: string) => Promise<SaveOutcome>>()
      .mockRejectedValueOnce(new Error("Failed to fetch"))
      .mockResolvedValue({ ok: true });
    const { autosave, last } = setup(save);

    autosave.notify("a");
    await vi.advanceTimersByTimeAsync(1500);
    expect(last()).toEqual({ kind: "offline", retryInMs: 5000 });
    expect(autosave.hasUnsaved()).toBe(true);

    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(2);
    expect(last().kind).toBe("saved");
  });

  it("un rechazo del servidor no se reintenta hasta el próximo cambio", async () => {
    const save = vi.fn(async () => ({ ok: false as const, error: "Formato inválido" }));
    const { autosave, last } = setup(save);

    autosave.notify("a");
    await vi.advanceTimersByTimeAsync(1500);
    expect(last()).toEqual({ kind: "error", message: "Formato inválido" });
    await vi.advanceTimersByTimeAsync(20000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("flush guarda ya lo pendiente y dispose cancela", async () => {
    const save = vi.fn(async () => ({ ok: true as const }));
    const { autosave } = setup(save);

    autosave.notify("a");
    await autosave.flush();
    expect(save).toHaveBeenCalledWith("a");

    autosave.notify("b");
    autosave.dispose();
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
    // flush sin cambios no guarda
    await autosave.flush();
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe("autosaveLabel", () => {
  const t0 = 1_000_000;
  it("describe cada estado", () => {
    expect(autosaveLabel({ kind: "idle" }, t0)).toBe("Sin cambios");
    expect(autosaveLabel({ kind: "pending" }, t0)).toBe("Cambios sin guardar");
    expect(autosaveLabel({ kind: "saving" }, t0)).toBe("Guardando…");
    expect(autosaveLabel({ kind: "saved", at: t0 }, t0 + 2000)).toBe("✓ Guardado");
    expect(autosaveLabel({ kind: "saved", at: t0 }, t0 + 12_000)).toBe("✓ Guardado hace 12 s");
    expect(autosaveLabel({ kind: "saved", at: t0 }, t0 + 125_000)).toBe("✓ Guardado hace 2 min");
    expect(autosaveLabel({ kind: "offline", retryInMs: 5000 }, t0)).toBe("Sin conexión: se reintenta");
    expect(autosaveLabel({ kind: "error", message: "x" }, t0)).toBe("No se pudo guardar: x");
  });
});
