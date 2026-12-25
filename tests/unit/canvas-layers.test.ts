import { describe, expect, it } from "vitest";

import {
  groupObjects,
  layerBlockKey,
  layerBlocks,
  moveLayerBlock,
  moveLayerBlockTo,
  moveLayerMember,
  objectDisplayName,
  withObjectName,
  withObjectsHidden,
} from "@/lib/canvas-layers";
import { proposeAssist } from "@/lib/site-assistant";
import { shareCoverImage, shareDescription } from "@/lib/site-share";
import { buildMobileStack, mobileOrderEntries } from "@/lib/site-mobile";
import { imagesMissingAlt } from "@/lib/site-object-style";
import { contentBottom } from "@/lib/site-sections";
import { brokenLinks, outgoingLinkCounts } from "@/lib/website-links";
import { DEFAULT_THEME, type CanvasObject, type WebsiteContent } from "@/lib/website-model";
import { websiteContentSchema } from "@/lib/website-schema";

function objeto(id: string, extra: Partial<CanvasObject> = {}): CanvasObject {
  return { id, type: "text", x: 0, y: 0, w: 100, h: 40, text: id, ...extra };
}

describe("objectDisplayName", () => {
  it("manda el nombre puesto a mano (recortado)", () => {
    expect(objectDisplayName(objeto("a", { name: "  Portada linda  ", text: "Otro" }))).toBe("Portada linda");
  });

  it("sin nombre, deriva del contenido como siempre", () => {
    expect(objectDisplayName(objeto("a", { text: "Hola\nmundo" }))).toBe("Hola");
    expect(objectDisplayName(objeto("a", { type: "image", alt: "Pileta" }))).toBe("Pileta");
    expect(objectDisplayName(objeto("a", { type: "button", label: "Reservar" }))).toBe("Botón · Reservar");
    expect(objectDisplayName(objeto("a", { type: "shape", shape: "ellipse" }))).toBe("Elipse");
    expect(objectDisplayName(objeto("a", { type: "booking" }))).toBe("Widget de reservas");
  });
});

describe("layerBlocks", () => {
  it("muestra lo de encima primero y el grupo junto, de encima hacia abajo", () => {
    const objects = [
      objeto("fondo"),
      objeto("g1", { groupId: "g" }),
      objeto("medio"),
      objeto("g2", { groupId: "g" }),
      objeto("frente"),
    ];
    const blocks = layerBlocks(objects);
    expect(blocks.map(layerBlockKey)).toEqual(["frente", "grupo:g", "medio", "fondo"]);
    const grupo = blocks[1];
    expect(grupo.kind).toBe("group");
    if (grupo.kind === "group") expect(grupo.objects.map((o) => o.id)).toEqual(["g2", "g1"]);
  });
});

