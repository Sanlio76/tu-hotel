import { describe, expect, it } from "vitest";

import { onboardingState } from "@/lib/onboarding";

describe("estado del asistente de primer ingreso (D-191)", () => {
  it("los hoteles sin la marca no tienen asistente", () => {
    for (const settings of [null, undefined, {}, { deposit_percent: 30 }, { onboarding: { required: false } }]) {
      const state = onboardingState(settings);
      expect(state.required).toBe(false);
      expect(state.pending).toBe(false);
    }
  });

  it("con la marca y sin pasos, falta todo y arranca en el 1", () => {
    const state = onboardingState({ onboarding: { required: true } });
    expect(state).toMatchObject({ required: true, pending: true, firstPending: 1, missingCount: 4 });
  });

  it("el primer paso que falta puede ser cualquiera", () => {
    const state = onboardingState({ onboarding: { required: true, steps: { datos: true, reservas: true } } });
    expect(state.firstPending).toBe(2);
    expect(state.missingCount).toBe(2);
    expect(state.done).toEqual({ datos: true, habitaciones: false, reservas: true, cargos: false });
  });

  it("con completed_at deja de estar pendiente", () => {
    const state = onboardingState({
      onboarding: {
        required: true,
        steps: { datos: true, habitaciones: true, reservas: true, cargos: true },
        completed_at: "2026-12-12T20:00:00Z",
      },
    });
    expect(state).toMatchObject({ pending: false, firstPending: null, missingCount: 0 });
  });

  it("valores que no son true no cuentan como hechos", () => {
    const state = onboardingState({ onboarding: { required: "true", steps: { datos: "true" } } });
    expect(state.required).toBe(false);
    expect(state.done.datos).toBe(false);
  });
});
