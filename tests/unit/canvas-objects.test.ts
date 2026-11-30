import { describe, expect, it } from "vitest";

import { cloneObjects, newObjectId } from "@/lib/canvas-objects";
import type { CanvasObject } from "@/lib/website";

function object(overrides: Partial<CanvasObject> = {}): CanvasObject {
  return {
    id: "o-1",
    type: "text",
    x: 10,
    y: 20,
    w: 100,
    h: 50,
    text: "Hola",
    ...overrides,
  };
}

describe("newObjectId", () => {
  it("genera ids cortos y no vacíos", () => {
    for (let i = 0; i < 100; i++) {
      const id = newObjectId();
      expect(id.length).toBeGreaterThan(0);
      expect(id.length).toBeLessThanOrEqual(7);
      expect(id).toMatch(/^[a-z0-9]+$/);
    }
  });

  it("no repite ids en una tanda razonable", () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newObjectId()));
    expect(ids.size).toBe(1000);
  });
});

describe("cloneObjects", () => {
  it("devuelve una lista vacía si no hay objetos", () => {
    expect(cloneObjects([], 20, 20)).toEqual([]);
  });

  it("copia, desplaza y desbloquea sin mutar el original", () => {
    const source = object({
      locked: true,
      pts: [{ x: 1, y: 2 }],
    });

    const [copy] = cloneObjects([source], 20, -5);

    expect(copy.id).not.toBe(source.id);
    expect(copy.x).toBe(30);
    expect(copy.y).toBe(15);
    expect(copy.locked).toBe(false);
    expect(copy.text).toBe("Hola");

    // Es una copia profunda: mutar la copia no toca el original.
    copy.pts![0].x = 99;
    expect(source.pts![0].x).toBe(1);
    expect(source.locked).toBe(true);
  });

  it("crea un grupo nuevo para las copias de un mismo grupo", () => {
    const source = [
      object({ id: "a", groupId: "grupo-original" }),
      object({ id: "b", groupId: "grupo-original" }),
    ];

    const copies = cloneObjects(source, 20, 20);

    expect(copies[0].groupId).toBeDefined();
    expect(copies[0].groupId).toBe(copies[1].groupId);
    expect(copies[0].groupId).not.toBe("grupo-original");
  });

  it("mantiene separados los grupos distintos y no inventa grupos", () => {
    const source = [
      object({ id: "a", groupId: "g-1" }),
      object({ id: "b", groupId: "g-2" }),
      object({ id: "c" }),
    ];

    const copies = cloneObjects(source, 0, 0);

    expect(copies[0].groupId).not.toBe(copies[1].groupId);
    expect(copies[0].groupId).not.toBe("g-1");
    expect(copies[1].groupId).not.toBe("g-2");
    expect(copies[2].groupId).toBeUndefined();
  });
});
