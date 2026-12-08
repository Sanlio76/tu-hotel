# Checklist local — Etapa 8 (piloto y producción)

Fecha: **07/12/2026** · Estado: **Etapa 8 local cerrada (D-061)**; P0 y P1 de la auditoría 8.16
cerrados en local. El piloto y la producción **siguen sin autorización**.

## Alcance autorizado

El responsable autorizó avanzar con la Etapa 8 **en modo local**. Según
`docs/12_PLAN_ETAPA_8_PILOTO.md` §2, cada tarea que implique publicación, pagos reales, envíos
reales o integraciones externas necesita autorización explícita **tarea por tarea**.

**No se hizo:** publicar ni desplegar, activar pagos reales, enviar emails/WhatsApp reales,
conectar integraciones externas, usar datos reales de huéspedes ni contratar servicios.

## Evidencia vigente (30/11/2026)

| Comprobación | Resultado |
|---|---|
| `npm run env:check` | 4/4 variables correctas (URL, anon `publishable`, service `secret`, `DATABASE_URL`). No imprime valores. |
| Flags reales | `EMAIL_ENABLED` / `PAYMENTS_ENABLED` no activados: modo simulado. Sin envíos ni cobros reales. |
| Secretos versionados | Revisión 8.0 sin credenciales reales; 8.24 no agrega secretos ni datos personales. |
| Migraciones | 39 archivos (`0001`…`0039`). La última es `0039_billing.sql`. |
| `GET /api/health` | HTTP 200 · `ok:true` · `env:"staging"` · `supabaseConfigured:true` (verificado en 8.0; no se repitió el servidor en 8.24). |
| `npm test` | **41 archivos / 277 pruebas**: 149 unitarias + 128 de base de datos. Incluye RLS, reglas, pagos, `publish_website_content`, plantillas, carrusel, estilos, motor local del asistente, adaptador OpenAI con `fetch` simulado, facturación (`set_hotel_billing`) y firma HMAC de IP. |
| `npm run test:coverage` | Módulos puros del editor: **100%** sentencias, funciones y líneas; **95,12%** ramas. |
| `npm run test:e2e` | **7/7**: 2 del editor (preview/carrusel y asistente local), 2 del panel y 3 del sitio público. Encadena `npm run build`; exige entorno y seed demo. |
| Asistente del sitio | Motor local determinista (`AI_ENABLED` + `AI_PROVIDER=mock`) y **IA real opcional** con OpenAI (`AI_PROVIDER=openai` + `AI_API_KEY`): propone y aplica con deshacer. Sin clave o ante error cae al motor local. E2E verifica propuesta, aplicación y Ctrl+Z. |
| IA real en staging | `POST /api/assist` exige `website.edit`, valida con Zod, limita a 20 pedidos cada 5 minutos, audita el uso en `audit_log` (`ai_assist`) y no registra el texto. Sin clave cargada, sin llamadas reales ni gasto (8.32/8.33, D-085/D-089). |
| Tarifa mensual por hotel | `set_hotel_billing` (settings.manage + auditoría) + sección Facturación; centavos ARS (8.33, D-088). |
| IP de confianza | HMAC-SHA256 opcional + `TRUSTED_IP_REQUIRED` (fail-closed); rate-limit en borde externo (8.33, D-087). |
| Lienzo en pantallas chicas | Reacomodo en una columna <640 px, fuente mínima legible (8.33, D-086). |
| Aviso por email | La solicitud web envía al primer email visible en el lienzo publicado (`website-contact.ts`). Sin email, no envía; la reserva sigue. Probado con el contenido demo y con el bloque legado ausente. |
| Puerto E2E | Por defecto `3100`; se puede cambiar con `E2E_PORT`. No reutiliza un servidor viejo. |
| PostgreSQL de pruebas | Efímero con puerto libre; `TEST_PG_PORT` permite fijarlo. Sin Docker. |
| `git status` | Limpio al cierre de 8.33, tras el commit local. Sin remoto ni push. |

## Cambio de alcance registrado (D-076)

El editor de **bloques pre-armados** de la Etapa 5 fue reemplazado por un **lienzo único** con
objetos posicionados (`{ theme, canvas }`). La web pública renderiza el lienzo. Los planes
`docs/07`, `docs/08` y el cierre `docs/11` quedan como registro histórico.

Impacto registrado:

- Cada objeto de texto es de un idioma; el widget de reserva conserva ES/EN por cookie.
- La migración `0026_website_blocks.sql` y `website_to_blocks()` quedan como historia; el contenido
  actual se guarda como lienzo.
- **Resuelto (D-077):** el aviso por email de una solicitud ya no busca el bloque `contact` legado.
  `src/lib/website-contact.ts` extrae el primer email válido de los objetos de texto publicados; si no
  hay email, no se envía aviso y la reserva sigue. La corrección tiene pruebas unitarias y el E2E de
  reserva web pasó sin activar Resend.

## Observaciones (no bloqueantes)

- Durante E2E, Supabase SSR emite un aviso sobre el uso de `getSession()` en el servidor. Queda
  registrado para la revisión de seguridad previa al piloto.
- `/api/health` informa `env:"staging"`, coherente con el entorno local. Antes de cualquier piloto
  habría que definir el valor de entorno, **sin publicar**.
- Las cifras de 8.0 (**123 pruebas / E2E 5/5**) y de 8.12 (**150 pruebas / E2E 5/5**) son
  históricas; el estado vigente es el de la tabla superior. Detalle en `WORKLOG_AI.md`.

## Decisiones de producto

Cerradas el 29/11/2026 (D-062…D-070): Mercado Pago sandbox, Resend para email (sin WhatsApp),
Netlify con subdominio gratuito, staging con datos ficticios, sin migración en el piloto, Sentry
más adelante, GitHub Actions en repo privado y borrador local de términos y manual.

El monto de la tarifa mensual **lo define cada hotel**, no la plataforma (D-071); no hay un valor
global pendiente. D-072…D-074 cerraron el P0 de seguridad; D-075 cerró la cobertura/E2E del editor,
D-076 el cambio de alcance bloques → lienzo y D-077 el aviso por email desde el lienzo. No se contactó
a terceros ni se ejecutó ninguna de estas decisiones.

## Próximo paso (solo con autorización)

1. Abordar los hallazgos **P2** de `docs/19_AUDITORIA_GENERAL.md`, si el responsable lo autoriza.
2. Para el piloto, autorizar **una** tarea de `docs/12_PLAN_ETAPA_8_PILOTO.md` §4.2 por vez. Antes
   de la tarea 8.4 (emails reales), verificar remitente y dominio autorizado en Resend.

El piloto usaría datos ficticios, `APP_ENV=staging` y sin pagos, emails reales ni dominio propio.
Verificar `/api/health` con `trustedIpHeaderConfigured:true` y que un `X-Forwarded-For` falso no
altere la IP registrada. Cualquier tarea que toque producción requiere autorización explícita y
por separado.
