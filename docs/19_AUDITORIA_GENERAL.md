# 19 — Auditoría general del proyecto

Fecha: **29/11/2026** · Estado: informe interno de auditoría · Alcance: repositorio local.

Esta auditoría es una revisión interna basada en el código y la documentación versionados, más una
re-verificación local. **No es una certificación externa ni una revisión legal.** No se modificó
código, no se desplegó, no se activaron pagos ni envíos reales y no se usaron datos reales.

---

## 1. Método y alcance

- Historial Git: **110 commits**, sin remote configurado, árbol de trabajo limpio.
- Fuentes revisadas: `README.md`, `AGENTS.md`, `WORKLOG_AI.md`, `DECISIONS.md`,
  `ASSUMPTIONS.md`, `BACKLOG.md`, `docs/00`…`docs/18`, 36 migraciones SQL, server actions,
  rutas API, librerías, tests y configuración.
- Tres revisiones paralelas de solo lectura: documentación/decisiones, seguridad del código y QA.
- Re-verificación ejecutada ahora: `npx tsc --noEmit`, `npm run lint`, `npm test`,
  `npm run build` y `npm run test:e2e`.
- Fuera de alcance: producción, proveedores externos, datos reales, dominio, cobros y envíos.

---

## 2. Resumen ejecutivo

| Ámbito | Conclusión |
|---|---|
| Funcionalidad local | Etapas 0-7 cerradas; Etapa 8 local cerrada por D-061. Base funcional coherente. |
| Seguridad | Sin hallazgos críticos. Sí hay **6 riesgos altos** y 5 medios/bajos que conviene cerrar antes del piloto. |
| Documentación | Puntos de entrada y plan operativo desactualizados; hay un cambio de alcance del editor sin registrar. |
| QA | 150 pruebas y 5/5 E2E reproducidos ahora; la cifra es número de tests, no porcentaje de cobertura. El editor casi no tiene automatización. |
| Producción | Bloqueada por D-055. Ninguna decisión D-062…D-071 autoriza ejecutarla. |

**Recomendación central:** no autorizar el despliegue del piloto hasta cerrar o aceptar
explícitamente los hallazgos P0 de la sección 8.

---

