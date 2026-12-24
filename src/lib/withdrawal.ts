/**
 * Botón de arrepentimiento (Parte B): helpers puros de contacto y plazos
 * (Disposición 954/2025 arts. 2 inc. c y 5). La lógica de negocio vive en la
 * RPC `submit_withdrawal_request` (0159); acá solo se arma la clave del límite
 * y las etiquetas de tiempo que ve el hotel en el panel.
 */

export type WithdrawalContactKind = "email" | "phone";

/** Normaliza el dato de contacto igual que la RPC: email en minúsculas, teléfono solo dígitos. */
export function normalizeWithdrawalContact(kind: WithdrawalContactKind, value: string): string {
  return kind === "email" ? value.trim().toLowerCase() : value.replace(/\D/g, "");
}

const HOUR_MS = 3_600_000;

/** Vencimiento del plazo del art. 5: 24 h desde el pedido. */
export function withdrawalDeadlineMs(createdAt: string | Date): number {
  const t = typeof createdAt === "string" ? Date.parse(createdAt) : createdAt.getTime();
  return t + 24 * HOUR_MS;
}

/**
 * Etiqueta del plazo del art. 5 para el panel: cuánto falta (o cuánto se pasó)
 * respecto de las 24 h para informar el código al consumidor.
 */
export function withdrawalDeadlineLabel(
  createdAt: string | Date,
  now: Date = new Date(),
  lang: "es" | "en" = "es",
): string {
  const diffH = Math.round(((withdrawalDeadlineMs(createdAt) - now.getTime()) / HOUR_MS) * 10) / 10;
  const abs = Math.abs(diffH);
  const text = Number.isInteger(abs) ? String(abs) : abs.toFixed(1).replace(".", ",");
  if (lang === "en") {
    return diffH >= 0
      ? `${text} h left of the 24-hour window`
      : `${text} h past the 24-hour window`;
  }
  return diffH >= 0
    ? `Quedan ${text} h del plazo de 24 h`
    : `Pasaron ${text} h del plazo de 24 h`;
}

/**
 * Instante (epoch ms) de una fecha/hora de pared en una zona horaria: se
 * calcula el desvío de la zona en ese momento con `Intl` y se resta (con una
 * segunda pasada para bordes de horario de verano). Sin zona válida cae a UTC.
 */
export function zonedWallTimeToUtcMs(
  dateISO: string,
  timeHHMM: string,
  timeZone: string | null | undefined,
): number | null {
  const wallAsUtc = Date.parse(`${dateISO}T${timeHHMM}:00Z`);
  if (Number.isNaN(wallAsUtc)) return null;
  const tz = timeZone?.trim();
  if (!tz || tz === "UTC") return wallAsUtc;
  try {
    const partsOf = (utcMs: number) => {
      const parts: Record<string, number> = {};
      for (const p of new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date(utcMs))) {
        if (p.type !== "literal") parts[p.type] = Number(p.value);
      }
      return parts;
    };
    const offsetAt = (utcMs: number): number => {
      const p = partsOf(utcMs);
      const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
      return asUtc - utcMs;
    };
    const first = wallAsUtc - offsetAt(wallAsUtc);
    return wallAsUtc - offsetAt(first);
  } catch {
    return wallAsUtc;
  }
}

function normalizeCheckInTime(time: string | null | undefined): string {
  if (time && /^\d{2}:\d{2}$/.test(time.trim())) return time.trim();
  return "00:00";
}

/**
 * Anticipación al ingreso (art. 2 inc. c): si el pedido se hizo con más o con
 * menos de 24 h respecto del ingreso. El ingreso se calcula en la zona
 * horaria del hotel con su hora de ingreso configurada
 * (`guest_checkin_time`); si falta, las 00:00 locales del día de ingreso.
 * No se rechaza ningún pedido por este motivo: es solo una marca para el hotel.
 */
export function withdrawalAnticipation(
  checkIn: string | null | undefined,
  createdAt: string | Date,
  opts?: { checkInTime?: string | null; timeZone?: string | null },
): "more24" | "less24" | null {
  if (!checkIn) return null;
  const checkInMs = zonedWallTimeToUtcMs(
    checkIn,
    normalizeCheckInTime(opts?.checkInTime),
    opts?.timeZone,
  );
  const createdMs = typeof createdAt === "string" ? Date.parse(createdAt) : createdAt.getTime();
  if (checkInMs === null || Number.isNaN(createdMs)) return null;
  return checkInMs - createdMs >= 24 * HOUR_MS ? "more24" : "less24";
}

export function withdrawalAnticipationLabel(
  value: "more24" | "less24" | null,
  lang: "es" | "en" = "es",
): string | null {
  if (!value) return null;
  if (lang === "en") {
    return value === "more24"
      ? "Requested more than 24 hours before check-in"
      : "Requested less than 24 hours before check-in";
  }
  return value === "more24"
    ? "Pedido con más de 24 h de anticipación al ingreso"
    : "Pedido con menos de 24 h de anticipación al ingreso";
}
