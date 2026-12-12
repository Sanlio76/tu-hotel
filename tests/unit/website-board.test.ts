import { describe, expect, it } from "vitest";

import { BOARD_GAP, boardPositions, nextBoardPosition } from "@/lib/website-board";
import type { WebsitePage } from "@/lib/website-model";

function pagina(slug: string, width: number, board?: { x: number; y: number }): WebsitePage {
  return {
    slug,
    title: slug,
    canvas: { width, height: 1600, background: "#fff", objects: [] },
    ...(board ? { board } : {}),
  };
}

describe("boardPositions", () => {
  it("sin board ubica las páginas en fila con 80 px de separación", () => {
    const pos = boardPositions([pagina("a", 1000), pagina("b", 1200), pagina("c", 800)]);
    expect(BOARD_GAP).toBe(80);
    expect(Object.fromEntries(pos)).toEqual({
      a: { x: 0, y: 0 },
      b: { x: 1080, y: 0 },
      c: { x: 2360, y: 0 },
    });
  });

  it("respeta las posiciones guardadas y pone las demás a su derecha", () => {
    const pos = boardPositions([
      pagina("a", 1000),
      pagina("b", 1000, { x: 500, y: 2000 }),
      pagina("c", 1000),
    ]);
    expect(pos.get("b")).toEqual({ x: 500, y: 2000 });
    expect(pos.get("a")).toEqual({ x: 1580, y: 0 });
    expect(pos.get("c")).toEqual({ x: 2660, y: 0 });
  });

  it("acepta posiciones negativas", () => {
    const pos = boardPositions([pagina("a", 1000, { x: -3000, y: -100 }), pagina("b", 1000)]);
    expect(pos.get("a")).toEqual({ x: -3000, y: -100 });
    expect(pos.get("b")).toEqual({ x: 0, y: 0 });
  });
});

describe("nextBoardPosition", () => {
  it("sin páginas empieza en el origen", () => {
    expect(nextBoardPosition([])).toEqual({ x: 0, y: 0 });
  });

  it("queda a la derecha de la página que termina más a la derecha", () => {
    expect(nextBoardPosition([pagina("a", 1000), pagina("b", 1200)])).toEqual({
      x: 2360,
      y: 0,
    });
    expect(
      nextBoardPosition([pagina("a", 1000, { x: 4000, y: 300 }), pagina("b", 1000, { x: 0, y: 0 })]),
    ).toEqual({ x: 5080, y: 300 });
  });
});
