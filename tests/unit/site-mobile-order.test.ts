import { describe, expect, it } from "vitest";

import {
  applyMobileOrder,
  buildMobileStack,
  mobileOrderEntries,
  mobileVisibilityPatch,
  moveInList,
} from "@/lib/site-mobile";
import type { CanvasObject } from "@/lib/website-model";

function obj(partial: Partial<CanvasObject> & Pick<CanvasObject, "id" | "type">): CanvasObject {
  return { x: 0, y: 0, w: 100, h: 50, ...partial } as CanvasObject;
}

const objects: CanvasObject[] = [
  obj({ id: "titulo", type: "text", y: 0, text: "Hola" }),
  obj({ id: "foto", type: "image", y: 100, w: 600, h: 300 }),
  obj({ id: "sobre-foto", type: "text", x: 20, y: 120, text: "Sobre la foto" }),
  obj({ id: "deco", type: "shape", y: 500 }),
  obj({ id: "oculto", type: "text", y: 600, mobileHidden: true }),
];

describe("panel «Orden en celular»", () => {
  it("lista lo visible en orden de pila y después lo oculto", () => {
    const entries = mobileOrderEntries(objects);
    expect(entries.map((e) => [e.object.id, e.hidden])).toEqual([
      ["titulo", false],
      ["foto", false],
      ["deco", true],
      ["oculto", true],
    ]);
    // El texto sobre la foto viaja con su fondo.
    expect(entries[1].texts.map((t) => t.id)).toEqual(["sobre-foto"]);
  });

  it("mover una fila y aplicar el orden cambia la pila celular", () => {
    const visibles = mobileOrderEntries(objects).filter((e) => !e.hidden).map((e) => e.object.id);
    const ordered = moveInList(visibles, 1, 0);
    expect(ordered).toEqual(["foto", "titulo"]);
    const next = applyMobileOrder(objects, ordered);
    expect(next.find((o) => o.id === "foto")?.mobileOrder).toBe(10);
    expect(next.find((o) => o.id === "titulo")?.mobileOrder).toBe(20);
    const stack = buildMobileStack(next).map((g) => (g.kind === "single" ? g.object.id : g.background.id));
    expect(stack).toEqual(["foto", "titulo"]);
  });

  it("moveInList ignora índices fuera de rango", () => {
    expect(moveInList(["a", "b"], 0, 5)).toEqual(["a", "b"]);
    expect(moveInList(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });

  it("ocultar y mostrar: las formas necesitan mostrarse explícitamente", () => {
    expect(mobileVisibilityPatch(objects[0], false)).toEqual({ mobileHidden: true });
    expect(mobileVisibilityPatch(objects[0], true)).toEqual({ mobileHidden: undefined });
    expect(mobileVisibilityPatch(objects[3], true)).toEqual({ mobileHidden: false });
    const shown = objects.map((o) => (o.id === "deco" ? { ...o, ...mobileVisibilityPatch(o, true) } : o));
    expect(mobileOrderEntries(shown).find((e) => e.object.id === "deco")?.hidden).toBe(false);
  });
});
