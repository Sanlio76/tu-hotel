import { describe, expect, it } from "vitest";

import { SITE_TEMPLATES, type SiteTemplate } from "@/lib/site-templates";
import { validarPlantilla, validarPlantillas } from "@/lib/site-template-validar";

function clonDe(id: string): SiteTemplate {
  const tpl = SITE_TEMPLATES.find((t) => t.id === id) ?? SITE_TEMPLATES[0];
  return structuredClone(tpl) as SiteTemplate;
}

describe("plantillas por carpeta (src/plantillas-sitio)", () => {
  it("carga las 4 plantillas actuales desde las carpetas, en orden de carpeta", () => {
    expect(SITE_TEMPLATES.map((t) => t.id)).toEqual(["clasico", "editorial", "galeria", "minimal"]);
    for (const tpl of SITE_TEMPLATES) {
      expect(tpl.name.trim()).not.toBe("");
      expect(tpl.description.trim()).not.toBe("");
      expect(tpl.category.trim()).not.toBe("");
    }
  });

  it("todas validan con la misma validación del script `plantilla:validar`", () => {
    const errores = validarPlantillas(
      SITE_TEMPLATES.map((tpl) => ({ carpeta: tpl.id, datos: tpl })),
    );
    expect(errores).toEqual([]);
  });

  it("las fotos son marcadores sin dirección y hay una sola reserva por plantilla", () => {
    for (const tpl of SITE_TEMPLATES) {
      const objects = tpl.canvas.objects;
      expect(objects.filter((o) => o.type === "booking")).toHaveLength(1);
      const imagenes = objects.filter((o) => o.type === "image");
      expect(imagenes.length).toBeGreaterThan(0);
      for (const img of imagenes) {
        expect(img.placeholder).toBe(true);
        expect(img.alt?.trim()).not.toBe("");
        expect(img.url ?? "").toBe("");
      }
      expect(JSON.stringify(tpl)).not.toMatch(/picsum|https?:\/\//);
    }
  });
});

describe("validarPlantilla", () => {
  it("rechaza id distinto de la carpeta y plantilla duplicada", () => {
    const tpl = clonDe("clasico");
    expect(validarPlantilla(tpl, "otra-carpeta").join(" ")).toMatch(/igual al nombre de la carpeta/);
    const errores = validarPlantillas([
      { carpeta: "clasico", datos: tpl },
      { carpeta: "clasico", datos: clonDe("clasico") },
    ]);
    expect(errores.join(" ")).toMatch(/ya lo usa la carpeta/);
  });

  it("rechaza dos reservas, objetos fuera del lienzo y colores no hex", () => {
    const tpl = clonDe("clasico");
    tpl.canvas.objects.push({ id: "reserva-2", type: "booking", x: 80, y: 100, w: 600, h: 400 });
    tpl.canvas.objects[0] = { ...tpl.canvas.objects[0], x: 1000, w: 400 };
    tpl.theme.primary = "laguna";
    const errores = validarPlantilla(tpl, "clasico").join(" ");
    expect(errores).toMatch(/exactamente una sección de reservas/);
    expect(errores).toMatch(/se sale del ancho del lienzo/);
    expect(errores).toMatch(/theme\.primary debe ser un color hexadecimal/);
  });

  it("rechaza URLs externas, secretos y marcadores sin alt", () => {
    const tpl = clonDe("galeria");
    const img = tpl.canvas.objects.find((o) => o.type === "image");
    if (img) {
      img.placeholder = true;
      img.alt = "";
      img.url = "https://picsum.photos/seed/x/1200/800";
    }
    const texto = tpl.canvas.objects.find((o) => o.type === "text");
    if (texto) texto.text = "Escribinos a https://example.com/reservas con api_key=abc12345";
    const errores = validarPlantilla(tpl, "galeria").join(" ");
    expect(errores).toMatch(/no dice qué foto va/);
    expect(errores).toMatch(/URL externa|secreto/);
  });
});
