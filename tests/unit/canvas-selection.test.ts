import { describe, expect, it } from "vitest";

import {
  rotateSelection,
  scaleSelection,
  selectionFrame,
} from "@/lib/canvas-selection";
import type { CanvasObject } from "@/lib/website-model";

function objeto(id: string, extra: Partial<CanvasObject> = {}): CanvasObject {
  return { id, type: "text", x: 0, y: 0, w: 100, h: 50, text: id, ...extra };
}

describe("selectionFrame", () => {
  it("los bloqueados y ocultos del grupo no agrandan el marco", () => {
    const objects = [
      objeto("a", { x: 10, y: 10, w: 100, h: 50 }),
      objeto("b", { x: 200, y: 20, w: 100, h: 50 }),
      objeto("bloqueado", { x: 500, y: 500, w: 100, h: 50, locked: true }),
      objeto("oculto", { x: 900, y: 900, w: 100, h: 50, hidden: true }),
      objeto("no-elegido", { x: 800, y: 0, w: 100, h: 50 }),
    ];
    expect(selectionFrame(objects, ["a", "b", "bloqueado", "oculto"])).toEqual({
      x: 10,
      y: 10,
      w: 290,
      h: 60,
    });
    expect(selectionFrame(objects, ["bloqueado", "oculto"])).toBeNull();
  });
});

describe("scaleSelection", () => {
  const objects = [
    objeto("a", { x: 0, y: 0, w: 100, h: 50, fontSize: 20 }),
    objeto("b", { x: 100, y: 0, w: 100, h: 50 }),
    objeto("bloqueado", { x: 300, y: 0, w: 100, h: 50, locked: true }),
  ];
  const frame = { x: 0, y: 0, w: 200, h: 50 };

  it("estira cada objeto en proporción al marco nuevo", () => {
    const next = scaleSelection(objects, ["a", "b", "bloqueado"], frame, { x: 0, y: 0, w: 400, h: 100 });
    expect(next.find((o) => o.id === "a")).toMatchObject({ x: 0, y: 0, w: 200, h: 100 });
    expect(next.find((o) => o.id === "b")).toMatchObject({ x: 200, y: 0, w: 200, h: 100 });
    // El bloqueado no se estira.
    expect(next.find((o) => o.id === "bloqueado")).toMatchObject({ x: 300, w: 100 });
  });

  it("volver al marco original devuelve exactamente los valores originales", () => {
    expect(scaleSelection(objects, ["a", "b"], frame, { ...frame })).toBe(objects);
  });

  it("la letra acompaña la escala respetando el mínimo y el máximo", () => {
    const chico = scaleSelection(objects, ["a"], frame, { x: 0, y: 0, w: 20, h: 5 });
    expect(chico.find((o) => o.id === "a")?.fontSize).toBe(8);
    const enorme = scaleSelection(objects, ["a"], frame, { x: 0, y: 0, w: 200000, h: 50000 });
    expect(enorme.find((o) => o.id === "a")?.fontSize).toBe(2000);
  });

  it("ningún objeto baja de 24 px", () => {
    const next = scaleSelection(objects, ["a"], frame, { x: 0, y: 0, w: 20, h: 5 });
    expect(next.find((o) => o.id === "a")?.w).toBe(24);
    expect(next.find((o) => o.id === "a")?.h).toBe(24);
  });
});

describe("rotateSelection", () => {
  const objects = [
    objeto("a", { x: 0, y: 0, w: 100, h: 100 }),
    objeto("b", { x: 100, y: 0, w: 100, h: 100 }),
    objeto("oculto", { x: 0, y: 300, w: 100, h: 100, hidden: true, rotation: 10 }),
  ];

  it("gira cada centro alrededor del centro del marco y suma el ángulo", () => {
    const next = rotateSelection(objects, ["a", "b", "oculto"], { x: 100, y: 50 }, 90);
    expect(next.find((o) => o.id === "a")).toMatchObject({ x: 50, y: -50, rotation: 90 });
    expect(next.find((o) => o.id === "b")).toMatchObject({ x: 50, y: 50, rotation: 90 });
    expect(next.find((o) => o.id === "oculto")).toMatchObject({ x: 0, y: 300, rotation: 10 });
  });

  it("ángulo 0 devuelve el mismo arreglo (valores originales exactos)", () => {
    expect(rotateSelection(objects, ["a", "b"], { x: 100, y: 50 }, 0)).toBe(objects);
  });
});
