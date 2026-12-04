# Plan de la Etapa 8 · Piloto y producción

Fecha: 21/11/2026 · Actualizado: 30/11/2026
Estado: **MODO LOCAL CERRADO — el piloto real y la producción no están autorizados (D-055, D-061).**

---

## 1. Objetivo y alcance actual

La Etapa 8 se ejecutó **solo en local y con datos ficticios**. Se completaron las tareas 8.0–8.24,
incluido el bloque P0 de la auditoría 8.16 (D-072…D-074), la base de pruebas reproducible, la
cobertura/E2E del editor y el registro del cambio de alcance del editor (D-075…D-077). No se publicó
el sitio, no se desplegó, no se crearon cuentas, dominios ni repositorios remotos, y no se activaron
cobros, envíos reales ni integraciones externas.

El **piloto real** y la **producción** quedan como trabajo futuro. Cada tarea de la sección 4.2
requiere autorización explícita del responsable, una por vez (D-055). Este documento no autoriza
ninguna ejecución por sí mismo.

## 2. Qué NO se hace sin autorización

Siguiendo las reglas del proyecto, **nada de esto se ejecuta** hasta que el responsable lo autorice
por escrito, tarea por tarea:

- Publicar el sitio o desplegar a producción.
- Crear el proyecto Supabase de producción o aplicar migraciones allí.
- Activar pagos reales.
- Enviar email / WhatsApp reales.
- Crear cuentas, dominios, repositorios remotos o conectar cualquier integración externa
  (pasarela, SMTP, monitoreo, CI remoto).
- Usar datos reales de huéspedes.
- Contratar o comprar servicios.

## 3. Decisiones cerradas para el piloto

| # | Decisión | Estado | Resolución |
|---|---|---|---|
| D-08-01 | Pasarela de pagos | **Cerrada** (D-062) | Mercado Pago en **sandbox**; no hay cuenta, integración ni cobros reales |
| D-08-02 | Envío de notificaciones | **Cerrada** (D-063) | Resend para email; sin WhatsApp; sin dominio ni envíos reales |
| D-08-03 | Dominio y hosting | **Cerrada** (D-064) | Netlify + subdominio gratuito; **sin desplegar** ni comprar dominio |
| D-08-04 | Entorno del piloto | **Cerrada** (D-065) | Reutilizar **staging** con datos ficticios y `APP_ENV=staging`; no crear Supabase de producción |
| D-08-05 | Migración de datos existentes | **Cerrada para el piloto** (D-066) | Sin migración; altas ficticias manuales |
| D-08-06 | Monitoreo de errores | **Cerrada** (D-067) | Sentry gratuito más adelante; sin cuenta conectada |
| D-08-07 | CI remoto | **Cerrada** (D-068) | GitHub Actions en repo privado; el remoto no existe aún |
| D-08-08 | Precio mensual del servicio | **Cerrada** (D-069 + D-071) | Tarifa fija por hotel y mes; el monto lo define cada hotel; sin campo ni cobro implementado |
| D-08-09 | Contrato, términos y capacitación | **Cerrada** (D-070) | Borrador local de términos y manual; sin envío ni firma |

El bloque P0 de la auditoría 8.16 se ejecutó **solo en local**: D-072 endureció las RPCs
(migración `0037`), D-073 implantó la 2FA obligatoria para administradores —requerimiento
desactivado en local/staging por D-080— y D-074 limitó los reportes a 366 días (migración `0038`).
El P1.2 dejó la base de pruebas reproducible, el P1.1 agregó
cobertura y E2E del editor (D-075), el P1.3 registró el cambio de alcance del editor (D-076) y la
corrección 8.24 conectó el aviso por email con el email del lienzo publicado (D-077). Sin publicación
ni cobros.

### 3.1 Alcance del editor (cerrado, D-076)

El editor de **bloques pre-armados** de la Etapa 5 fue reemplazado por un **lienzo único** con
objetos posicionados (`theme` + `canvas.objects`). La web pública renderiza ese lienzo y ya no
muestra secciones de bloque. Los planes `docs/07_PLAN_ETAPA_4_EDITOR.md`,
`docs/08_PLAN_ETAPA_5_ESTUDIO.md` y el cierre `docs/11_CIERRE_ETAPAS_0_7.md` quedan como registro
histórico de lo entregado en su momento.

Impacto registrado:

- Cada objeto de texto es de un idioma; el widget de reserva conserva ES/EN por cookie.
- La migración `0026_website_blocks.sql` y `website_to_blocks()` quedan como historia de la base;
  el contenido actual se guarda como lienzo.
- **Resuelto (D-077):** el aviso por email de una solicitud ya no busca el bloque `contact` legado.
  `src/lib/website-contact.ts` extrae el primer email válido de los objetos de texto del lienzo
  publicado; si no hay email, no se envía aviso y la reserva sigue funcionando. Hay pruebas unitarias
  para el caso normal, el bloque legado y contenido malformado.

