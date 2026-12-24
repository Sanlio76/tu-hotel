import { withSentry } from "@sentry/cloudflare";

import { default as handler } from "./.open-next/worker.js";
import { sitePathForSlug } from "./worker-routing";

/**
 * Entrypoint del Worker (Cloudflare).
 *
 * OpenNext Cloudflare usa este archivo como `main` para poder interceptar la
 * request ANTES de que arranque Next.js. Acá se resuelve el ruteo por dominio
 * (Fase C1): si el Host es un dominio de hotel verificado, se reescribe a
 * `/h/{slug}` y se marca `x-site-base-path` para que los enlaces salgan
 * relativos a la raíz del dominio. Todo lo demás se delega al handler de Next.
 */

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { slug: string | null; expires: number }>();

const APP_HOSTS = new Set(["localhost"]);

function isAppHost(host: string, appHost?: string): boolean {
  return (
    APP_HOSTS.has(host) ||
    host.endsWith(".workers.dev") ||
    (Boolean(appHost) && host === appHost)
  );
}

async function resolveSlug(
  host: string,
  env: Record<string, string>,
): Promise<string | null> {
  const now = Date.now();
  const hit = cache.get(host);
  if (hit && hit.expires > now) return hit.slug;

  let slug: string | null = null;
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (supabaseUrl && anonKey) {
    try {
      const res = await fetch(
        `${supabaseUrl}/rest/v1/rpc/resolve_hotel_slug_by_domain`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`,
          },
          body: JSON.stringify({ p_domain: host }),
        },
      );
      if (res.ok) slug = (await res.json()) as string | null;
    } catch {
      // El lookup no debe tumbar la app; se trata como "sin dominio".
    }
  }

  cache.set(host, { slug, expires: now + CACHE_TTL_MS });
  return slug;
}

const worker = {
  async fetch(
    request: Request,
    env: Record<string, string>,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();

    // La raíz del dominio (tuhotel.app) ES la plataforma: se sirve tal cual,
    // sin subdominio propio. Los subdominios son solo sitios de hoteles.
    const rootDomain = (env.SITE_ROOT_DOMAIN ?? "tuhotel.site").toLowerCase();
    const isRoot = host === rootDomain;

    // Sin subdominio «plataforma»: la app vive en la raíz; cualquier resto de
    // ese host (DNS residual) redirige al apex conservando la ruta.
    if (host === `plataforma.${rootDomain}`) {
      const target = new URL(request.url);
      target.hostname = rootDomain;
      return Response.redirect(target.toString(), 301);
    }

    if (host && !isRoot && !isAppHost(host, env.APP_HOST?.toLowerCase())) {
      const slug = await resolveSlug(host, env);
      if (slug) {
        const rewritten = new URL(request.url);
        // Sin duplicar: el encabezado y las redirecciones ya emiten
        // `/h/{slug}/…` también en el subdominio (Etapa 0 plantillas huésped).
        rewritten.pathname = sitePathForSlug(rewritten.pathname, slug);
        const headers = new Headers(request.headers);
        headers.set("x-site-base-path", "/");
        const newRequest = new Request(rewritten.toString(), {
          method: request.method,
          headers,
          body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
          redirect: "manual",
        });
        return handler.fetch(newRequest, env, ctx);
      }
    }

    return handler.fetch(request, env, ctx);
  },

  /**
   * Trabajo programado (E.148, Fase 4): renueva los permisos de Mercado Pago que están por vencer.
   * Llama a la ruta interna de la app con el secreto. Se activa solo si `wrangler.jsonc` tiene el
   * disparador (`triggers.crons`) y existe el secreto `MP_REFRESH_CRON_SECRET`.
   */
  async scheduled(
    _controller: ScheduledController,
    env: Record<string, string>,
    ctx: ExecutionContext,
  ): Promise<void> {
    const secret = env.MP_REFRESH_CRON_SECRET;
    const appHost = env.APP_HOST;
    if (!secret || !appHost) return;
    const request = new Request(`https://${appHost}/api/internal/mp-token-refresh`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
    });
    const response = await handler.fetch(request, env, ctx);
    console.log("Renovación de Mercado Pago (programada):", response.status);
  },
};

export default withSentry(
  (env: Record<string, string>) =>
    env.SENTRY_DSN
      ? {
          dsn: env.SENTRY_DSN,
          tracesSampleRate: 1.0,
        }
      : undefined,
  worker,
);
