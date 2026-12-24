import { describe, expect, it } from "vitest";

import {
  guestOrderValid,
  guestPartPhoto,
  guestPartText,
  guestScreensSaveError,
  hideReservarOkAlert,
  moveGuestPart,
  preserveGuestScreens,
  resetGuestScreen,
  resolveGuestParts,
  sanitizeGuestScreens,
  stripInvalidGuestScreens,
  withGuestOptions,
  withGuestScreenParts,
  withGuestStyle,
  type GuestScreens,
} from "../../src/lib/guest-screens";
import { websiteContentSchema } from "../../src/lib/website-schema";

const GALERIA: GuestScreens = { version: 1, style: "galeria" };

describe("guestScreens: saneado (nunca dejar el sitio en blanco)", () => {
  it("una clave inválida se ignora y el resto del contenido queda intacto", () => {
    const raw = {
      theme: { primary: "#111111", accent: "#222222", background: "#ffffff", text: "#000000", font: "sans" },
      canvas: { width: 1000, height: 1600, background: "#ffffff", objects: [] },
      guestScreens: { version: 99, style: "otra-cosa", screens: "nope" },
    };
    const clean = stripInvalidGuestScreens(raw) as typeof raw & { guestScreens?: unknown };
    expect(clean.guestScreens).toBeUndefined();
    // El contenido saneado valida entero y conserva el lienzo (no cae al fallback).
    const parsed = websiteContentSchema.safeParse(clean);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.canvas.width).toBe(1000);
  });

  it("una clave válida se conserva", () => {
    const raw = {
      theme: { primary: "#111111", accent: "#222222", background: "#ffffff", text: "#000000", font: "sans" },
      canvas: { width: 1000, height: 1600, background: "#ffffff", objects: [] },
      guestScreens: GALERIA,
    };
    const clean = stripInvalidGuestScreens(raw) as typeof raw & { guestScreens?: GuestScreens };
    expect(clean.guestScreens?.style).toBe("galeria");
    expect(websiteContentSchema.safeParse(clean).success).toBe(true);
  });

  it("sanitizeGuestScreens descarta estilos y versiones desconocidos", () => {
    expect(sanitizeGuestScreens({ version: 1, style: "editorial" })).toBeUndefined();
    expect(sanitizeGuestScreens({ version: 2, style: "galeria" })).toBeUndefined();
    expect(sanitizeGuestScreens(GALERIA)?.style).toBe("galeria");
    expect(sanitizeGuestScreens(undefined)).toBeUndefined();
  });
});

describe("guestScreens: preservar ante plantilla/arranque", () => {
  it("si lo nuevo no trae la clave, queda la anterior (applyTemplate / buildStartContent)", () => {
    const next = preserveGuestScreens({ theme: {}, canvas: {} }, { guestScreens: GALERIA }) as Record<
      string,
      unknown
    >;
    expect(next.guestScreens).toEqual(GALERIA);
  });

  it("si lo nuevo ya trae la clave (plantilla propia), manda lo nuevo", () => {
    const own: GuestScreens = { version: 1, style: "galeria", screens: { elegir: { parts: [{ id: "hero" }] } } };
    const next = preserveGuestScreens({ guestScreens: own }, { guestScreens: GALERIA }) as Record<
      string,
      unknown
    >;
    expect(next.guestScreens).toEqual(own);
  });

  it("sin clave en lo anterior, lo nuevo queda como está", () => {
    const next = preserveGuestScreens({ theme: {} }, { theme: {} });
    expect("guestScreens" in next).toBe(false);
  });
});

describe("guestScreens: resolución de partes al mostrar", () => {
  it("respeta el orden guardado e ignora ids desconocidos y duplicados", () => {
    const parts = resolveGuestParts("elegir", {
      parts: [
        { id: "categorias" },
        { id: "inexistente" },
        { id: "categorias" },
        { id: "buscador" },
      ],
    });
    // Etapa 2: el buscador va siempre antes que las habitaciones, aun si el
    // guardado las traía al revés (el resto del orden se respeta).
    expect(parts.map((p) => p.id)).toEqual(["hero", "buscador", "categorias", "resumen"]);
  });

  it("las obligatorias aparecen siempre, aunque falten o vengan ocultas", () => {
    const datos = resolveGuestParts("datos", { parts: [{ id: "formulario", visible: false }] });
    expect(datos.map((p) => p.id)).toEqual(["formulario"]);
    expect(datos[0].visible).toBe(true);
    const pago = resolveGuestParts("pago", undefined);
    expect(pago.map((p) => p.id)).toEqual(["resumen", "opciones", "acciones"]);
    expect(pago.every((p) => p.visible)).toBe(true);
  });

  it("las opcionales respetan visible:false guardado", () => {
    const parts = resolveGuestParts("elegir", { parts: [{ id: "hero", visible: false }] });
    expect(parts.find((p) => p.id === "hero")?.visible).toBe(false);
  });
});

