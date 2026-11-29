# Checklist local — Etapa 8 (piloto y producción)

Fecha: **29/11/2026** · Estado: **Etapa 8 local cerrada (D-061)**; piloto pendiente de autorización.

## Alcance autorizado

El responsable autorizó avanzar con la Etapa 8 **en modo local**. Según
`docs/12_PLAN_ETAPA_8_PILOTO.md` §2, cada tarea que implique publicación, pagos reales, envíos
reales o integraciones externas necesita autorización explícita **tarea por tarea**.

**No se hizo:** publicar ni desplegar, activar pagos reales, enviar emails/WhatsApp reales,
conectar integraciones externas, usar datos reales de huéspedes ni contratar servicios.

## Evidencia de la verificación 8.0

| Comprobación | Resultado |
|---|---|
| `npm run env:check` | 4/4 variables correctas (URL, anon `publishable`, service `secret`, `DATABASE_URL`). No imprime valores. |
| Flags `EMAIL_ENABLED` / `PAYMENTS_ENABLED` | No definidas en `.env.local`: se mantiene el modo simulado. |
| `git grep` de secretos en archivos versionados | Solo placeholders en `.env.example`, `DECISIONS.md` y `docs/`. Sin credenciales reales. |
| Migraciones | 36 archivos (`0001`…`0036`). |
| `GET /api/health` en local | HTTP 200 · `ok:true` · `env:"staging"` · `supabaseConfigured:true`. |
| `npm test` | 20 archivos / **123 pruebas** (incluye RLS y `publish_website_content`). |
| `npm run test:e2e` | **5/5** sobre `next start` (puerto 3100): 2 de panel, 3 de sitio público. |
| `git status` | Único cambio: `next-env.d.ts` (generado por Next), no commiteado. |

## Observaciones (no bloqueantes)

- Durante E2E, Supabase SSR emite un aviso sobre el uso de `getSession()` en el servidor. No hay
  llamadas a `getSession`/`getUser` en el código versionado (`git grep` sin resultados); queda
  registrado para la revisión de seguridad previa al piloto.
- `/api/health` informa `env:"staging"`, coherente con el entorno local. Antes de cualquier piloto
  habría que definir el valor de entorno, **sin publicar**.

## Decisiones de producto

Cerradas el 29/11/2026 (D-062…D-070): Mercado Pago sandbox, Resend para email (sin WhatsApp),
Netlify con subdominio gratuito, staging con datos ficticios, sin migración en el piloto, Sentry
más adelante, GitHub Actions en repo privado y borrador local de términos y manual.

El monto de la tarifa mensual **lo define cada hotel**, no la plataforma (D-071); no hay un valor
global pendiente. No se contactó a terceros ni se ejecutó ninguna de estas decisiones.

## Cierre local (29/11/2026)

Tras 8.6 se aplicaron y verificaron M-01 (MIME en upload), M-02 (esquema del lienzo), cabeceras HTTP,
el nombre seguro de exportación y la IP antiabuso de confianza (`TRUSTED_IP_HEADER`). Estado final:
`tsc` y lint sin errores, **25 archivos / 150 pruebas**, build correcto y **E2E 5/5**. Detalle en
`docs/15_REVISION_SEGURIDAD_LOCAL_8_6.md` y `WORKLOG_AI.md` (8.7–8.12).

## Próximo paso (solo con autorización)

Piloto en Netlify con datos ficticios, `APP_ENV=staging` y sin pagos, emails reales ni dominio propio;
verificar `/api/health` con `trustedIpHeaderConfigured:true` y que un `X-Forwarded-For` falso no altere
la IP registrada. Cualquier tarea que toque producción requiere autorización explícita y por separado.
