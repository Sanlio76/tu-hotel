import { describe, expect, it } from "vitest";

import {
  buttonHref,
  buttonLabel,
  linkHref,
  objectHref,
  objectLinkLabel,
} from "@/lib/site-button";
import { navItems, type CanvasObject, type WebsiteContent } from "@/lib/website-model";

function button(patch: Partial<CanvasObject> = {}): CanvasObject {
  return {
    id: "b-1",
    type: "button",
    x: 0,
    y: 0,
    w: 240,
    h: 56,
    label: "Reservar",
    action: "reserve",
    ...patch,
  };
}

describe("buttonHref", () => {
  it("reserve apunta al widget de reserva", () => {
    expect(buttonHref(button({ action: "reserve" }))).toBe("#site-booking");
  });

  it("whatsapp arma wa.me con solo dígitos", () => {
    expect(buttonHref(button({ action: "whatsapp", target: "+54 9 11 3456-7890" }))).toBe(
      "https://wa.me/5491134567890",
    );
  });

  it("whatsapp sin número devuelve null", () => {
    expect(buttonHref(button({ action: "whatsapp", target: "abc" }))).toBeNull();
  });

  it("phone arma tel: limpiando signos", () => {
    expect(buttonHref(button({ action: "phone", target: "+54 (11) 3456-7890" }))).toBe(
      "tel:+541134567890",
    );
  });

  it("url solo acepta http(s) o rutas internas", () => {
    expect(buttonHref(button({ action: "url", target: "https://example.com" }))).toBe(
      "https://example.com",
    );
    expect(buttonHref(button({ action: "url", target: "/otra-pagina" }))).toBe("/otra-pagina");
  });

  it("url rechaza javascript: y esquemas raros", () => {
    expect(buttonHref(button({ action: "url", target: "javascript:alert(1)" }))).toBeNull();
    expect(buttonHref(button({ action: "url", target: "data:text/html,x" }))).toBeNull();
  });

  it("page arma la ruta a otra página del sitio", () => {
    const opts = { sitePath: "/h/demo-giraldilla", homeSlug: "inicio" };
    expect(buttonHref(button({ action: "page", target: "habitaciones" }), opts)).toBe(
      "/h/demo-giraldilla/habitaciones",
    );
  });

  it("page hacia el inicio apunta a la raíz del sitio", () => {
    const opts = { sitePath: "/h/demo-giraldilla", homeSlug: "inicio" };
    expect(buttonHref(button({ action: "page", target: "inicio" }), opts)).toBe(
      "/h/demo-giraldilla",
    );
  });

  it("page sin contexto devuelve null", () => {
    expect(buttonHref(button({ action: "page", target: "habitaciones" }))).toBeNull();
  });
});

describe("buttonLabel", () => {
  it("usa el texto del botón", () => {
    expect(buttonLabel(button({ label: "Escribinos" }))).toBe("Escribinos");
  });

  it("cae a 'Reservar' si está vacío", () => {
    expect(buttonLabel(button({ label: "   " }))).toBe("Reservar");
    expect(buttonLabel(button({ label: undefined }))).toBe("Reservar");
  });
});

function image(patch: Partial<CanvasObject> = {}): CanvasObject {
  return {
    id: "i-1",
    type: "image",
    x: 0,
    y: 0,
    w: 300,
    h: 200,
    url: "/foto.jpg",
    alt: "Fachada",
    ...patch,
  };
}

