/** Aviso de configuración de la cabecera de IP de confianza (no bloquea el arranque). */
export type TrustedIpHeaderNotice = {
  ok: boolean;
  message: string;
};

const HEADER_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;
const UNTRUSTED_HEADERS = new Set(["x-forwarded-for", "x-real-ip"]);

/**
 * Comprueba `TRUSTED_IP_HEADER` sin revelar secretos. Es una comprobación
 * opcional en local; en producción debe verificarse además que la plataforma
 * sobrescribe la cabecera indicada (D-072).
 */
export function checkTrustedIpHeader(
  value: string | null | undefined = process.env.TRUSTED_IP_HEADER,
  appEnv: string | null | undefined = process.env.APP_ENV,
): TrustedIpHeaderNotice {
  const name = value?.trim().toLowerCase();
  const production = appEnv?.trim().toLowerCase() === "production";

  if (!name) {
    return {
      ok: false,
      message: `TRUSTED_IP_HEADER (opcional): no configurado; verificar la cabecera garantizada por la plataforma${production ? " antes de producción" : ""}.`,
    };
  }

  if (!HEADER_NAME_PATTERN.test(name)) {
    return {
      ok: false,
      message: "TRUSTED_IP_HEADER (opcional): formato inválido; usar un nombre de cabecera HTTP simple.",
    };
  }

  if (UNTRUSTED_HEADERS.has(name)) {
    return {
      ok: false,
      message: `TRUSTED_IP_HEADER (opcional): "${name}" no es confiable; el cliente puede inventarla y el servidor la ignora.`,
    };
  }

  return { ok: true, message: `TRUSTED_IP_HEADER (opcional): OK (${name}).` };
}
