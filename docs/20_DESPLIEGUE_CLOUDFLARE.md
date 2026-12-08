# Despliegue · Cloudflare Workers (OpenNext)

Fecha: **07/12/2026** · Estado: **adaptación verificada en local (runtime, E2E y bundle), sin
desplegar** (D-090). Desplegar requiere autorización explícita (D-055).

---

## 1. Decisión

El responsable eligió **Cloudflare** como hosting (matiza D-064, que elegía Netlify). La vía correcta
para Next.js 16 en Cloudflare Workers es el adapter **`@opennextjs/cloudflare`** (OpenNext), que
adapta la salida de `next build` al runtime de Workers. La alternativa `vinext` (recomendada por
Cloudflare para proyectos nuevos) está en **beta**, por eso **no** se eligió. La adaptación quedó
completa y verificada en local (build, smoke, E2E y bundle medido), sin desplegar.

## 2. Preparación (completa en local)

Hecho y verificado (sin desplegar):

- `@opennextjs/cloudflare` instalado como `devDependency` (versión exacta **1.20.20**) y `wrangler`
  (versión exacta).
- `open-next.config.ts` y `wrangler.jsonc` creados; `.gitignore` cubre `.open-next`, `.wrangler` y
  `.dev.vars`; `eslint.config.mjs` ignora `.open-next` y `.wrangler`.
- Se quitó `node:net` del validador de IP (`src/lib/client-ip-address.ts`), reemplazado por
  `isValidIpLiteral` (IPv4/IPv6 propios), que funciona igual en Node y Workers.
- **`npx opennextjs-cloudflare build` pasa** y genera `.open-next/worker.js`.
- **Smoke de runtime con `wrangler dev` (local, sin publicar) verificado:** `/api/health` 200,
  `/api/assist` 401, `/` 200, `/login` 200 y `/h/demo-giraldilla` 200 con el lienzo completo
  (textos, imágenes, widget de reserva y contacto) servido desde el runtime de Workers.
- **E2E 7/7 contra el Worker** (público 3/3, panel 2/2, editor 2/2), incluida la server action de
  reserva web. El build final (sin la ruta temporal de diagnóstico) volvió a dar 200 en `/api/health`,
  `/`, `/login` y `/h/demo-giraldilla`.
- **Bundle medido con `wrangler deploy --dry-run`:** 10 679,90 KiB sin comprimir / **2232,58 KiB
  comprimido (2,18 MiB)**, por debajo del límite de 3 MiB del plan gratuito.
- Se eliminó la ruta temporal `/api/debug-env-runtime` y los archivos de smoke descartables;
  `vars.REPORT_PDF_ENABLED="false"` en `wrangler.jsonc` llega a `process.env` en runtime (verificado).

Advertencias del build (a revisar antes de producción):

- Node middleware (`src/proxy.ts`): soporte **experimental**.
- Windows: OpenNext recomienda WSL; build y runtime local funcionaron igual.

Pendiente de preparación:

- **Secretos del build:** OpenNext hornea en `.open-next/cloudflare/next-env.mjs` todo `.env.local`.
  La app **no usa `DATABASE_URL` en runtime** (solo `scripts/` y `tests/db`), así que antes de
  desplegar hay que sacarla del entorno de build y cargar los secretos con `wrangler secret put`;
  publicar tal cual incrustaría la contraseña de la base en el Worker. `.open-next/` está gitignored,
  así que no hay filtración en el repositorio.
- `wrangler deploy` (publicación) y `wrangler secret put` — requieren cuenta y autorización (D-055).
- Verificar `/api/upload` (Storage de Supabase, sin `fs`) y la firma de IP del borde real
  (Cloudflare no firma la IP por sí solo: la cabecera la pone un proxy/Worker externo).

## 3. Bloqueantes de compatibilidad (estado)

1. **`src/proxy.ts` (Node middleware / Proxy de Next 16).** OpenNext lo soporta **experimental**
   (desde 1.20.3). El smoke local confirmó que la protección de rutas y el login funcionan en
   Workers (E2E del panel 2/2), así que se deja activado; el refresco de tokens (≈1 h) se validará
   en un despliegue de pruebas. Alternativa si falla: mover el refresco a `getSession()`.
2. **Export PDF (`pdfkit` en `/api/reports/export`).** No es apto para Workers (streams, `fs`,
   bundle > 3 MiB comprimido, 128 MB por isolate). **Resuelto parcialmente:** se agregó
   `REPORT_PDF_ENABLED` (por defecto `true`); en Cloudflare se pone `false`, la ruta responde 501 con
   aviso y la pantalla oculta el botón PDF, dejando solo CSV. Además, `pdfkit` pasó a **import
   dinámico** dentro de `toPDF()`: en Workers intenta leer sus fuentes con `fs`
   (`readAll ... .trie`) y con el import estático rompía también el CSV. Verificado en Worker: CSV
   200 `text/csv` y PDF 501 con la flag en `false`; en Node el PDF sigue saliendo (`%PDF-1.3`, 200).
   El PDF en Workers queda para moverlo a un Worker/function Node aparte (decisión: "CSV primero,
   PDF después").
3. **IP de confianza (`node:net`/`isIP` y `node:crypto`).** **Resuelto** el `node:net`: se reemplazó
   `isIP` por `isValidIpLiteral` (IPv4/IPv6 propios), válido en Node y Workers. `node:crypto`
   (`createHmac`/`timingSafeEqual`) se verificó en el runtime de Workers con un probe aislado: mismo
   hex que Node y comparación en tiempo constante correcta. Falta ejercitar la ruta completa con una
   cabecera firmada por el borde.
4. **Cache Components / Partial Prerendering.** **Resuelto:** Cloudflare Workers no soporta Cache
   Components todavía (el runtime de `setTimeout()` cuelga las páginas SSR con 500). Se desactivaron
   `cacheComponents` y `partialPrefetching` en `next.config.ts` y se quitó `export const instant = false`
   de 18 páginas (requería Cache Components). Son optimizaciones de rendimiento, no funcionales; el
   smoke de runtime confirmó que las páginas vuelven a responder 200.

## 4. Criterios de aceptación (cuando se autorice desplegar)

- `opennextjs-cloudflare build` compila sin errores y `wrangler deploy` publica el Worker.
- El bundle comprimido queda por debajo de 3 MiB (medido hoy: 2,18 MiB).
- Los secretos se cargan con `wrangler secret put` y **no** van incrustados desde `.env.local`
  (en particular `DATABASE_URL`, que no se usa en runtime).
- `/api/health` responde `ok` y `env` correcto.
- Login y aislamiento RLS por hotel siguen activos.
- El sitio público `/h/[slug]` renderiza (incluido el reacomodo mobile <640 px).
- La reserva web crea una pendiente y la IP de confianza se valida (o se documenta el degradado).
- El export CSV funciona; el PDF se resuelve según la decisión de la sección 3.2.

## 5. Sin autorización no se publica

Conectar la cuenta de Cloudflare, crear el Worker/dominio y ejecutar `wrangler deploy` son pasos de
**publicación** que requieren autorización explícita del responsable (D-055), tarea por tarea.
