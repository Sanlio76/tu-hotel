# 15 — Revisión de seguridad local (Etapa 8.6)

Fecha: 2026-11-29. Alcance: revisión **local y de solo lectura** del código versionado,
sin publicación, despliegue ni integraciones externas. No se usaron datos reales de huéspedes.

## Resultado de la revisión

**Sin hallazgos críticos ni altos.**

Comprobaciones revisadas:

- El render público (`src/app/h/[slug]/site-block.tsx`) no interpola contenido del editor
  mediante `innerHTML`; los objetos del lienzo se renderizan como elementos React.
- RLS anónima restringida a hoteles publicados; verificación de servidor además de RLS.
- 36 funciones `security definer` con `search_path` fijo.
- Guards de permisos en server actions y rutas API revisadas.
- La clave de servicio de Supabase se aísla en `src/lib/supabase/admin.ts`.

### Hallazgos medios (M-01, M-02)

| ID | Hallazgo | Estado |
|---|---|---|
| M-01 | `/api/upload` aceptaba cualquier `file.type` y subía el archivo a un bucket público sin verificar MIME, extensión ni bytes reales. | **Corregido** (ver abajo) |
| M-02 | `saveDraft`/`saveAndPublish` solo comprobaban `typeof draft === "object"`; `asContent()` no normalizaba un JSON malformado. | **Corregido** (ver abajo) |

### Hallazgos bajos

- `next.config.ts` no definía cabeceras de seguridad HTTP (`CSP`, `X-Frame-Options`, etc.).
  **Corregido** el 2026-11-29 (ver § "Corrección de cabeceras HTTP").
- La antiabuso por IP usaba `x-forwarded-for` (configurable por el cliente).
  **Corregido** el 2026-11-29 (ver § "Corrección de la IP antiabuso").
- El nombre de archivo de exportación de reportes se construía con parámetros de consulta sin validar.
  **Corregido** el 2026-11-29 (ver § "Corrección del nombre de exportación").
- El QR 2FA usa `dangerouslySetInnerHTML` con contenido generado por la propia aplicación
  (origen confiable); se acepta y se documenta.

## Corrección de M-01 y M-02 (aprobada por el responsable el 2026-11-29)

Antes de aplicar el cambio, ambos hallazgos eran **propuestas**, no políticas aplicadas.

### M-01 — subida de imágenes

- Nuevo módulo `src/lib/image-upload.ts`: whitelist de `image/png`, `image/jpeg`, `image/webp`
  e `image/gif`; exige coincidencia entre MIME, extensión y **bytes mágicos**; límite de 5 MB
  y nombre de archivo saneado (solo basename, sin separadores ni puntos iniciales).
- `src/app/api/upload/route.ts` usa la validación antes de subir y guarda con el MIME
  normalizado. SVG queda excluido explícitamente por riesgo de scripts.

### M-02 — esquema del lienzo

- Nuevo módulo `src/lib/website-schema.ts` (Zod): enum de tipos de objeto, coordenadas finitas
  y acotadas, longitudes máximas, URLs `http(s)` / relativas / `data:image`, sin delimitadores
  CSS/HTML en colores y tipografías, y path SVG limitado a su alfabeto. Se permite contenido
  adicional (`passthrough`) para no descartar campos futuros.
- `saveDraft` y `saveAndPublish` validan con `safeParse` y devuelven error genérico si falla.
- `asContent()` valida el contenido publicado y, si es inválido, cae a tema/lienzo por defecto
  en lugar de romper la web pública.

### Verificación

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | sin errores |
| `npm test` | 22 archivos / 137 pruebas (14 nuevas) |
| `npm run build` | correcto |
| `npm run test:e2e` | 5/5 |

## Corrección de cabeceras HTTP (aprobada por el responsable el 2026-11-29)

- `next.config.ts` define `headers()` para `/:path*` con `Content-Security-Policy`,
  `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` y
  `Permissions-Policy`. La CSP permite scripts en línea y estilos necesarios para Next.js
  y el lienzo, pero restringe el resto de fuentes y prohíbe objetos, framing y `base-uri` externo.
- Prueba nueva `tests/unit/security-headers.test.ts` (3 pruebas).
- Comprobación en servidor real (`next start`, `curl -I /login`): las cinco cabeceras aparecen
  correctamente y la respuesta es HTTP 200.
- Verificación tras el cambio: `tsc` y lint sin errores, `npm test` 23 archivos / 140 pruebas,
  `npm run build` correcto, E2E 5/5.
- Quedaron sin cambio en esa entrega: antiabuso por IP, nombre de export y QR 2FA.

## Corrección del nombre de exportación (aprobada por el responsable el 2026-11-29)

- `src/app/api/reports/export/route.ts` usaba `from`/`to` de la URL directamente en
  `Content-Disposition`. Ahora se validan como fechas ISO reales antes de cualquier consulta.
- Nuevo helper `src/lib/report-export.ts`: `isValidReportDate()` y `safeReportFilename()`,
  que devuelven `reporte-YYYY-MM-DD-YYYY-MM-DD.csv|pdf` o `null` si los parámetros no son fechas.
  Las peticiones con fechas inválidas reciben HTTP 400 con `Fechas inválidas.`.
- Prueba nueva `tests/unit/report-export.test.ts` (5 pruebas).
- Comprobación en servidor real: `curl` con `from=../../etc/passwd` devuelve 400 y el JSON de error.
- Verificación tras el cambio: `tsc` y lint sin errores, `npm test` 24 archivos / 145 pruebas,
  `npm run build` correcto, E2E 5/5.
- Quedaron sin cambio en esa corrección: antiabuso por IP y QR 2FA (contenido de origen confiable).

## Corrección de la IP antiabuso (aprobada por el responsable el 2026-11-29)

Estudio previo: `docs/16_ESTUDIO_CONFIANZA_PROXY.md`.

- `src/lib/client-ip-address.ts` lee **solo** la cabecera configurada en `TRUSTED_IP_HEADER`,
  valida que contenga una única IP literal IPv4/IPv6 (`node:net.isIP`) e ignora por completo
  `x-forwarded-for` y `x-real-ip`.
- `src/lib/client-ip.ts` adapta `next/headers`. En local, sin la variable, devuelve `null`
  (fail-open: continúan el honeypot y el límite por email).
- `/api/health` expone `trustedIpHeaderConfigured` para monitorizar la configuración.
- `docs/13_DESPLIEGUE.md` y `netlify.toml` documentan la variable (`x-nf-client-connection-ip`
  en Netlify; `cf-connecting-ip` en Cloudflare). No se cambió la RPC `0034` ni los permisos.
- Prueba nueva `tests/unit/client-ip.test.ts` (5 pruebas), incluida una con `X-Forwarded-For` falso.
- Sin aplicar (requieren otra decisión): HMAC de la IP y rate-limit en el borde.

Las tareas de producción siguen **bloqueadas** (D-055): publicación, pagos reales, envíos reales,
dominios, monitoreo y CI remoto requieren autorización explícita tarea por tarea.
