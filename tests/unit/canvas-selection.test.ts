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
    const chico = scaleSelection(objects, ["a"], frame, { x: 0, y: 0, w: 20, h: 5 }, { mode: "corners", handle: "se" });
    expect(chico.find((o) => o.id === "a")?.fontSize).toBe(10);
    const enorme = scaleSelection(objects, ["a"], frame, { x: 0, y: 0, w: 200000, h: 50000 }, { mode: "corners", handle: "se" });
    expect(enorme.find((o) => o.id === "a")?.fontSize).toBe(2000);
  });

  it("al llegar a un mínimo, se frena la escala de todo el conjunto sin deformar", () => {
    const next = scaleSelection(objects, ["a", "b"], frame, { x: 0, y: 0, w: 20, h: 5 }, { mode: "corners", handle: "se" });
    const a = next.find((o) => o.id === "a");
    expect(a?.w).toBeGreaterThanOrEqual(24);
    expect(a?.h).toBeGreaterThanOrEqual(24);
    expect(a?.fontSize).toBeGreaterThanOrEqual(8);
  });

  it("ejemplo pedido: foto 400×300 y texto 400×40 con letra 30, pedir 0,4 frena a 0,6", () => {
    const conjunto = [
      objeto("foto", { x: 0, y: 0, w: 400, h: 300, type: "image" }),
      objeto("texto", { x: 0, y: 260, w: 400, h: 40, fontSize: 30 }),
    ];
    const marco = { x: 0, y: 0, w: 400, h: 300 };
    const next = scaleSelection(conjunto, ["foto", "texto"], marco, { x: 0, y: 0, w: 160, h: 120 }, { mode: "corners", handle: "se" });
    expect(next.find((o) => o.id === "foto")).toMatchObject({ w: 240, h: 180 });
    expect(next.find((o) => o.id === "texto")).toMatchObject({ w: 240, h: 24, fontSize: 18 });
  });

  it("una medida ya menor a 24 no frena ni sube a 24: escala con el resto (mínimo 1 px)", () => {
    const conjunto = [
      objeto("foto", { x: 0, y: 0, w: 400, h: 300, type: "image" }),
      objeto("linea", { x: 0, y: 310, w: 400, h: 4, type: "shape", shape: "line" }),
    ];
    const marco = { x: 0, y: 0, w: 400, h: 314 };
    const next = scaleSelection(conjunto, ["foto", "linea"], marco, { x: 0, y: 0, w: 404, h: 317.14 }, { mode: "corners", handle: "se" });
    expect(next.find((o) => o.id === "foto")?.w).toBeCloseTo(404);
    expect(next.find((o) => o.id === "foto")?.h).toBeCloseTo(303);
    expect(next.find((o) => o.id === "linea")?.w).toBeCloseTo(404);
    expect(next.find((o) => o.id === "linea")?.h).toBeCloseTo(4.04);
  });

  it("en los lados frena solo el eje estirado y la letra no cambia", () => {
    const conjunto = [
      objeto("foto", { x: 0, y: 0, w: 400, h: 300, type: "image" }),
      objeto("texto", { x: 0, y: 260, w: 400, h: 40, fontSize: 30 }),
    ];
    const marco = { x: 0, y: 0, w: 400, h: 300 };
    const next = scaleSelection(conjunto, ["foto", "texto"], marco, { x: 0, y: 0, w: 160, h: 300 }, { mode: "x", handle: "e", scaleFont: false });
    // Solo frena el eje estirado por los anchos (400 → 0,4 no baja de 24); el alto y la letra quedan.
    expect(next.find((o) => o.id === "foto")).toMatchObject({ w: 160, h: 300 });
    expect(next.find((o) => o.id === "texto")).toMatchObject({ w: 160, h: 40, fontSize: 30 });
  });

  it("el borde opuesto queda fijo también cuando frena", () => {
    const conjunto = [
      objeto("foto", { x: 0, y: 0, w: 400, h: 300, type: "image" }),
      objeto("texto", { x: 0, y: 260, w: 400, h: 40, fontSize: 30 }),
    ];
    const marco = { x: 0, y: 0, w: 400, h: 300 };
    // Arrastrar la esquina noroeste: el borde derecho/inferior no se mueve.
    const next = scaleSelection(conjunto, ["foto", "texto"], marco, { x: 240, y: 180, w: 160, h: 120 }, { mode: "corners", handle: "nw" });
    const foto = next.find((o) => o.id === "foto");
    expect(foto?.x).toBe(160);
    expect(foto?.x).toBeDefined();
    expect((foto?.x ?? 0) + (foto?.w ?? 0)).toBe(400);
    expect((foto?.y ?? 0) + (foto?.h ?? 0)).toBe(300);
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

  it("no cuenta los objetos ocultos", () => {
    const objects = [
      objeto("a", { x: 0, w: 100 }),
      objeto("oculto", { x: 150, w: 100, hidden: true }),
      objeto("b", { x: 300, w: 200 }),
      objeto("c", { x: 600, w: 50 }),
    ];
    const next = distributeSelection(objects, ["a", "oculto", "b", "c"], "x");
    expect(next.find((o) => o.id === "b")?.x).toBe(250);
    expect(next.find((o) => o.id === "oculto")?.x).toBe(150);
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
