import { describe, expect, it } from "vitest";

import { buttonHref, buttonLabel } from "@/lib/site-button";
import type { CanvasObject } from "@/lib/website";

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
