# Despliegue · Netlify (fase de prueba)

Fecha: **21/11/2026** · Estado: **preparado, sin ejecutar** — desplegar requiere autorización del responsable.

Este documento describe cómo publicar la app en Netlify (gratis, apto para negocio) para una **fase
de prueba** con datos ficticios. La configuración base ya está en `netlify.toml`.

---

## 1. Antes de empezar (autorización)

Desplegar es "publicar el sitio": **requiere autorización explícita** del responsable.
Mientras tanto, este doc y `netlify.toml` son solo preparación.

## 2. Entorno Supabase para el piloto

Opciones:
- **A)** Reusar el proyecto de staging actual (gratuito, datos ficticios).
- **B)** Crear un 2.º proyecto Supabase gratuito para el piloto (más limpio).

En cualquiera de los dos casos, al arrancar:
1. Aplicar migraciones (`npm run db:migrate` con la `DATABASE_URL` del proyecto).
2. Cargar el seed (`npm run seed:demo`) si se usa un proyecto nuevo.

> El seed aborta si `APP_ENV=production`; para un piloto con datos ficticios usar
> `APP_ENV=staging`.

## 3. Variables de entorno en Netlify

En Netlify → **Site settings → Environment variables**, agregar:

| Variable | Valor | Nota |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto | pública |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` / `sb_publishable_...` | pública |
| `SUPABASE_SERVICE_ROLE_KEY` | `service_role` / `sb_secret_...` | solo servidor |
| `DATABASE_URL` | cadena PostgreSQL (Session pooler, puerto 5432) | solo migraciones/seed |
| `APP_ENV` | `staging` (ficticio) o `production` (real) | |
| `TRUSTED_IP_HEADER` | `x-nf-client-connection-ip` en Netlify (`cf-connecting-ip` en Cloudflare) | Antiabuso; solo servidor. No definir en local |

## 4. Publicar

Opciones (elegir una):
- **Netlify CLI**: `npm i -g netlify-cli` → `netlify login` → `netlify deploy --prod`.
- **Conectar repositorio**: requiere el remoto GitHub (pendiente P-02).

Al conectar el repo, Netlify lee `netlify.toml` automáticamente (`npm run build` + Node 22).

## 5. Verificar (criterios de aceptación)

- La app responde en el subdominio `*.netlify.app`.
- `/api/health` responde `ok`.
- Login funciona con los usuarios demo (o reales si `APP_ENV=production`).
- El sitio público `/h/[slug]` renderiza.
- RLS y aislamiento por hotel siguen activos (no se pierde seguridad al publicar).
- `/api/health` muestra `trustedIpHeaderConfigured: true` y una solicitud de prueba con
  `X-Forwarded-For` falso no cambia la IP registrada (`docs/16_ESTUDIO_CONFIANZA_PROXY.md`).

## 6. Alternativa: Cloudflare Pages

Cloudflare Pages es gratis e ilimitado y admite negocios, pero para Next.js SSR requiere el adapter
`@opennextjs/cloudflare`. Queda como alternativa si Netlify presenta límites.

## 7. Siguiente (cuando se autorice)

- Configurar dominio propio (sección 8.2 del plan).
- Conectar email (Resend) y pagos (sandbox) — ver `docs/12_PLAN_ETAPA_8_PILOTO.md`.
