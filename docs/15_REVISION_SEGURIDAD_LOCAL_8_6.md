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

### Hallazgos bajos (documentados, sin cambio)

- `next.config.ts` no define cabeceras de seguridad HTTP (`CSP`, `X-Frame-Options`, etc.).
- La antiabuso por IP usa la cabecera `x-forwarded-for` (configurable por el cliente).
- El nombre de archivo de exportación del lienzo no se sanea antes de usarse como descarga.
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

Las tareas de producción siguen **bloqueadas** (D-055): publicación, pagos reales, envíos reales,
dominios, monitoreo y CI remoto requieren autorización explícita tarea por tarea.
