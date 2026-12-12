import { describe, expect, it } from "vitest";

import {
  BOARD_GAP,
  boardFrames,
  boardPositions,
  clampBoardZoom,
  fitBoard,
  movePageOnBoard,
  nextBoardPosition,
  visibleFrameSlugs,
} from "@/lib/website-board";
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

describe("boardFrames / fitBoard / visibleFrameSlugs", () => {
  const pages = [pagina("a", 1000), pagina("b", 1000)];

  it("boardFrames usa el tamaño del lienzo de cada página", () => {
    expect(boardFrames(pages).get("b")).toEqual({ x: 1080, y: 0, w: 1000, h: 1600 });
  });

  it("fitBoard centra todas las páginas dentro del visor", () => {
    const frames = [...boardFrames(pages).values()];
    const view = fitBoard(frames, { w: 1000, h: 800 }, 40);
    // ancho total 2080 en 920 disponibles (0,442); alto 1600 en 720 (0,45) → manda el ancho
    expect(view.zoom).toBeCloseTo(920 / 2080, 5);
    expect(view.x).toBeCloseTo(40, 5);
    expect(view.y).toBeCloseTo((800 - 1600 * view.zoom) / 2, 5);
  });

  it("fitBoard respeta los límites de zoom y tolera casos vacíos", () => {
    expect(fitBoard([], { w: 800, h: 600 })).toEqual({ zoom: 1, x: 48, y: 48 });
    expect(fitBoard([{ x: 0, y: 0, w: 100, h: 100 }], { w: 2000, h: 2000 }).zoom).toBe(1);
    expect(fitBoard([{ x: 0, y: 0, w: 100000, h: 100 }], { w: 800, h: 600 }).zoom).toBe(0.1);
    expect(clampBoardZoom(Number.NaN)).toBe(0.1);
  });

  it("visibleFrameSlugs devuelve solo los marcos dentro del visor", () => {
    const frames = boardFrames([pagina("a", 1000), pagina("b", 1000), pagina("c", 1000)]);
    const visibles = visibleFrameSlugs(frames, { zoom: 0.5, x: 0, y: 0 }, { w: 600, h: 400 }, 0);
    expect([...visibles]).toEqual(["a", "b"]);
    const lejos = visibleFrameSlugs(frames, { zoom: 0.5, x: -5000, y: 0 }, { w: 600, h: 400 }, 0);
    expect([...lejos]).toEqual([]);
  });
});

describe("movePageOnBoard", () => {
  it("cambia solo la página indicada, redondea y acota al rango del esquema", () => {
    const pages = [pagina("a", 1000), pagina("b", 1000)];
    const movidas = movePageOnBoard(pages, "b", { x: 10.6, y: -30000 });
    expect(movidas[0]).toBe(pages[0]);
    expect(movidas[1].board).toEqual({ x: 11, y: -20000 });
    expect(pages[1].board).toBeUndefined();
  });
});
