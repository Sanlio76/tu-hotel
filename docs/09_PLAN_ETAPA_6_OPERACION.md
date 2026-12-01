# Etapa 6 · Operación diaria — Plan detallado

> Estado: **PROPUESTA, a aprobar por el responsable antes de escribir código.**
> Fecha: 21/11/2026. Sin código ni migraciones aplicadas todavía.
>
> **Registro histórico:** plan que originó la Etapa 6. La operación quedó implementada; la 2FA estuvo
> obligatoria para administradores en la remediación P0 (D-073), pero el requerimiento está
> desactivado en local/staging y se reactivará en producción (D-080). Ver
> `docs/14_CHECKLIST_ETAPA_8_LOCAL.md` y `docs/19_AUDITORIA_GENERAL.md`.

Leyenda: **[Hecho]** ya construido · **[Propuesta]** diseño listo para implementar ·
**[Supuesto]** decisión tomada para no frenar (se puede cambiar) · **[Decisión pendiente]** requiere
tu definición.

---

## 1. Objetivo

Darle al hotel las herramientas del **día a día**: recepción (check-in/out **con cobros**), limpieza,
mantenimiento y la ficha completa de huéspedes.

---

## 2. Alcance

### Entra

- **Pagos**: registrar cobros de una reserva (seña / parcial / total), con saldo pendiente.
- **Recepción**: panel de hoy (llegadas, salidas, en casa) y check-in/out con cobro.
- **Limpieza (housekeeping)**: estado de limpieza por habitación y pizarra de tareas.
- **Mantenimiento**: registrar incidencias y su resolución.
- **Huéspedes**: ficha ampliada (documento, notas, preferencias, historial).

### No entra (posterior)

- Facturación electrónica / integración con medios de pago (AFIP, Mercado Pago…).
- Channel manager / iCal (Etapa 7).
- Reportes avanzados (Etapa 7).

---

## 3. Modelo de datos [Propuesta]

| Tabla | Contenido |
|---|---|
| `payments` | Cobros: `booking_id`, `amount_cents`, `currency`, `method`, `type`, `note`. **Inmutable** (no se edita ni borra; se corrige con movimientos compensatorios [D-007]). |
| `maintenance_tickets` | Incidencias: `room_id`, `description`, `status` (`open`/`in_progress`/`done`), `priority`. |
| `rooms.clean_status` | columna nueva: `clean` / `dirty` (estado de limpieza). |
| `guests` (ampliada) | columnas nuevas: `document`, `notes`, `preferences` (jsonb). |

---

## 4. Pagos [Propuesta]

- Un cobro se registra contra una reserva. El **saldo** = total de la reserva − suma de cobros.
- Tipos: `deposit` (seña), `partial`, `full`.
- Métodos: `cash` (efectivo), `debit` (débito), `credit` (crédito), `transfer` (transferencia),
  `qr` (QR / billetera), `other` [Decisión 6.1].
- **Inmutabilidad**: los pagos no se editan ni borran (trigger que lo bloquea, como la auditoría).
  Una corrección es un movimiento compensatorio.

---

## 5. Recepción [Propuesta]

- Panel "Hoy": llegadas, salidas y huéspedes en casa.
- **Check-in**: marca `checked_in` y permite registrar el cobro en el momento.
- **Check-out**: marca `checked_out` y muestra el saldo (pendiente / a favor).

---

## 6. Decisiones tomadas (21/11/2026)

| # | Tema | Decisión del responsable |
|---|---|---|
| 6.1 | Métodos de pago | **(b)** ampliado: efectivo, débito, crédito, transferencia, QR, otro. |
| 6.2 | Pagos parciales | **(a)** sí: seña + saldo pendiente. |
| 6.3 | Limpieza | **(a)** estado simple limpia/sucia por habitación. |
| 6.4 | Mantenimiento | **(a)** incidencias (tickets) con estado. |
| 6.5 | Huéspedes | **(a)** documento + notas + preferencias. |

---

## 7. Migraciones previstas

| Pieza | Contenido |
|---|---|
| `0027_payments.sql` | tabla `payments` + inmutabilidad + RLS. |
| `0028_maintenance.sql` | `maintenance_tickets` + `rooms.clean_status` + RLS. |
| `0029_guests_ext.sql` | columnas de huéspedes + RLS. |

---

## 8. Tareas (granularidad de entrega)

| # | Tarea | Prio | Criterio de cierre |
|---|---|---|---|
| 6.1 | Pagos (modelo + RLS + inmutabilidad) | P0 | Registrar un cobro; saldo correcto; no se puede editar/borrar |
| 6.2 | Recepción: panel "Hoy" + check-in/out con cobro | P0 | Check-in con seña, check-out con saldo |
| 6.3 | Limpieza: estado por habitación + pizarra | P0 | Marcar limpia/sucia y ver el estado |
| 6.4 | Mantenimiento: incidencias | P1 | Crear y cerrar una incidencia |
| 6.5 | Huéspedes: ficha ampliada | P1 | Editar documento, notas y preferencias |
| 6.6 | Verificación de aceptación | P0 | `verify:staging` ampliado en verde |

**Condición de salida:** recepción hace check-in con cobro y check-out con saldo; limpieza marca
estados; mantenimiento registra incidencias; huéspedes tiene ficha completa.

---

## 9. Riesgos y supuestos

- **[Riesgo]** Los pagos son inmutables: hay que asegurar el trigger antes de cualquier alta.
- **[Supuesto]** Una moneda por hotel (ARS) [D-007].
- **[Supuesto]** El estado "ocupado/libre" se deriva de las reservas (no se guarda aparte).

---

## 10. Cómo se entrega

1. Aprobás este plan y respondés las decisiones §6.
2. Implemento por tareas (6.1 → 6.6), una por vez, con migración + código + pruebas.
3. Cierre con `verify:staging` ampliado y registro actualizado.
