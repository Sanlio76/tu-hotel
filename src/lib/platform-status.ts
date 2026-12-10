/**
 * Estado público de la plataforma (portada + panel). Fuente única para que la
 * portada y el dashboard nunca vuelvan a desincronizarse.
 */
export const PLATFORM_STATUS = {
  /** Título corto para la tarjeta de la portada. */
  stage: "Etapas 0–7 completas en staging",
  /** Detalle de una línea para la portada. */
  stageDetail:
    "Reservas, web pública, editor, operación diaria y reportes.",
  /** Ítems que muestra la sección "Estado de la plataforma" del dashboard. */
  items: [
    "Etapas 0–7 completas y verificadas en staging.",
    "Multi-hotel con aislamiento (RLS), permisos y auditoría.",
    "Reservas, web pública, editor, operación diaria y reportes.",
    "Datos 100 % ficticios · sin pagos ni envíos reales.",
  ],
} as const;
