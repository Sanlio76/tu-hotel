# 17 — Borrador de términos y condiciones (para revisión)

Fecha: **29/11/2026** · Estado: **BORRADOR INTERNO, NO APROBADO**.

> **Advertencia:** este texto es una base de trabajo preparada en local (D-070). **No es
> asesoramiento legal**, no ha sido enviado ni firmado, no se aplica a ningún hotel ni huésped y no
> autoriza cobros, envíos ni publicación. Los campos entre corchetes […] quedan pendientes de que
> el responsable o su asesoría los definan.

---

## 1. Objeto

La plataforma ofrece software de gestión hotelera para: inventario de habitaciones y categorías,
calendario y bloqueos, reservas, recepción y check-in/out, huéspedes, limpieza, mantenimiento,
reportes y un sitio web público editable por el establecimiento.

- Prestador: **[razón social a definir]**.
- Establecimiento usuario: **[nombre del hotel a definir]**.
- Sitio público: **`*.netlify.app` / [dominio a definir]** (D-064).

## 2. Alcance y entornos

- El **piloto** se ejecuta con **datos ficticios**, reutilizando el entorno de staging y
  `APP_ENV=staging` (D-065, D-066).
- No se activan pagos reales, envíos de email/WhatsApp reales, dominios propios ni integraciones
  externas sin autorización explícita tarea por tarea (D-055).
- El paso a producción requiere aceptación por escrito y configuración separada.

## 3. Cuentas, roles y accesos

- El acceso se hace con correo y contraseña. La verificación en dos pasos (TOTP) está disponible y
  prevista para cuentas administrativas; su obligatoriedad efectiva queda **[por definir]**.
- Roles plantilla del sistema: `hotel_admin`, `reception`, `content`, `reports_viewer`,
  `housekeeping` y `maintenance`. Los permisos se comprueban en el servidor antes de cada operación.
- Cada establecimiento queda aislado por `hotel_id` con RLS y verificaciones adicionales en servidor.
- El establecimiento es responsable de crear, mantener y dar de baja las cuentas de su personal.
  **[Pendiente: procedimiento de baja inmediata y notificación al responsable.]**

## 4. Responsabilidades del establecimiento

- Cargar correctamente categorías, habitaciones, precio base por noche y disponibilidad.
- Revisar y confirmar las solicitudes de reserva web que llegan como `pending`; la confirmación
  **nunca** es automática.
- Usar los datos personales de huéspedes conforme a la normativa aplicable.
- Revisar el contenido publicado en su sitio web y solo cargar imágenes con derecho de uso.
- Mantener actualizadas las reglas de estadía (noches mínimas/máximas y días de ingreso/salida).

## 5. Reservas y pagos

- Una solicitud web crea una reserva `pending` con controles antiabuso (honeypot, límite por email e
  IP de confianza). El hotel decide si la confirma o cancela.
- El vencimiento automático depende de `pg_cron`, **paso manual pendiente en Supabase**; mientras no
  se habilite, el vencimiento se ejecuta bajo demanda desde el panel por hotel
  (`scripts/pg-cron-setup.sql`, `docs/18_MANUAL_USO.md`). No está activo en local.
- Las transiciones soportadas son `pending → confirmed|cancelled|expired`,
  `confirmed → checked_in|no_show|cancelled` y `checked_in → checked_out`.
- Los pagos registrados en el sistema son **inmutables**: las correcciones se hacen con movimientos
  compensatorios, nunca editando ni borrando el original.
- Hoy los pagos están en modo simulado. La integración futura prevista es **Mercado Pago en sandbox**
  (D-062) y requerirá credenciales propias y autorización antes de cobrar.
- El modelo comercial acordado es **tarifa mensual fija por hotel**; el importe lo define cada
  hotel (D-069, D-071). Forma de facturación, moneda y vigencia: **[por definir]**.
- No hay módulo de tarifas dinámicas, promociones ni devoluciones con reintegro automático.

## 6. Sitio web del hotel

- El editor mantiene un **borrador** separado del contenido **publicado**. "Publicar cambios" guarda
  y publica exactamente lo que se ve en el lienzo; "Publicar sitio"/"Despublicar" controla la
  visibilidad.
- El sitio solo responde si el hotel está `active` y el sitio `published`.
- Los textos del lienzo los carga el hotel. La interfaz pública ofrece selector ES/EN para los textos
  del sistema; la traducción de contenido del lienzo **[no está implementada]**.
- El establecimiento es responsable de las imágenes, textos y enlaces que publique.

## 7. Datos personales y seguridad

- Los datos se alojan en el proyecto Supabase asignado al entorno, con aislamiento por hotel.
- Durante el piloto no se usan datos reales de huéspedes.
- La IP utilizada para antiabuso se obtiene únicamente de la cabecera fijada por la plataforma
  (D-060); no se toma `x-forwarded-for` aportado por el cliente.
- **[Pendiente de definir por la asesoría]:** política de retención, delegación de tratamiento,
  ubicación de servidores, HMAC o conservación de la IP y obligaciones de notificación.

## 8. Soporte y disponibilidad

- El monitoreo de errores previsto es Sentry en plan gratuito (D-067), **sin conectar todavía**.
- Horarios, canales de soporte, tiempos de respuesta y SLA: **[por definir]**.
- El responsable del proyecto no contactará a proveedores, huéspedes ni terceros sin autorización.

## 9. Responsabilidad, vigencia y ley aplicable

- Límites de responsabilidad, exclusiones, ley aplicable, jurisdicción, duración, renovación y baja:
  **[todos pendientes de revisión legal]**.

---

## Anexo A — Puntos abiertos

| Punto | Quién lo define | Estado |
|---|---|---|
| Razón social y datos del prestador | Responsable | Pendiente |
| Identificación del establecimiento | Responsable / hotel | Pendiente |
| Facturación, moneda e importes | Cada hotel | Definido el modelo, no el proceso (D-071) |
| Obligatoriedad de 2FA por rol | Responsable | Pendiente |
| Retención de datos e IP | Asesoría legal | Pendiente |
| SLA, soporte y vigencia | Responsable | Pendiente |
| Ley aplicable y jurisdicción | Asesoría legal | Pendiente |

> Este borrador debe revisarse antes de cualquier uso contractual. No sustituye la revisión de un
> profesional habilitado ni representa una política aprobada por el hotel.