describe("moveLayerBlock / moveLayerBlockTo", () => {
  const base = [objeto("a"), objeto("b"), objeto("c")];

  it("subir y bajar un paso intercambian con el vecino", () => {
    expect(moveLayerBlock(base, "a", 1).map((o) => o.id)).toEqual(["b", "a", "c"]);
    expect(moveLayerBlock(base, "c", -1).map((o) => o.id)).toEqual(["a", "c", "b"]);
  });

  it("en un extremo no cambia nada (misma referencia)", () => {
    expect(moveLayerBlock(base, "c", 1)).toBe(base);
    expect(moveLayerBlock(base, "a", -1)).toBe(base);
    expect(moveLayerBlock(base, "nope", 1)).toBe(base);
  });

  it("un grupo sube entero y queda junto", () => {
    const objects = [objeto("a"), objeto("g1", { groupId: "g" }), objeto("b"), objeto("g2", { groupId: "g" }), objeto("c")];
    const next = moveLayerBlock(objects, "grupo:g", 1);
    expect(next.map((o) => o.id)).toEqual(["a", "b", "c", "g1", "g2"]);
  });

  it("arrastrar hacia arriba deja el bloque encima del destino; hacia abajo, debajo", () => {
    expect(moveLayerBlockTo(base, "a", "c", "above").map((o) => o.id)).toEqual(["b", "c", "a"]);
    expect(moveLayerBlockTo(base, "c", "a", "below").map((o) => o.id)).toEqual(["c", "a", "b"]);
    expect(moveLayerBlockTo(base, "a", "a", "above")).toBe(base);
  });

  it("se puede llegar al primer y al último lugar de la pila", () => {
    const alFrente = moveLayerBlockTo(base, "a", "c", "above");
    expect(layerBlocks(alFrente).map(layerBlockKey)).toEqual(["a", "c", "b"]);
    const alFondo = moveLayerBlockTo(base, "c", "a", "below");
    expect(layerBlocks(alFondo).map(layerBlockKey)).toEqual(["b", "a", "c"]);
  });

  it("mover otra capa no reacomoda un grupo no contiguo", () => {
    const objects = [
      objeto("g1", { groupId: "g" }),
      objeto("x"),
      objeto("g2", { groupId: "g" }),
      objeto("y"),
    ];
    const next = moveLayerBlock(objects, "y", -1);
    expect(next.map((o) => o.id)).toEqual(["g1", "x", "y", "g2"]);
    expect(next[0].groupId).toBe("g");
    expect(next[3].groupId).toBe("g");
  });

  it("los objetos de un grupo se ordenan entre ellos (teclado y arrastre)", () => {
    const grupo = [objeto("m1", { groupId: "g" }), objeto("m2", { groupId: "g" }), objeto("m3", { groupId: "g" })];
    expect(moveLayerMember(grupo, "m1", 1).map((o) => o.id)).toEqual(["m2", "m1", "m3"]);
    expect(moveLayerMember(grupo, "m3", 1)).toBe(grupo);
    expect(moveLayerBlockTo(grupo, "m3", "m1", "below").map((o) => o.id)).toEqual(["m3", "m1", "m2"]);
    expect(moveLayerBlockTo(grupo, "m1", "m3", "above").map((o) => o.id)).toEqual(["m2", "m3", "m1"]);
  });

  it("arrastrar un miembro hacia afuera lo saca del grupo; si queda uno solo, se suelta", () => {
    const trio = [
      objeto("a"),
      objeto("m1", { groupId: "g" }),
      objeto("m2", { groupId: "g" }),
      objeto("m3", { groupId: "g" }),
      objeto("b"),
    ];
    const fuera = moveLayerBlockTo(trio, "m2", "b", "below");
    expect(fuera.map((o) => o.id)).toEqual(["a", "m1", "m3", "m2", "b"]);
    expect(fuera.find((o) => o.id === "m2")?.groupId).toBeUndefined();
    expect(fuera.find((o) => o.id === "m1")?.groupId).toBe("g");
    expect(fuera.find((o) => o.id === "m3")?.groupId).toBe("g");

    const pareja = [objeto("a"), objeto("m1", { groupId: "g" }), objeto("m2", { groupId: "g" }), objeto("b")];
    const disuelta = moveLayerBlockTo(pareja, "m1", "b", "above");
    expect(disuelta.find((o) => o.id === "m1")?.groupId).toBeUndefined();
    expect(disuelta.find((o) => o.id === "m2")?.groupId).toBeUndefined();
  });

  it("al agrupar, los objetos quedan contiguos en la posición del de más arriba", () => {
    const objects = [objeto("a"), objeto("x"), objeto("b"), objeto("y"), objeto("c")];
    const next = groupObjects(objects, ["x", "c"], "nuevo");
    expect(next.map((o) => o.id)).toEqual(["a", "b", "y", "x", "c"]);
    expect(next.slice(3).every((o) => o.groupId === "nuevo")).toBe(true);
    expect(groupObjects(objects, ["x"], "nuevo")).toBe(objects);
  });
});

describe("withObjectsHidden / withObjectName", () => {
  const base = [objeto("a"), objeto("b", { name: "Viejo" })];

  it("ocultar setea hidden y mostrar lo quita", () => {
    const ocultos = withObjectsHidden(base, ["a", "b"], true);
    expect(ocultos.map((o) => o.hidden)).toEqual([true, true]);
    expect(withObjectsHidden(ocultos, ["a"], false)[0].hidden).toBeUndefined();
  });

  it("renombrar recorta, acota a 60 y vacío quita el nombre", () => {
    expect(withObjectName(base, "a", "  Nuevo  ")[0].name).toBe("Nuevo");
    expect(withObjectName(base, "a", "x".repeat(80))[0].name).toHaveLength(60);
    expect(withObjectName(base, "b", "   ")[1].name).toBeUndefined();
  });

  it("sin cambio devuelve el mismo arreglo (sin paso de deshacer vacío)", () => {
    expect(withObjectName(base, "b", "Viejo")).toBe(base);
    expect(withObjectName(base, "a", "")).toBe(base);
  });
});

