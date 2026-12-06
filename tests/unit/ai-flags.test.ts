import { afterEach, describe, expect, it, vi } from "vitest";

import {
  aiApiKey,
  aiAssistantMode,
  aiAssistantReady,
  aiBaseUrl,
  aiEnabled,
  aiModel,
  aiProvider,
  aiRealReady,
  aiTimeoutMs,
} from "@/lib/env";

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

  it("acepta mock y openai; cualquier otro proveedor queda deshabilitado", () => {
    vi.stubEnv("AI_PROVIDER", "");
    expect(aiProvider()).toBe("mock");

    vi.stubEnv("AI_PROVIDER", "mock");
    expect(aiProvider()).toBe("mock");

    vi.stubEnv("AI_PROVIDER", "openai");
    expect(aiProvider()).toBe("openai");

    vi.stubEnv("AI_PROVIDER", "otro");
    expect(aiProvider()).toBe("none");
  });

  it("solo considera lista la IA real con clave configurada", () => {
    vi.stubEnv("AI_PROVIDER", "openai");
    vi.stubEnv("AI_API_KEY", "");
    expect(aiApiKey()).toBeNull();
    expect(aiRealReady()).toBe(false);
    expect(aiAssistantMode()).toBe("mock");

    vi.stubEnv("AI_API_KEY", "  sk-prueba  ");
    expect(aiApiKey()).toBe("sk-prueba");
    expect(aiRealReady()).toBe(true);
    expect(aiAssistantMode()).toBe("openai");
  });

  it("el panel sigue disponible con openai sin clave usando el motor local", () => {
    vi.stubEnv("AI_ENABLED", "true");
    vi.stubEnv("AI_PROVIDER", "openai");
    vi.stubEnv("AI_API_KEY", "");
    expect(aiAssistantReady()).toBe(true);

    vi.stubEnv("AI_PROVIDER", "otro");
    expect(aiAssistantReady()).toBe(false);

    vi.stubEnv("AI_PROVIDER", "mock");
    expect(aiAssistantReady()).toBe(true);
  });

  it("usa valores por defecto acotados para modelo, timeout y URL", () => {
    vi.stubEnv("AI_MODEL", "");
    vi.stubEnv("AI_TIMEOUT_MS", "");
    vi.stubEnv("AI_BASE_URL", "");
    expect(aiModel()).toBe("gpt-4.1-mini");
    expect(aiTimeoutMs()).toBe(12_000);
    expect(aiBaseUrl()).toBe("https://api.openai.com/v1");

    vi.stubEnv("AI_MODEL", "modelo-prueba");
    vi.stubEnv("AI_TIMEOUT_MS", "50");
    vi.stubEnv("AI_BASE_URL", "https://gateway.local/v1/");
    expect(aiModel()).toBe("modelo-prueba");
    expect(aiTimeoutMs()).toBe(1_000);
    expect(aiBaseUrl()).toBe("https://gateway.local/v1");

    vi.stubEnv("AI_TIMEOUT_MS", "999999");
    expect(aiTimeoutMs()).toBe(30_000);
  });
});
