# Despliegue · Cloudflare Workers (OpenNext)

Fecha: **09/12/2026** · Estado: **piloto desplegado en `workers.dev`** con el Supabase de staging y
datos ficticios (D-093). No es producción ni usa datos reales.

---

## 1. Decisión

El responsable eligió **Cloudflare** como hosting (matiza D-064, que elegía Netlify). La vía correcta
para Next.js 16 en Cloudflare Workers es el adapter **`@opennextjs/cloudflare`** (OpenNext), que
adapta la salida de `next build` al runtime de Workers. La alternativa `vinext` (recomendada por
Cloudflare para proyectos nuevos) está en **beta**, por eso **no** se eligió. La adaptación quedó
completa y verificada en local (build, smoke, E2E y bundle medido) y **desplegada como piloto** (D-093).

## 1.1 Piloto desplegado (09/12/2026)

- **URL:** https://la-giraldilla-plataforma.lagiraldilla.workers.dev (subdominio `workers.dev`
  `lagiraldilla`).
- **Backend:** Supabase de staging `seyzewovacqbgiowpdkh.supabase.co`, `APP_ENV=staging`, datos
  ficticios (D-065/D-091).
- **Configuración en producción:** `vars` `APP_ENV=staging`, `REPORT_PDF_ENABLED=false` y
  `TRUSTED_IP_HEADER=cf-connecting-ip`; `SUPABASE_SERVICE_ROLE_KEY` como **secret**. `DATABASE_URL` no
  se carga (solo migraciones/seed/pruebas).
- **Verificación:** `/api/health` 200 (`env: staging`, `supabaseConfigured: true`,
  `trustedIpHeaderConfigured: true`), `/`, `/login` y `/h/demo-giraldilla` 200, y **E2E 7/7 contra
  producción** (público, panel, editor y reserva web). Bundle **2,18 MiB** gzip.
- **Login:** usa `signInWithPassword` + redirect interno; **no** necesita *Site/Redirect URL* de
  Supabase Auth (E.43 no aplica hasta agregar OAuth/magic link/recuperación).
- **Riesgo del piloto:** es **público** y las credenciales demo son conocidas; cualquiera puede entrar
  al panel del **hotel ficticio**. Aceptable con datos ficticios; antes de un piloto con personas reales
  hay que cambiar credenciales y/o restringir acceso (y revisar *Preview URLs*).

## 2. Preparación (completa en local)

Hecho y verificado (sin desplegar):

- `@opennextjs/cloudflare` instalado como `devDependency` (versión exacta **1.20.20**) y `wrangler`
  (versión exacta).
- `open-next.config.ts` y `wrangler.jsonc` creados; `.gitignore` cubre `.open-next`, `.wrangler` y
  `.dev.vars`; `eslint.config.mjs` ignora `.open-next` y `.wrangler`.
- Se quitó `node:net` del validador de IP (`src/lib/client-ip-address.ts`), reemplazado por
  `isValidIpLiteral` (IPv4/IPv6 propios), que funciona igual en Node y Workers.
- **`npm run build:cloudflare` pasa** (OpenNext + saneado del entorno) y genera `.open-next/worker.js`.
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

### Secretos: qué viaja embebido y qué se carga como secret

OpenNext copia a `.open-next/cloudflare/next-env.mjs` **todas** las variables de `.env*` (incluido
`.env.local`), y ese archivo queda dentro del bundle publicado. Para que ningún secreto de servidor
viaje al Worker:

- La build se corre con **`npm run build:cloudflare`** (`opennextjs-cloudflare build` +
  `tsx scripts/worker-env.ts`). El script quita del artefacto las variables sensibles y deja solo las
  `NEXT_PUBLIC_*` y la configuración no secreta.
- **`npm run check:cloudflare`** falla si quedó algún secreto embebido y
  **`npm run deploy:cloudflare`** encadena build saneada + chequeo + `wrangler deploy`, para que no se
  pueda publicar un artefacto con secretos.
- `DATABASE_URL` **no se usa en runtime** (solo `scripts/` y `tests/db`), así que no se carga en el
  Worker. `SUPABASE_SERVICE_ROLE_KEY` sí hace falta (`/api/upload`, auditoría de IA): en local la
  aporta `.dev.vars` y en producción se carga con `wrangler secret put SUPABASE_SERVICE_ROLE_KEY`.
  Lo mismo aplica a futuros secretos (`TRUSTED_IP_HMAC_SECRET`, `AI_API_KEY`, etc.).
- El saneado deja de ser necesario en el momento en que la build se haga sin `.env.local` (solo con
  variables de entorno del CI); se mantiene como defensa en profundidad.
- `.open-next/` está gitignored: el artefacto no se publica en el repositorio.

### Proyecto Supabase del piloto (D-091)

El piloto **reutiliza el proyecto de staging** (D-065): `seyzewovacqbgiowpdkh.supabase.co`, plan
gratuito, región São Paulo. Verificado el 09/12: 39/39 migraciones aplicadas (Postgres 17.12), RLS
activo en las 18 tablas públicas y datos ficticios (hotel `demo-giraldilla`, 7 usuarios). No se crea
proyecto de producción. Al desplegar queda **un solo paso en Supabase Auth**: añadir la URL del
despliegue (workers.dev o dominio propio) a los *Redirect/Site URLs* para que el login funcione desde
el Worker (E.43).

### Cuenta de Cloudflare (D-092)

Cuenta **gratuita** creada y CLI **autenticado** con `wrangler login` (OAuth). El token queda fuera del
repositorio (`%APPDATA%\xdg.config\.wrangler\`); `.wrangler/` y `.open-next/` están gitignored. El
`account_id` se resuelve solo con `wrangler whoami` (cuenta única), así que `wrangler.jsonc` no necesita
fijarlo. **Supuesto a revisar:** el token OAuth tiene scopes amplios por defecto (incluye `billing:write`,
`connectivity:admin`); para CI conviene un *API token* de scopes mínimos, no reutilizar este.

Pendiente (piloto desplegado):

- `wrangler deploy` y `wrangler secret put` ya ejecutados (D-093). Siguiente: dominio propio si se
  quiere, y pasar a producción solo con autorización (D-055).
- Revisar *Preview URLs* (`preview_urls`) y las credenciales demo antes de un piloto con personas reales.
- Verificar `/api/upload` (Storage de Supabase, sin `fs`) end-to-end; la IP de confianza usa
  `cf-connecting-ip` (Cloudflare la fija), sin HMAC.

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
