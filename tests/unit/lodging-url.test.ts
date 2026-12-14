import { describe, expect, it } from "vitest";

import {
  legacyLodgingHref,
  lodgingHref,
  nightsText,
  rateLabel,
} from "@/app/(app)/dashboard/[hotelId]/rooms/lodging-url";

describe("Alojamiento y tarifas: URLs (Paquete 20)", () => {
  it("arma la URL con la pestaña y omite los parámetros vacíos", () => {
    expect(lodgingHref("h1", { tab: "tipos", edit: "c1", q: "" })).toBe("/dashboard/h1/rooms?tab=tipos&edit=c1");
    expect(lodgingHref("h1", {})).toBe("/dashboard/h1/rooms");
  });

  it("las rutas viejas van a su pestaña y conservan el aviso", () => {
    expect(legacyLodgingHref("h1", "tarifas", { ok: "Tarifa «A» creada" })).toBe(
      "/dashboard/h1/rooms?tab=tarifas&ok=Tarifa+%C2%ABA%C2%BB+creada",
    );
    expect(legacyLodgingHref("h1", "promos", { error: ["Uno", "Dos"] })).toBe("/dashboard/h1/rooms?tab=promos&error=Uno");
    expect(legacyLodgingHref("h1", "promos", {})).toBe("/dashboard/h1/rooms?tab=promos");
  });
});

describe("noches en texto corto", () => {
  it("dos noches se nombran; tres o más seguidas son un rango, también pasando por el domingo", () => {
    expect(nightsText([5, 6])).toBe("vie y sáb");
    expect(nightsText([1, 2, 3, 4])).toBe("lun a jue");
    expect(nightsText([1, 2, 3, 4, 7])).toBe("dom a jue");
    expect(nightsText([5, 6, 7])).toBe("vie a dom");
    expect(nightsText([1, 3, 5])).toBe("lun, mié y vie");
    expect(nightsText([6])).toBe("sáb");
    expect(nightsText([])).toBe("ninguna");
  });
});

describe("nombre de tarifa", () => {
  it("no repite la palabra «tarifa»", () => {
    expect(rateLabel("Tarifa Habitación Doble")).toBe("Tarifa Habitación Doble");
    expect(rateLabel("Mostrador")).toBe("tarifa Mostrador");
  });
});
