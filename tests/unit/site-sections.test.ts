import { describe, expect, it } from "vitest";

import { imagesMissingAlt } from "@/lib/site-object-style";
import {
  buildStartContent,
  isBlankSite,
  personalizeText,
} from "@/lib/site-onboarding";
import {
  SECTION_KINDS,
  buildSection,
  contentBottom,
  insertSection,
  type HotelSiteData,
} from "@/lib/site-sections";
import { SITE_TEMPLATES } from "@/lib/site-templates";
import { DEFAULT_THEME, type Canvas, type WebsiteContent } from "@/lib/website-model";
import { websiteContentSchema } from "@/lib/website-schema";

const data: HotelSiteData = {
  name: "Posada del Lago",
  whatsapp: "+54 9 11 5555-0000",
  address: "Calle Falsa 123",
  email: "hola@posada.test",
};
const empty: HotelSiteData = { name: "", whatsapp: "", address: "", email: "" };

function counter() {
  let n = 0;
  return () => `id${++n}`;
}

describe("secciones listas", () => {
  it("hay 8 secciones y todas pasan el esquema, con fotos descriptas", () => {
    expect(SECTION_KINDS).toHaveLength(8);
    for (const kind of SECTION_KINDS) {
      const built = buildSection(kind.id, DEFAULT_THEME, 1200, data, counter());
      expect(built.objects.length).toBeGreaterThan(0);
      const content: WebsiteContent = {
        theme: DEFAULT_THEME,
        canvas: { width: 1200, height: Math.max(400, built.height), background: "#fff", objects: built.objects },
      };
      expect(websiteContentSchema.safeParse(content).success, kind.id).toBe(true);
      expect(imagesMissingAlt(content), kind.id).toEqual([]);
      // Todo queda dentro de la sección.
      expect(contentBottom(built.objects)).toBeLessThanOrEqual(built.height);
    }
  });

  it("los objetos de una sección comparten grupo y tienen ids nuevos", () => {
    const built = buildSection("gallery", DEFAULT_THEME, 1200, data, counter());
    const groups = new Set(built.objects.map((o) => o.groupId));
    expect(groups.size).toBe(1);
    expect(new Set(built.objects.map((o) => o.id)).size).toBe(built.objects.length);
  });

  it("se escala al ancho del lienzo", () => {
    const wide = buildSection("hero", DEFAULT_THEME, 1200, data, counter());
    const narrow = buildSection("hero", DEFAULT_THEME, 600, data, counter());
    expect(narrow.height).toBe(wide.height / 2);
    expect(narrow.objects[0].w).toBe(600);
  });

  it("vuelca nombre y WhatsApp; sin WhatsApp no hay botón de WhatsApp", () => {
    const hero = buildSection("hero", DEFAULT_THEME, 1200, data, counter());
    expect(hero.objects.some((o) => o.text === "Posada del Lago")).toBe(true);
    const withWa = buildSection("location", DEFAULT_THEME, 1200, data, counter());
    expect(withWa.objects.find((o) => o.type === "button")).toMatchObject({ action: "whatsapp", target: "5491155550000" });
    const withoutWa = buildSection("location", DEFAULT_THEME, 1200, empty, counter());
    expect(withoutWa.objects.some((o) => o.type === "button")).toBe(false);
  });

  it("las opiniones son lugares para completar, no reseñas inventadas", () => {
    const reviews = buildSection("reviews", DEFAULT_THEME, 1200, data, counter());
    const texts = reviews.objects.filter((o) => o.type === "text").map((o) => o.text ?? "");
    expect(texts.some((t) => /opinión real/.test(t))).toBe(true);
  });

  it("al final: se apila debajo del contenido y el lienzo crece", () => {
    const canvas: Canvas = {
      width: 1200,
      height: 800,
      background: "#fff",
      objects: [{ id: "a", type: "text", x: 0, y: 100, w: 300, h: 600, text: "Hola" }],
    };
    const built = buildSection("footer", DEFAULT_THEME, 1200, data, counter());
    const next = insertSection(canvas, built);
    const added = next.objects.filter((o) => o.id !== "a");
    expect(Math.min(...added.map((o) => o.y))).toBe(700);
    expect(next.height).toBe(700 + built.height);
    expect(next.objects.find((o) => o.id === "a")?.y).toBe(100);
  });

  it("donde se suelta: corre hacia abajo lo que está debajo", () => {
    const canvas: Canvas = {
      width: 1200,
      height: 1000,
      background: "#fff",
      objects: [
        { id: "arriba", type: "text", x: 0, y: 50, w: 300, h: 100, text: "A" },
        { id: "abajo", type: "text", x: 0, y: 500, w: 300, h: 100, text: "B" },
      ],
    };
    const built = buildSection("services", DEFAULT_THEME, 1200, data, counter());
    const next = insertSection(canvas, built, 400);
    expect(next.objects.find((o) => o.id === "arriba")?.y).toBe(50);
    expect(next.objects.find((o) => o.id === "abajo")?.y).toBe(500 + built.height);
    expect(next.height).toBe(600 + built.height);
  });
});

describe("primer arranque", () => {
  it("detecta un sitio vacío", () => {
    const blank: WebsiteContent = { theme: DEFAULT_THEME, canvas: { width: 1000, height: 1600, background: "#fff", objects: [] } };
    expect(isBlankSite(blank)).toBe(true);
    const withText: WebsiteContent = {
      ...blank,
      canvas: { ...blank.canvas, objects: [{ id: "a", type: "text", x: 0, y: 0, w: 50, h: 50 }] },
    };
    expect(isBlankSite(withText)).toBe(false);
  });

  it("reemplaza los datos ficticios de las plantillas por los del hotel", () => {
    expect(personalizeText("Tu hotel · Chascomús · datos ficticios de demostración", data)).toBe(
      "Posada del Lago · Chascomús",
    );
    expect(personalizeText("Contacto\n+54 2241 00-0000\nreservas@tuhotel.com\nAv. Costanera s/n, Chascomús", data)).toBe(
      "Contacto\n+54 9 11 5555-0000\nhola@posada.test\nCalle Falsa 123",
    );
    // Sin datos, la plantilla queda igual.
    expect(personalizeText("Tu hotel junto a la laguna", empty)).toBe("Tu hotel junto a la laguna");
  });

  it("cada plantilla, en una o varias páginas, da un contenido válido y con logo", () => {
    for (const template of SITE_TEMPLATES) {
      for (const siteType of ["single", "multi"] as const) {
        const content = buildStartContent({ template, siteType, data, logoUrl: "/logo.png", newId: counter() });
        expect(websiteContentSchema.safeParse(content).success).toBe(true);
        expect(content.siteType).toBe(siteType);
        if (siteType === "multi") expect(content.pages?.[0].canvas.objects.length).toBeGreaterThan(0);
        expect(content.canvas.objects.some((o) => o.alt === "Logo de Posada del Lago")).toBe(true);
        expect(JSON.stringify(content)).not.toMatch(/datos ficticios de demostración/);
      }
    }
  });

  it("en blanco: sin objetos y con el tema por defecto", () => {
    const content = buildStartContent({ template: null, siteType: "single", data: empty, newId: counter() });
    expect(content.canvas.objects).toEqual([]);
    expect(content.theme).toEqual(DEFAULT_THEME);
    // La plantilla original no se modifica.
    expect(SITE_TEMPLATES[0].canvas.objects.some((o) => /Tu hotel/.test(o.text ?? ""))).toBe(true);
  });
});
