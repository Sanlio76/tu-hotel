import { describe, expect, it } from "vitest";

import {
  isHotelPublicHost,
  isHotelPublicPage,
  isHotelPublicPath,
} from "../../src/components/brand/public-site";
import { desktopCanvasWidth, SITE_DESKTOP_MAX_WIDTH } from "../../src/lib/website-model";

describe("páginas públicas de hotel (sin marca tuhotel al cargar)", () => {
  it("por ruta: /h/{slug}/… en el apex", () => {
    expect(isHotelPublicPath("/h/demo-giraldilla")).toBe(true);
    expect(isHotelPublicPath("/h/demo-giraldilla/reservar")).toBe(true);
    expect(isHotelPublicPath("/h/demo-giraldilla/mi-estadia/abc")).toBe(true);
    expect(isHotelPublicPath("/dashboard/123")).toBe(false);
    expect(isHotelPublicPath("/login")).toBe(false);
    expect(isHotelPublicPath("/")).toBe(false);
  });

  it("por host: subdominio y dominio propio sí; plataforma, no", () => {
    expect(isHotelPublicHost("lagiraldilla.tuhotel.app")).toBe(true);
    expect(isHotelPublicHost("hotel.example.com")).toBe(true);
    expect(isHotelPublicHost("tuhotel.app")).toBe(false);
    expect(isHotelPublicHost("tuhotel.site")).toBe(false);
    expect(isHotelPublicHost("plataforma.tuhotel.app")).toBe(false);
    expect(isHotelPublicHost("localhost")).toBe(false);
    expect(isHotelPublicHost("plataforma-tuhotel.lagiraldilla.workers.dev")).toBe(false);
  });

  it("la combinación cubre el apex con /h y el subdominio sin prefijo", () => {
    expect(isHotelPublicPage("/h/demo/reservar", "tuhotel.app")).toBe(true);
    expect(isHotelPublicPage("/reservar", "lagiraldilla.tuhotel.app")).toBe(true);
    expect(isHotelPublicPage("/reservar", "hotel.example.com")).toBe(true);
    expect(isHotelPublicPage("/dashboard/x", "tuhotel.app")).toBe(false);
    expect(isHotelPublicPage("/h/demo", "plataforma-tuhotel.workers.dev")).toBe(true);
  });
});

describe("ancho de escritorio del lienzo", () => {
  it("acota a 1200 px o al ancho del lienzo si es menor", () => {
    expect(SITE_DESKTOP_MAX_WIDTH).toBe(1200);
    expect(desktopCanvasWidth(1600)).toBe(1200);
    expect(desktopCanvasWidth(1200)).toBe(1200);
    expect(desktopCanvasWidth(1000)).toBe(1000);
  });
});
