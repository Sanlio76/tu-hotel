import { describe, expect, it } from "vitest";

import { COALESCE_MS, HISTORY_LIMIT, continuousKey } from "@/lib/editor-history";
import type { CanvasObject, WebsiteContent } from "@/lib/website";

function object(overrides: Partial<CanvasObject> = {}): CanvasObject {
  return {
    id: "o-1",
    type: "text",
    x: 80,
    y: 80,
    w: 320,
    h: 80,
    text: "Hola",
    ...overrides,
  };
}

function content(objects: CanvasObject[] = [object()]): WebsiteContent {
  return {
    theme: {
      primary: "#134e48",
      accent: "#b98a2e",
      background: "#f8f4eb",
      text: "#22302c",
      font: "system-ui, sans-serif",
    },
    canvas: {
      width: 1200,
      height: 1900,
      background: "#f8f4eb",
      objects,
    },
  };
}

describe("continuousKey", () => {
  it("mantiene la ventana y el límite del historial", () => {
    expect(COALESCE_MS).toBe(400);
    expect(HISTORY_LIMIT).toBe(60);
  });

  it("devuelve null si no cambió nada o si es el mismo objeto", () => {
    const original = content();
    expect(continuousKey(original, original)).toBeNull();

    const copia = structuredClone(original);
    expect(continuousKey(original, copia)).toBeNull();
  });

  it("identifica mover y redimensionar como cambios continuos", () => {
    const original = content();
    const movido = content([object({ x: 100 })]);
    const redimensionado = content([object({ w: 400 })]);

    expect(continuousKey(original, movido)).toBe("objs:o-1:x");
    expect(continuousKey(original, redimensionado)).toBe("objs:o-1:w");
  });

  it("identifica tipear y cambiar el tamaño de fuente", () => {
    const original = content();
    const cambiado = content([object({ text: "Hola mundo", fontSize: 32 })]);

    expect(continuousKey(original, cambiado)).toBe("objs:o-1:fontSize,text");
  });

  it("identifica cambios continuos en trazos libres", () => {
    const original = content([
      object({ type: "path", pts: [{ x: 0, y: 0 }, { x: 10, y: 10 }], d: "M 0 0 L 10 10" }),
    ]);
    const cambiado = content([
      object({
        type: "path",
        pts: [{ x: 0, y: 0 }, { x: 20, y: 10 }],
        d: "M 0 0 L 20 10",
      }),
    ]);

    expect(continuousKey(original, cambiado)).toBe("objs:o-1:d,pts");
  });

  it("combina tema, fondo y objetos en una sola clave", () => {
    const original = content();
    const cambiado = content([object({ y: 120 })]);
    cambiado.theme.primary = "#000000";
    cambiado.canvas.background = "#ffffff";

    expect(continuousKey(original, cambiado)).toBe(
      "theme.primary|canvas.background|objs:o-1:y",
    );
  });

  it("ordena ids y campos para que dos cambios equivalentes generen la misma clave", () => {
    const original = content([
      object({ id: "b", x: 10 }),
      object({ id: "a", y: 20, text: "Otro" }),
    ]);
    const cambiado = content([
      object({ id: "b", x: 40 }),
      object({ id: "a", y: 30, text: "Otro texto" }),
    ]);

    expect(continuousKey(original, cambiado)).toBe("objs:a,b:text,x,y");
  });

  it("considera no continuo un cambio de propiedad puntual", () => {
    const original = content();
    expect(continuousKey(original, content([object({ align: "center" })]))).toBeNull();
    expect(continuousKey(original, content([object({ locked: true })]))).toBeNull();
    expect(continuousKey(original, content([object({ groupId: "g-1" })]))).toBeNull();
    expect(continuousKey(original, content([object({ bold: true })]))).toBeNull();
  });

  it("considera no continuo crear, borrar o reordenar objetos", () => {
    const original = content([object({ id: "a" }), object({ id: "b", y: 200 })]);

    expect(continuousKey(original, content([object({ id: "a" })]))).toBeNull();
    expect(
      continuousKey(original, content([object({ id: "a" }), object({ id: "b", y: 200 }), object({ id: "c" })])),
    ).toBeNull();
    expect(
      continuousKey(original, content([object({ id: "b", y: 200 }), object({ id: "a" })])),
    ).toBeNull();
  });

  it("considera no continuo cambiar el tamaño del lienzo", () => {
    const original = content();
    const cambiado = content([object({ x: 100 })]);
    cambiado.canvas.width = 1300;

    expect(continuousKey(original, cambiado)).toBeNull();
  });
});
