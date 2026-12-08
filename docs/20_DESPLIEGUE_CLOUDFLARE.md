# Despliegue · Cloudflare Workers (OpenNext)

Fecha: **07/12/2026** · Estado: **en migración — build de OpenNext verificado, sin desplegar** (D-090).
Desplegar requiere autorización explícita (D-055).

---

## 1. Decisión

El responsable eligió **Cloudflare** como hosting (matiza D-064, que elegía Netlify). La vía correcta
para Next.js 16 en Cloudflare Workers es el adapter **`@opennextjs/cloudflare`** (OpenNext), que
adapta la salida de `next build` para el runtime de Workers. La alternativa `vinext` (recomendada por
Cloudflare para proyectos nuevos) está en **beta** y no soporta aún `cacheComponents` + Partial
Prerendering que esta app usa, por eso **no** se eligió.

## 2. Preparación (en curso)

Hecho y verificado (sin desplegar):

- `@opennextjs/cloudflare` instalado como `devDependency` (versión exacta **1.20.20**).
- `open-next.config.ts` y `wrangler.jsonc` creados; `.gitignore` cubre `.open-next`, `.wrangler` y
  `.dev.vars`; `eslint.config.mjs` ignora `.open-next` y `.wrangler`.
- Se quitó `node:net` del validador de IP (`src/lib/client-ip-address.ts`), reemplazado por
  `isValidIpLiteral` (IPv4/IPv6 propios), que funciona igual en Node y Workers.
- **`npx opennextjs-cloudflare build` pasa** y genera `.open-next/worker.js`.

Advertencias del build (no bloquean, a revisar en runtime):

- Node middleware (`src/proxy.ts`): soporte **experimental**.
- Cache Components: **no totalmente soportados en Cloudflare** todavía (PR #1318).
- Windows: OpenNext recomienda WSL; el build funcionó igual.

Pendiente de preparación:

- `wrangler` (para `wrangler dev`/`deploy`) — no instalado todavía.
- Smoke de runtime local con `wrangler dev` (probar proxy, `/api/health`, login, reserva web).
- Revisar el tamaño del bundle del Worker (límite 3 MiB comprimido en el plan gratuito).

## 3. Bloqueantes de compatibilidad (hay que resolver antes de desplegar)

1. **`src/proxy.ts` (Node middleware / Proxy de Next 16).** OpenNext lo soporta **experimental**
   (desde 1.20.3). Si no funciona, el refresco automático de la sesión Supabase no corre en cada
   request; el login y `getSession()` siguen funcionando, pero los tokens (≈1 h) no se renuevan al
   navegar. Alternativa: mover el refresco a `getSession()` o aceptar el refresco solo al autenticar.
2. **Export PDF (`pdfkit` en `/api/reports/export`).** No es apto para Workers (streams, `fs`,
   bundle > 3 MiB comprimido, 128 MB por isolate). **Resuelto parcialmente:** se agregó
   `REPORT_PDF_ENABLED` (por defecto `true`); en Cloudflare se pone `false`, la ruta responde 501 con
   aviso y la pantalla oculta el botón PDF, dejando solo CSV. El PDF queda para moverlo a un
   Worker/function Node aparte (decisión: "CSV primero, PDF después").
3. **IP de confianza (`node:net`/`isIP` y `node:crypto`).** **Resuelto** el `node:net`: se reemplazó
   `isIP` por `isValidIpLiteral` (IPv4/IPv6 propios), válido en Node y Workers. Queda `node:crypto`
   (`createHmac`/`timingSafeEqual`) bajo `nodejs_compat_v2`; a verificar en el smoke de runtime.

## 4. Criterios de aceptación (cuando se autorice desplegar)

- `opennextjs-cloudflare build` compila sin errores y `wrangler deploy` publica el Worker.
- `/api/health` responde `ok` y `env` correcto.
- Login y aislamiento RLS por hotel siguen activos.
- El sitio público `/h/[slug]` renderiza (incluido el reacomodo mobile <640 px).
- La reserva web crea una pendiente y la IP de confianza se valida (o se documenta el degradado).
- El export CSV funciona; el PDF se resuelve según la decisión de la sección 3.2.

## 5. Sin autorización no se publica

Conectar la cuenta de Cloudflare, crear el Worker/dominio y ejecutar `wrangler deploy` son pasos de
**publicación** que requieren autorización explícita del responsable (D-055), tarea por tarea.
