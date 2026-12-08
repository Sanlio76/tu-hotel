/**
 * Política de 2FA, sin dependencias de Supabase ni de Next.
 * Se prueba por separado y se usa en el layout, en `requireSession` y en la
 * pantalla de seguridad.
 */

export type MfaSession = {
  user: { isPlatformAdmin: boolean };
  hotels: Array<{ roleCode: string }>;
};

export type MfaState = {
  currentLevel: string | null;
  nextLevel: string | null;
};

export type MfaRequirement = "ok" | "challenge" | "enroll";

/**
 * El requerimiento está desactivado en local/staging por decisión del responsable (D-080).
 * Se reactiva en producción poniendo `MFA_ENFORCEMENT_ENABLED=true` (ver `.env.example`):
 * no hace falta tocar código, solo configurar la variable en el despliegue.
 */
export function mfaEnforcementEnabled(): boolean {
  return process.env.MFA_ENFORCEMENT_ENABLED === "true";
}

/** Administradores de plataforma y dueños/administradores de hotel. */
export function isAdminSession(session: MfaSession): boolean {
  return (
    session.user.isPlatformAdmin ||
    session.hotels.some((hotel) => hotel.roleCode === "hotel_admin")
  );
}

/**
 * - `ok`: puede entrar.
 * - `challenge`: tiene factor verificado pero la sesión está en aal1.
 * - `enroll`: es administrador y no tiene factor verificado.
 */
export function mfaRequirement(
  session: MfaSession,
  state: MfaState | null,
  enforcementEnabled = mfaEnforcementEnabled(),
): MfaRequirement {
  if (!enforcementEnabled) return "ok";
  if (state?.currentLevel === "aal2") return "ok";
  if (state?.nextLevel === "aal2") return "challenge";
  if (isAdminSession(session)) return "enroll";
  return "ok";
}
