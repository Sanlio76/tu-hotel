/**
 * Contraseña temporal del dueño al crear un hotel (D-191): se genera en el
 * servidor, se muestra una sola vez y el dueño debe cambiarla al entrar.
 */

/** Sin caracteres que se confunden al dictarla o copiarla (0/O, 1/l/I). */
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** 16 caracteres al azar en grupos de 4 (≈ 92 bits). Ej.: «Kx7q-mN3p-Rt9w-Hb2d». */
export function generateTempPassword(groups = 4, groupSize = 4): string {
  const total = groups * groupSize;
  const chars: string[] = [];
  // Muestreo por rechazo: sin sesgo hacia los primeros caracteres del alfabeto.
  const limit = 256 - (256 % ALPHABET.length);
  while (chars.length < total) {
    const bytes = new Uint8Array(total * 2);
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      if (b < limit && chars.length < total) chars.push(ALPHABET[b % ALPHABET.length]);
    }
  }
  const parts: string[] = [];
  for (let i = 0; i < groups; i++) parts.push(chars.slice(i * groupSize, (i + 1) * groupSize).join(""));
  return parts.join("-");
}

/** Marca en app_metadata (solo la escribe el servidor con la clave de servicio). */
export const MUST_CHANGE_PASSWORD_KEY = "must_change_password";

export function mustChangePassword(user: { app_metadata?: Record<string, unknown> } | null | undefined): boolean {
  return user?.app_metadata?.[MUST_CHANGE_PASSWORD_KEY] === true;
}

/** Ruta donde se cambia la contraseña obligatoria. */
export const CHANGE_PASSWORD_PATH = "/account/cambiar-contrasena";

/** APIs públicas o de terceros (webhooks), que no dependen de la sesión. */
const PUBLIC_API_PREFIXES = [
  "/api/agenda/",
  "/api/payments/webhook",
  "/api/pos/payments/webhook",
  "/api/public/",
  "/api/health",
  "/api/client-error",
];

/**
 * Rutas que se permiten con el cambio pendiente: la de cambio, el login (para
 * salir y volver a entrar), el sitio público y las APIs públicas. Todo lo demás
 * redirige al cambio (o responde 403 si es una API).
 */
export function allowedWhilePasswordChangePending(pathname: string): boolean {
  if (pathname === CHANGE_PASSWORD_PATH || pathname.startsWith(`${CHANGE_PASSWORD_PATH}/`)) return true;
  if (pathname === "/login" || pathname.startsWith("/login/")) return true;
  if (pathname === "/" || pathname.startsWith("/h/") || pathname === "/offline") return true;
  if (pathname === "/sw.js" || pathname === "/manifest.webmanifest") return true;
  return PUBLIC_API_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}

/**
 * Reglas de la contraseña que elige el propio usuario (D-191, D-198):
 * entre 12 y 72 caracteres (límite de bcrypt) y repetida igual.
 */
export function newPasswordError(password: string, confirm: string): string | null {
  if (password.length < 12) return "La contraseña debe tener al menos 12 caracteres.";
  if (password.length > 72) return "La contraseña no puede superar 72 caracteres.";
  if (password !== confirm) return "Las contraseñas no coinciden.";
  return null;
}
