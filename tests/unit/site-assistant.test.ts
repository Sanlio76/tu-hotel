import { describe, expect, it } from "vitest";

import {
  ASSIST_PALETTES,
  contrastRatio,
  parseHexColor,
  proposeAssist,
  type AssistantProposal,
} from "@/lib/site-assistant";
import { websiteContentSchema } from "@/lib/website-schema";
import type { CanvasObject, WebsiteContent } from "@/lib/website";

const THEME = {
  primary: "#14524a",
  accent: "#c08a2e",
  background: "#f7f3e8",
  text: "#1f2d29",
  font: "sans",
};

function texto(overrides: Partial<CanvasObject> & { id: string; text: string }): CanvasObject {
  return {
    type: "text",
    x: 80,
    y: 80,
    w: 800,
    h: 100,
    ...overrides,
  };
}

function sitio(objects: CanvasObject[], background = "#f7f3e8"): WebsiteContent {
  return {
    theme: { ...THEME },
    canvas: { width: 1000, height: 1600, background, objects },
  };
}

function ok(result: ReturnType<typeof proposeAssist>): AssistantProposal {
  if (!result.ok) throw new Error(`Se esperaba una propuesta: ${result.error}`);
  return result.proposal;
}

function error(result: ReturnType<typeof proposeAssist>): string {
  if (result.ok) throw new Error("Se esperaba un error y llegó una propuesta.");
  return result.error;
}

describe("asistente de texto", () => {
  it("prolija espacios, mayúsculas y puntuación sin tocar el borrador original", () => {
    const original = sitio([texto({ id: "t1", text: "  nuestras   habitaciones , con vista al lago  " })]);
    const before = JSON.parse(JSON.stringify(original));

    const propuesta = ok(
      proposeAssist(original, { kind: "text", action: "polish", objectId: "t1" }),
    );

    const next = propuesta.next.canvas.objects[0] as CanvasObject;
    expect(next.text).toBe("Nuestras habitaciones, con vista al lago.");
    expect(original).toEqual(before);
    expect(next).not.toBe(original.canvas.objects[0]);
    expect(propuesta.changes).toHaveLength(1);
  });

  it("acorta el texto y avisa los caracteres que quedan", () => {
    const original = sitio([
      texto({
        id: "t1",
        text: "Nuestras habitaciones están preparadas para que disfrutes de una estadía tranquila junto al lago.",
      }),
    ]);

    const propuesta = ok(
      proposeAssist(original, { kind: "text", action: "shorten", objectId: "t1" }),
    );

    const next = propuesta.next.canvas.objects[0] as CanvasObject;
    expect(next.text?.endsWith("…")).toBe(true);
    expect((next.text ?? "").length).toBeLessThan(
      (original.canvas.objects[0].text ?? "").length,
    );
    expect(propuesta.changes[0].label).toContain("caracteres");
  });

  it("no acorta un texto que ya es breve", () => {
    const original = sitio([texto({ id: "t1", text: "Hola" })]);
    expect(error(proposeAssist(original, { kind: "text", action: "shorten", objectId: "t1" }))).toMatch(
      /breve/i,
    );
  });

  it("amplía con una frase de cierre y es determinista", () => {
    const original = sitio([texto({ id: "t1", text: "Un jardín frente al lago" })]);

    const a = ok(proposeAssist(original, { kind: "text", action: "expand", objectId: "t1" }));
    const b = ok(proposeAssist(original, { kind: "text", action: "expand", objectId: "t1" }));

    expect(a).toEqual(b);
    expect((a.next.canvas.objects[0].text ?? "").length).toBeGreaterThan(
      (original.canvas.objects[0].text ?? "").length,
    );
  });

  it("pasa el texto a un trato de vos", () => {
    const original = sitio([
      texto({ id: "t1", text: "Usted puede escribirnos. Contáctenos si solicite más información." }),
    ]);

    const propuesta = ok(
      proposeAssist(original, { kind: "text", action: "closer", objectId: "t1" }),
    );

    const next = propuesta.next.canvas.objects[0].text ?? "";
    expect(next).toContain("Vos");
    expect(next).toContain("Escribinos");
    expect(next).not.toContain("Usted");
    expect(next).not.toContain("Contáctenos");
  });

  it("deja un título de una sola línea y sin punto final", () => {
    const original = sitio([
      texto({ id: "t1", text: "Bienvenidos a La Giraldilla. Un lugar para descansar." }),
    ]);

    const propuesta = ok(
      proposeAssist(original, { kind: "text", action: "headline", objectId: "t1" }),
    );

    expect(propuesta.next.canvas.objects[0].text).toBe("Bienvenidos a La Giraldilla");
  });

  it("propone un llamado a la acción estable", () => {
    const original = sitio([texto({ id: "t1", text: "Nuestras habitaciones" })]);

    const a = ok(proposeAssist(original, { kind: "text", action: "cta", objectId: "t1" }));
    const b = ok(proposeAssist(original, { kind: "text", action: "cta", objectId: "t1" }));

    expect(a.next.canvas.objects[0].text).toBe(b.next.canvas.objects[0].text);
    expect(["Reservá tu estadía", "Consultá disponibilidad", "Escribinos para reservar"]).toContain(
      a.next.canvas.objects[0].text,
    );
  });

  it("rechaza objetos que no son texto, textos vacíos o bloqueados", () => {
    const imagen: CanvasObject = {
      id: "i1",
      type: "image",
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      url: "/foto.jpg",
    };
    const base = sitio([imagen, texto({ id: "t1", text: "   " }), texto({ id: "t2", text: "Hola", locked: true })]);

    expect(error(proposeAssist(base, { kind: "text", action: "polish", objectId: "i1" }))).toMatch(
      /texto/i,
    );
    expect(error(proposeAssist(base, { kind: "text", action: "polish", objectId: "t1" }))).toMatch(
      /vacío/i,
    );
    expect(error(proposeAssist(base, { kind: "text", action: "polish", objectId: "t2" }))).toMatch(
      /bloqueado/i,
    );
    expect(
      error(proposeAssist(base, { kind: "text", action: "polish", objectId: "no-existe" })),
    ).toMatch(/no existe/i);
  });

  it("no propone cambios cuando el texto ya está prolijo", () => {
    const original = sitio([texto({ id: "t1", text: "Hola." })]);
    expect(error(proposeAssist(original, { kind: "text", action: "polish", objectId: "t1" }))).toMatch(
      /prolijo/i,
    );
  });
});

