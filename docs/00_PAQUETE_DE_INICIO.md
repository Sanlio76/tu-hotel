# Paquete de inicio — Etapa 0

**Proyecto:** Plataforma hotelera La Giraldilla
**Fuente:** Plan Maestro v2.3 (21/11/2026) + Guía de inicio para DeepSeek
**Fecha:** 21/11/2026
**Estado:** paquete completo, pendiente de aprobación del responsable para iniciar la Etapa 1

---

## 1. Objetivo del producto

Plataforma web modular para administrar la presencia digital y la operación cotidiana de uno o varios hoteles.
La Giraldilla es el primer establecimiento y el caso de validación; la plataforma se diseña desde el inicio para
incorporar otros hoteles **sin mezclar datos ni reconstruir el sistema**.

No se construye todo de una vez: base sólida, módulos por etapas y crecimiento según uso real.

## 2. Usuarios

| Perfil | Alcance |
|---|---|
| **ADMIN global** (versión mínima desde el inicio) | Alta y suspensión de hoteles, activación de módulos, usuarios globales, auditoría. Sin acceso habitual a datos personales de huéspedes. |
| **Panel Hotelero** | Dueño/administrador, Recepción, Contenido/comunicación, Consulta/reportes, Limpieza, Mantenimiento (roles iniciales **propuestos**, matriz a validar). |
| **Web pública / huésped** | Consulta de información, disponibilidad y solicitud de reserva. Sin acceso a los paneles. |

## 3. Módulos (visión objetivo, no obligación de la primera versión)

Web pública · panel hotelero · habitaciones e inventario · reservas y huéspedes · recepción (check-in/out) ·
pagos, tarifas y saldos · limpieza y mantenimiento · reasignaciones · calendario e historial · estadísticas y
reportes · editor visual en dos niveles · canales externos (iCal → Channel Manager) · agenda turística de
Chascomús (independiente, sujeta a autorización municipal).

## 4. Etapas

| Etapa | Contenido | Estimado |
|---|---|---|
| 0 · Paquete de inicio | Este documento | 1 semana |
| 1 · Fundación | Repo, multi-hotel, RLS, auth, permisos, auditoría, ADMIN mínimo, staging | 2–3 semanas |
| 2 · Núcleo de reservas | Habitaciones, calendario, reservas manuales, pendientes con vencimiento | 3–4 semanas |
| 3 · Web pública + primera demo | Sitio, disponibilidad, reserva directa, notificaciones simuladas | 2–3 semanas |
| 4 · Editor visual fase 1 | Contenido simplificado, borrador, publicación, versiones | 3–4 semanas |
| 5 · Editor visual fase 2 | Estudio completo para ADMIN | 3–4 semanas |
| 6 · Operación diaria | Pagos, check-in/out, reasignaciones, limpieza, mantenimiento, hoja imprimible | 4–6 semanas |
| 7 · Reportes, iCal y QR | Estadísticas, exportaciones, sincronización intermedia, QR seguro | 3–4 semanas |
| 8 · Piloto y producción | Hosting, dominio, backups, plan de reversión, piloto paralelo | 4 semanas |

Base de estimación: ~20 h/semana. Los plazos se recalibran al terminar la Etapa 1. Son estimaciones, no fechas
comprometidas. Primer sistema usable (etapas 0–4): ~3 meses. Hasta producción: 6–8 meses.

## 5. Alcance de la primera entrega demostrable

**MVP-A — lo mínimo operable**

1. Web pública responsive con contenido administrable (edición simplificada).
2. Arquitectura multi-hotel y ADMIN global mínimo.
3. Panel hotelero seguro, usuarios individuales y permisos básicos.
4. Administración de habitaciones.
5. Calendario central de disponibilidad.
6. Carga manual de reservas con campo origen.
7. Reserva directa desde la web con estado pendiente y vencimiento.
8. Estadía mínima y restricciones de ingreso/salida.
9. Estados de reserva y número de orden por hotel.
10. Notificaciones por email simuladas.
11. Staging y pruebas.

