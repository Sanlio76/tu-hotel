import { describe, expect, it } from "vitest";

import {
  brokenLinks,
  incomingLinks,
  outgoingLinkCounts,
  pageLinkTarget,
  pageLinks,
  retargetPageLinks,
  setPageLink,
  unreachablePages,
} from "@/lib/website-links";
import {
  DEFAULT_THEME,
  type CanvasObject,
  type WebsiteContent,
  type WebsitePage,
} from "@/lib/website-model";

function objeto(id: string, extra: Partial<CanvasObject>): CanvasObject {
  return { id, type: "text", x: 0, y: 0, w: 100, h: 40, ...extra };
}

function pagina(slug: string, objects: CanvasObject[]): WebsitePage {
  return {
    slug,
    title: slug,
    canvas: { width: 1000, height: 1600, background: "#fff", objects },
  };
}

function sitio(pages: WebsitePage[], extra: Partial<WebsiteContent> = {}): WebsiteContent {
  return {
    theme: DEFAULT_THEME,
    siteType: "multi",
    canvas: pages[0].canvas,
    pages,
    ...extra,
  };
}

const demo = sitio([
  pagina("inicio", [
    objeto("b1", { type: "button", action: "page", target: "habitaciones" }),
    objeto("t1", { link: { action: "page", target: "contacto" } }),
    objeto("b2", { type: "button", action: "reserve" }),
  ]),
  pagina("habitaciones", [
    objeto("b3", { type: "button", action: "page", target: "" }),
    objeto("i1", { type: "image", link: { action: "page", target: "borrada" } }),
  ]),
  pagina("contacto", []),
]);

describe("pageLinkTarget", () => {
  it("lee el link explícito antes que la acción del botón", () => {
    const obj = objeto("x", {
      type: "button",
      action: "page",
      target: "a",
      link: { action: "url", target: "https://example.com" },
    });
    expect(pageLinkTarget(obj, "inicio")).toBeNull();
  });

  it("un destino vacío o con espacios es la página de inicio", () => {
    expect(pageLinkTarget(objeto("x", { link: { action: "page", target: "  " } }), "inicio")).toBe(
      "inicio",
    );
    expect(pageLinkTarget(objeto("x", { type: "button", action: "page" }), "inicio")).toBe(
      "inicio",
    );
  });

  it("los objetos sin enlace de página no cuentan", () => {
    expect(pageLinkTarget(objeto("x", {}), "inicio")).toBeNull();
    expect(pageLinkTarget(objeto("x", { type: "button" }), "inicio")).toBeNull();
    expect(pageLinkTarget(objeto("x", { action: "page", target: "a" }), "inicio")).toBeNull();
  });
});

describe("pageLinks", () => {
  it("lista los vínculos salientes y marca los rotos", () => {
    expect(pageLinks(demo)).toEqual([
      { fromSlug: "inicio", objectId: "b1", toSlug: "habitaciones", broken: false },
      { fromSlug: "inicio", objectId: "t1", toSlug: "contacto", broken: false },
      { fromSlug: "habitaciones", objectId: "b3", toSlug: "inicio", broken: false },
      { fromSlug: "habitaciones", objectId: "i1", toSlug: "borrada", broken: true },
    ]);
  });

  it("en un sitio de una sola página usa el lienzo principal", () => {
    const single: WebsiteContent = {
      theme: DEFAULT_THEME,
      canvas: pagina("x", [objeto("b", { type: "button", action: "page", target: "otra" })])
        .canvas,
    };
    expect(pageLinks(single)).toEqual([
      { fromSlug: "inicio", objectId: "b", toSlug: "otra", broken: true },
    ]);
  });

  it("cuenta los vínculos que salen de cada página, también las que no tienen", () => {
    expect(Object.fromEntries(outgoingLinkCounts(demo))).toEqual({
      inicio: 2,
      habitaciones: 2,
      contacto: 0,
    });
  });

  it("brokenLinks devuelve solo los que apuntan a páginas inexistentes", () => {
    expect(brokenLinks(demo).map((l) => l.objectId)).toEqual(["i1"]);
  });
});

describe("incomingLinks", () => {
  it("devuelve los vínculos entrantes desde otras páginas", () => {
    expect(incomingLinks(demo, "inicio").map((l) => l.objectId)).toEqual(["b3"]);
    expect(incomingLinks(demo, "contacto").map((l) => l.objectId)).toEqual(["t1"]);
  });

  it("ignora los vínculos de la página a sí misma", () => {
    const propio = sitio([
      pagina("inicio", []),
      pagina("a", [objeto("b", { type: "button", action: "page", target: "a" })]),
    ]);
    expect(incomingLinks(propio, "a")).toEqual([]);
  });
});