### 3.2 Decisiones todavía abiertas

- Reactivar la 2FA obligatoria para administradores: **tarea de producción** (D-080). Hoy la función
  es opcional y no hay redirecciones por MFA.
- Extender la 2FA obligatoria a roles que no son administradores: **no decidido**. D-073 solo la
  exige para `hotel_admin` y para el administrador de plataforma cuando se reactive.
- Implementar un campo de monto mensual por hotel: **no iniciado**. D-071 solo define el modelo
  comercial; el campo requiere una tarea aprobada por separado.

## 4. Estado local y tareas futuras

### 4.1 Cerrado en local (8.0–8.24)

- **8.0–8.14:** seguridad local, validación de uploads y del lienzo, cabeceras HTTP, exportación
  segura, antiabuso por IP y trabajo del editor (E.14–E.23).
- **8.15–8.16:** borradores de términos y manual, y auditoría general
  (`docs/19_AUDITORIA_GENERAL.md`).
- **8.17:** corrección de S-01…S-04 con la migración `0037`.
- **8.18:** 2FA obligatoria para administradores y reautenticación para desactivar el factor
  (D-073). Requerimiento desactivado en local el 01/12/2026 (D-080).
- **8.19:** rango máximo de 366 días en reportes (migración `0038`, D-074).
- **8.20:** README y plan de Etapa 8 alineados con D-055…D-074.
- **8.21 / P1.2:** Vitest separado en unitarias y base; PostgreSQL efímero con puerto libre;
  `test:e2e` encadena build y exige entorno/seed.
- **8.22 / P1.1:** cobertura medida de los módulos puros del editor y E2E de guardar/publicar,
  undo/redo, bloqueo, nodos y render público (D-075).
- **8.23 / P1.3:** registro formal del cambio de alcance bloques → lienzo (D-076) y actualización
  de `docs/14_CHECKLIST_ETAPA_8_LOCAL.md` con migraciones, pruebas, cobertura y E2E vigentes.
- **8.24:** aviso por email de la solicitud web conectado al email visible en el lienzo, sin el
  bloque `contact` legado (D-077).
- **8.28:** las 4 plantillas del editor pasan a **página completa** (hero, secciones, reserva,
  contacto y pie), sin cambiar el esquema del lienzo (D-081).
- **8.29:** se agrega un **carrusel opcional** (1–12 fotos, flechas y puntos, sin autoplay) y se
  confirma que los **GIF animados** se admiten como imágenes (D-082).
- **8.30:** el editor suma **vista previa en pestaña nueva** con actualización en vivo del borrador,
  sin guardar ni publicar, y el carrusel gana los estilos **Fundido**, **Deslizamiento** y
  **Miniaturas** (D-083).

Verificación local: `tsc`, lint, build, **38 archivos / 257 pruebas** (133 unitarias + 124 de base)
y E2E **7/7**. Sin despliegue ni verificación en la plataforma de hosting.

### 4.2 Tareas de producción (no ejecutadas)

Ninguna de estas tareas está autorizada. Si el responsable decide avanzar, se ejecutan **una por
vez**, con autorización previa y evidencia de aceptación.

#### 8.1 · Entorno productivo
- Crear un proyecto Supabase de producción separado de staging.
- Aplicar las migraciones `0001`–`0038` + habilitar `pg_cron` (`scripts/pg-cron-setup.sql`).
  Es un paso manual pendiente: en local el vencimiento se ejecuta bajo demanda por hotel.
- Desplegar la app con secretos en el gestor de secretos del proveedor.
- **Criterio:** producción arranca, `/api/health` responde, RLS y aislamiento activos.
- **No aplica al piloto local:** D-065 reutiliza staging con datos ficticios.

#### 8.2 · Dominio y SSL
- Configurar el dominio propio por hotel + HTTPS.
- **Criterio:** el sitio público responde en el dominio con certificado válido.

#### 8.3 · Pagos reales
- Pasar de Mercado Pago en sandbox a cobros reales; los movimientos siguen inmutables en
  centavos + moneda.
- **Criterio:** un cobro real queda registrado, no se puede editar/borrar y el saldo es correcto.

#### 8.4 · Notificaciones reales
- Conectar Resend con autenticación de dominio para email; sin WhatsApp en el piloto.
- **Criterio:** una solicitud de reserva dispara un envío real al establecimiento.

#### 8.5 · Migración de datos (si aplica)
- Definir el mapeo desde el sistema anterior y validar con datos en un entorno de prueba.
- **Criterio:** datos migrados, verificados y con auditoría del proceso.
- **No aplica al piloto:** D-066 prohíbe migrar datos reales sin autorización y revisión legal.

#### 8.6 · Seguridad en producción
- Reactivar el requerimiento de 2FA para administradores (D-080) y revisar políticas de contraseña
  y recuperación; la lógica ya existe detrás de `MFA_ENFORCEMENT_ENABLED`.
