import { describe, expect, it } from "vitest";

import { sitePathForSlug } from "../../worker-routing";

/**
 * Etapa 0 (plantillas del huésped): en el subdominio de un hotel, el
 * encabezado enlaza a `/h/{slug}/reservar` y el Worker anteponía el prefijo
 * otra vez → `/h/{slug}/h/{slug}/reservar` → 404 (confirmado en producción
 * el 23/12/2026 con lagiraldilla.tuhotel.app).
 */
describe("sitePathForSlug (enrutado por subdominio del Worker)", () => {
  it("antepone /h/{slug} a las rutas del dominio que no lo traen", () => {
    expect(sitePathForSlug("/reservar", "lagiraldilla")).toBe("/h/lagiraldilla/reservar");
    expect(sitePathForSlug("/agenda", "lagiraldilla")).toBe("/h/lagiraldilla/agenda");
    expect(sitePathForSlug("/", "lagiraldilla")).toBe("/h/lagiraldilla");
  });

  it("no duplica el prefijo cuando la ruta ya lo trae (el botón Reservar)", () => {
    expect(sitePathForSlug("/h/lagiraldilla/reservar", "lagiraldilla")).toBe(
      "/h/lagiraldilla/reservar",
    );
    expect(sitePathForSlug("/h/lagiraldilla", "lagiraldilla")).toBe("/h/lagiraldilla");
    expect(sitePathForSlug("/h/lagiraldilla/", "lagiraldilla")).toBe("/h/lagiraldilla/");
  });

  it("un slug parecido no cuenta como propio (el corte es por segmento)", () => {
    expect(sitePathForSlug("/h/lagiraldilla-x/reservar", "lagiraldilla")).toBe(
      "/h/lagiraldilla/h/lagiraldilla-x/reservar",
    );
  });
});