## 3. Evidencia comprobada en esta auditoría

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npm run lint` | exit 0 |
| `npm test` | 25 archivos / 150 pruebas, todas pasan |
| `npm run build` | exit 0 |
| `npm run test:e2e` | 5/5 (2 del panel, 3 del sitio público) |
| `git status` / `git remote` | árbol limpio; sin remotos configurados |
| Migraciones | 36 archivos, `0001`…`0036` |
| Secretos en archivos versionados | Sin secretos reales; `.env.example` con placeholders y datos de demo ficticios |

Las cifras de WORKLOG 8.0 (123 pruebas) son instantáneas históricas; el estado actual es 150.

---

## 4. Decisiones vigentes relevantes

- **D-055:** Etapa 8 solo en local; producción requiere autorización tarea por tarea.
- **D-057…D-060:** M-01 (upload), M-02 (esquema del lienzo), cabeceras HTTP y
  `TRUSTED_IP_HEADER` aplicados.
- **D-061:** Etapa 8 local cerrada.
- **D-062…D-070:** decisiones de producto del piloto: Mercado Pago sandbox, Resend sin WhatsApp,
  Netlify con subdominio gratuito, staging con datos ficticios, sin migración de datos en el piloto,
  Sentry después, GitHub Actions en repo privado, tarifa fija por hotel y borradores de
  términos/manual.
- **D-071:** el monto mensual lo define cada hotel; hoy no hay campo en el sistema ni cobro activo.

---

## 5. Fortalezas confirmadas

- Aislamiento por hotel con RLS en 12 tablas y verificación adicional en servidor
  (`src/lib/auth/session.ts`, `requirePermission`).
- 36 funciones `security definer` con `search_path` fijo.
- Permisos como datos y soporte de wildcard `manage`.
- Validación de imágenes por MIME, extensión y bytes mágicos; SVG excluido.
- Esquema Zod del lienzo aplicado en `saveDraft`, `saveAndPublish` y lectura pública.
- Cabeceras HTTP y CSP aplicadas; exportación con nombre de archivo saneado.
- Inmutabilidad de movimientos económicos y correcciones compensatorias.
- Helper de IP confiable con `TRUSTED_IP_HEADER` y `net.isIP`; XFF del cliente ignorado.
- Sin secretos reales ni datos personales reales en archivos versionados.

---

## 6. Hallazgos de seguridad

No se encontraron hallazgos críticos. Se confirman las correcciones M-01/M-02, cabeceras HTTP,
validación de IP, nombre seguro de exportación, inmutabilidad de pagos y aislamiento RLS.

### 6.1 Riesgos altos

| ID | Hallazgo | Evidencia | Impacto | Recomendación |
|---|---|---|---|---|
| **S-01** | La RPC `create_web_booking` acepta `p_ip` del llamador y es ejecutable por `anon`. Con `p_ip` nulo o falso se evita el límite de frecuencia. El honeypot vive solo en la server action. | `0034_antiabuse_ip.sql:85-96,139-144,178`; `src/app/h/[slug]/actions.ts:34-45` | Solicitudes `pending` abusivas, retención de inventario, envenenamiento de `ip_address` y spam si se activa email. | Derivar la IP dentro de la RPC desde `request.headers` con la cabecera confiable, o revocar `execute` a `anon` y llamar con service role desde un endpoint propio. Requiere decisión porque D-060 dijo no cambiar la RPC. |
| **S-02** | `booking_balance(uuid)` es `security definer` y no verifica hotel ni permiso. | `0027_payments.sql:61-75` | Cualquier usuario autenticado con un UUID ajeno ve el saldo de otra reserva. | Resolver `hotel_id` desde `bookings` y exigir membresía y permiso `payments.view`. |
| **S-03** | `room_occupancy(uuid)` tampoco verifica hotel ni permiso. | `0028_room_clean_status.sql:41-59` | Sondeo de ocupación de habitaciones de otros hoteles. | Mismo guard: `hotel_id` de `rooms` y permiso `rooms.view` u `housekeeping.view`. |
| **S-04** | `expire_pending_bookings()` es global, `security definer` y ejecutable por `authenticated`. | `0016_expire_pending.sql:6-44`; `dashboard/[hotelId]/bookings/page.tsx:81` | Un usuario sin membresía puede lanzar actualizaciones globales y ruido de auditoría. | Revocar `execute` a `authenticated`; dejar `pg_cron` o servicio y crear un wrapper por hotel con `requirePermission`. |
| **S-05** | La verificación AAL/2FA solo ocurre al renderizar el layout. Server actions y APIs no la comprueban: un administrador sin factor enrolado entra. | `src/app/(app)/layout.tsx:38-44`; `src/lib/auth/session.ts:85-136`; plan 8.6 | No se cumple el criterio «un admin sin 2FA no entra»; una sesión `aal1` puede ejecutar acciones sensibles. | Mover `getAuthenticatorAssuranceLevel` a `requireSession` y al proxy; decidir obligatoriedad por rol. |
| **S-06** | Desactivar 2FA no exige reautenticación. | `account/security/security-client.tsx:115-127` | Una cookie `aal1` permite quitar el segundo factor sin el código TOTP. | Exigir `challenge`/`verify` o contraseña antes de `unenroll`. |

S-01 y S-02…S-04 requieren una migración nueva (por ejemplo `0037`) y autorización explícita.

### 6.2 Riesgos medios y bajos

| ID | Hallazgo | Recomendación |
|---|---|---|
| **S-07** | `generate_series` sin tope en reportes: un rango `0001-01-01` a `9999-12-31` genera millones de filas. | Limitar a 366 días y validar `from <= to` en RPC, API y pantalla. |
| **S-08** | El `slug` del `FormData` no se valida en el `redirect` de la reserva web. | Validar el patrón o reconstruirlo desde `getPublicHotel`. |
| **S-09** | `/api/upload` parsea y valida el archivo antes de `requirePermission`. | Mover el guard al inicio del handler. |
| **S-10** | `escape()` de iCal no trata CR y el UID no se escapa; `reason`/`code` del hotel podrían inyectar líneas ICS. | Escapar UID y normalizar CR/LF. |
| **S-11** | `TRUSTED_IP_HEADER` no se valida en `env:check`; solo se monitoriza en `/api/health`. | Añadir check opcional local y obligatorio —o aviso— en producción, según decisión. |

**Decisiones ya aceptadas que NO se cuentan como hallazgos nuevos:** D-055, D-060, QR 2FA de
origen confiable, CSP con `unsafe-inline`/`unsafe-eval`, IP en claro sin HMAC y pagos simulados.

---

## 7. Hallazgos de documentación y trazabilidad

| ID | Severidad | Hallazgo | Recomendación |
|---|---|---|---|
| **A1** | Alta | `README.md` describe Etapa 2, 123 pruebas e índice solo hasta `docs/04`; no menciona la Etapa 8. | Actualizar el punto de entrada con el estado real y enlaces a `docs/14`…`docs/19`. |
| **A2** | Alta | `docs/12` (plan 8.1-8.5) sigue pidiendo producción, dominio propio, cobro real, WhatsApp y datos reales, en contradicción con D-062…D-066. | Alinear secciones 1, 4 y 7 antes de autorizar el piloto. |
| **A3** | Alta | El cambio de bloques pre-armados a lienzo único, con pérdida de bilingüe en el lienzo, no está registrado como cambio de alcance; D-032…D-038 quedaron obsoletos sin nota. | Formalizar en BACKLOG y DECISIONS qué alcance gana y cuál fue el impacto. |
| **A4** | Media | `docs/14` afirma que no hay llamadas a `getSession`/`getUser` en el código versionado; sí las hay. | Corregir la observación: el aviso SSR provino de esas llamadas y se mitigó con `connection()`. |
| **A5** | Media | D-062…D-070 se ratificaron el 29/11 aunque Resend, Mercado Pago, Netlify y GitHub Actions ya estaban preparados el 21/11. | Anotar que las decisiones confirmaron trabajo previo, no que lo iniciaron. |
| **M1-M3** | Media | `docs/02`, `docs/04` y `docs/11` conservan modelos y cifras de etapas anteriores (`booking_room_holds`, 26 pruebas, `0001`-`0035`). | Marcar como instantáneas históricas y enlazar el estado final. |
| **M4-M6** | Media | Vocabulario de estados de decisiones inconsistente; P-004 resuelto sigue en pendientes; `ASSUMPTIONS.md` conserva supuestos ya cerrados. | Unificar estados, mover P-004 y actualizar supuestos. |
| **M7** | Media | Estado de Etapa 8 divergente: cerrada en unos documentos, bloqueada o ausente en otros. | Usar siempre «local cerrada / piloto y producción pendientes». |
| **M8-M9** | Media | Decisiones sin evidencia completa (D-008, D-023) y commits `879064d`…`4235138` sin referencia en registros. | Cerrar el descope o la entrega y añadir hashes. |
| **M10-M12** | Media | `docs/16` describe código ya corregido; `docs/13` sigue ofreciendo un segundo proyecto Supabase; `docs/18` mezcla rutas cortas y completas. | Actualizar esos documentos. |
| **B1-B6** | Baja | Planos 05-10 sin banner histórico, numeración dual P-001 vs P-01, shadcn/ui sin confirmar, redacción «en ese momento», `docs/17` sin matizar pg_cron. | Saneamiento documental de bajo riesgo. |

Hay una contraseña de demo ficticia y un hostname de staging en `docs/04`; conviene señalarlos
explícitamente como ficticios. No se encontraron secretos reales ni datos personales reales.

---

## 8. Hallazgos de QA y verificación

- **Positivo:** 25 archivos y 150 pruebas sin `skip`/`only`/`todo`; 5/5 E2E reproducidos ahora;
  36 migraciones; progresión 123 → 137 → 140 → 145 → 150 coherente con las entregas.
- **Q-A1 (Alta):** no hay configuración de cobertura ni umbrales. 150 es número de declaraciones,
  no porcentaje de cobertura.
- **Q-A2 (Alta):** el editor de lienzo, con ~17 entregas recientes, solo tiene 7 pruebas del esquema.
  No hay E2E de guardar/publicar, undo/redo, bloqueo, nodos ni render público del lienzo editado.
- **Q-A3 (Alta):** el `globalSetup` de PostgreSQL embebido usa el puerto fijo 55432 y se aplica
  también a las unitarias; ya hubo fallos documentados por proceso huésped.
- **Q-A4 (Media):** `test:e2e` no encadena `build`, depende de `.env.local` y del seed, reutiliza
  el servidor en el puerto 3100 y usa fechas fijas; la limpieza QA puede omitirse silenciosamente.
- **Q-M1…Q-M7 (Media):** `verify:staging` borra todas las notificaciones del hotel demo y puede
  reportar menos de 45 checks como éxito; faltan pruebas de rutas API, server actions, guards de
  sesión, proveedores simulados y contenido de reportes/upload/iCal.
- **Q-B1…Q-B5 (Baja, registro original):** CI nunca ejecutado y sin E2E; `check-env` acepta `eyJ`
  para ambos tipos de key; contradicción antigua sobre el bucle de navegación; aserción débil de
  hotel no publicado; contraseña de demo en el script.
- **Estado QA baja (30/11/2026):** Q-B1 queda solo en su parte remota (CI no ejecutado; hay E2E
  local 6/6); Q-B2 y Q-B4 cerrados en 8.26; Q-B3 no aparece en los documentos vigentes; Q-B5 queda
  señalado como credencial ficticia en `docs/04` y en los scripts.

**Matriz resumida:** buen coverage en RLS/reservas; parcial en antiabuso, pagos, reportes y upload;
débil en editor; sin cobertura automatizada en MFA, email/pagos simulados e iCal/QR.

---

## 9. Plan de remediación priorizado

| Prioridad | Tarea | Impacto | Autorización |
|---|---|---|---|
| **P0** | Corregir S-01…S-04 con una migración nueva y pruebas. | Cierra abuso anónimo y fugas transversales. | Requiere autorización; matiza D-060. |
| **P0** | Enforzar AAL/2FA en `requireSession` y al desactivar 2FA (S-05/S-06). | Cumple el criterio 8.6. | Requiere decisión sobre obligatoriedad. |
| **P0** | Limitar rangos de reportes (S-07). | Evita denegación de servicio. | Local reversible. |
| **P0** | Alinear `README.md` y `docs/12` con D-055…D-071. | Evita ejecutar acciones no autorizadas por seguir el plan. | Local reversible. |
| **P1** | Añadir cobertura medible y E2E del editor. | Hace verificable la superficie más cambiante. | Local reversible. |
| **P1** | Separar config de Vitest, puerto dinámico y prerrequisitos E2E. | Evidencia reproducible. | Local reversible. |
| **P1** | Registrar el cambio de alcance bloques → lienzo y corregir `docs/14`. | Trazabilidad. | Local reversible. |
| **P2** | S-08…S-11 y saneamiento documental B1-B6. | Higiene y defensa en profundidad. | Local reversible. |

---

## 10. Limitaciones y supuestos

- No se accedió a producción ni a proveedores; S-01…S-11 son análisis estático y de tests locales.
- D-060 decidió no cambiar la RPC de antiabuso. S-01 propone reconsiderar ese punto por un riesgo
  distinto —llamada directa anónima—, no por la cabecera de IP.
- 150/150 y 5/5 son reales ahora, pero no demuestran cobertura de código ni comportamiento en
  la plataforma de despliegue.
- La verificación en Netlify de `TRUSTED_IP_HEADER` sigue pendiente del piloto autorizado.

---

## 11. Conclusión

**Conclusión original de la auditoría (29/11/2026):** la plataforma tiene una base local sólida, trazable y verificable: 110 commits, 36 migraciones,
RLS y guards en servidor, 150 pruebas y 5/5 E2E reproducidos, sin secretos versionados y con la
Etapa 8 local formalmente cerrada. **No está lista para producción**: existen riesgos altos de
seguridad que deben corregirse o aceptarse explícitamente, y documentación operativa que todavía
describe acciones prohibidas por D-055.

Siguiente paso recomendado: aprobar el bloque P0 como una o varias tareas locales reversibles;
después, actualizar documentos y aplicar la remediación P1; recién entonces plantear el piloto en Netlify.

---

## 12. Preguntas abiertas (registro original)

Estas preguntas quedaron resueltas en local por D-072…D-078; se conservan como trazabilidad del
estado inicial. El estado vigente está en la sección 13.

1. ¿Autoriza corregir S-01/S-02/S-03/S-04 con una migración `0037`, matizando D-060?
2. ¿La 2FA debe ser obligatoria para administradores o solo estar disponible?
3. ¿Autoriza el registro formal del cambio de alcance bloques → lienzo único?
4. ¿Autoriza añadir tooling de cobertura y E2E del editor?
5. ¿Se mantiene bloqueado el piloto hasta cerrar P0?

---

## 13. Actualización de remediación (30/11/2026)

- **P0 cerrado en local:** S-01…S-04 (`0037`), S-05/S-06 (2FA y reautenticación) y S-07 (`0038`)
  corregidos y verificados. Ver `WORKLOG_AI.md` 8.17–8.19.
- **P1.2 cerrado:** Vitest separado en unitarias y base, PostgreSQL efímero con puerto libre y E2E
  con build previo. Ver `WORKLOG_AI.md` 8.21.
- **P1.1 cerrado:** cobertura medida de los módulos puros del editor (`canvas-objects`,
  `canvas-units`, `canvas-geometry`, `editor-history`) y E2E de guardar/publicar, undo/redo,
  bloqueo, nodos y render público. Resultado: 31 archivos / 207 pruebas y E2E 6/6; cobertura
  100% en líneas/funciones y 95% en ramas de esos módulos. Ver D-075 y `WORKLOG_AI.md` 8.22.
- **P1.3 cerrado:** D-076 registra el reemplazo de bloques pre-armados por el lienzo único y su
  impacto; `docs/14` quedó al día (38 migraciones, 31 archivos / 207 pruebas, cobertura y E2E 6/6).
  Ver `WORKLOG_AI.md` 8.23.
- **Aviso por email corregido (8.24, D-077):** el destinatario sale del primer email visible en los
  objetos de texto del lienzo publicado; ya no se usa el bloque `contact` legado. Sin email no hay
  aviso y la reserva sigue. Total actual: 32 archivos / 212 pruebas y E2E 6/6.
- **P2 cerrado en local (8.25, D-078):** S-08 valida el `slug` antes de cualquier `redirect` de la
  reserva web; S-09 autoriza en `/api/upload` antes de parsear/validar la imagen; S-10 escapa el UID
  y normaliza CR/LF en iCal; S-11 añade un aviso opcional de `TRUSTED_IP_HEADER` en `env:check`.
  Saneamiento B1-B6: banners históricos en `docs/05`, `06`, `09` y `10`; series `P-001`/`P-01`
  diferenciadas; shadcn/ui marcado como no instalado; redacción de `docs/15` corregida; `pg_cron`
  matizado en `docs/17` y `docs/12`; credenciales demo señaladas como ficticias en `docs/04`.
  8 unitarias nuevas. Verificación: `tsc`, lint, build, **35 archivos / 220 pruebas** y E2E **6/6**.
- **Cierre QA baja (8.26, D-079):** `check-env` valida el `role` de las claves JWT legacy, de modo que
  una clave de servicio no sirva como pública ni al revés; el E2E de hotel no publicado exige ahora
  el encabezado «Página no encontrada»; la contraseña demo está marcada como ficticia en los scripts.
  Total al cerrar 8.26: **36 archivos / 223 pruebas** y E2E 6/6.
- **2FA desactivada en local (8.27, D-080):** el requerimiento de D-073 queda inactivo en
  local/staging; la UI de `/account/security` sigue permitiendo enrolar TOTP de forma opcional. La
  lógica se conserva detrás de `MFA_ENFORCEMENT_ENABLED` para reactivarla en la tarea de producción
  aprobada. E2E y smoke adaptados. Total al cerrar 8.27: **36 archivos / 225 pruebas** y E2E 6/6.
- **Plantillas de página completa (8.28, D-081):** las 4 plantillas del editor ahora traen hero,
  bienvenida/historia, habitaciones o servicios, detalles/experiencias, reserva con contacto y pie.
  Se conserva el lienzo único, los tipos de objeto y las fotos ficticias. Test nuevo verifica ids
  únicos, altura, imágenes, reserva, contacto y límites. Total al cerrar 8.28: **36 archivos / 226
  pruebas** y E2E 6/6.
- **Carrusel opcional y GIF (8.29, D-082):** el lienzo admite un objeto de carrusel manual de 1–12
  fotos, con flechas y puntos, sin autoplay; el esquema valida las fotos y el editor permite editar,
  subir y quitar imágenes. Los GIF animados se admiten como imágenes. E2E verifica el carrusel en el
  sitio publicado.
- **Vista previa y estilos de carrusel (8.30, D-083):** el editor abre `/preview/[hotelId]` en otra
  pestaña, protegida por sesión y permiso `website.edit`, y actualiza el borrador en vivo por
  `BroadcastChannel` sin guardarlo ni publicarlo. El preview alterna escritorio/celular y comparte
  el render `SiteVisual` con el sitio público. El carrusel suma Fundido, Deslizamiento y Miniaturas;
  datos viejos caen en Fundido. Total vigente: **36 archivos / 231 pruebas** y E2E 6/6.

**Asistente de contenido y diseño local (8.31 · D-084):** el editor suma una pestaña con seis
acciones de texto y cuatro de diseño que generan una propuesta revisable, aplicable como un solo paso
de deshacer. Es determinista y local (sin red, API ni claves), detrás de `AI_ENABLED` y
`AI_PROVIDER=mock`.

**IA real en staging (8.32 · D-085):** con `AI_PROVIDER=openai` y `AI_API_KEY` en el servidor, las
acciones de texto pasan por `POST /api/assist` (sesión + `website.edit`, Zod, límite en memoria y sin
log del texto); sin clave o ante error cae al motor local. El diseño sigue local. No se cargó clave
ni se hicieron llamadas reales.

**Cierre de pendientes locales (8.33 · D-086…D-089):** tarifa mensual por hotel (`0039`), 2FA
reactivable por `MFA_ENFORCEMENT_ENABLED`, auditoría de uso de IA en `audit_log` (`ai_assist`), IP de
confianza con HMAC opcional + `TRUSTED_IP_REQUIRED` (fail-closed) y reacomodo mobile del lienzo en una
columna (<640 px). Total vigente: **41 archivos / 277 pruebas** y E2E 7/7.
- **Pendiente fuera de la auditoría local:** verificar `TRUSTED_IP_HEADER`/HMAC en la plataforma al
  desplegar, remitente y dominio autorizado en Resend, rate-limit en el borde (WAF/CDN), reactivar la
  2FA en producción, CI remoto y piloto/producción (D-055).
