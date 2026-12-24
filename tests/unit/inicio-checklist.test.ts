import { describe, expect, it } from "vitest";

import {
  buildChecklist,
  isInternationalWhatsapp,
  type ChecklistFlags,
} from "../../src/lib/inicio-checklist";
import { inicioDestination } from "../../src/lib/onboarding";
import type { PermissionGrant } from "../../src/lib/permissions";

const FLAGS: ChecklistFlags = {
  contacto: false,
  legales: true,
  habitacionesPrecio: false,
  habitacionesFoto: true,
  terminos: false,
  mercadoPago: true,
  sitioPublicado: false,
};

const MANAGER: PermissionGrant[] = [
  { module: "settings", action: "manage" },
  { module: "rooms", action: "edit" },
  { module: "website", action: "publish" },
];

describe("isInternationalWhatsapp", () => {
  it("argentinos: exige +54 9 y 10 dígitos", () => {
    expect(isInternationalWhatsapp("+54 9 2241 52-6427")).toBe(true);
    expect(isInternationalWhatsapp("+5492241526427")).toBe(true);
    expect(isInternationalWhatsapp("5492241526427")).toBe(false); // sin el +
    expect(isInternationalWhatsapp("+54 2241 526427")).toBe(false); // sin el 9
    expect(isInternationalWhatsapp("+54 9 2241 52642")).toBe(false); // 9 dígitos
    expect(isInternationalWhatsapp("2241526427")).toBe(false); // local pelado
  });

  it("otros países: acepta formato internacional con +", () => {
    expect(isInternationalWhatsapp("+1 555 010 2030")).toBe(true);
    expect(isInternationalWhatsapp("+598 99 123 456")).toBe(true);
    expect(isInternationalWhatsapp("15550102030")).toBe(false); // sin +
    expect(isInternationalWhatsapp("+54 1 555")).toBe(false); // AR mal formado no pasa por «otro país»
    expect(isInternationalWhatsapp("")).toBe(false);
    expect(isInternationalWhatsapp(null)).toBe(false);
    expect(isInternationalWhatsapp(undefined)).toBe(false);
  });
});

describe("buildChecklist: textos directos y botón con verbo", () => {
  it("cada faltante lleva su texto y su verbo", () => {
    const view = buildChecklist(FLAGS, MANAGER, "h1", { whatsappEmpty: false });
    const byKey = Object.fromEntries(view.items.map((i) => [i.key, i]));
    expect(byKey.contacto.label).toBe("Corregí el WhatsApp: tiene que empezar con +54 9");
    expect(byKey.contacto.buttonLabel).toBe("Corregir");
    expect(byKey.legales.done).toBe(true);
    expect(byKey.habitacionesPrecio.label).toBe("Cargá habitaciones con precio");
    expect(byKey.habitacionesPrecio.buttonLabel).toBe("Cargar");
    expect(byKey.habitacionesFoto.buttonLabel).toBe("Sumar");
    expect(byKey.terminos.label).toBe("Escribí la política de cancelación");
    expect(byKey.terminos.buttonLabel).toBe("Escribir");
    expect(byKey.mercadoPago.label).toBe("Conectá Mercado Pago");
    expect(byKey.mercadoPago.buttonLabel).toBe("Conectar");
    expect(byKey.sitioPublicado.label).toBe("Publicá tu sitio");
    expect(byKey.sitioPublicado.buttonLabel).toBe("Publicar");
  });

  it("con el WhatsApp vacío el texto es «Cargá…» con botón Cargar", () => {
    const view = buildChecklist(FLAGS, MANAGER, "h1", { whatsappEmpty: true });
    const contacto = view.items.find((i) => i.key === "contacto");
    expect(contacto?.label).toBe("Cargá el WhatsApp del hotel");
    expect(contacto?.buttonLabel).toBe("Cargar");
  });
});

