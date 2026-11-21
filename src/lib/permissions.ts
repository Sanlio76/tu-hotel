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

export function canAny(
  grants: readonly PermissionGrant[],
  checks: readonly { module: string; action: string }[],
): boolean {
  return checks.some((check) => can(grants, check.module, check.action));
}
