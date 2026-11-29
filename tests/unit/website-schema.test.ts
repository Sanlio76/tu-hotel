import { describe, expect, it } from "vitest";

import { SITE_TEMPLATES } from "@/lib/site-templates";
import { websiteContentSchema } from "@/lib/website-schema";

function contenido(objeto: Record<string, unknown>) {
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
      objects: [objeto],
    },
  };
}

const basico = {
  id: "o-1",
  type: "text",
  x: 80,
  y: 80,
  w: 820,
  h: 90,
  text: "Hotel Demo",
};

describe("websiteContentSchema", () => {
  it("acepta las cuatro plantillas del editor", () => {
    for (const plantilla of SITE_TEMPLATES) {
      const resultado = websiteContentSchema.safeParse({
        theme: plantilla.theme,
        canvas: plantilla.canvas,
      });
      expect(resultado.success, plantilla.id).toBe(true);
    }
  });

  it("acepta campos opcionales de paths y bloqueo", () => {
    expect(
      websiteContentSchema.safeParse(
        contenido({
          ...basico,
          type: "path",
          locked: true,
          groupId: "g-1",
          d: "M 0 0 C 10 20 30 40 50 60 Z",
          pts: [{ x: 0, y: 0 }, { x: 50, y: 60, c1x: 10, c1y: 20 }],
          fill: "none",
          stroke: "#134e48",
        }),
      ).success,
    ).toBe(true);
  });

  it("rechaza tipo de objeto desconocido", () => {
    expect(websiteContentSchema.safeParse(contenido({ ...basico, type: "script" })).success).toBe(false);
  });

  it("rechaza coordenadas no numéricas", () => {
    expect(websiteContentSchema.safeParse(contenido({ ...basico, x: "80" })).success).toBe(false);
  });

  it("rechaza URL javascript: en una imagen", () => {
    expect(
      websiteContentSchema.safeParse(
        contenido({ ...basico, type: "image", url: "javascript:alert(1)" }),
      ).success,
    ).toBe(false);
  });

  it("rechaza delimitadores en colores", () => {
    expect(
      websiteContentSchema.safeParse(contenido({ ...basico, color: "red; background: url(x)" })).success,
    ).toBe(false);
  });

  it("rechaza datos de path fuera del alfabeto SVG", () => {
    expect(websiteContentSchema.safeParse(contenido({ ...basico, d: "M 0 0 <script>" })).success).toBe(false);
  });
});