describe("guestScreens: validación al guardar (servidor)", () => {
  it("acepta ausente, sin pantallas y con opcionales ocultas", () => {
    expect(guestScreensSaveError(undefined)).toBeNull();
    expect(guestScreensSaveError(GALERIA)).toBeNull();
    expect(
      guestScreensSaveError({
        version: 1,
        style: "galeria",
        screens: { elegir: { parts: [{ id: "hero", visible: false }] } },
      }),
    ).toBeNull();
  });

  it("rechaza obligatorias ocultas, ids desconocidos y duplicados", () => {
    expect(
      guestScreensSaveError({
        version: 1,
        screens: { elegir: { parts: [{ id: "buscador", visible: false }] } },
      }),
    ).not.toBeNull();
    expect(
      guestScreensSaveError({
        version: 1,
        screens: { elegir: { parts: [{ id: "no-existe" }] } },
      }),
    ).not.toBeNull();
    expect(
      guestScreensSaveError({
        version: 1,
        screens: { elegir: { parts: [{ id: "hero" }, { id: "hero" }] } },
      }),
    ).not.toBeNull();
  });
});

describe("withGuestStyle: un solo estilo para todas las pantallas", () => {
  it("poner Galería conserva partes ya guardadas", () => {
    const before = { guestScreens: { version: 1, screens: { elegir: { parts: [{ id: "hero" }] } } } };
    const next = withGuestStyle(before, "galeria") as typeof before & { guestScreens: GuestScreens };
    expect(next.guestScreens.style).toBe("galeria");
    expect(next.guestScreens.screens?.elegir?.parts).toEqual([{ id: "hero" }]);
  });

  it("sacar el estilo conserva las partes pero sin estilo (pantallas de hoy)", () => {
    const before = { guestScreens: { ...GALERIA, screens: { elegir: { parts: [{ id: "hero" }] } } } };
    const next = withGuestStyle(before, undefined) as typeof before & { guestScreens: GuestScreens };
    expect(next.guestScreens.style).toBeUndefined();
    expect(next.guestScreens.screens?.elegir?.parts).toEqual([{ id: "hero" }]);
  });

  it("sin estilo ni partes no queda clave", () => {
    const next = withGuestStyle({ theme: {} }, undefined);
    expect("guestScreens" in next).toBe(false);
  });
});

describe("hideReservarOkAlert: solo «Solicitud recibida.» con tarjeta visible", () => {
  it("oculta solo ese texto cuando hay código (tarjeta de confirmación)", () => {
    expect(hideReservarOkAlert(true, "RG-001", "Solicitud recibida.")).toBe(true);
  });

  it("«Pago recibido» y cualquier otro aviso se ven siempre", () => {
    expect(hideReservarOkAlert(true, "RG-001", "Pago recibido")).toBe(false);
    expect(hideReservarOkAlert(true, "RG-001", "Otro aviso")).toBe(false);
  });

  it("sin código (sin tarjeta) o sin Galería no se oculta nada", () => {
    expect(hideReservarOkAlert(true, undefined, "Solicitud recibida.")).toBe(false);
    expect(hideReservarOkAlert(false, "RG-001", "Solicitud recibida.")).toBe(false);
  });
});

describe("mi-estadia: orden sin estilo (el de master)", () => {
  it("bloques, compartir, llegada, Wi-Fi, cuenta, WhatsApp", () => {
    const ids = resolveGuestParts("mi-estadia", undefined).map((p) => p.id);
    expect(ids).toEqual(["hero", "bloques", "compartir", "llegada", "wifi", "cuenta", "whatsapp"]);
  });
});

describe("Etapa 2: el buscador va siempre antes que las habitaciones", () => {
  it("resolveGuestParts corrige un guardado al revés al mostrar", () => {
    const ids = resolveGuestParts("elegir", {
      parts: [{ id: "categorias" }, { id: "buscador" }, { id: "hero" }],
    }).map((p) => p.id);
    expect(ids.indexOf("buscador")).toBeLessThan(ids.indexOf("categorias"));
    expect(ids).toContain("hero");
  });

  it("el guardado rechaza buscador después de habitaciones", () => {
    expect(
      guestScreensSaveError({
        version: 1,
        style: "galeria",
        screens: { elegir: { parts: [{ id: "categorias" }, { id: "buscador" }] } },
      }),
    ).toBeTruthy();
    expect(
      guestScreensSaveError({
        version: 1,
        style: "galeria",
        screens: { elegir: { parts: [{ id: "buscador" }, { id: "categorias" }] } },
      }),
    ).toBeNull();
  });

  it("moveGuestPart mueve cuando se puede y frena al cruzar la restricción", () => {
    const parts = [{ id: "hero" }, { id: "buscador" }, { id: "categorias" }, { id: "resumen" }];
    expect(moveGuestPart("elegir", parts, 3, 0)?.map((p) => p.id)).toEqual([
      "resumen",
      "hero",
      "buscador",
      "categorias",
    ]);
    expect(moveGuestPart("elegir", parts, 1, 2)).toBeNull(); // buscador tras habitaciones
    expect(moveGuestPart("elegir", parts, 2, 1)).toBeNull(); // habitaciones antes del buscador
    expect(guestOrderValid("elegir", ["buscador", "categorias"])).toBe(true);
    expect(guestOrderValid("elegir", ["categorias", "buscador"])).toBe(false);
    expect(guestOrderValid("mi-estadia", ["cuenta", "wifi"])).toBe(true);
  });
});

