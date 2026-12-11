/**
 * Lógica pura de permisos. Se usa en el servidor (guards) y en la interfaz
 * (ocultar acciones). La fuente de verdad sigue siendo la base de datos:
 * RLS + `has_permission()`.
 */

export type PermissionGrant = {
  module: string;
  action: string;
};

export const MODULES = [
  "rooms",
  "bookings",
  "guests",
  "reception",
  "payments",
  "housekeeping",
  "maintenance",
  "website",
  "staff",
  "reports",
  "audit",
  "settings",
] as const;

export type ModuleName = (typeof MODULES)[number];

/** `manage` implica cualquier acción del mismo módulo. */
export function can(
  grants: readonly PermissionGrant[],
  module: string,
  action: string,
): boolean {
  return grants.some(
    (grant) =>
      grant.module === module &&
      (grant.action === action || grant.action === "manage"),
  );
}

/**
 * ¿Puede vender en este punto de venta? Sin restricción = todos; restringido
 * = solo los asignados. El rol Administrador del hotel siempre puede en todos.
 * La fuente de verdad sigue siendo la base (`user_can_sell_at_point`).
 */
export function canSellAtPoint(
  hotel: {
    roles: readonly { code: string }[];
    posRestricted: boolean;
    posPointIds: readonly string[] | null;
  },
  pointId: string,
): boolean {
  if (hotel.roles.some((r) => r.code === "hotel_admin")) return true;
  if (!hotel.posRestricted || hotel.posPointIds === null) return true;
  return hotel.posPointIds.includes(pointId);
}

export function canAny(
  grants: readonly PermissionGrant[],
  checks: readonly { module: string; action: string }[],
): boolean {
  return checks.some((check) => can(grants, check.module, check.action));
}
