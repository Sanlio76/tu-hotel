import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { rewriteText } from "@/lib/ai/text-provider";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function chatResponse(content: string | null, model = "gpt-4.1-mini") {
  return jsonResponse({
    model,
    choices: [{ message: { content } }],
  });
}

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("AI_PROVIDER", "openai");
  vi.stubEnv("AI_API_KEY", "sk-prueba");
  vi.stubEnv("AI_MODEL", "");
  vi.stubEnv("AI_BASE_URL", "");
  vi.stubEnv("AI_TIMEOUT_MS", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("adaptador OpenAI", () => {
  it("devuelve el texto limpio y usa el modelo configurado", async () => {
    vi.stubEnv("AI_MODEL", "modelo-prueba");
    fetchMock.mockResolvedValue(chatResponse("  Nuestras habitaciones, con vista.  ", "modelo-prueba"));

    const result = await rewriteText("polish", "nuestras   habitaciones , con vista");

    expect(result).toEqual({
      text: "Nuestras habitaciones, con vista.",
      provider: "openai",
      model: "modelo-prueba",
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-prueba");

    const body = JSON.parse(String(init.body)) as {
      model: string;
      messages: { role: string; content: string }[];
    };
    expect(body.model).toBe("modelo-prueba");
    expect(body.messages[0]?.role).toBe("system");
    expect(body.messages[1]?.content).toContain("nuestras   habitaciones , con vista");
  });

  it("quita comillas, cercas de markdown y prefijos", async () => {
    fetchMock.mockResolvedValue(
      chatResponse('```\n"Texto: Nuestras habitaciones, con vista."\n```'),
    );

    const result = await rewriteText("polish", "nuestras habitaciones con vista");
    expect(result.text).toBe("Nuestras habitaciones, con vista.");
  });

  it("rechaza sin llamar si falta la clave", async () => {
    vi.stubEnv("AI_API_KEY", "");

    await expect(rewriteText("polish", "texto")).rejects.toMatchObject({
      code: "unconfigured",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("valida el texto de entrada antes de llamar", async () => {
    await expect(rewriteText("polish", "   ")).rejects.toMatchObject({
      code: "invalid_request",
    });
    await expect(rewriteText("polish", "a".repeat(1_501))).rejects.toMatchObject({
      code: "invalid_request",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("traduce credencial rechazada, límite y error del proveedor", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "no" }, 401));
    await expect(rewriteText("polish", "texto")).rejects.toMatchObject({
      code: "unauthorized",
    });

    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "no" }, 429));
    await expect(rewriteText("polish", "texto")).rejects.toMatchObject({
      code: "rate_limit",
    });

    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "no" }, 500));
    await expect(rewriteText("polish", "texto")).rejects.toMatchObject({
      code: "upstream",
    });
  });

  it("distingue timeout de error de red", async () => {
    const timeout = new Error("abortado");
    timeout.name = "TimeoutError";
    fetchMock.mockRejectedValueOnce(timeout);
    await expect(rewriteText("polish", "texto")).rejects.toMatchObject({
      code: "timeout",
    });

    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(rewriteText("polish", "texto")).rejects.toMatchObject({
      code: "upstream",
    });
  });

  it("rechaza respuestas inválidas o vacías", async () => {
    fetchMock.mockResolvedValueOnce(new Response("no es json", { status: 200 }));
    await expect(rewriteText("polish", "texto")).rejects.toMatchObject({
      code: "invalid_response",
    });

    fetchMock.mockResolvedValueOnce(jsonResponse({ choices: [] }));
    await expect(rewriteText("polish", "texto")).rejects.toMatchObject({
      code: "invalid_response",
    });

    fetchMock.mockResolvedValueOnce(chatResponse("   "));
    await expect(rewriteText("polish", "texto")).rejects.toMatchObject({
      code: "invalid_response",
    });

    fetchMock.mockResolvedValueOnce(chatResponse("a".repeat(2_001)));
    await expect(rewriteText("polish", "texto")).rejects.toMatchObject({
      code: "invalid_response",
    });
  });

  it("respeta una URL base compatible con OpenAI", async () => {
    vi.stubEnv("AI_BASE_URL", "http://localhost:11434/v1/");
    fetchMock.mockResolvedValue(chatResponse("Texto."));

    await rewriteText("polish", "texto");

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe("http://localhost:11434/v1/chat/completions");
  });
});