describe("unreachablePages", () => {
  it("sin menú guardado todas están en el menú", () => {
    expect(unreachablePages(demo)).toEqual([]);
  });

  it("detecta páginas fuera del menú sin vínculos entrantes", () => {
    const conMenu = sitio(demo.pages!, {
      nav: [{ pageSlug: "inicio" }],
    });
    // «habitaciones» y «contacto» reciben vínculos desde «inicio».
    expect(unreachablePages(conMenu)).toEqual([]);

    const aislada = sitio(
      [...demo.pages!, pagina("oculta", [objeto("b", { type: "button", action: "page", target: "oculta" })])],
      { nav: [{ pageSlug: "inicio" }] },
    );
    expect(unreachablePages(aislada)).toEqual(["oculta"]);
  });
});

describe("retargetPageLinks", () => {
  it("redirige botones y links a otra página sin tocar el original", () => {
    const antes = JSON.stringify(demo);
    const nuevo = retargetPageLinks(demo, "contacto", "inicio");
    expect(JSON.stringify(demo)).toBe(antes);
    expect(incomingLinks(nuevo, "contacto")).toEqual([]);
    const t1 = nuevo.pages![0].canvas.objects.find((o) => o.id === "t1")!;
    expect(t1.link).toEqual({ action: "page", target: "inicio" });

    const otro = retargetPageLinks(demo, "habitaciones", "contacto");
    const b1 = otro.pages![0].canvas.objects.find((o) => o.id === "b1")!;
    expect(b1.target).toBe("contacto");
    expect(b1.action).toBe("page");
  });

  it("redirige los destinos vacíos cuando se reemplaza la de inicio", () => {
    const nuevo = retargetPageLinks(demo, "inicio", "contacto");
    const b3 = nuevo.pages![1].canvas.objects.find((o) => o.id === "b3")!;
    expect(b3.target).toBe("contacto");
  });

  it("no cambia los objetos de la página de origen", () => {
    const propio = sitio([
      pagina("inicio", []),
      pagina("a", [objeto("b", { type: "button", action: "page", target: "a" })]),
    ]);
    const nuevo = retargetPageLinks(propio, "a", "inicio");
    expect(nuevo.pages![1]).toBe(propio.pages![1]);
  });

  it("funciona en un sitio de una sola página", () => {
    const single: WebsiteContent = {
      theme: DEFAULT_THEME,
      canvas: pagina("x", [objeto("b", { link: { action: "page", target: "vieja" } })]).canvas,
    };
    const nuevo = retargetPageLinks(single, "vieja", "inicio");
    expect(nuevo.canvas.objects[0].link?.target).toBe("inicio");
    expect(retargetPageLinks(single, "inicio", "x")).toBe(single);
  });
});

describe("setPageLink (crear vínculo arrastrando)", () => {
  const base = () =>
    sitio([
      pagina("inicio", [
        objeto("btn", { type: "button", label: "Ver", action: "reserve" }),
        objeto("btn-link", { type: "button", link: { action: "url", target: "https://x.test" } }),
        objeto("foto", { type: "image" }),
      ]),
      pagina("habitaciones", []),
      pagina("contacto", []),
    ]);

  it("un botón sin link pasa a ir a la página con action/target, sin tocar el original", () => {
    const content = base();
    const next = setPageLink(content, "inicio", "btn", "habitaciones");
    const btn = next.pages![0].canvas.objects[0];
    expect(btn).toMatchObject({ action: "page", target: "habitaciones" });
    expect(btn.link).toBeUndefined();
    expect(content.pages![0].canvas.objects[0].action).toBe("reserve");
    expect(next.pages![1]).toBe(content.pages![1]);
    expect(pageLinks(next)).toContainEqual({
      fromSlug: "inicio",
      objectId: "btn",
      toSlug: "habitaciones",
      broken: false,
    });
  });

  it("un objeto con link cambia el link; uno sin link ni botón recibe un link", () => {
    const next = setPageLink(base(), "inicio", "btn-link", "contacto");
    expect(next.pages![0].canvas.objects[1].link).toEqual({ action: "page", target: "contacto" });
    const foto = setPageLink(base(), "inicio", "foto", "contacto").pages![0].canvas.objects[2];
    expect(foto.link).toEqual({ action: "page", target: "contacto" });
  });

  it("sin cambios devuelve el mismo contenido", () => {
    const content = base();
    const once = setPageLink(content, "inicio", "btn", "habitaciones");
    expect(setPageLink(once, "inicio", "btn", "habitaciones")).toBe(once);
    expect(setPageLink(content, "inicio", "no-existe", "contacto")).toBe(content);
    expect(setPageLink(content, "no-existe", "btn", "contacto")).toBe(content);
  });

  it("en un sitio de una página cambia el lienzo principal", () => {
    const unica = pagina("inicio", [objeto("btn", { type: "button", action: "reserve" })]);
    const content: WebsiteContent = { theme: DEFAULT_THEME, siteType: "single", canvas: unica.canvas };
    const next = setPageLink(content, "inicio", "btn", "otra");
    expect(next.canvas.objects[0]).toMatchObject({ action: "page", target: "otra" });
  });
});