- **Criterio (producción):** un admin sin 2FA no entra; la baja de un usuario revoca el acceso al
  instante.
- La extensión de la 2FA a todos los roles sigue siendo una decisión abierta.

#### 8.7 · Monitoreo y CI
- Conectar Sentry y activar el pipeline de GitHub Actions cuando la cuenta y el remoto estén
  autorizados.
- **Criterio:** un error de prueba genera una alerta; el CI corre lint/typecheck/tests/build.

#### 8.8 · Capacitación y entrega
- Manual de uso, alta de establecimientos y handoff con datos ficticios hasta nueva autorización.
- **Criterio:** el personal del hotel opera el sistema sin asistencia del desarrollo.

## 5. Transversales (sujetos a autorización y presupuesto)

- **Channel Manager:** sincronizar inventario con OTA (Booking, Airbnb, etc.).
- **Agenda turística:** sección de actividades/agenda en la web pública.

Ninguna de las dos está diseñada, contratada ni activada.

## 6. Riesgos a tener en cuenta

- **P0 y P1 cerrados en local:** S-01…S-07 quedaron corregidos y probados; **P1.1/P1.2** (cobertura
  y base de pruebas) y **P1.3** (alcance bloques → lienzo y `docs/14`) también. Solo siguen abiertos
  los hallazgos **P2**.
- **Aviso por email del sitio:** corregido (D-077). El destinatario sale del primer email visible en
  el lienzo publicado; si no hay email, no se envía aviso. Antes de activar Resend real (tarea 8.4)
  queda verificar el remitente y el dominio autorizado.
- **Verificación de hosting pendiente:** `TRUSTED_IP_HEADER` debe comprobarse en Netlify cuando
  exista un despliegue autorizado.
- **Dinero real:** cualquier fallo en pagos es crítico; exige pruebas exhaustivas antes de activar.
- **Datos personales:** al usar datos reales aplican obligaciones legales (protección de datos).
- **Municipalidad / registro de huéspedes:** pendiente de definición (ver `ASSUMPTIONS.md`).
- **Facturación fiscal y moneda/inflación:** pendientes de cerrar con un contador.

## 7. Siguiente paso

1. Revisar y, si el responsable lo autoriza, abordar los hallazgos **P2** de la auditoría.
2. Si se decide iniciar el piloto, elegir **una** tarea de la sección 4.2 y autorizarla
   explícitamente antes de ejecutarla. Antes de la tarea 8.4 (emails reales), verificar remitente y
   dominio autorizado en Resend.

Nada de este plan se considera aprobado por el hotel ni autorizado por el solo hecho de estar
documentado.

---

## 8. Alternativas gratuitas para la fase de prueba (investigado 21/11/2026)

Para probar el piloto **sin gasto inicial**, y antes de contratar nada:

### Dominio
- **No existe un dominio TLD propio gratis** (Freenom cerró). Para la fase de prueba alcanza con el
  **subdominio gratuito** de la plataforma de hosting.
- Para producción: dominio `.com` (~USD 10/año) o `.com.ar` (NIC Argentina).

### Hosting / despliegue (Next.js full-stack)
| Plataforma | Gratis | Subdominio | Nota |
|---|---|---|---|
| **Vercel** | Hobby $0 | `*.vercel.app` | Mejor soporte Next.js, pero el plan gratis es **no comercial** ⚠️ |
| **Netlify** | $0 | `*.netlify.app` | Elegido para el piloto (D-064); admite dominio propio en el plan gratis |
| **Cloudflare Pages** | $0 | `*.pages.dev` | Ancho de banda ilimitado y admite negocios; requiere adapter OpenNext para SSR |
| **Render / Railway** | tier gratis | subdominio | Los servicios gratis pueden "dormirse" tras inactividad |

→ Para un hotel (uso comercial), **Netlify** o **Cloudflare Pages** son más seguros que Vercel Hobby.

### Base de datos / Auth
- **Supabase:** plan gratis (2 proyectos, 500 MB). El **piloto local reutiliza staging** con datos
  ficticios (D-065). Un proyecto separado solo se evaluará para producción real con autorización.

### Email transaccional (notificaciones)
| Proveedor | Gratis |
|---|---|
| **Resend** | 3.000/mes (100/día) — elegido para email (D-063) |
| **Brevo** | 300/día |
| **MailerSend** | 12.000/mes |

### Pagos
- **Mercado Pago** en modo **sandbox/test**: elegido (D-062); no cobra nada. Stripe no fue elegido.

### Monitoreo
- **Sentry**: plan gratis (~5.000 eventos/mes). Alternativa self-hosted: **GlitchTip**.

### CI
- **GitHub Actions**: gratis (requiere crear el repositorio remoto, hoy inexistente).

> Nota: desplegar en cualquiera de estas plataformas es "publicar el sitio" y **sigue requiriendo
> autorización explícita** del responsable. Acá solo se listan las opciones para decidir.
