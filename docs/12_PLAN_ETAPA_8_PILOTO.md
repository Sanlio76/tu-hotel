# Plan de la Etapa 8 · Piloto y producción

Fecha: **21/11/2026** · Estado: **BORRADOR — requiere autorización explícita del responsable antes de ejecutar nada.**

---

## 1. Objetivo

Pasar de un **staging verificado con datos ficticios** a un **piloto real** y, luego, a **producción**,
manteniendo el aislamiento por hotel, la inmutabilidad de los movimientos económicos y la auditoría.

## 2. Qué NO se hace sin autorización

Siguiendo las reglas del proyecto, **nada de esto se ejecuta** hasta que el responsable lo autorice
por escrito, tarea por tarea:

- Publicar el sitio o desplegar a producción.
- Activar pagos reales.
- Enviar email / WhatsApp reales.
- Conectar cualquier integración externa (pasarela, SMTP, monitoreo, CI remoto).
- Usar datos reales de huéspedes.
- Contratar o comprar servicios.

## 3. Decisiones que hay que cerrar antes de arrancar

| # | Decisión | Estado | Resolución (29/11/2026) |
|---|---|---|---|
| D-08-01 | Pasarela de pagos | **Cerrada** (D-062) | Mercado Pago en sandbox. Sin cuenta ni cobros reales todavía |
| D-08-02 | Envío de notificaciones | **Cerrada** (D-063) | Resend para email; sin WhatsApp en el piloto |
| D-08-03 | Dominio y hosting | **Cerrada** (D-064) | Netlify + subdominio gratuito; dominio propio después |
| D-08-04 | Entorno productivo Supabase | **Cerrada para el piloto** (D-065) | Reutilizar staging con datos ficticios y `APP_ENV=staging` |
| D-08-05 | Migración de datos existentes | **Cerrada para el piloto** (D-066) | Sin migración; altas ficticias manuales |
| D-08-06 | Monitoreo de errores | **Cerrada** (D-067) | Sentry gratuito más adelante; sin cuenta conectada |
| D-08-07 | CI remoto | **Cerrada** (D-068) | GitHub Actions en repo privado; el remoto no existe aún |
| D-08-08 | Precio mensual del servicio | **Cerrada** (D-069 + D-071) | Tarifa fija por hotel y mes; el monto lo define cada hotel, no la plataforma |
| D-08-09 | Contrato, términos y capacitación | **Cerrada** (D-070) | Borrador local de términos y manual; sin envío ni firma |

Estas decisiones no ejecutan nada: cada integración, cuenta, despliegue o cobro requiere
autorización explícita tarea por tarea (D-055).

## 4. Tareas (con criterios de aceptación)

### 8.1 · Entorno productivo
- Crear proyecto Supabase de producción (separado de staging).
- Aplicar migraciones `0001`–`0035` + habilitar `pg_cron` (`scripts/pg-cron-setup.sql`).
- Desplegar la app en producción con secretos en el gestor de secretos del proveedor.
- **Criterio**: producción arranca, `/api/health` responde, RLS y aislamiento activos.

### 8.2 · Dominio y SSL
- Configurar dominio propio por hotel + HTTPS.
- **Criterio**: el sitio público responde en el dominio con certificado válido.

### 8.3 · Pagos reales
- Integrar la pasarela aprobada; los movimientos siguen inmutables en centavos + moneda.
- **Criterio**: un cobro real queda registrado, no se puede editar/borrar, y el saldo es correcto.

### 8.4 · Notificaciones reales
- Conectar el proveedor aprobado (email y/o WhatsApp) con autenticación de dominio.
- **Criterio**: una solicitud de reserva dispara un envío real al establecimiento.

### 8.5 · Migración de datos (si aplica)
- Definir mapeo desde el sistema anterior, validar con datos reales en un entorno de prueba.
- **Criterio**: datos migrados, verificados y con auditoría del proceso.

### 8.6 · Seguridad en producción
- 2FA para administradores (ya implementado), revisar políticas de contraseña y recuperación.
- **Criterio**: un admin sin 2FA no entra; la baja de un usuario revoca el acceso al instante.

### 8.7 · Monitoreo y CI
- Conectar monitoreo de errores y activar el pipeline de CI en remoto.
- **Criterio**: un error de prueba genera una alerta; el CI corre lint/typecheck/tests/build.

### 8.8 · Capacitación y entrega
- Manual de uso, alta de establecimientos reales y handoff.
- **Criterio**: el personal del hotel opera el sistema sin asistencia del desarrollo.

## 5. Transversales (sujetos a autorización y presupuesto)

- **Channel Manager**: sincronizar inventario con OTA (Booking, Airbnb, etc.).
- **Agenda turística**: sección de actividades/agenda en la web pública.

## 6. Riesgos a tener en cuenta

- **Dinero real**: cualquier fallo en pagos es crítico; exige pruebas exhaustivas antes de activar.
- **Datos personales**: al usar datos reales aplican obligaciones legales (protección de datos).
- **Municipalidad / registro de huéspedes**: pendiente de definición (ver `ASSUMPTIONS.md`).
- **Facturación fiscal y moneda/inflación**: pendientes de cerrar con un contador.

## 7. Siguiente paso

Confirmar las decisiones de la sección 3 con el responsable. Cada tarea de la sección 4 se ejecuta
**una por vez**, con autorización previa y evidencia de aceptación, igual que las etapas anteriores.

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
| **Netlify** | $0 | `*.netlify.app` | Soporta Next.js; admite dominio propio en el plan gratis |
| **Cloudflare Pages** | $0 | `*.pages.dev` | Ancho de banda ilimitado y admite negocios; requiere adapter OpenNext para SSR |
| **Render / Railway** | tier gratis | subdominio | Los servicios gratis pueden "dormirse" tras inactividad |

→ Para un hotel (uso comercial), **Netlify** o **Cloudflare Pages** son más seguros que Vercel Hobby.

### Base de datos / Auth
- **Supabase**: plan gratis (2 proyectos, 500 MB). Ya se usa en staging; para el piloto se puede
  usar un segundo proyecto gratuito o el mismo, **siempre con datos ficticios en pruebas**.

### Email transaccional (notificaciones)
| Proveedor | Gratis |
|---|---|
| **Resend** | 3.000/mes (100/día) |
| **Brevo** | 300/día |
| **MailerSend** | 12.000/mes |

### Pagos
- **Mercado Pago** o **Stripe** en modo **sandbox/test**: gratis para probar el flujo sin cobrar nada.

### Monitoreo
- **Sentry**: plan gratis (~5.000 eventos/mes). Alternativa self-hosted: **GlitchTip**.

### CI
- **GitHub Actions**: gratis (requiere crear el repositorio remoto, hoy inexistente).

> Nota: desplegar en cualquiera de estas plataformas es "publicar el sitio" y **sigue requiriendo
> autorización explícita** del responsable. Acá solo se listan las opciones para decidir.
