import { describe, expect, it } from "vitest";

import { buildMobileStack, type MobileGroup } from "@/lib/site-mobile";
import type { CanvasObject } from "@/lib/website-model";

function obj(partial: Partial<CanvasObject> & Pick<CanvasObject, "id" | "type">): CanvasObject {
  return {
    x: 0,
    y: 0,
    w: 100,
    h: 50,
    ...partial,
  } as CanvasObject;
}

function ids(groups: MobileGroup[]): string[] {
  return groups.map((g) => (g.kind === "single" ? g.object.id : g.background.id));
}

describe("buildMobileStack", () => {
  it("ordena por y y luego x cuando no hay orden manual", () => {
    const groups = buildMobileStack([
      obj({ id: "b", type: "text", y: 200, x: 0 }),
      obj({ id: "a", type: "text", y: 0, x: 50 }),
      obj({ id: "c", type: "text", y: 200, x: 10 }),
    ]);
    expect(ids(groups)).toEqual(["a", "b", "c"]);
  });

  it("el orden manual va primero y respeta mobileOrder", () => {
    const groups = buildMobileStack([
      obj({ id: "auto", type: "text", y: 0 }),
      obj({ id: "third", type: "text", y: 10, mobileOrder: 3 }),
      obj({ id: "first", type: "text", y: 90, mobileOrder: 1 }),
    ]);
    expect(ids(groups)).toEqual(["first", "third", "auto"]);
  });

  it("oculta los objetos con mobileHidden", () => {
    const groups = buildMobileStack([
      obj({ id: "visible", type: "text" }),
      obj({ id: "hidden", type: "image", mobileHidden: true }),
    ]);
    expect(ids(groups)).toEqual(["visible"]);
  });

  it("agrupa el texto contenido en una imagen como overlay", () => {
    const groups = buildMobileStack([
      obj({ id: "img", type: "image", x: 0, y: 0, w: 400, h: 300 }),
      obj({ id: "caption", type: "text", x: 20, y: 240, w: 200, h: 40 }),
      obj({ id: "after", type: "text", y: 400 }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({
      kind: "overlay",
      background: { id: "img" },
      texts: [{ id: "caption" }],
    });
    expect(groups[1]).toMatchObject({ kind: "single", object: { id: "after" } });
  });

  it("un texto que solo se solapa parcialmente NO se agrupa", () => {
    const groups = buildMobileStack([
      obj({ id: "img", type: "image", x: 0, y: 0, w: 200, h: 100 }),
      obj({ id: "half", type: "text", x: 150, y: 50, w: 200, h: 40 }),
    ]);
    expect(groups.every((g) => g.kind === "single")).toBe(true);
    expect(ids(groups)).toEqual(["img", "half"]);
  });

  it("las formas decorativas solas se ocultan por defecto en celular", () => {
    const groups = buildMobileStack([
      obj({ id: "deco", type: "shape", shape: "rect", y: 0 }),
      obj({ id: "txt", type: "text", y: 10 }),
    ]);
    expect(ids(groups)).toEqual(["txt"]);
  });

  it("una forma se muestra si el usuario la activa (mobileHidden=false o mobileOrder)", () => {
    const groups = buildMobileStack([
      obj({ id: "deco-off", type: "shape", shape: "ellipse", y: 0, mobileHidden: false }),
      obj({ id: "deco-ordered", type: "shape", shape: "rect", y: 10, mobileOrder: 5 }),
      obj({ id: "txt", type: "text", y: 20 }),
    ]);
    // El orden manual va primero; la forma activada por mobileHidden=false sigue por posición.
    expect(ids(groups)).toEqual(["deco-ordered", "deco-off", "txt"]);
  });

  it("una forma que contiene texto entra como fondo del grupo", () => {
    const groups = buildMobileStack([
      obj({ id: "card", type: "shape", shape: "rect", x: 0, y: 0, w: 300, h: 200 }),
      obj({ id: "label", type: "text", x: 10, y: 10, w: 100, h: 30 }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      kind: "overlay",
      background: { id: "card" },
      texts: [{ id: "label" }],
    });
  });
});
