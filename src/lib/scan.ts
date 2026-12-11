export type ScanParse =
  | { kind: "code"; code: string }
  | { kind: "token"; token: string }
  | { kind: "invalid" };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Interpreta lo leído de un QR del huésped: la URL de recepción (con ?code=),
 * la URL del pase de check-in (token al final) o un código de reserva suelto.
 */
export function parseScannedText(raw: string): ScanParse {
  const text = raw.trim();
  if (!text) return { kind: "invalid" };

  try {
    const url = new URL(text, "https://placeholder.local");
    const code = url.searchParams.get("code");
    if (code && code.trim()) return { kind: "code", code: code.trim() };
    const segments = url.pathname.split("/").filter(Boolean);
    const last = segments[segments.length - 1] ?? "";
    if (UUID_RE.test(last)) return { kind: "token", token: last.toLowerCase() };
  } catch {
    // No es una URL: sigue como código suelto.
  }

  if (/^[A-Za-z0-9-]{2,40}$/.test(text)) return { kind: "code", code: text };
  return { kind: "invalid" };
}