describe("objectHref (enlaces de cualquier objeto)", () => {
  const opts = { sitePath: "/h/demo-giraldilla", homeSlug: "inicio" };

  it("usa el enlace de una imagen a otra página", () => {
    const obj = image({ link: { action: "page", target: "habitaciones" } });
    expect(objectHref(obj, opts)).toBe("/h/demo-giraldilla/habitaciones");
  });

  it("el enlace a la página de inicio apunta a la raíz del sitio", () => {
    const obj = image({ link: { action: "page", target: "inicio" } });
    expect(objectHref(obj, opts)).toBe("/h/demo-giraldilla");
  });

  it("un texto puede enlazar a WhatsApp", () => {
    const obj = image({
      type: "text",
      text: "Escribinos",
      link: { action: "whatsapp", target: "+54 9 11 3456-7890" },
    });
    expect(objectHref(obj)).toBe("https://wa.me/5491134567890");
  });

  it("nunca acepta javascript: ni esquemas raros", () => {
    expect(
      objectHref(image({ link: { action: "url", target: "javascript:alert(1)" } })),
    ).toBeNull();
    expect(
      objectHref(image({ link: { action: "url", target: "data:text/html,x" } })),
    ).toBeNull();
    expect(
      objectHref(image({ link: { action: "url", target: "//evil.example" } })),
    ).toBeNull();
  });

  it("un objeto sin enlace no navega", () => {
    expect(objectHref(image())).toBeNull();
  });

  it("el enlace explícito tiene prioridad sobre la acción heredada del botón", () => {
    const obj = button({
      action: "reserve",
      link: { action: "url", target: "https://example.com" },
    });
    expect(objectHref(obj)).toBe("https://example.com");
  });

  it("los botones viejos (sin link) siguen usando su acción", () => {
    expect(objectHref(button({ action: "reserve" }))).toBe("#site-booking");
  });

  it("la página destino sin contexto devuelve null", () => {
    expect(
      objectHref(image({ link: { action: "page", target: "contacto" } })),
    ).toBeNull();
  });
});

describe("linkHref", () => {
  it("solo acepta http(s) o rutas internas", () => {
    expect(linkHref({ action: "url", target: "https://example.com" })).toBe(
      "https://example.com",
    );
    expect(linkHref({ action: "url", target: "/contacto" })).toBe("/contacto");
    expect(linkHref({ action: "url", target: "mailto:info@example.com" })).toBeNull();
  });
});

describe("objectLinkLabel", () => {
  it("describe el enlace con el contenido visible", () => {
    expect(objectLinkLabel(image())).toBe("Fachada");
    expect(objectLinkLabel(image({ type: "text", text: "Ver más\nsegunda línea" }))).toBe(
      "Ver más",
    );
  });
});

function content(pages: Array<{ slug: string; title: string }>, nav?: WebsiteContent["nav"]): WebsiteContent {
  const canvas = { width: 1000, height: 1600, background: "#fff", objects: [] };
  return {
    theme: {
      primary: "#134e48",
      accent: "#b98a2e",
      background: "#f8f4eb",
      text: "#22302c",
      font: "sans",
    },
    siteType: "multi",
    canvas,
    pages: pages.map((page) => ({ ...page, canvas })),
    nav,
  };
}

describe("navItems (menú de navegación)", () => {
  const pages = [
    { slug: "inicio", title: "Inicio" },
    { slug: "habitaciones", title: "Habitaciones" },
    { slug: "contacto", title: "Contacto" },
  ];

  it("sin menú guardado muestra todas las páginas en orden", () => {
    expect(navItems(content(pages)).map((row) => row.slug)).toEqual([
      "inicio",
      "habitaciones",
      "contacto",
    ]);
  });

  it("respeta orden, nombre visible y páginas ocultas", () => {
    const rows = navItems(
      content(pages, [
        { pageSlug: "contacto", label: "Escribinos" },
        { pageSlug: "inicio" },
      ]),
    );
    expect(rows).toEqual([
      { slug: "contacto", title: "Contacto", label: "Escribinos" },
      { slug: "inicio", title: "Inicio", label: "Inicio" },
    ]);
  });

  it("ignora filas de páginas eliminadas y duplicadas", () => {
    const rows = navItems(
      content(pages, [
        { pageSlug: "contacto" },
        { pageSlug: "borrada" },
        { pageSlug: "contacto" },
      ]),
    );
    expect(rows.map((row) => row.slug)).toEqual(["contacto"]);
  });

  it("un nombre visible vacío cae al título de la página", () => {
    const rows = navItems(content(pages, [{ pageSlug: "inicio", label: "   " }]));
    expect(rows[0]?.label).toBe("Inicio");
  });
});

describe("linkHref · destino de página", () => {
  const opts = { sitePath: "/h/demo", homeSlug: "inicio" };
  it("rechaza destinos que no son un slug de página", () => {
    expect(linkHref({ action: "page", target: "../admin" }, opts)).toBeNull();
    expect(linkHref({ action: "page", target: "a/b" }, opts)).toBeNull();
    expect(linkHref({ action: "page", target: "Habitaciones" }, opts)).toBeNull();
  });
  it("acepta slugs válidos", () => {
    expect(linkHref({ action: "page", target: "pagina-2" }, opts)).toBe("/h/demo/pagina-2");
  });
});
