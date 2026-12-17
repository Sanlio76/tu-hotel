import { describe, expect, it } from "vitest";

import { AppError, isForbiddenAppError } from "@/lib/errors";

describe("isForbiddenAppError (E6)", () => {
  it("detecta el AppError FORBIDDEN del servidor", () => {
    expect(isForbiddenAppError(new AppError("FORBIDDEN", "Permiso insuficiente para settings.view."))).toBe(true);
  });

  it("detecta el error serializado que llega al boundary de cliente", () => {
    const serialized = new Error("Permiso insuficiente para settings.view.");
    serialized.name = "AppError";
    (serialized as Error & { code?: string }).code = "FORBIDDEN";
    expect(isForbiddenAppError(serialized)).toBe(true);
    expect(isForbiddenAppError(new Error("Permiso insuficiente para rooms.view."))).toBe(true);
  });

  it("no confunde otros errores", () => {
    expect(isForbiddenAppError(new AppError("CONFIG", "Falta configuración"))).toBe(false);
    expect(isForbiddenAppError(new Error("Algo inesperado"))).toBe(false);
    expect(isForbiddenAppError("Permiso insuficiente")).toBe(false);
    expect(isForbiddenAppError(null)).toBe(false);
  });
});