describe("asistente de diseño", () => {
  it("cambia la paleta y conserva la tipografía elegida", () => {
    const original = sitio([texto({ id: "t1", text: "Hola." })]);
    original.theme.font = "serif";

    const propuesta = ok(proposeAssist(original, { kind: "design", action: "palette" }));

    expect(propuesta.next.theme.primary).not.toBe(original.theme.primary);
    expect(propuesta.next.theme.font).toBe("serif");
    expect(propuesta.next.canvas.background).toBe(propuesta.next.theme.background);
    expect(propuesta.changes.map((c) => c.label)).toContain("Color principal");
  });

  it("recorre las paletas sin repetir la actual", () => {
    const vistas = new Set<string>();
    let actual = sitio([texto({ id: "t1", text: "Hola." })]);

    for (let i = 0; i < ASSIST_PALETTES.length; i++) {
      const propuesta = ok(proposeAssist(actual, { kind: "design", action: "palette" }));
      expect(propuesta.next.theme.primary).not.toBe(actual.theme.primary);
      vistas.add(propuesta.next.theme.primary);
      actual = propuesta.next;
    }

    expect(vistas.size).toBe(ASSIST_PALETTES.length);
  });

  it("ordena los tamaños de los tres textos principales", () => {
    const original = sitio([
      texto({ id: "a", text: "Cuerpo", y: 500, fontSize: 18 }),
      texto({ id: "b", text: "Título", y: 80, fontSize: 24 }),
      texto({ id: "c", text: "Subtítulo", y: 240, fontSize: 20 }),
    ]);

    const propuesta = ok(proposeAssist(original, { kind: "design", action: "hierarchy" }));
    const porId = new Map(propuesta.next.canvas.objects.map((o) => [o.id, o]));

    expect(porId.get("b")?.fontSize).toBe(56);
    expect(porId.get("b")?.bold).toBe(true);
    expect(porId.get("c")?.fontSize).toBe(33);
    expect(porId.get("a")?.fontSize).toBe(22);
    expect(propuesta.changes.length).toBe(3);
  });

  it("no toca objetos bloqueados al ordenar la jerarquía", () => {
    const original = sitio([
      texto({ id: "a", text: "Título bloqueado", fontSize: 90, locked: true }),
      texto({ id: "b", text: "Cuerpo", y: 400, fontSize: 18 }),
    ]);

    const propuesta = ok(proposeAssist(original, { kind: "design", action: "hierarchy" }));
    expect(propuesta.next.canvas.objects[0].fontSize).toBe(90);
    expect(propuesta.next.canvas.objects[1].fontSize).toBe(56);
  });

  it("alinea los textos a un margen común", () => {
    const original = sitio([
      texto({ id: "a", text: "Uno", x: 0, w: 1000 }),
      texto({ id: "b", text: "Dos", x: 350, w: 300 }),
    ]);

    const propuesta = ok(proposeAssist(original, { kind: "design", action: "margins" }));

    for (const object of propuesta.next.canvas.objects) {
      expect(object.x).toBe(70);
      expect(object.w).toBeLessThanOrEqual(860);
    }
    expect(propuesta.changes).toHaveLength(2);
  });

  it("corrige el color de un texto con poco contraste", () => {
    const original = sitio(
      [texto({ id: "t1", text: "Texto claro", color: "#fdfcf8" })],
      "#f7f3e8",
    );

    const propuesta = ok(proposeAssist(original, { kind: "design", action: "contrast" }));
    const color = propuesta.next.canvas.objects[0].color ?? "";

    expect(contrastRatio(color, original.canvas.background)).toBeGreaterThanOrEqual(4.5);
    expect(propuesta.changes[0].label).toContain("Color");
  });

  it("no cambia un texto que ya tiene buen contraste", () => {
    const original = sitio([texto({ id: "t1", text: "Texto oscuro", color: "#1f2d29" })]);
    expect(error(proposeAssist(original, { kind: "design", action: "contrast" }))).toMatch(
      /no se encontraron cambios/i,
    );
  });

  it("usa el relleno de una forma detrás del texto como fondo", () => {
    const forma: CanvasObject = {
      id: "s1",
      type: "shape",
      x: 0,
      y: 0,
      w: 1000,
      h: 400,
      shape: "rect",
      fill: "#102a43",
    };
    const original = sitio(
      [forma, texto({ id: "t1", text: "Sobre azul", y: 100, color: "#1f2d29" })],
      "#ffffff",
    );

    const propuesta = ok(proposeAssist(original, { kind: "design", action: "contrast" }));
    const color = propuesta.next.canvas.objects[1].color ?? "";
    expect(contrastRatio(color, "#102a43")).toBeGreaterThanOrEqual(4.5);
  });

  it("avisa cuando no hay textos para las acciones de diseño", () => {
    const vacio = sitio([]);
    expect(error(proposeAssist(vacio, { kind: "design", action: "hierarchy" }))).toMatch(/textos/i);
    expect(error(proposeAssist(vacio, { kind: "design", action: "margins" }))).toMatch(/textos/i);
  });
});

