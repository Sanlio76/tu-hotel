import { describe, expect, it } from "vitest";

import {
  mergePortalTemplate,
  resolveGuestPortalLayout,
  type GuestPortalLayout,
} from "@/lib/guest-portal-layout";
import { PORTAL_TEMPLATES } from "@/lib/portal-templates";
import {
  validarPlantillaPortal,
  validarPlantillasPortal,
} from "@/lib/portal-template-validar";

describe("plantillas del portal por carpeta (src/plantillas-portal)", () => {
  it("carga las 4 plantillas actuales, en orden de carpeta", () => {
    expect(PORTAL_TEMPLATES.map((t) => t.id)).toEqual(["apart", "blanco", "boutique", "cabanas"]);
    for (const tpl of PORTAL_TEMPLATES) {
      expect(tpl.name.trim()).not.toBe("");
      expect(tpl.description.trim()).not.toBe("");
    }
  });

  it("apart y cabanas traen 3 páginas con los nombres del diseño; boutique y blanco, 1", () => {
    const nombres = (id: string) =>
      PORTAL_TEMPLATES.find((t) => t.id === id)!.layout.pages.map((p) => p.name_es);
    expect(nombres("apart")).toEqual(["Mi estadía", "Servicios", "Qué hacer"]);
    expect(nombres("cabanas")).toEqual(["Mi estadía", "La cabaña", "Alrededores"]);
    expect(nombres("boutique")).toHaveLength(1);
    expect(nombres("blanco")).toHaveLength(1);
  });

  it("blanco solo trae bloques fijos y todas traen PIN en la primera página", () => {
    const fijos = new Set(["horarios", "pin", "checkin", "reglas", "info", "agenda"]);
    const blanco = PORTAL_TEMPLATES.find((t) => t.id === "blanco")!;
    expect(blanco.layout.pages[0].blocks.every((b) => fijos.has(b.type))).toBe(true);
    for (const tpl of PORTAL_TEMPLATES) {
      expect(tpl.layout.pages[0].blocks.filter((b) => b.type === "pin")).toHaveLength(1);
    }
  });

  it("todas validan con la misma validación del script `portal:validar`", () => {
    const errores = validarPlantillasPortal(
      PORTAL_TEMPLATES.map((tpl) => ({ carpeta: tpl.id, datos: tplToRaw(tpl) })),
    );
    expect(errores).toEqual([]);
  });

  it("sin URLs externas ni secretos: solo marcadores https://[tu-hotel]/…", () => {
    for (const tpl of PORTAL_TEMPLATES) {
      const json = JSON.stringify(tpl.layout);
      expect(json).not.toMatch(/http:\/\//);
      expect(json).not.toMatch(/wa\.me|tel:/);
      for (const m of json.matchAll(/https:\/\/[^" ]+/g)) {
        expect(m[0]).toMatch(/^https:\/\/\[/);
      }
    }
  });
});

function tplToRaw(tpl: (typeof PORTAL_TEMPLATES)[number]) {
  return { id: tpl.id, name: tpl.name, description: tpl.description, layout: tpl.layout };
}

describe("validarPlantillaPortal", () => {
  const apart = structuredClone(PORTAL_TEMPLATES.find((t) => t.id === "apart")!);

  it("rechaza id distinto de la carpeta y plantilla duplicada", () => {
    expect(validarPlantillaPortal(tplToRaw(apart), "otra").join(" ")).toMatch(
      /igual al nombre de la carpeta/,
    );
    const errores = validarPlantillasPortal([
      { carpeta: "apart", datos: tplToRaw(apart) },
      { carpeta: "apart", datos: tplToRaw(structuredClone(apart)) },
    ]);
    expect(errores.join(" ")).toMatch(/ya lo usa la carpeta/);
  });

  it("rechaza URL externa real, secreto y bloques sin pin en la primera página", () => {
    const roto = structuredClone(apart);
    const foto = roto.layout.pages[1].blocks.find((b) => b.type === "foto");
    if (foto) foto.url = "https://picsum.photos/seed/x/800/600";
    roto.layout.pages[0].blocks = roto.layout.pages[0].blocks.filter((b) => b.type !== "pin");
    const errores = validarPlantillaPortal(tplToRaw(roto), "apart").join(" ");
    expect(errores).toMatch(/URL externa/);
    expect(errores).toMatch(/exactamente un bloque «pin»/);

    const secreto = structuredClone(apart);
    const wifi = secreto.layout.pages[0].blocks.find((b) => b.type === "wifi");
    if (wifi) wifi.password = "api_key=abc12345";
    expect(validarPlantillaPortal(tplToRaw(secreto), "apart").join(" ")).toMatch(/secreto/);
  });

  it("rechaza ids de bloque duplicados en una página", () => {
    const roto = structuredClone(apart);
    roto.layout.pages[0].blocks.push({ ...roto.layout.pages[0].blocks[0] });
    expect(validarPlantillaPortal(tplToRaw(roto), "apart").join(" ")).toMatch(/repite el id/);
  });
});

describe("mergePortalTemplate (aplicar conserva lo cargado)", () => {
  const actual: GuestPortalLayout = resolveGuestPortalLayout({
    v: 1,
    pages: [
      {
        id: "mi-estadia",
        name_es: "Mi estadía",
        blocks: [
          { id: "pin", type: "pin", visible: true },
          { id: "wifi-propio", type: "wifi", visible: true, title_es: "Mi wifi", network: "WifiDelHotel", password: "clave-real" },
          { id: "pdf-propio", type: "pdf", visible: true, url: "https://hotel.test/portal/reglas.pdf", label_es: "Mis reglas", name: "reglas.pdf", size: 1024 },
          { id: "texto-propio", type: "texto", visible: true, title_es: "Mío", body_es: "Texto propio que se reemplaza" },
        ],
      },
    ],
  });
  const apart = PORTAL_TEMPLATES.find((t) => t.id === "apart")!;

  it("conserva red/clave wifi y archivo pdf, y reemplaza los bloques propios", () => {
    const merged = mergePortalTemplate(actual, apart.layout);
    const wifi = merged.pages.flatMap((p) => p.blocks).find((b) => b.type === "wifi");
    expect(wifi).toMatchObject({ network: "WifiDelHotel", password: "clave-real" });
    const pdf = merged.pages.flatMap((p) => p.blocks).find((b) => b.type === "pdf");
    expect(pdf).toMatchObject({ url: "https://hotel.test/portal/reglas.pdf", name: "reglas.pdf", size: 1024 });
    // El texto propio desaparece; manda la plantilla.
    expect(JSON.stringify(merged)).not.toContain("Texto propio que se reemplaza");
    expect(merged.pages).toHaveLength(3);
    expect(merged.pages[0].blocks.find((b) => b.type === "pin")).toMatchObject({
      visible: true,
      for_companions: false,
    });
  });

  it("sin wifi/pdf previos deja los de la plantilla tal cual", () => {
    const sinNada = resolveGuestPortalLayout(null);
    const merged = mergePortalTemplate(sinNada, apart.layout);
    const wifi = merged.pages.flatMap((p) => p.blocks).find((b) => b.type === "wifi");
    expect(wifi).toMatchObject({ network: "[Red wifi del apart]" });
  });
});