describe("Etapa 2: textos por idioma (ES vale en ES; EN solo si se cargó en EN)", () => {
  const screens: GuestScreens["screens"] = {
    elegir: {
      parts: [
        { id: "categorias", title: "Elegí tu habitación", buttonLabel: "Quiero esta" },
        { id: "buscador", title: "Fechas", titleEn: "Dates", buttonLabelEn: "Check" },
      ],
    },
  };

  it("en español usan lo cargado en español (vacío = texto de siempre)", () => {
    expect(guestPartText(screens, "elegir", "categorias", "es")).toEqual({
      title: "Elegí tu habitación",
      buttonLabel: "Quiero esta",
    });
    expect(guestPartText(screens, "elegir", "hero", "es")).toEqual({});
  });

  it("en inglés queda el texto original salvo lo cargado en inglés", () => {
    expect(guestPartText(screens, "elegir", "categorias", "en")).toEqual({});
    expect(guestPartText(screens, "elegir", "buscador", "en")).toEqual({
      title: "Dates",
      buttonLabel: "Check",
    });
    expect(guestPartText(screens, "elegir", "buscador", "es")).toEqual({ title: "Fechas" });
  });
});

describe("Etapa 2: foto de portada y zona visible", () => {
  it("sin foto elegida usa la del sitio; la zona por defecto es centro", () => {
    expect(guestPartPhoto(undefined, "elegir", "hero", "https://x/cover.jpg")).toEqual({
      src: "https://x/cover.jpg",
      objectPosition: "center",
    });
    expect(guestPartPhoto(undefined, "elegir", "hero", null)).toEqual({
      src: null,
      objectPosition: "center",
    });
  });

  it("la foto elegida manda y la zona se traduce a object-position", () => {
    const screens: GuestScreens["screens"] = {
      elegir: { parts: [{ id: "hero", photoUrl: "https://x/otra.jpg", photoPosition: "bottom" }] },
    };
    expect(guestPartPhoto(screens, "elegir", "hero", "https://x/cover.jpg")).toEqual({
      src: "https://x/otra.jpg",
      objectPosition: "center bottom",
    });
  });
});

describe("Etapa 2: reseteo por pantalla y opciones generales", () => {
  it("resetGuestScreen borra solo esa pantalla y conserva estilo/opciones", () => {
    const content = {
      theme: {},
      guestScreens: {
        version: 1,
        style: "galeria",
        options: { font: "serif" },
        screens: {
          elegir: { parts: [{ id: "hero" }] },
          "mi-estadia": { parts: [{ id: "wifi" }] },
        },
      },
    } as never;
    const next = resetGuestScreen(content, "elegir") as unknown as {
      guestScreens: GuestScreens;
    };
    expect(next.guestScreens.style).toBe("galeria");
    expect(next.guestScreens.options).toEqual({ font: "serif" });
    expect(next.guestScreens.screens?.elegir).toBeUndefined();
    expect(next.guestScreens.screens?.["mi-estadia"]?.parts).toEqual([{ id: "wifi" }]);
  });

  it("withGuestScreenParts y withGuestOptions escriben sin perder el resto", () => {
    const base = { guestScreens: GALERIA } as never;
    const withParts = withGuestScreenParts(base, "datos", [
      { id: "formulario", title: "Tus datos", buttonLabel: "Enviar" },
    ]) as unknown as { guestScreens: GuestScreens };
    const withOpts = withGuestOptions(withParts, {
      font: "sans",
      borders: "rectos",
    }) as unknown as { guestScreens: GuestScreens };
    expect(withOpts.guestScreens.screens?.datos?.parts?.[0].buttonLabel).toBe("Enviar");
    expect(withOpts.guestScreens.options).toEqual({ font: "sans", borders: "rectos" });
    expect(withOpts.guestScreens.style).toBe("galeria");
  });
});
