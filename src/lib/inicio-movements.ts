/**
 * «Últimos movimientos» de Inicio: agrupa los avisos seguidos del mismo tipo
 * y día («5 solicitudes de reserva nuevas») y les da la hora en formato
 * humano («hoy 15:20», «ayer 18:05», después la fecha). Puro y acotado:
 * la pantalla consulta una ventana corta y muestra como máximo 6 filas.
 */

export type MovementInput = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  created_at: string;
};

export type MovementGroup = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  /** Etiqueta de tiempo: «hoy 15:20», «ayer 18:05» o «24/12/2026». */
  timeLabel: string;
  count: number;
};

const MAX_GROUPS = 6;

function zonedParts(iso: string, timeZone?: string): {
  dayKey: string;
  timeLabel: string;
  dateLabel: string;
} | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      ...(timeZone ? { timeZone } : {}),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const dayKey = fmt.format(date); // YYYY-MM-DD en la zona pedida
    const time = new Intl.DateTimeFormat("es-AR", {
      ...(timeZone ? { timeZone } : {}),
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date);
    const [y, m, d] = dayKey.split("-");
    return { dayKey, timeLabel: time, dateLabel: `${d}/${m}/${y}` };
  } catch {
    return null;
  }
}

function pluralTitle(type: string, count: number, sampleTitle: string): string {
  if (count <= 1) return sampleTitle;
  switch (type) {
    case "web_booking":
      return `${count} solicitudes de reserva nuevas`;
    case "withdrawal":
      return `${count} pedidos de arrepentimiento`;
    case "housekeeping":
      return `${count} avisos de limpieza`;
    default:
      return `${count} avisos nuevos`;
  }
}

/**
 * Agrupa avisos consecutivos del mismo tipo y día (en la zona del hotel),
 * conserva el orden de llegada (más reciente primero) y devuelve hasta
 * `maxGroups` filas. `todayISO` es el hoy del hotel (YYYY-MM-DD).
 */
export function groupMovements(
  rows: readonly MovementInput[],
  todayISO: string,
  timeZone?: string,
  maxGroups: number = MAX_GROUPS,
): MovementGroup[] {
  const yesterdayISO = (() => {
    const [y, m, d] = todayISO.split("-").map(Number);
    return new Date(Date.UTC(y!, m! - 1, d! - 1)).toISOString().slice(0, 10);
  })();

  const groups: MovementGroup[] = [];
  let current: { group: MovementGroup; dayKey: string } | null = null;

  for (const row of rows) {
    const zoned = zonedParts(row.created_at, timeZone);
    const dayKey = zoned?.dayKey ?? row.created_at.slice(0, 10);
    if (current && current.group.type === row.type && current.dayKey === dayKey) {
      current.group.count += 1;
      current.group.title = pluralTitle(row.type, current.group.count, row.title);
      continue;
    }
    const timeLabel = !zoned
      ? row.created_at.slice(0, 10)
      : dayKey === todayISO
        ? `hoy ${zoned.timeLabel}`
        : dayKey === yesterdayISO
          ? `ayer ${zoned.timeLabel}`
          : zoned.dateLabel;
    const group: MovementGroup = {
      id: row.id,
      type: row.type,
      title: row.title,
      body: row.body,
      timeLabel,
      count: 1,
    };
    groups.push(group);
    current = { group, dayKey };
    if (groups.length >= maxGroups) break;
  }

  return groups;
}
