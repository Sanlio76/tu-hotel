import { describe, expect, it } from "vitest";

import {
  activeTextStyle,
  buttonPaint,
  imageCorner,
  imageFit,
  imagesMissingAlt,
  missingAltMessage,
  textStylePatch,
} from "@/lib/site-object-style";
import { SITE_TEMPLATES } from "@/lib/site-templates";
import { websiteContentSchema } from "@/lib/website-schema";
import type { CanvasObject, WebsiteContent } from "@/lib/website-model";

const theme = {
  primary: "#134e48",
  accent: "#b98a2e",
  background: "#f8f4eb",
  text: "#22302c",
  font: "system-ui, sans-serif",
};

function imagen(id: string, alt?: string): CanvasObject {
  return { id, type: "image", x: 0, y: 0, w: 100, h: 80, url: "/foto.jpg", alt };
}

describe("estilos de texto", () => {
  it("cada estilo fija tamaño y negrita, y se reconoce de vuelta", () => {
    expect(textStylePatch("title")).toEqual({ fontSize: 48, bold: true });
    expect(textStylePatch("detail")).toEqual({ fontSize: 13, bold: false });
    for (const id of ["title", "subtitle", "paragraph", "detail"] as const) {
      expect(activeTextStyle(textStylePatch(id))).toBe(id);
    }
  });

  it("un tamaño a mano no coincide con ningún estilo", () => {
    expect(activeTextStyle({ fontSize: 31, bold: true })).toBeNull();
    expect(activeTextStyle({ fontSize: 48 })).toBeNull();
  });
});

describe("imágenes", () => {
  it("recorte: llenar por defecto, entera solo si se elige", () => {
    expect(imageFit({})).toBe("cover");
    expect(imageFit({ fit: "contain" })).toBe("contain");
  });

  it("esquinas: sin radio son rectas; un radio a mano no marca ninguna opción", () => {
    expect(imageCorner(undefined)).toBe("square");
    expect(imageCorner(12)).toBe("soft");
    expect(imageCorner(32)).toBe("round");
    expect(imageCorner(7)).toBeNull();
  });

  it("lista las imágenes con foto y sin descripción, en todas las páginas", () => {
    const content: WebsiteContent = {
      theme,
      siteType: "multi",
      canvas: { width: 1000, height: 1000, background: "#fff", objects: [] },
      pages: [
        {
          slug: "inicio",
          title: "Inicio",
          canvas: { width: 1000, height: 1000, background: "#fff", objects: [imagen("a", "Pileta"), imagen("b", "  ")] },
        },
        {
          slug: "habitaciones",
          title: "Habitaciones",
          canvas: {
            width: 1000,
            height: 1000,
            background: "#fff",
            objects: [imagen("c"), { ...imagen("d"), url: undefined }],
          },
        },
      ],
    };
    expect(imagesMissingAlt(content)).toEqual([
      { pageIndex: 0, pageTitle: "Inicio", id: "b" },
      { pageIndex: 1, pageTitle: "Habitaciones", id: "c" },
    ]);
    expect(missingAltMessage(1)).toMatch(/1 imagen:/);
    expect(missingAltMessage(2)).toMatch(/2 imágenes/);
  });

  it("las plantillas del editor se pueden publicar tal cual (todas sus fotos tienen descripción)", () => {
    for (const template of SITE_TEMPLATES) {
      expect(imagesMissingAlt({ theme: template.theme, canvas: template.canvas })).toEqual([]);
    }
  });
});

describe("botones", () => {
  it("lleno usa el fondo o el color principal; borde y texto quedan transparentes", () => {
    expect(buttonPaint({}, "#134e48")).toEqual({
      background: "#134e48",
      color: "#ffffff",
      border: "none",
      textDecoration: "none",
    });
    expect(buttonPaint({ variant: "outline", fill: "#b98a2e" }, "#134e48")).toEqual({
      background: "transparent",
      color: "#b98a2e",
      border: "2px solid #b98a2e",
      textDecoration: "none",
    });
    expect(buttonPaint({ variant: "text", fill: "none" }, "#134e48")).toMatchObject({
      background: "transparent",
      color: "#134e48",
      textDecoration: "underline",
    });
  });
});

describe("esquema", () => {
  const base = (objeto: Record<string, unknown>) => ({
    theme,
    canvas: { width: 1000, height: 1000, background: "#fff", objects: [objeto] },
  });

  it("acepta recorte de imagen y aspecto de botón válidos", () => {
    expect(websiteContentSchema.safeParse(base({ ...imagen("a", "x"), fit: "contain" })).success).toBe(true);
    expect(
      websiteContentSchema.safeParse(
        base({ id: "b", type: "button", x: 0, y: 0, w: 200, h: 50, variant: "outline" }),
      ).success,
    ).toBe(true);
  });

  it("rechaza valores desconocidos", () => {
    expect(websiteContentSchema.safeParse(base({ ...imagen("a", "x"), fit: "stretch" })).success).toBe(false);
    expect(
      websiteContentSchema.safeParse(
        base({ id: "b", type: "button", x: 0, y: 0, w: 200, h: 50, variant: "ghost" }),
      ).success,
    ).toBe(false);
  });
});
