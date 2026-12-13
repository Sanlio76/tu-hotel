/**
 * Asistente de primer ingreso del dueño (D-191). El estado vive en
 * hotels.settings.onboarding; la base es la que bloquea publicar y reservar.
 */

export const ONBOARDING_STEPS = [
  { key: "datos", label: "Datos, contacto y zona horaria" },
  { key: "habitaciones", label: "Habitaciones y precios" },
  { key: "reservas", label: "Reservas web: seña y vencimiento" },
  { key: "cargos", label: "Cargos a la habitación: PIN y adulto" },
] as const;

export type OnboardingStepKey = (typeof ONBOARDING_STEPS)[number]["key"];

export type OnboardingState = {
  /** El hotel tiene asistente (solo los creados con el alta nueva). */
  required: boolean;
  /** Tiene asistente y todavía no lo terminó. */
  pending: boolean;
  done: Record<OnboardingStepKey, boolean>;
  /** Número (1-4) del primer paso que falta, o null si no falta ninguno. */
  firstPending: number | null;
  missingCount: number;
};

export function onboardingState(settings: unknown): OnboardingState {
  const raw =
    settings && typeof settings === "object"
      ? (settings as { onboarding?: { required?: unknown; steps?: Record<string, unknown>; completed_at?: unknown } })
          .onboarding
      : undefined;
  const required = raw?.required === true;
  const done = Object.fromEntries(
    ONBOARDING_STEPS.map((s) => [s.key, raw?.steps?.[s.key] === true]),
  ) as Record<OnboardingStepKey, boolean>;
  const completed = typeof raw?.completed_at === "string" && raw.completed_at !== "";
  const index = ONBOARDING_STEPS.findIndex((s) => !done[s.key]);
  const missingCount = ONBOARDING_STEPS.filter((s) => !done[s.key]).length;
  return {
    required,
    pending: required && !completed,
    done,
    firstPending: index === -1 ? null : index + 1,
    missingCount: completed ? 0 : missingCount,
  };
}
