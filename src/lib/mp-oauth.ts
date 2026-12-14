/**
 * «Conectar con Mercado Pago» por OAuth (E.148, Fase 3).
 *
 * Cada hotel autoriza la aplicación de la plataforma desde su propia cuenta: nadie copia claves y
 * la plataforma no ve la cuenta ni el dinero (D-221). Lo comprobado en la Fase 2 (plan §2.1–2.2):
 * - PKCE S256 y `state` de un solo uso; el código de autorización sirve una sola vez.
 * - En modo prueba hay que pedir `test_token: true`; sin eso puede volver `APP_USR-…`.
 * - Cada renovación anula el token anterior.
 *
 * Por ahora solo modo prueba: el modo real es la Fase 5 (autorización aparte del responsable).
 */

export const MP_AUTHORIZE_URL = "https://auth.mercadopago.com/authorization";
export const MP_TOKEN_URL = "https://api.mercadopago.com/oauth/token";

/** Cookie que ata el intento de conexión al navegador que lo empezó. */
export const MP_OAUTH_COOKIE = "mp_oauth";
export const MP_OAUTH_CALLBACK_PATH = "/api/payments/mp/oauth/callback";

export type MpOAuthConfig = { clientId: string; clientSecret: string; redirectUri: string };

/** Configuración de la aplicación de la plataforma, o null si falta (el botón queda deshabilitado). */
export function mpOAuthConfig(origin: string): MpOAuthConfig | null {
  const clientId = process.env.MP_OAUTH_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.MP_OAUTH_CLIENT_SECRET?.trim() ?? "";
  if (!clientId || !clientSecret) return null;
  const redirectUri = process.env.MP_OAUTH_CALLBACK_URL?.trim() || `${origin}${MP_OAUTH_CALLBACK_PATH}`;
  return { clientId, clientSecret, redirectUri };
}

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Valor aleatorio en base64url (32 bytes → 43 caracteres, válido como code_verifier). */
export function randomUrlToken(bytes = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

export function buildAuthorizeUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const url = new URL(MP_AUTHORIZE_URL);
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("platform_id", "mp");
  url.searchParams.set("state", input.state);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

/** Valor de la cookie: hotel y state, separados por un punto (el state es base64url, sin puntos). */
export function cookieValue(hotelId: string, state: string): string {
  return `${hotelId}.${state}`;
}

export function parseCookieValue(value: string | undefined): { hotelId: string; state: string } | null {
  if (!value) return null;
  const index = value.indexOf(".");
  if (index <= 0) return null;
  const hotelId = value.slice(0, index);
  const state = value.slice(index + 1);
  if (!/^[0-9a-f-]{36}$/i.test(hotelId) || !/^[A-Za-z0-9_-]{20,128}$/.test(state)) return null;
  return { hotelId, state };
}

export type ExchangeResult =
  | { ok: true; accessToken: string; refreshToken: string; userId: string; expiresIn: number }
  | { ok: false; reason: string };

/**
 * Canjea el código por los tokens del hotel. Nunca devuelve ni registra los tokens fuera del
 * resultado; los mensajes de error no incluyen valores.
 */
export async function exchangeCode(input: {
  config: MpOAuthConfig;
  code: string;
  codeVerifier: string;
  sandbox: boolean;
  fetchImpl?: typeof fetch;
}): Promise<ExchangeResult> {
  const doFetch = input.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await doFetch(MP_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_id: input.config.clientId,
        client_secret: input.config.clientSecret,
        grant_type: "authorization_code",
        code: input.code,
        redirect_uri: input.config.redirectUri,
        code_verifier: input.codeVerifier,
        ...(input.sandbox ? { test_token: true } : {}),
      }),
    });
  } catch {
    return { ok: false, reason: "No se pudo contactar a Mercado Pago" };
  }

  const data = (await response.json().catch(() => ({}))) as {
    access_token?: unknown;
    refresh_token?: unknown;
    user_id?: unknown;
    expires_in?: unknown;
    error?: unknown;
  };

  if (!response.ok) {
    return {
      ok: false,
      reason: data.error === "invalid_grant" ? "El código venció o ya se usó" : "Mercado Pago rechazó la conexión",
    };
  }

  const accessToken = typeof data.access_token === "string" ? data.access_token : "";
  const refreshToken = typeof data.refresh_token === "string" ? data.refresh_token : "";
  const userId = data.user_id != null ? String(data.user_id) : "";
  const expiresIn = typeof data.expires_in === "number" ? Math.floor(data.expires_in) : 0;

  if (!accessToken || !refreshToken || !/^[0-9]{1,20}$/.test(userId) || expiresIn <= 0) {
    return { ok: false, reason: "Mercado Pago no devolvió los datos de la conexión" };
  }
  const expectedPrefix = input.sandbox ? "TEST-" : "APP_USR-";
  if (!accessToken.startsWith(expectedPrefix)) {
    return { ok: false, reason: "La cuenta conectada no corresponde al modo elegido" };
  }

  return { ok: true, accessToken, refreshToken, userId, expiresIn };
}

/** Últimos 4 dígitos del usuario de Mercado Pago, para mostrar «cuenta ####». */
export function maskedMpUser(mpUserId: string | null | undefined): string {
  return mpUserId ? `···${mpUserId.slice(-4)}` : "";
}

export type RefreshResult =
  | { ok: true; accessToken: string; refreshToken: string; expiresIn: number }
  | { ok: false; permanent: boolean; reason: string };

/**
 * Renueva el permiso de un hotel conectado, en el MISMO modo de la conexión (Fase 2a: sin
 * `test_token`, una conexión de prueba volvió con credenciales de producción). `permanent` indica
 * que Mercado Pago rechazó la renovación (permiso revocado o vencido): hay que reconectar.
 */
export async function refreshAccessToken(input: {
  config: Pick<MpOAuthConfig, "clientId" | "clientSecret">;
  refreshToken: string;
  sandbox: boolean;
  fetchImpl?: typeof fetch;
}): Promise<RefreshResult> {
  const doFetch = input.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await doFetch(MP_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_id: input.config.clientId,
        client_secret: input.config.clientSecret,
        grant_type: "refresh_token",
        refresh_token: input.refreshToken,
        ...(input.sandbox ? { test_token: true } : {}),
      }),
    });
  } catch {
    return { ok: false, permanent: false, reason: "No se pudo contactar a Mercado Pago" };
  }

  const data = (await response.json().catch(() => ({}))) as {
    access_token?: unknown;
    refresh_token?: unknown;
    expires_in?: unknown;
  };

  if (!response.ok) {
    // 400/401/403: el permiso ya no sirve. 429/5xx: problema pasajero, se reintenta otro día.
    const permanent = response.status >= 400 && response.status < 500 && response.status !== 429;
    return {
      ok: false,
      permanent,
      reason: permanent ? "Mercado Pago no renovó el permiso (revocado o vencido)" : "Mercado Pago no respondió",
    };
  }

  const accessToken = typeof data.access_token === "string" ? data.access_token : "";
  const refreshToken = typeof data.refresh_token === "string" ? data.refresh_token : "";
  const expiresIn = typeof data.expires_in === "number" ? Math.floor(data.expires_in) : 0;
  if (!accessToken || !refreshToken || expiresIn <= 0) {
    return { ok: false, permanent: false, reason: "Mercado Pago devolvió una renovación incompleta" };
  }
  if (!accessToken.startsWith(input.sandbox ? "TEST-" : "APP_USR-")) {
    return { ok: false, permanent: true, reason: "Mercado Pago devolvió credenciales de otro modo" };
  }
  return { ok: true, accessToken, refreshToken, expiresIn };
}
