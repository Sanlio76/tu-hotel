# 23 — Política de privacidad (borrador para revisión)

Fecha: **10/12/2026** · Estado: **BORRADOR INTERNO, NO APROBADO**.

> **Advertencia:** este texto es una base de trabajo. **No es asesoramiento legal**, no está publicado
> ni en vigor y no sustituye la revisión de un profesional habilitado. Los campos entre corchetes […]
> quedan pendientes de que el responsable o su asesoría los definan antes de usarlo con datos reales.
> Durante el piloto **no se tratan datos personales reales** (D-066).

---

## 1. Quién trata los datos

- **Responsable del tratamiento:** [razón social del prestador, domicilio y datos de contacto a definir].
- **Encargado de tratamiento (infraestructura):** Supabase (base de datos, autenticación y almacenamiento),
  Cloudflare (entrega y seguridad del sitio) y, cuando se activen, [Mercado Pago para pagos, Resend para
  emails, Sentry para errores].
- **Contacto para ejercer derechos:** [email de privacidad a definir].

## 2. Qué datos se tratan y para qué

| Dato | Finalidad | Base |
|---|---|---|
| Nombre, email y teléfono del huésped | Gestionar la reserva y contactarlo | Ejecución precontractual/contractual |
| Fechas de ingreso/salida y categoría | Prestar el servicio de reserva | Ejecución del servicio |
| Documento (opcional), notas y preferencias | Check-in, ficha del huésped y atención | Consentimiento / interés legítimo del hotel |
| Pagos y saldos | Registrar cobros de forma inmutable | Ejecución del servicio / obligación legal |
| Email y nombre del personal del hotel | Gestionar cuentas de acceso | Ejecución del servicio |
| Dirección IP (solo del borde de confianza) | Prevenir abuso en las solicitudes web | Interés legítimo (antiabuso) |
| Datos de contacto del hotel (email, teléfono, WhatsApp) | Mostrarlos en su sitio público | Publicados por el propio hotel |

## 3. Cómo se obtienen

- Del huésped, al completar el formulario de reserva o al registrarse en el establecimiento.
- Del personal del hotel, al crear su cuenta.
- La IP se obtiene **únicamente** de la cabecera fijada por la plataforma; nunca de un encabezado
  aportado por el cliente (`x-forwarded-for`).

## 4. Dónde se alojan y quién accede

- Los datos se alojan en el proyecto Supabase del entorno, con **aislamiento por hotel** (`hotel_id`,
  RLS y verificación en servidor). Cada hotel accede solo a los suyos.
- El prestador mantiene una cuenta de administración global limitada a tareas de plataforma; no usa
  datos de huéspedes para fines distintos a la operación del sistema.
- Las solicitudes de reserva web llegan como **pendientes**; la confirmación la hace el hotel, nunca es
  automática.

## 5. Conservación

- Los datos se conservan mientras dure la relación con el hotel y el plazo necesario para cumplir
  obligaciones legales (fiscal, contable, de registro municipal cuando aplique). **[Plazo concreto a
  definir por asesoría.]**
- Los movimientos de pago **no se editan ni se borran**: las correcciones se registran como movimientos
  compensatorios (integridad contable).

## 6. Derechos del titular (Ley 25.326 de Protección de Datos Personales, Argentina)

El titular puede solicitar:

- **Acceso** a sus datos.
- **Rectificación** de datos inexactos.
- **Supresión** de datos que ya no sean necesarios.
- **Oposición** al tratamiento para fines determinados.

Para ejercerlos, escribir a [email de privacidad]. La solicitud se atiende en el plazo legal aplicable.

## 7. Seguridad

- Acceso autenticado, contraseñas, verificación en dos pasos (TOTP) disponible para cuentas
  administrativas, cifrado en tránsito (HTTPS) y aislamiento lógico por hotel.
- Auditoría de acciones sensibles (quién, cuándo, qué).
- La IP usada para antiabuso se lee solo de la cabecera de confianza de la plataforma.

## 8. Proveedores externos (cuando se activen)

| Proveedor | Uso | Datos que recibe |
|---|---|---|
| Mercado Pago | Cobro online | Datos del pago (nombre, monto, método) |
| Resend | Envío de emails | Email de destino y contenido |
| Sentry | Monitoreo de errores | Datos técnicos de errores (no datos de huéspedes) |

Estos se activan **solo** con autorización del responsable y credenciales propias.

## 9. Cambios y contacto

- Esta política puede actualizarse; los cambios se publican en el sitio. **[Mecanismo de notificación a
  definir.]**
- Dudas o ejercicio de derechos: [email de privacidad].

---

## Anexo — Puntos abiertos para la asesoría

| Punto | Quién | Estado |
|---|---|---|
| Razón social, domicilio y contacto | Responsable | Pendiente |
| Base legal detallada y consentimiento | Asesoría legal | Pendiente |
| Plazo de retención y supresión | Asesoría legal | Pendiente |
| Registro municipal de huéspedes y datos exigidos | Responsable / Municipalidad | Pendiente |
| Transferencias internacionales (Supabase) | Asesoría legal | Pendiente |
| Notificación de incidentes de seguridad | Asesoría legal | Pendiente |

> Revisar antes de usar con datos reales. No sustituye el dictamen de un profesional habilitado.