**MVP-B — operación diaria:** pagos y saldos, check-in/out con ingresos y salidas individuales, reasignaciones,
limpieza y mantenimiento básicos, hoja imprimible diaria, calendario completo, editor fase 2.

**Fuera del MVP:** iCal, QR, reportes avanzados, Channel Manager, contingencia offline completa, agenda turística.

> La división MVP-A / MVP-B es una **propuesta del plan**, no una decisión del hotel. Puede cambiar tras la demo.

## 6. Primer recorrido demostrable

```
habitación / inventario → calendario → reserva pendiente → reserva web
```

Escenario de aceptación: queda **una sola unidad** disponible para ciertas fechas; llegan **dos solicitudes
simultáneas**. Como máximo una obtiene retención o confirmación válida; la otra recibe disponibilidad
actualizada. Si la reserva pendiente no se confirma antes del vencimiento, libera el inventario sola.

## 7. Principios técnicos que condicionan el diseño

- `hotel_id` en toda tabla de hotel + RLS + pruebas automáticas de aislamiento.
- Permisos como datos (módulo × acción), validados en el servidor.
- Restricción de exclusión por rango de fechas y habitación en PostgreSQL.
- Dinero en enteros (centavos) con moneda; movimientos inmutables.
- Reserva y habitaciones de la reserva modeladas por separado.
- Baja lógica; fechas con zona horaria; noches como fechas.
- Claves de idempotencia e identificadores externos previstos desde el modelo.
- Contenido del editor en formato versionado (JSON con esquema); la web pública se genera desde ese contenido.
- Migraciones versionadas; secretos fuera del código.

## 8. Criterios de aceptación de la Etapa 1

1. Un usuario del hotel A no puede leer, modificar ni exportar datos del hotel B (probado por API y por base).
2. Los permisos se verifican en el servidor, no solo en la interfaz.
3. Desactivar un empleado cierra sus sesiones de inmediato.
4. Toda acción sensible queda auditada con actor, fecha y detalle.
5. Staging accesible con datos ficticios y servicios externos apagados.
6. Ningún secreto en código, commits ni documentación.
7. Arquitectura y modelo de datos documentados en el repositorio.

## 9. Riesgos principales y mitigación

| Riesgo | Mitigación |
|---|---|
| Alcance excesivo | MVP por niveles; una etapa por vez |
| Sobreventa | Inventario central, exclusión en DB, reservas pendientes, pruebas de concurrencia; sin prometer riesgo cero |
| Dependencia de terceros | Capa de integración desacoplada; revisión contractual antes de comprometer |
| Datos personales | Minimización, aislamiento, auditoría, revisión legal antes de datos reales |
| Código de IA sin revisión | Reglas (`AGENTS.md`), revisión de seguridad y DB, pruebas obligatorias |
| Dependencia de una sola persona | Documentación de continuidad y worklog actualizado |
| Costos de operación | Medición de uso y revisión antes de publicar |
| Reservas fantasma | Pendientes con vencimiento, captcha, límites de intentos, verificación de email |

## 10. Bloqueos de seguridad

| Bloqueo | Estado |
|---|---|
| Ubicación autorizada del proyecto | **Resuelto** (D-001) |
| Uso de datos reales | Bloqueado hasta producción autorizada |
| Pagos, email y WhatsApp reales | Bloqueado hasta autorización |
| Publicación / despliegue a producción | Bloqueado hasta la Etapa 8 |
| Contacto con el hotel, proveedores o Municipio | Bloqueado; lo realiza el responsable |

## 11. Lo que este documento no decide

Modalidades de habitación y asignación física · estados y plazos de reserva · tarifas, seña y devoluciones ·
matriz detallada de permisos · textos y canales de notificación · idiomas · reportes requeridos · precio del
servicio · contrato y titularidad de cuentas · condiciones legales y de privacidad.

Todas quedan como **preguntas abiertas** para la revisión sobre la demo o para asesoramiento, salvo las que
afecten arquitectura o seguridad, que se resuelven antes de construir el módulo correspondiente.
