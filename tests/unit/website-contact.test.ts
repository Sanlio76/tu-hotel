import { describe, expect, it } from "vitest";

import { contactEmailFromCanvas } from "@/lib/website-contact";

describe("contactEmailFromCanvas", () => {
  it("extrae el email de un objeto de texto del lienzo", () => {
    const content = {
      canvas: {
        objects: [
          { type: "text", text: "Reservas" },
          {
            type: "text",
            text: "Contacto\n+54 2241 15-0000\nHOLA@LAGIRALDILLA.LOCAL\nChascomús",
          },
        ],
      },
    };

    expect(contactEmailFromCanvas(content)).toBe("hola@lagiraldilla.local");
  });

  it("ignora imágenes, formas y textos sin email", () => {
    const content = {
      canvas: {
        objects: [
          { type: "image", text: "imagen@demo.local" },
          { type: "shape", text: "forma@demo.local" },
          { type: "text", text: "Sin datos de contacto" },
        ],
      },
    };

    expect(contactEmailFromCanvas(content)).toBeNull();
  });

  it("no usa el bloque contact legado", () => {
    const legacy = {
      blocks: [{ type: "contact", content: { email: "viejo@demo.local" } }],
    };

    expect(contactEmailFromCanvas(legacy)).toBeNull();
  });

  it("tolera contenido ausente o malformado", () => {
    expect(contactEmailFromCanvas(null)).toBeNull();
    expect(contactEmailFromCanvas({})).toBeNull();
    expect(contactEmailFromCanvas({ canvas: null })).toBeNull();
    expect(contactEmailFromCanvas({ canvas: { objects: "no-es-array" } })).toBeNull();
    expect(
      contactEmailFromCanvas({
        canvas: { objects: [null, "texto", { type: "text", text: 42 }] },
      }),
    ).toBeNull();
  });

  it("devuelve el primero en orden de lectura y limpia la puntuación", () => {
    const content = {
      canvas: {
        objects: [
          { type: "text", text: "Escribinos a reservas@hotel.com." },
          { type: "text", text: "hola@hotel.com" },
        ],
      },
    };

    expect(contactEmailFromCanvas(content)).toBe("reservas@hotel.com");
  });
});
