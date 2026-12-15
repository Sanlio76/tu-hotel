import { guestPortalLayoutSchema, type GuestPortalLayout } from "./guest-portal-layout";
import { PLANTILLAS_PORTAL } from "../plantillas-portal/index";

export type PortalTemplate = {
  id: string;
  name: string;
  description: string;
  layout: GuestPortalLayout;
};

/**
 * Cargador de plantillas del portal «Mi estadía» (Paquete 26, M5): cada una
 * es una carpeta `src/plantillas-portal/<id>/plantilla.json` y este módulo
 * solo importa el índice generado (`portal:indice`) y valida el layout con
 * el mismo esquema del portal. Para agregar una, ver
 * `src/plantillas-portal/LEEME.md`.
 *
 * Los textos de ejemplo van entre [corchetes] y las direcciones como
 * marcadores `https://[tu-hotel]/…`: al aplicar, el hotel reemplaza todo eso
 * por lo suyo (lo ya cargado en Configuración —horarios, reglas, PDF, wifi—
 * se conserva; ver `mergePortalTemplate`).
 */
export const PORTAL_TEMPLATES: PortalTemplate[] = (
  PLANTILLAS_PORTAL as Array<{ id: string; name: string; description: string; layout: unknown }>
).map((tpl) => ({
  id: tpl.id,
  name: tpl.name,
  description: tpl.description,
  layout: guestPortalLayoutSchema.parse(tpl.layout),
}));
