/**
 * Respaldo de datos del hotel (M11): el manifiesto de secciones, la
 * redacción de secretos y el armado del JSON por partes.
 *
 * El JSON se genera en streaming (ver la ruta API): cada sección se pide de
 * a `BACKUP_PAGE_SIZE` filas (PostgREST corta en 1000) y se escribe por
 * partes, para no cargar el respaldo entero en memoria ni pasar el límite
 * de CPU del Worker. La puerta es el permiso propio `backup.download`
 * (solo dueño/administrador) o el admin global en /admin; la auditoría del
 * acto la hace la RPC `request_hotel_backup` antes de empezar.
 *
 * Quedan FUERA a propósito:
 * - `audit_log` (registro de acciones, con detalle que puede nombrar
 *   huéspedes; no es el respaldo operativo del hotel),
 * - equipo (`memberships`, `roles`, `role_permissions`, `membership_roles`,
 *   `membership_pos_points`): la configuración de acceso vive en la
 *   plataforma y enlaza usuarios globales por `profiles`,
 * - agenda de la plataforma (`agenda_*`), `notifications`,
 *   `reception_scan_sessions`, `guest_portal_companion_attempts` (logs
 *   operativos/de intentos) y los estados efímeros con secretos
 *   (`mp_oauth_states`).
 * El contenido del portal del huésped viaja dentro de
 * `configuracion.settings` (ahí vive `guest_portal_layout`).
 */

export const BACKUP_PAGE_SIZE = 1000;
export const BACKUP_FORMAT = "tuhotel-respaldo";
export const BACKUP_VERSION = 1;

export type BackupSection = {
  key: string;
  table: string;
  /** Columna de filtro: `hotel_id` en casi todo; `id` solo para la fila del hotel. */
  filterColumn: "hotel_id" | "id";
  /** Orden estable para paginar sin perder ni repetir filas. */
  orderBy: string[];
};

const byHotel = (key: string, table: string, orderBy: string[] = ["id"]): BackupSection => ({
  key,
  table,
  filterColumn: "hotel_id",
  orderBy,
});

export const BACKUP_SECTIONS: BackupSection[] = [
  { key: "configuracion", table: "hotels", filterColumn: "id", orderBy: ["id"] },
  byHotel("dominios", "hotel_domains"),
  byHotel("tipos", "room_categories"),
  byHotel("habitaciones", "rooms"),
  byHotel("tarifas", "rates"),
  byHotel("tarifas_por_ocupacion", "rate_occupancy_prices"),
  byHotel("tarifas_extras", "rate_extras"),
  byHotel("promos", "promos"),
  byHotel("promos_por_tarifa", "promo_rates", ["promo_id", "rate_id"]),
  byHotel("restricciones", "stay_restrictions"),
  byHotel("bandas_edad", "child_age_bands"),
  byHotel("reservas", "bookings"),
  byHotel("reservas_habitaciones", "booking_rooms"),
  byHotel("reservas_huespedes", "booking_guests"),
  byHotel("huespedes", "guests"),
  byHotel("cuentas_pago", "hotel_payment_accounts", ["hotel_id"]),
  byHotel("pagos", "payments"),
  byHotel("cargos", "booking_charges"),
  byHotel("codigos_cargo", "room_charge_one_time_codes"),
  byHotel("acompanantes", "guest_portal_companions"),
  byHotel("bloqueos", "room_blocks"),
  byHotel("mantenimiento", "maintenance_tickets"),
  byHotel("novedades", "shift_notes"),
  byHotel("pos_puntos", "pos_points"),
  byHotel("pos_categorias", "pos_categories"),
  byHotel("pos_productos", "pos_products"),
  byHotel("cuentas_pago_pos", "pos_payment_accounts", ["point_id"]),
  byHotel("pos_ventas", "pos_sales"),
  byHotel("pos_detalle", "pos_sale_items"),
  byHotel("sitio", "website_content", ["hotel_id"]),
  byHotel("plantillas_sitio", "website_saved_templates"),
];

export const BACKUP_REDACTED = "[redacted]";

const SECRET_KEY =
  /(secret|token|hash|credential|api_?key|private|verifier|_pin|pin_|ip_address)/i;

/**
 * Redacta las claves sensibles (tokens y secretos de Mercado Pago, PINs y
 * hashes de cargo, tokens de check-in/portal, IPs) en cualquier nivel del
 * valor: el respaldo es del propio hotel, pero las credenciales de la
 * plataforma nunca deben salir en un archivo descargable. La wifi del hotel
 * (`wifi_password` en settings) se conserva: es configuración visible para
 * quien administra el hotel y dueños de este respaldo.
 */
export function scrubBackupValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => scrubBackupValue(item));
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] =
        SECRET_KEY.test(key) && item !== null && item !== undefined
          ? BACKUP_REDACTED
          : scrubBackupValue(item);
    }
    return out;
  }
  return value;
}

export type BackupFileEntry = {
  bucket: string;
  path: string;
  url: string;
  size: number | null;
  mimetype: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type HotelBackupMeta = {
  hotel: { id: string; slug: string; name: string };
  generado_por: string | null;
  generado_at: string;
};

export type HotelBackupDeps = {
  fetchPage: (section: BackupSection, offset: number, limit: number) => Promise<unknown[]>;
  listFiles: () => Promise<BackupFileEntry[]>;
};

/**
 * Genera el JSON del respaldo por partes: primero `meta`, después cada
 * sección paginada de a `BACKUP_PAGE_SIZE` (orden estable del manifiesto) y
 * al final la lista de archivos con sus URLs. Si una página falla a mitad
 * de camino, el generador lanza y el stream se corta: nunca sale un archivo
 * «en verde» pero incompleto sin error visible del lado del cliente.
 */
export async function* hotelBackupChunks(
  deps: HotelBackupDeps,
  meta: HotelBackupMeta,
): AsyncGenerator<string> {
  yield "{\n";
  yield `"meta": ${JSON.stringify({
    formato: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    hotel: meta.hotel,
    generado_at: meta.generado_at,
    generado_por: meta.generado_por,
    permiso: "backup.download",
    aviso:
      "Este archivo contiene datos personales de huéspedes y la configuración del hotel. Guardalo en un lugar seguro y no lo compartas. Los tokens, claves y PINs vienen redactados.",
  })}`;

  for (const section of BACKUP_SECTIONS) {
    yield `,\n${JSON.stringify(section.key)}: [`;
    let offset = 0;
    let first = true;
    for (;;) {
      const rows = await deps.fetchPage(section, offset, BACKUP_PAGE_SIZE);
      if (rows.length > 0) {
        const text = rows.map((row) => JSON.stringify(scrubBackupValue(row))).join(",");
        yield first ? text : `,${text}`;
        first = false;
      }
      if (rows.length < BACKUP_PAGE_SIZE) break;
      offset += BACKUP_PAGE_SIZE;
    }
    yield "]";
  }

  const files = await deps.listFiles();
  yield `,\n"archivos": [${files.map((file) => JSON.stringify(scrubBackupValue(file))).join(",")}]\n}`;
}
