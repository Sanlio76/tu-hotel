import { describe, expect, it } from "vitest";

import {
  isCurveNode,
  pathFromPoints,
  pathScale,
  pointOnSegment,
  pointsFromPathData,
  round,
  splitSegment,
} from "@/lib/canvas-geometry";
import type { CanvasObject } from "@/lib/website";

describe("round", () => {
  it("redondea a dos decimales", () => {
    expect(round(1.234)).toBe(1.23);
    expect(round(1.235)).toBe(1.24);
    expect(round(-1.234)).toBe(-1.23);
  });
});

describe("pathFromPoints", () => {
  it("devuelve una cadena vacía sin puntos", () => {
    expect(pathFromPoints([], false)).toBe("");
  });

  it("construye una polilínea abierta", () => {
    expect(
      pathFromPoints(
        [
          { x: 0, y: 0 },
          { x: 10, y: 20 },
          { x: 20, y: 0 },
        ],
        false,
      ),
    ).toBe("M 0 0 L 10 20 L 20 0");
  });

  it("cierra el trazo y agrega Z", () => {
    expect(
      pathFromPoints(
        [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
          { x: 10, y: 10 },
        ],
        true,
      ),
    ).toBe("M 0 0 L 10 0 L 10 10 L 0 0 Z");
  });

  it("usa curvas C cuando hay manejadores", () => {
    expect(
      pathFromPoints(
        [
          { x: 0, y: 0, c2x: 5, c2y: 0 },
          { x: 10, y: 10, c1x: 5, c1y: 10 },
        ],
        false,
      ),
    ).toBe("M 0 0 C 5 0 5 10 10 10");
  });

  it("redondea las coordenadas guardadas en el SVG", () => {
    expect(pathFromPoints([{ x: 0, y: 0 }, { x: 10.006, y: 20.004 }], false)).toBe(
      "M 0 0 L 10.01 20",
    );
  });
});

describe("pointsFromPathData", () => {
  it("recupera los puntos de una curva abierta y vuelve al mismo d", () => {
    const parsed = pointsFromPathData("M 0 0 C 5 0 5 10 10 10 L 20 10");
    expect(parsed?.closed).toBe(false);
    expect(parsed?.pts).toEqual([
      { x: 0, y: 0, c2x: 5, c2y: 0 },
      { x: 10, y: 10, c1x: 5, c1y: 10 },
      { x: 20, y: 10 },
    ]);
    expect(parsed && pathFromPoints(parsed.pts, parsed.closed)).toBe("M 0 0 C 5 0 5 10 10 10 L 20 10");
  });

  it("recupera un trazo cerrado sin duplicar el punto inicial", () => {
    const parsed = pointsFromPathData("M 0 0 L 10 0 L 10 10 L 0 0 Z");
    expect(parsed).toEqual({
      closed: true,
      pts: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
    });
  });

  it("soporta relativos, H/V y Q", () => {
    const parsed = pointsFromPathData("m 10 10 h 20 v 20 q 15 0 30 0 z");
    expect(parsed?.closed).toBe(true);
    expect(parsed?.pts).toHaveLength(4);
    expect(parsed?.pts[0]).toEqual({ x: 10, y: 10 });
    expect(parsed?.pts[3].x).toBe(60);
    expect(parsed?.pts[3].y).toBe(30);
  });

  it("devuelve null ante arcos, subrutas múltiples o datos inválidos", () => {
    expect(pointsFromPathData("M 0 0 A 5 5 0 0 1 10 10")).toBeNull();
    expect(pointsFromPathData("M 0 0 L 10 10 M 20 20 L 30 30")).toBeNull();
    expect(pointsFromPathData("")).toBeNull();
    expect(pointsFromPathData("L 10 10")).toBeNull();
  });
});

describe("pointOnSegment", () => {
  it("calcula el punto medio de un segmento recto", () => {
    expect(pointOnSegment({ x: 0, y: 0 }, { x: 10, y: 20 }, 0.5)).toEqual({
      x: 5,
      y: 10,
    });
  });

  it("respeta los manejadores bézier", () => {
    expect(
      pointOnSegment(
        { x: 0, y: 0, c2x: 10, c2y: 0 },
        { x: 20, y: 0, c1x: 10, c1y: 0 },
        0.5,
      ),
    ).toEqual({ x: 10, y: 0 });
  });

  it("devuelve los extremos en t=0 y t=1", () => {
    const a = { x: 2, y: 3 };
    const b = { x: 20, y: 30 };
    expect(pointOnSegment(a, b, 0)).toEqual({ x: 2, y: 3 });
    expect(pointOnSegment(a, b, 1)).toEqual({ x: 20, y: 30 });
  });
});

describe("splitSegment", () => {
  it("divide un segmento recto conservando los extremos", () => {
    const { mid, a2, b2 } = splitSegment({ x: 0, y: 0 }, { x: 10, y: 0 }, 0.5);

    expect(mid).toEqual({ x: 5, y: 0 });
    expect(a2).toEqual({ x: 0, y: 0 });
    expect(b2).toEqual({ x: 10, y: 0 });
    expect(isCurveNode(mid)).toBe(false);
  });

  it("divide una curva de Casteljau conservando su forma", () => {
    const { mid, a2, b2 } = splitSegment(
      { x: 0, y: 0, c2x: 10, c2y: 0 },
      { x: 20, y: 0, c1x: 10, c1y: 0 },
      0.5,
    );

    expect(mid).toEqual({ x: 10, y: 0, c1x: 7.5, c1y: 0, c2x: 12.5, c2y: 0 });
    expect(a2.c2x).toBe(5);
    expect(b2.c1x).toBe(15);
    expect(isCurveNode(mid)).toBe(true);
  });
});

describe("isCurveNode", () => {
  it("detecta cualquier manejador", () => {
    expect(isCurveNode({ x: 0, y: 0 })).toBe(false);
    expect(isCurveNode({ x: 0, y: 0, c1x: 1 })).toBe(true);
    expect(isCurveNode({ x: 0, y: 0, c2y: 1 })).toBe(true);
  });
});

describe("pathScale", () => {
  it("usa la caja base para calcular la escala del trazo", () => {
    const obj = {
      id: "p",
      type: "path",
      x: 0,
      y: 0,
      w: 200,
      h: 100,
      baseW: 100,
      baseH: 50,
    } as CanvasObject;

    expect(pathScale(obj)).toEqual({ sx: 2, sy: 2 });
  });

  it("usa el tamaño actual si no hay caja base y evita dividir por cero", () => {
    const obj = {
      id: "p",
      type: "path",
      x: 0,
      y: 0,
      w: 200,
      h: 100,
    } as CanvasObject;
    expect(pathScale(obj)).toEqual({ sx: 1, sy: 1 });

    const zero = { ...obj, baseW: 0, baseH: 0 } as CanvasObject;
    expect(pathScale(zero)).toEqual({ sx: 200, sy: 100 });
  });
});