describe("contrato del asistente", () => {
  it("devuelve un borrador válido para el esquema del sitio", () => {
    const original = sitio([
      texto({ id: "t1", text: "Nuestras habitaciones , con vista" }),
      {
        id: "s1",
        type: "shape",
        x: 0,
        y: 0,
        w: 200,
        h: 200,
        shape: "rect",
        fill: "#ffffff",
      },
    ]);

    const acciones = [
      { kind: "text", action: "polish", objectId: "t1" },
      { kind: "design", action: "palette" },
      { kind: "design", action: "hierarchy" },
      { kind: "design", action: "margins" },
    ] as const;

    for (const accion of acciones) {
      const propuesta = ok(proposeAssist(original, accion));
      expect(websiteContentSchema.safeParse(propuesta.next).success, accion.action).toBe(true);
    }
  });

  it("no comparte referencias con el borrador recibido", () => {
    const original = sitio([texto({ id: "t1", text: "hola mundo" })]);
    const propuesta = ok(proposeAssist(original, { kind: "design", action: "palette" }));

    propuesta.next.canvas.objects.push(texto({ id: "nuevo", text: "Agregado" }));
    propuesta.next.theme.primary = "#000000";

    expect(original.canvas.objects).toHaveLength(1);
    expect(original.theme.primary).toBe("#14524a");
  });

  it("interpreta colores hex y calcula contraste", () => {
    expect(parseHexColor("#fff")).toEqual([255, 255, 255]);
    expect(parseHexColor("#102a43")).toEqual([16, 42, 67]);
    expect(parseHexColor("none")).toBeNull();
    expect(parseHexColor("rgb(0,0,0)")).toBeNull();
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    expect(contrastRatio("#ffffff", "none")).toBeNull();
  });
});
