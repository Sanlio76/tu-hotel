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
  module: string;
  action: string;
  href: (hotelId: string) => string;
};

export const CHECKLIST_POINTS: ChecklistPointDef[] = [
  {
    key: "contacto",
    label: "Cargar el contacto con WhatsApp internacional",
    module: "settings",
    action: "manage",
    href: (hotelId) => `/dashboard/${hotelId}/settings?tab=contacto#contacto`,
  },
  {
    key: "legales",
    label: "Completar los datos legales",
    module: "settings",
    action: "manage",
    href: (hotelId) => `/dashboard/${hotelId}/settings?tab=web#datos-legales`,
  },
  {
    key: "habitacionesPrecio",
    label: "Tener habitaciones activas con precio",
    module: "rooms",
    action: "edit",
    href: (hotelId) => `/dashboard/${hotelId}/rooms`,
  },
  {
    key: "habitacionesFoto",
    label: "Sumar fotos a las habitaciones",
    module: "rooms",
    action: "edit",
    href: (hotelId) => `/dashboard/${hotelId}/rooms`,
  },
  {
    key: "terminos",
    label: "Publicar términos y política de cancelación",
    module: "settings",
    action: "manage",
    href: (hotelId) => `/dashboard/${hotelId}/settings?tab=web#terminos`,
  },
  {
    key: "mercadoPago",
    label: "Conectar Mercado Pago",
    module: "settings",
    action: "manage",
    href: (hotelId) => `/dashboard/${hotelId}/settings?tab=cobros#mercado-pago`,
  },
  {
    key: "sitioPublicado",
    label: "Publicar el sitio",
    module: "website",
    action: "publish",
    href: (hotelId) => `/dashboard/${hotelId}/website`,
  },
];

export type ChecklistItem = {
  key: ChecklistPointKey;
  label: string;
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
 * WhatsApp en formato internacional argentino: +54 9 + 10 dígitos (se aceptan
 * espacios y guiones; el código puede venir con o sin `+`).
 */
export function isInternationalWhatsapp(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const digits = value.replace(/[^\d]/g, "");
  return /^549\d{10}$/.test(digits);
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
): ChecklistView {
  const visible: ChecklistItem[] = [];
  for (const point of CHECKLIST_POINTS) {
    if (!can(permissions, point.module, point.action)) continue;
    const done = flags[point.key];
    if (done === null) continue;
    visible.push({ key: point.key, label: point.label, done, href: point.href(hotelId) });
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
