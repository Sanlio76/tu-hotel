import { can, type PermissionGrant } from "./permissions";

/**
 * «Dejá tu hotel listo» de la pantalla Inicio: puntos calculados con datos
 * reales (nunca a mano). Cada punto se resuelve en un lugar exacto y solo lo
 * ve quien tiene el permiso para resolverlo. Un dato que no se pudo consultar
 * llega como `null` y el punto no se muestra ni como listo ni como faltante.
 */

export type ChecklistPointKey =
  | "contacto"
  | "legales"
  | "habitacionesPrecio"
  | "habitacionesFoto"
  | "terminos"
  | "mercadoPago"
  | "sitioPublicado";

export type ChecklistFlags = Record<ChecklistPointKey, boolean | null>;

export type ChecklistPointDef = {
  key: ChecklistPointKey;
  label: string;
  /** Verbo del botón que lleva al lugar exacto (solo cuando falta). */
  buttonLabel: string;
  module: string;
  action: string;
  href: (hotelId: string) => string;
};

export const CHECKLIST_POINTS: ChecklistPointDef[] = [
  {
    key: "contacto",
    // El texto final depende de si el WhatsApp está vacío o mal escrito; ver buildChecklist.
    label: "WhatsApp del hotel",
    buttonLabel: "Cargar",
    module: "settings",
    action: "manage",
    href: (hotelId) => `/dashboard/${hotelId}/settings?tab=contacto#contacto`,
  },
  {
    key: "legales",
    label: "Completá los datos legales",
    buttonLabel: "Completar",
    module: "settings",
    action: "manage",
    href: (hotelId) => `/dashboard/${hotelId}/settings?tab=web#datos-legales`,
  },
  {
    key: "habitacionesPrecio",
    label: "Cargá habitaciones con precio",
    buttonLabel: "Cargar",
    module: "rooms",
    action: "edit",
    href: (hotelId) => `/dashboard/${hotelId}/rooms`,
  },
  {
    key: "habitacionesFoto",
    label: "Sumá fotos a las habitaciones",
    buttonLabel: "Sumar",
    module: "rooms",
    action: "edit",
    href: (hotelId) => `/dashboard/${hotelId}/rooms`,
  },
  {
    key: "terminos",
    label: "Escribí la política de cancelación",
    buttonLabel: "Escribir",
    module: "settings",
    action: "manage",
    href: (hotelId) => `/dashboard/${hotelId}/settings?tab=web#terminos`,
  },
  {
    key: "mercadoPago",
    label: "Conectá Mercado Pago",
    buttonLabel: "Conectar",
    module: "settings",
    action: "manage",
    href: (hotelId) => `/dashboard/${hotelId}/settings?tab=cobros#mercado-pago`,
  },
  {
    key: "sitioPublicado",
    label: "Publicá tu sitio",
    buttonLabel: "Publicar",
    module: "website",
    action: "publish",
    href: (hotelId) => `/dashboard/${hotelId}/website`,
  },
];

export type ChecklistItem = {
  key: ChecklistPointKey;
  label: string;
  buttonLabel: string;
  done: boolean;
  href: string;
};

export type ChecklistView = {
  items: ChecklistItem[];
  doneCount: number;
  total: number;
  /** Hay al menos un punto visible y todos están listos. */
  allDone: boolean;
};

/**
 * WhatsApp en formato internacional: para números argentinos se exige
 * `+54 9` más 10 dígitos (el `+` es obligatorio); los de otros países se
 * aceptan en formato internacional (`+` y 8 a 15 dígitos). Se aceptan
 * espacios y guiones como separadores.
 */
export function isInternationalWhatsapp(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed.startsWith("+")) return false;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("54")) return /^549\d{10}$/.test(digits);
  return digits.length >= 8 && digits.length <= 15;
}

/**
 * Arma la lista visible para una persona: solo puntos que su permiso le deja
 * resolver y de los que hay dato (`null` = no se pudo consultar, se omite).
 * Lo que falta va primero; lo listo queda junto al final (orden estable).
 */
export function buildChecklist(
  flags: ChecklistFlags,
  permissions: readonly PermissionGrant[],
  hotelId: string,
  opts?: { whatsappEmpty?: boolean | null },
): ChecklistView {
  const visible: ChecklistItem[] = [];
  for (const point of CHECKLIST_POINTS) {
    if (!can(permissions, point.module, point.action)) continue;
    const done = flags[point.key];
    if (done === null) continue;
    let label = point.label;
    let buttonLabel = point.buttonLabel;
    if (point.key === "contacto" && !done) {
      if (opts?.whatsappEmpty === true) {
        label = "Cargá el WhatsApp del hotel";
        buttonLabel = "Cargar";
      } else {
        label = "Corregí el WhatsApp: tiene que empezar con +54 9";
        buttonLabel = "Corregir";
      }
    }
    visible.push({
      key: point.key,
      label,
      buttonLabel,
      done,
      href: point.href(hotelId),
    });
  }
  const items = [
    ...visible.filter((i) => !i.done),
    ...visible.filter((i) => i.done),
  ];
  const doneCount = visible.filter((i) => i.done).length;
  return {
    items,
    doneCount,
    total: visible.length,
    allDone: visible.length > 0 && doneCount === visible.length,
  };
}
