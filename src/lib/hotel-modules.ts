/**
 * Catálogo de módulos del panel de un hotel (claves de ruta del sidebar).
 * `hotels.enabled_modules` guarda la lista efectiva solo cuando el admin
 * global configuró el hotel (`modules_configured`); sin configurar, todos
 * los módulos están habilitados (hoteles preexistentes con '{}').
 */
export type HotelModuleKey =
  | "calendar"
  | "bookings"
  | "reception"
  | "guests"
  | "housekeeping"
  | "maintenance"
  | "rooms"
  | "comercio"
  | "agenda"
  | "reports"
  | "website"
  | "settings"
  | "team";

export const HOTEL_MODULES: Array<{
  key: HotelModuleKey;
  label: string;
  /** Módulo de permisos asociado (para requirePermission). */
  permissionModule: string;
}> = [
  { key: "calendar", label: "Calendario", permissionModule: "rooms" },
  { key: "bookings", label: "Reservas", permissionModule: "bookings" },
  { key: "reception", label: "Recepción", permissionModule: "reception" },
  { key: "guests", label: "Huéspedes", permissionModule: "guests" },
  { key: "housekeeping", label: "Limpieza", permissionModule: "housekeeping" },
  { key: "maintenance", label: "Mantenimiento", permissionModule: "maintenance" },
  { key: "rooms", label: "Habitaciones", permissionModule: "rooms" },
  { key: "comercio", label: "Comercio", permissionModule: "pos" },
  { key: "agenda", label: "Agenda de eventos", permissionModule: "agenda" },
  { key: "reports", label: "Reportes", permissionModule: "reports" },
  { key: "website", label: "Sitio web", permissionModule: "website" },
  { key: "settings", label: "Configuración", permissionModule: "settings" },
  { key: "team", label: "Equipo", permissionModule: "staff" },
];

export const ALL_MODULE_KEYS = HOTEL_MODULES.map((m) => m.key);

/** Clave de módulo para un permiso (staff → team; el resto coincide). */
export function moduleKeyForPermission(module: string): string {
  return module === "staff" ? "team" : module;
}

export function isModuleEnabled(
  hotel: { enabledModules: string[]; modulesConfigured: boolean },
  key: string,
): boolean {
  // Lo que no es una pantalla del catálogo (p. ej. el permiso payments.*)
  // no se gatea por módulos.
  if (!ALL_MODULE_KEYS.includes(key as HotelModuleKey)) return true;
  // Comercio y Agenda nacen apagados: también en hoteles aún no configurados.
  if (key === "comercio" || key === "agenda") {
    return hotel.modulesConfigured && hotel.enabledModules.includes(key);
  }
  if (!hotel.modulesConfigured) return true;
  return hotel.enabledModules.includes(key);
}
