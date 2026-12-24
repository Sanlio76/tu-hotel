import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SinHabitaciones } from "../../src/app/h/[slug]/reservar/sin-habitaciones";

import {
  isHotelPublicHost,
  isHotelPublicPage,
  isHotelPublicPath,
} from "../../src/components/brand/public-site";
import {
  desktopCanvasWidth,
  desktopEdgeBleed,
  hotelFooterLine,
  SITE_DESKTOP_MAX_WIDTH,
} from "../../src/lib/website-model";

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

describe("desktopEdgeBleed: extensión a los bordes de la ventana", () => {
  const base = { canvasWidth: 1200, containerWidth: 1600 };

  it("toca los dos bordes: se extiende de lado a lado", () => {
    expect(desktopEdgeBleed({ ...base, x: 0, objectWidth: 1200 })).toEqual({
      leftPx: 200,
      rightPx: 200,
    });
  });

  it("toca solo el izquierdo o solo el derecho: solo hacia ese lado", () => {
    expect(desktopEdgeBleed({ ...base, x: 0, objectWidth: 400 })).toEqual({
      leftPx: 200,
      rightPx: 0,
    });
    expect(desktopEdgeBleed({ ...base, x: 800, objectWidth: 400 })).toEqual({
      leftPx: 0,
      rightPx: 200,
    });
  });

  it("no toca ningún borde: no se extiende", () => {
    expect(desktopEdgeBleed({ ...base, x: 100, objectWidth: 400 })).toEqual({
      leftPx: 0,
      rightPx: 0,
    });
  });

  it("un objeto girado no se extiende aunque toque los bordes", () => {
    expect(
      desktopEdgeBleed({ ...base, x: 0, objectWidth: 1200, rotationDegrees: 45 }),
    ).toEqual({ leftPx: 0, rightPx: 0 });
  });

  it("con la ventana más angosta que 1200 px no hay extensión", () => {
    expect(
      desktopEdgeBleed({ canvasWidth: 1400, x: 0, objectWidth: 1400, containerWidth: 900 }),
    ).toEqual({ leftPx: 0, rightPx: 0 });
    expect(
      desktopEdgeBleed({ canvasWidth: 1000, x: 0, objectWidth: 1000, containerWidth: 1000 }),
    ).toEqual({ leftPx: 0, rightPx: 0 });
  });

  it("sin medición del contenedor (0) no se extiende", () => {
    expect(
      desktopEdgeBleed({ canvasWidth: 1200, x: 0, objectWidth: 1200, containerWidth: 0 }),
    ).toEqual({ leftPx: 0, rightPx: 0 });
  });
});

describe("pie del sitio público (hotelFooterLine)", () => {
  it("dice {hotel} · © {año} sin aviso para hoteles reales", () => {
    expect(hotelFooterLine("La Giraldilla", 2026, "lagiraldilla")).toBe("La Giraldilla · © 2026");
  });

  it("el aviso de datos ficticios queda solo en el hotel demo", () => {
    expect(hotelFooterLine("Hotel Demo Giraldilla", 2026, "demo-giraldilla")).toBe(
      "Hotel Demo Giraldilla · © 2026 · datos ficticios de demostración",
    );
  });

  it("la vista previa suma su marca y conserva el aviso solo en el demo", () => {
    expect(hotelFooterLine("La Giraldilla", 2026, "lagiraldilla", { vistaPrevia: true })).toBe(
      "La Giraldilla · © 2026 · vista previa",
    );
    expect(hotelFooterLine("Hotel Demo Giraldilla", 2026, "demo-giraldilla", { vistaPrevia: true })).toBe(
      "Hotel Demo Giraldilla · © 2026 · vista previa · datos ficticios de demostración",
    );
  });
});

describe("legalTermsComplete y secciones de términos", () => {
  const legal = { name: "Hotel Ejemplo SRL", cuit: "30-12345678-9", address: "Calle 1", email: "hola@hotel.example" };

  it("exige datos legales completos y cancelación cargada", async () => {
    const { legalTermsComplete, legalTermsTexts } = await import("../../src/lib/legal-terms-template");
    expect(legalTermsComplete({ terms_cancellation_es: "Hasta 72 h antes." }, legal)).toBe(true);
    expect(legalTermsComplete({ terms_cancellation_en: "Up to 72h before." }, legal)).toBe(true);
    expect(legalTermsComplete({}, legal)).toBe(false);
    expect(legalTermsComplete({ terms_cancellation_es: "X" }, { ...legal, cuit: "" })).toBe(false);
    expect(legalTermsTexts({ terms_pets_es: "  No.  " }).petsEs).toBe("No.");
  });

  it("las secciones omiten lo no cargado y caen al otro idioma", async () => {
    const { termsSections } = await import("../../src/lib/legal-terms-template");
    const base = { depositPercent: 30, depositMinLabel: "$ 10.000", checkinTime: "15:00", texts: { cancellationEs: "Cancelación hasta 72 h antes." } };
    const es = termsSections("es", legal, base);
    expect(es.map((s) => s.heading)).toEqual(["Datos del hotel", "Reservas y pago", "Cancelación"]);
    expect(es[1].paragraphs.join(" ")).toContain("Seña: 30%");
    expect(es[1].paragraphs.join(" ")).toContain("Ingreso desde las 15:00");
    const en = termsSections("en", legal, base);
    expect(en.map((s) => s.heading)).toEqual(["Hotel details", "Bookings and payment", "Cancellation"]);
    expect(en[2].paragraphs[0]).toBe("Cancelación hasta 72 h antes.");
  });
});

describe("SinHabitaciones: mensaje y contactos cargados", () => {
  const labels = { whatsapp: "WhatsApp", telefono: "Teléfono", email: "Email" };
  const message = "Todavía no hay habitaciones para reservar online. Escribinos y te ayudamos.";

  it("muestra el mensaje y solo los contactos cargados", () => {
    const html = renderToStaticMarkup(
      createElement(SinHabitaciones, {
        message,
        contact: { whatsapp: "+54 9 2241 526427", phone: null, email: "hola@hotel.example" },
        labels,
      }),
    );
    expect(html).toContain(message);
    expect(html).toContain("wa.me/5492241526427");
    expect(html).toContain("hola@hotel.example");
    expect(html).not.toContain("Teléfono");
  });

  it("sin contactos cargados muestra solo el mensaje", () => {
    const html = renderToStaticMarkup(
      createElement(SinHabitaciones, {
        message,
        contact: { whatsapp: null, phone: null, email: null },
        labels,
      }),
    );
    expect(html).toContain(message);
    expect(html).not.toContain("wa.me");
    expect(html).not.toContain("mailto:");
  });
});