describe("buildChecklist: lo que falta va primero y lo listo al final", () => {
  it("ordena faltantes antes que listos, estable dentro de cada grupo", () => {
    const view = buildChecklist(FLAGS, MANAGER, "h1");
    expect(view.items.map((i) => i.key)).toEqual([
      "contacto",
      "habitacionesPrecio",
      "terminos",
      "sitioPublicado",
      "legales",
      "habitacionesFoto",
      "mercadoPago",
    ]);
    expect(view.doneCount).toBe(3);
    expect(view.total).toBe(7);
    expect(view.allDone).toBe(false);
  });

  it("con todo listo, allDone y destinos exactos por punto", () => {
    const all = Object.fromEntries(Object.keys(FLAGS).map((k) => [k, true])) as ChecklistFlags;
    const view = buildChecklist(all, MANAGER, "hotel-9");
    expect(view.allDone).toBe(true);
    expect(view.items.find((i) => i.key === "contacto")?.href).toBe(
      "/dashboard/hotel-9/settings?tab=contacto#contacto",
    );
    expect(view.items.find((i) => i.key === "mercadoPago")?.href).toBe(
      "/dashboard/hotel-9/settings?tab=cobros#mercado-pago",
    );
    expect(view.items.find((i) => i.key === "sitioPublicado")?.href).toBe(
      "/dashboard/hotel-9/website",
    );
  });

  it("un dato no consultable (null) no se muestra ni como listo ni como faltante", () => {
    const withNull: ChecklistFlags = { ...FLAGS, terminos: null, sitioPublicado: null };
    const view = buildChecklist(withNull, MANAGER, "h1");
    expect(view.items.map((i) => i.key)).not.toContain("terminos");
    expect(view.items.map((i) => i.key)).not.toContain("sitioPublicado");
    expect(view.total).toBe(5);
  });

  it("sin el permiso del punto, ese punto no existe para esa persona", () => {
    // Recepción: no administra configuración, habitaciones ni publicación.
    const reception: PermissionGrant[] = [
      { module: "reception", action: "view" },
      { module: "bookings", action: "view" },
    ];
    const view = buildChecklist(FLAGS, reception, "h1");
    expect(view.items).toEqual([]);
    expect(view.total).toBe(0);
    expect(view.allDone).toBe(false);
  });

  it("manage amplio alcanza (settings.manage cubre los puntos de settings)", () => {
    const onlySettings: PermissionGrant[] = [{ module: "settings", action: "manage" }];
    const view = buildChecklist(FLAGS, onlySettings, "h1");
    expect(view.items.map((i) => i.key)).toEqual([
      "contacto",
      "terminos",
      "legales",
      "mercadoPago",
    ]);
  });
});

describe("inicioDestination: destino al entrar", () => {
  it("hotel terminado entra a Inicio; con asistente pendiente, al asistente", () => {
    expect(
      inicioDestination({
        onboardingRequired: true,
        onboardingPending: false,
        canManageSettings: true,
      }),
    ).toBe("home");
    expect(
      inicioDestination({
        onboardingRequired: true,
        onboardingPending: true,
        canManageSettings: true,
      }),
    ).toBe("wizard");
  });

  it("?paso=1..4 abre el asistente solo si el hotel lo tiene requerido y puede administrar", () => {
    expect(
      inicioDestination({
        paso: 3,
        onboardingRequired: true,
        onboardingPending: false,
        canManageSettings: true,
      }),
    ).toBe("wizard");
    expect(
      inicioDestination({
        paso: 3,
        onboardingRequired: false,
        onboardingPending: false,
        canManageSettings: true,
      }),
    ).toBe("home");
    expect(
      inicioDestination({
        paso: 9,
        onboardingRequired: true,
        onboardingPending: false,
        canManageSettings: true,
      }),
    ).toBe("home");
  });

  it("sin settings.manage nunca abre el asistente (como hoy)", () => {
    expect(
      inicioDestination({
        paso: 1,
        onboardingRequired: true,
        onboardingPending: true,
        canManageSettings: false,
      }),
    ).toBe("home");
    expect(
      inicioDestination({
        onboardingRequired: true,
        onboardingPending: true,
        canManageSettings: false,
      }),
    ).toBe("home");
  });
});
