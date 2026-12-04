import { afterEach, describe, expect, it, vi } from "vitest";

import { aiAssistantReady, aiEnabled, aiProvider } from "@/lib/env";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("interruptor del asistente", () => {
  it("respeta AI_ENABLED=true y false por encima del entorno", () => {
    vi.stubEnv("AI_ENABLED", "true");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_ENV", "production");
    expect(aiEnabled()).toBe(true);

    vi.stubEnv("AI_ENABLED", "false");
    vi.stubEnv("NODE_ENV", "development");
    expect(aiEnabled()).toBe(false);
  });

  it("sin la variable queda activo en desarrollo y staging", () => {
    vi.stubEnv("AI_ENABLED", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(aiEnabled()).toBe(true);

    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_ENV", "staging");
    expect(aiEnabled()).toBe(true);
  });

  it("sin la variable queda apagado en la build de producción", () => {
    vi.stubEnv("AI_ENABLED", "");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_ENV", "production");
    expect(aiEnabled()).toBe(false);

    vi.stubEnv("APP_ENV", "");
    expect(aiEnabled()).toBe(false);
  });

  it("acepta solo el proveedor mock", () => {
    vi.stubEnv("AI_PROVIDER", "");
    expect(aiProvider()).toBe("mock");

    vi.stubEnv("AI_PROVIDER", "mock");
    expect(aiProvider()).toBe("mock");

    vi.stubEnv("AI_PROVIDER", "openai");
    expect(aiProvider()).toBe("none");
  });

  it("no habilita el panel si el proveedor no está implementado", () => {
    vi.stubEnv("AI_ENABLED", "true");
    vi.stubEnv("AI_PROVIDER", "openai");
    expect(aiAssistantReady()).toBe(false);

    vi.stubEnv("AI_PROVIDER", "mock");
    expect(aiAssistantReady()).toBe(true);
  });
});