describe("lo oculto no cuenta (Fase 2A)", () => {
  it("no cuenta para el alto del contenido", () => {
    const objects = [
      objeto("visible", { y: 200, h: 50 }),
      objeto("oculto", { y: 900, h: 100, hidden: true }),
    ];
    expect(contentBottom(objects)).toBe(250);
  });

  it("no va a la pila celular ni al panel de orden en celular", () => {
    const objects = [
      objeto("visible", { y: 10 }),
      objeto("oculto", { y: 20, hidden: true }),
    ];
    const ids = buildMobileStack(objects).flatMap((g) => (g.kind === "single" ? [g.object.id] : [g.background.id]));
    expect(ids).toEqual(["visible"]);
    expect(mobileOrderEntries(objects).map((e) => e.object.id)).toEqual(["visible"]);
  });

  it("sus enlaces no cuentan ni avisan como rotos", () => {
    const content: WebsiteContent = {
      theme: DEFAULT_THEME,
      siteType: "multi",
      canvas: { width: 1000, height: 1600, background: "#fff", objects: [] },
      pages: [
        {
          slug: "inicio",
          title: "Inicio",
          canvas: {
            width: 1000,
            height: 1600,
            background: "#fff",
            objects: [
              objeto("roto-visible", { type: "button", action: "page", target: "borrada" }),
              objeto("roto-oculto", { type: "button", action: "page", target: "borrada", hidden: true }),
            ],
          },
        },
      ],
    };
    expect(outgoingLinkCounts(content).get("inicio")).toBe(1);
    expect(brokenLinks(content).map((l) => l.objectId)).toEqual(["roto-visible"]);
  });

  it("sus fotos sin descripción no frenan la publicación", () => {
    const content: WebsiteContent = {
      theme: DEFAULT_THEME,
      canvas: {
        width: 1000,
        height: 1600,
        background: "#fff",
        objects: [
          objeto("foto-ok", { type: "image", url: "https://x.test/a.jpg" }),
          objeto("foto-oculta", { type: "image", url: "https://x.test/b.jpg", hidden: true }),
        ],
      },
    };
    expect(imagesMissingAlt(content).map((m) => m.id)).toEqual(["foto-ok"]);
  });
});

describe("compartir y asistente ignoran lo oculto", () => {
  const content: WebsiteContent = {
    theme: DEFAULT_THEME,
    canvas: {
      width: 1000,
      height: 1600,
      background: "#fff",
      objects: [
        objeto("foto-oculta", { type: "image", url: "https://x.test/oculta.jpg", hidden: true }),
        objeto("foto-visible", { type: "image", url: "https://x.test/visible.jpg" }),
        objeto("texto-oculto", { text: "Secreto oculto", hidden: true }),
        objeto("texto-visible", { text: "Texto visible para compartir" }),
      ],
    },
  };

  it("la foto y el texto ocultos no salen al compartir", () => {
    expect(shareCoverImage(content)).toBe("https://x.test/visible.jpg");
    expect(shareDescription(content)).toBe("Texto visible para compartir");
  });

  it("sin objetos visibles, compartir queda vacío", () => {
    const todoOculto: WebsiteContent = {
      ...content,
      canvas: {
        ...content.canvas,
        objects: content.canvas.objects.map((o) => ({ ...o, hidden: true })),
      },
    };
    expect(shareCoverImage(todoOculto)).toBeUndefined();
    expect(shareDescription(todoOculto)).toBeUndefined();
  });

  it("el asistente no propone cambios sobre un texto oculto", () => {
    const resultado = proposeAssist(content, { kind: "text", action: "polish", objectId: "texto-oculto" });
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.error).toMatch(/oculto/i);
  });
});

describe("validación de name/hidden", () => {
  const base = {
    theme: { primary: "#134e48", accent: "#b98a2e", background: "#ffffff", text: "#22302c", font: "sans" as const },
    canvas: {
      width: 1000,
      height: 1600,
      background: "#ffffff",
      objects: [
        { id: "a", type: "text" as const, x: 0, y: 0, w: 100, h: 40, text: "Hola", name: "Mi capa", hidden: true },
      ],
    },
  };

  it("acepta nombre a mano y oculto", () => {
    expect(websiteContentSchema.safeParse(base).success).toBe(true);
  });

  it("rechaza un nombre de más de 60 caracteres y un hidden que no es boolean", () => {
    const largo = structuredClone(base);
    largo.canvas.objects[0].name = "x".repeat(61);
    expect(websiteContentSchema.safeParse(largo).success).toBe(false);
    const malo = structuredClone(base) as unknown as { canvas: { objects: Array<Record<string, unknown>> } };
    malo.canvas.objects[0].hidden = "si";
    expect(websiteContentSchema.safeParse(malo).success).toBe(false);
  });
});
