import { describe, expect, it } from "vitest";

import {
  distributeSelection,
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

  it("al llegar a un mínimo, se frena la escala de todo el conjunto", () => {
    const next = scaleSelection(objects, ["a"], frame, { x: 0, y: 0, w: 20, h: 5 });
    const a = next.find((o) => o.id === "a");
    expect(a?.w).toBeGreaterThanOrEqual(24);
    expect(a?.h).toBeGreaterThanOrEqual(24);
    expect(a?.fontSize).toBe(8);
  });

  it("un objeto de 200 × 100 girado 90° tiene marco de 100 × 200 con el mismo centro", () => {
    const girado = [objeto("g", { x: 100, y: 100, w: 200, h: 100, rotation: 90 })];
    const marco = selectionFrame(girado, ["g"]);
    expect(marco).toEqual({ x: 150, y: 50, w: 100, h: 200 });
    expect(marco && marco.x + marco.w / 2).toBe(200);
    expect(marco && marco.y + marco.h / 2).toBe(150);
  });
});

describe("distributeSelection", () => {
  it("deja el mismo espacio entre objetos y las puntas quietas (ejemplo exacto pedido)", () => {
    const objects = [
      objeto("a", { x: 0, w: 100 }),
      objeto("b", { x: 120, w: 200 }),
      objeto("c", { x: 550, w: 50 }),
    ];
    const next = distributeSelection(objects, ["a", "b", "c"], "x");
    expect(next.find((o) => o.id === "a")?.x).toBe(0);
    expect(next.find((o) => o.id === "b")?.x).toBe(225);
    expect(next.find((o) => o.id === "c")?.x).toBe(550);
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
