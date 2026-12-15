import { describe, expect, it } from "vitest";

import { SITE_TEMPLATES } from "@/lib/site-templates";
import { mobileRotation } from "@/lib/site-mobile";
import { rotationOf, siteHeaderEnabled, type CanvasObject, type WebsiteContent } from "@/lib/website-model";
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

  it("convierte las plantillas en páginas completas dentro del lienzo", () => {
    for (const plantilla of SITE_TEMPLATES) {
      const { objects } = plantilla.canvas;
      const ids = objects.map((objeto) => objeto.id);

      expect(new Set(ids).size, `ids duplicados en ${plantilla.id}`).toBe(ids.length);
      expect(plantilla.canvas.height, plantilla.id).toBeGreaterThanOrEqual(2500);
      expect(
        objects.filter((objeto) => objeto.type === "image").length,
        `imágenes en ${plantilla.id}`,
      ).toBeGreaterThanOrEqual(3);
      expect(
        objects.some((objeto) => objeto.type === "booking"),
        `reserva en ${plantilla.id}`,
      ).toBe(true);
      expect(
        objects.some(
          (objeto) =>
            objeto.type === "text" &&
            /reservas@|contacto|reservas/i.test(objeto.text ?? ""),
        ),
        `contacto en ${plantilla.id}`,
      ).toBe(true);

      for (const objeto of objects) {
        expect(objeto.x, `${plantilla.id}/${objeto.id} x`).toBeGreaterThanOrEqual(0);
        expect(objeto.y, `${plantilla.id}/${objeto.id} y`).toBeGreaterThanOrEqual(0);
        expect(
          objeto.x + objeto.w,
          `${plantilla.id}/${objeto.id} ancho`,
        ).toBeLessThanOrEqual(plantilla.canvas.width);
        expect(
          objeto.y + objeto.h,
          `${plantilla.id}/${objeto.id} alto`,
        ).toBeLessThanOrEqual(plantilla.canvas.height);
      }
    }
  });

  it("acepta rotation ausente y en rango, y rechaza fuera de rango o no numérica", () => {
    expect(websiteContentSchema.safeParse(contenido(basico)).success).toBe(true);
    for (const rotation of [-180, -45, 0, 30, 180]) {
      const r = websiteContentSchema.safeParse(contenido({ ...basico, rotation }));
      expect(r.success, `rotation=${rotation}`).toBe(true);
      if (r.success && rotation !== 0) {
        expect(r.data.canvas.objects[0].rotation).toBe(rotation);
      }
    }
    for (const rotation of [-181, 181, "30", Number.NaN]) {
      expect(
        websiteContentSchema.safeParse(contenido({ ...basico, rotation })).success,
        `rotation=${String(rotation)}`,
      ).toBe(false);
    }
  });

  it("rotationOf devuelve 0 por defecto y acota el rango", () => {
    expect(rotationOf({})).toBe(0);
    expect(rotationOf({ rotation: 0 })).toBe(0);
    expect(rotationOf({ rotation: -45 })).toBe(-45);
    expect(rotationOf({ rotation: 270 })).toBe(180);
    expect(rotationOf({ rotation: Number.NaN })).toBe(0);
  });

  it("mobileRotation conserva el giro solo si el objeto girado cabe en el lienzo", () => {
    const obj = {
      id: "o",
      type: "text",
      x: 0,
      y: 0,
      w: 600,
      h: 200,
      text: "QA",
    } as CanvasObject;
    expect(mobileRotation(obj, 1000)).toBe(0);
    expect(mobileRotation({ ...obj, rotation: 30 }, 1000)).toBe(30);
    // 600·cos45 + 200·sin45 ≈ 566: no cabe en un lienzo de 500.
    expect(mobileRotation({ ...obj, rotation: 45 }, 500)).toBe(0);
    expect(mobileRotation({ ...obj, rotation: 45 }, 1000)).toBe(45);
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

  it("acepta showHeader ausente, true y false, y lo rechaza si no es booleano", () => {
    const base = contenido(basico);
    expect(websiteContentSchema.safeParse(base).success).toBe(true);
    expect(websiteContentSchema.safeParse({ ...base, showHeader: true }).success).toBe(true);
    const apagado = websiteContentSchema.safeParse({ ...base, showHeader: false });
    expect(apagado.success).toBe(true);
    if (apagado.success) expect(apagado.data.showHeader).toBe(false);
    expect(websiteContentSchema.safeParse({ ...base, showHeader: "false" }).success).toBe(false);
  });

  it("siteHeaderEnabled es true por defecto y false solo con showHeader en false", () => {
    const base = contenido(basico) as WebsiteContent;
    expect(siteHeaderEnabled(base)).toBe(true);
    expect(siteHeaderEnabled({ ...base, showHeader: true })).toBe(true);
    expect(siteHeaderEnabled({ ...base, showHeader: false })).toBe(false);
  });

  it("acepta un carrusel con fotos, textos alternativos y estilo", () => {
    expect(
      websiteContentSchema.safeParse(
        contenido({
          ...basico,
          type: "carousel",
          carouselStyle: "thumbnails",
          images: [
            { url: "https://picsum.photos/seed/foto-1/1200/800", alt: "Fachada" },
            { url: "/fotos/foto-2.jpg", alt: "Jardín" },
          ],
        }),
      ).success,
    ).toBe(true);
  });

  it("rechaza un estilo de carrusel desconocido", () => {
    expect(
      websiteContentSchema.safeParse(
        contenido({
          ...basico,
          type: "carousel",
          carouselStyle: "cube",
          images: [{ url: "/fotos/foto-1.jpg" }],
        }),
      ).success,
    ).toBe(false);
  });

  it("rechaza un carrusel sin fotos", () => {
    expect(
      websiteContentSchema.safeParse(
        contenido({ ...basico, type: "carousel", images: [] }),
      ).success,
    ).toBe(false);
  });

  it("rechaza URL javascript: en una foto del carrusel", () => {
    expect(
      websiteContentSchema.safeParse(
        contenido({
          ...basico,
          type: "carousel",
          images: [{ url: "javascript:alert(1)" }],
        }),
      ).success,
    ).toBe(false);
  });

  it("rechaza un carrusel con más de 12 fotos", () => {
    expect(
      websiteContentSchema.safeParse(
        contenido({
          ...basico,
          type: "carousel",
          images: Array.from({ length: 13 }, (_, i) => ({
            url: `https://picsum.photos/seed/foto-${i}/1200/800`,
          })),
        }),
      ).success,
    ).toBe(false);
  });

  it("acepta un botón con acción y destino", () => {
    for (const action of ["reserve", "whatsapp", "phone", "url"]) {
      expect(
        websiteContentSchema.safeParse(
          contenido({
            ...basico,
            type: "button",
            label: "Reservar",
            action,
            target: action === "whatsapp" ? "5491134567890" : action === "url" ? "https://example.com" : "11 3456 7890",
            fill: "#134e48",
            color: "#ffffff",
            radius: 10,
          }),
        ).success,
        action,
      ).toBe(true);
    }
  });

  it("rechaza una acción de botón desconocida", () => {
    expect(
      websiteContentSchema.safeParse(contenido({ ...basico, type: "button", action: "mailto" })).success,
    ).toBe(false);
  });

  it("rechaza un destino de botón con caracteres de control", () => {
    expect(
      websiteContentSchema.safeParse(
        contenido({ ...basico, type: "button", action: "url", target: "https://x.com/<script>" }),
      ).success,
    ).toBe(false);
    expect(
      websiteContentSchema.safeParse(
        contenido({ ...basico, type: "button", action: "url", target: "https://x.com\nalert" }),
      ).success,
    ).toBe(false);
  });

  it("acepta un enlace opcional en cualquier objeto", () => {
    expect(
      websiteContentSchema.safeParse(
        contenido({
          ...basico,
          type: "image",
          url: "/fotos/fachada.jpg",
          link: { action: "page", target: "habitaciones" },
        }),
      ).success,
    ).toBe(true);
  });

  it("rechaza un enlace con acción desconocida", () => {
    expect(
      websiteContentSchema.safeParse(
        contenido({
          ...basico,
          type: "image",
          url: "/fotos/fachada.jpg",
          link: { action: "mailto", target: "x@y.com" },
        }),
      ).success,
    ).toBe(false);
  });

  it("rechaza un destino de enlace con caracteres de control", () => {
    expect(
      websiteContentSchema.safeParse(
        contenido({
          ...basico,
          type: "image",
          url: "/fotos/fachada.jpg",
          link: { action: "url", target: "https://x.com/<script>" },
        }),
      ).success,
    ).toBe(false);
  });

  it("acepta un menú de navegación con orden y nombre visible", () => {
    const pagina = {
      slug: "inicio",
      title: "Inicio",
      canvas: { width: 1000, height: 1600, background: "#f8f4eb", objects: [] },
    };
    expect(
      websiteContentSchema.safeParse({
        theme: { primary: "#134e48", accent: "#b98a2e", background: "#f8f4eb", text: "#22302c", font: "sans" },
        siteType: "multi",
        canvas: pagina.canvas,
        pages: [pagina],
        nav: [{ pageSlug: "inicio", label: "Portada" }],
      }).success,
    ).toBe(true);
  });

  it("rechaza un menú de navegación con slug inválido", () => {
    const pagina = {
      slug: "inicio",
      title: "Inicio",
      canvas: { width: 1000, height: 1600, background: "#f8f4eb", objects: [] },
    };
    expect(
      websiteContentSchema.safeParse({
        theme: { primary: "#134e48", accent: "#b98a2e", background: "#f8f4eb", text: "#22302c", font: "sans" },
        siteType: "multi",
        canvas: pagina.canvas,
        pages: [pagina],
        nav: [{ pageSlug: "Inicio!" }],
      }).success,
    ).toBe(false);
  });

  it("rechaza tipo de objeto desconocido", () => {
    expect(websiteContentSchema.safeParse(contenido({ ...basico, type: "script" })).success).toBe(false);
  });

  it("acepta un sitio multi-página con páginas válidas", () => {
    const pagina = (slug: string) => ({
      slug,
      title: slug[0].toUpperCase() + slug.slice(1),
      canvas: {
        width: 1000,
        height: 1600,
        background: "#f8f4eb",
        objects: [basico],
      },
    });
    expect(
      websiteContentSchema.safeParse({
        theme: {
          primary: "#134e48",
          accent: "#b98a2e",
          background: "#f8f4eb",
          text: "#22302c",
          font: "sans",
        },
        siteType: "multi",
        canvas: pagina("inicio").canvas,
        pages: [pagina("inicio"), pagina("habitaciones"), pagina("contacto")],
      }).success,
    ).toBe(true);
  });

  it("rechaza un slug de página inválido", () => {
    const base = {
      theme: { primary: "#134e48", accent: "#b98a2e", background: "#f8f4eb", text: "#22302c", font: "sans" },
      siteType: "multi",
      canvas: { width: 1000, height: 1600, background: "#f8f4eb", objects: [] },
      pages: [
        { slug: "inicio", title: "Inicio", canvas: { width: 1000, height: 1600, background: "#f8f4eb", objects: [] } },
        { slug: "Habitaciones!", title: "Habitaciones", canvas: { width: 1000, height: 1600, background: "#f8f4eb", objects: [] } },
      ],
    };
    expect(websiteContentSchema.safeParse(base).success).toBe(false);
  });

  it("acepta la posición board de la vista de páginas y contenido sin ella", () => {
    const lienzo = { width: 1000, height: 1600, background: "#f8f4eb", objects: [] };
    const con = (board?: unknown) => ({
      theme: { primary: "#134e48", accent: "#b98a2e", background: "#f8f4eb", text: "#22302c", font: "sans" },
      siteType: "multi",
      canvas: lienzo,
      pages: [
        { slug: "inicio", title: "Inicio", canvas: lienzo },
        { slug: "contacto", title: "Contacto", canvas: lienzo, ...(board === undefined ? {} : { board }) },
      ],
    });
    expect(websiteContentSchema.safeParse(con()).success).toBe(true);
    expect(websiteContentSchema.safeParse(con({ x: 1080, y: -200 })).success).toBe(true);
    expect(websiteContentSchema.safeParse(con({ x: -20000, y: 20000 })).success).toBe(true);
  });

  it("rechaza una posición board fuera de rango o no numérica", () => {
    const lienzo = { width: 1000, height: 1600, background: "#f8f4eb", objects: [] };
    const con = (board: unknown) => ({
      theme: { primary: "#134e48", accent: "#b98a2e", background: "#f8f4eb", text: "#22302c", font: "sans" },
      siteType: "multi",
      canvas: lienzo,
      pages: [{ slug: "inicio", title: "Inicio", canvas: lienzo, board }],
    });
    expect(websiteContentSchema.safeParse(con({ x: 20001, y: 0 })).success).toBe(false);
    expect(websiteContentSchema.safeParse(con({ x: 0, y: Number.POSITIVE_INFINITY })).success).toBe(false);
    expect(websiteContentSchema.safeParse(con({ x: "10", y: 0 })).success).toBe(false);
    expect(websiteContentSchema.safeParse(con({ x: 0 })).success).toBe(false);
  });

  it("rechaza un sitio multi sin páginas", () => {
    const base = {
      theme: { primary: "#134e48", accent: "#b98a2e", background: "#f8f4eb", text: "#22302c", font: "sans" },
      siteType: "multi",
      canvas: { width: 1000, height: 1600, background: "#f8f4eb", objects: [] },
      pages: [],
    };
    expect(websiteContentSchema.safeParse(base).success).toBe(false);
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
