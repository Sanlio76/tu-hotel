# Etapa 2 · Núcleo de reservas — Plan detallado

> Estado: **PROPUESTA, a aprobar por el responsable antes de escribir código.**
> Fecha: 21/11/2026. Sin código ni migraciones aplicadas todavía.
>
> **Registro histórico:** plan que originó la Etapa 2. Las reservas quedaron implementadas y luego
> endurecidas en `0037_rpc_hardening.sql`; el estado vigente está en
> `docs/14_CHECKLIST_ETAPA_8_LOCAL.md` y `docs/19_AUDITORIA_GENERAL.md`.

Leyenda usada en todo el documento:

- **[Hecho]** — ya construido en la Etapa 1.
- **[Propuesta]** — diseño técnico propuesto, listo para implementar si se aprueba.
- **[Supuesto]** — decisión que tomé para no frenar; se puede cambiar (impacto indicado).
- **[Decisión pendiente]** — necesito tu definición explícita antes de codear.
- **[Pregunta abierta]** — no bloquea, pero conviene aclarar.

---

## 1. Objetivo de la etapa

Que el personal del hotel pueda **administrar habitaciones y reservas** y que la plataforma
**impida vender de más** (sobreventa), con un **calendario central** como eje de trabajo.

Recorrido demostrable (criterio de la demo):

```
habitación / inventario → calendario central → reserva pendiente (con vencimiento) → reserva web
```

**Criterio de aceptación de la demo:** una solicitud desde la web crea una *reserva pendiente*
visible en el panel, que **retiene inventario**, **vence sola** si no se confirma y **libera la
habitación** al vencer.

---

## 2. Alcance (qué entra y qué no)

### Entra en la Etapa 2

- Habitaciones físicas y categorías comerciales.
- Calendario central de disponibilidad por habitación.
- Bloqueos manuales (mantenimiento, uso propio, etc.).
- Reservas manuales con **origen** (teléfono, WhatsApp, walk-in, web, email, OTA).
- Reservas con **varias habitaciones**.
- Estados y transiciones de reserva (pendiente → confirmada / cancelada / vencida).
- **Reserva pendiente con vencimiento** (retiene inventario y se libera sola).
- Estadía mínima / máxima y restricciones de ingreso / salida.
- **Prevención de sobreventa bajo concurrencia** (la base rechaza superposiciones).
- Trazabilidad: auditoría de creación y edición de reservas.

### No entra (etapas posteriores)

- La **operación de recepción completa** (pagos, tareas de limpieza, flujo de check-in/out con
  cobros) sigue en la Etapa 6. En la Etapa 2 entran **solo los estados** `checked_in` /
  `checked_out` / `no_show` y sus transiciones [Decisión 7.2].
- Tarifas dinámicas, promociones y channel manager (Etapas 6–7 / transversal).
- Pagos (el módulo `payments` está catalogado, pero se implementa en su etapa).
- Web pública (Etapa 3): acá solo se prepara la *reserva pendiente* que la web va a consumir.
- Reportes e iCal (Etapa 7).

---

## 3. Modelo de datos (nuevas tablas)

Convenciones ya vigentes [Hecho]: `snake_case`, `timestamptz`, baja lógica, UUID, `hotel_id` en toda
tabla de negocio, RLS por hotel, dinero en **centavos** + moneda (una moneda por hotel, `hotels.currency`).

| # | Tabla | Propósito |
|---|---|---|
| 3.1 | `room_categories` | Categorías comerciales (Doble, Triple, Suite…). |
| 3.2 | `rooms` | Habitaciones físicas (número, piso, categoría). |
| 3.3 | `guests` | Ficha básica de huésped (nombre, contacto). [Decisión pendiente §7.1] |
| 3.4 | `bookings` | Cabecera de reserva (fechas, huésped, origen, estado, total). |
| 3.5 | `booking_rooms` | Línea: habitación × rango de fechas, con restricción de exclusión. |
| 3.6 | `room_blocks` | Bloqueos de disponibilidad (por habitación o de todo el hotel). |

### 3.1 `room_categories`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `hotel_id` | uuid FK → hotels | aislamiento |
| `name` | text | ej. "Habitación Doble" |
| `code` | text | slug interno, único por hotel |
| `description` | text | opcional |
| `base_price_cents` | integer ≥ 0 | precio base por noche (en centavos) |
| `default_occupancy` | int ≥ 1 | huéspedes por defecto |
| `max_occupancy` | int ≥ 1 | capacidad máxima |
| `min_stay` | int | nullable; si NULL hereda el valor por defecto del hotel |
| `max_stay` | int | nullable; si NULL hereda el valor por defecto del hotel |
| `checkin_days` | smallint[] | días de ingreso permitidos (1=lun…7=dom); NULL = todos |
| `checkout_days` | smallint[] | días de salida permitidos; NULL = todos |
| `sort_order` | int | orden de presentación |
| `status` | text | `active` / `inactive` (baja lógica) |
| `created_at` / `updated_at` | timestamptz | |

### 3.2 `rooms`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `hotel_id` | uuid FK → hotels | aislamiento |
| `category_id` | uuid FK → room_categories | |
| `code` | text | número/nombre, **único por hotel** |
| `floor` | text | opcional |
| `sort_order` | int | |
| `status` | text | `active` / `inactive` / `maintenance` (baja lógica / bloqueo de estado) |
| `created_at` / `updated_at` | timestamptz | |

### 3.3 `guests` (ver [Decisión pendiente §7.1])

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `hotel_id` | uuid FK → hotels | aislamiento |
| `full_name` | text | |
| `email` | text | opcional |
| `phone` | text | opcional |
| `created_at` / `updated_at` | timestamptz | |

### 3.4 `bookings` (cabecera)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `hotel_id` | uuid FK → hotels | aislamiento |
| `code` | text | código legible, único por hotel (ej. `RG-000123`) |
| `guest_id` | uuid FK → guests | o campos en línea [Decisión §7.1] |
| `check_in` | date | fecha de ingreso |
| `check_out` | date | fecha de salida (noche no incluida) |
| `adults` / `children` | int | ocupación |
| `origin` | text | `phone` / `whatsapp` / `walk_in` / `web` / `email` / `ota` |
| `status` | text | `pending` / `confirmed` / `cancelled` / `expired` / `checked_in` / `checked_out` / `no_show` |
| `total_cents` | integer | total en centavos, calculado al crear |
| `notes` | text | opcional |
| `expires_at` | timestamptz | solo para `pending`; al pasar, la reserva vence |
| `created_by` | uuid → auth.users | quién la creó |
| `created_at` / `updated_at` | timestamptz | |

### 3.5 `booking_rooms` (línea) — reemplaza el prototipo

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `booking_id` | uuid FK → bookings | |
| `room_id` | uuid FK → rooms | |
| `check_in` / `check_out` | date | el rango puede diferir del de la cabecera |
| `price_cents` | integer | precio de esa línea |
| `status` | text | `pending` / `confirmed` / `cancelled` |

**Restricción de exclusión** (anti-sobreventa) [Propuesta]:

```sql
exclude using gist (
  hotel_id with =,      -- se agrega hotel_id desnormalizado para aislar el índice
  room_id   with =,
  daterange(check_in, check_out, '[)') with &&
) where (status in ('pending', 'confirmed'))
```

- Reemplaza la tabla prototipo `booking_room_holds` de la Etapa 1, que se **elimina** en una migración.
- La misma restricción ya se probó y funciona [Hecho, tarea 1.12]; acá se traslada al modelo definitivo.

### 3.6 `room_blocks` (bloqueos)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `hotel_id` | uuid FK → hotels | |
| `room_id` | uuid FK → rooms | NULL = bloquea todo el hotel |
| `reason` | text | motivo (mantenimiento, uso propio…) |
| `check_in` / `check_out` | date | rango bloqueado |
| `created_by` | uuid → auth.users | |
| `created_at` | timestamptz | |

Los bloqueos **restan disponibilidad** en el calendario y **se validan contra las reservas**
(no se puede bloquear una habitación que ya tiene reserva confirmada; no se puede reservar una
habitación bloqueada).

---

## 4. Reglas de estadía [Decisión 7.4: por categoría]

Las reglas viven en `room_categories` (columnas `min_stay`, `max_stay`, `checkin_days`,
`checkout_days`). Si una categoría deja una regla en `NULL`, **hereda** el valor por defecto del
hotel (`hotels.settings`). Los valores por defecto del hotel:

| Regla | Clave en `settings` | Defecto |
|---|---|---|
| Estadía mínima | `min_stay` | 1 |
| Estadía máxima | `max_stay` | 30 |
| Días de ingreso permitidos | `checkin_days` | todos (1–7) |
| Días de salida permitidos | `checkout_days` | todos (1–7) |
| Anticipación máxima (web) | `max_lead_days` | 365 |

Validación en **servidor** (función `validate_booking_rules`), no solo en la interfaz. La
validación combina categoría → hotel en ese orden de precedencia.

---

## 5. Estados y transiciones de reserva [Decisión 7.2: incluir check-in/out]

Estado completo de la reserva. La Etapa 2 implementa todos los estados y transiciones de
reserva; la **operación de recepción** (cobros, tareas) sigue en Etapa 6.

```
                         ┌──────────────────────────────────────────────┐
   crear (web/manual) ─► │  pending ──(confirmar)──► confirmed          │
                         │    │ (expires)           │                    │
                         │    └─(vencer)──► expired │                    │
                         │         └─(cancelar)──► cancelled            │
                         │   confirmed ──(check-in)──► checked_in        │
                         │   checked_in ──(check-out)──► checked_out      │
                         │   confirmed ──(no-show)──► no_show            │
                         └──────────────────────────────────────────────┘
```

- `pending`: retiene inventario. Tiene `expires_at`. Se crea desde la web (Etapa 3) o manualmente.
- `confirmed`: vence solo si se cancela.
- `cancelled` / `expired` / `no_show`: liberan la habitación (dejan de retener).
- `checked_in` / `checked_out`: marcan presencia; el check-out libera la habitación.
- La transición se hace con **funciones transaccionales** que registran auditoría:
  `confirm_booking`, `cancel_booking`, `expire_pending_bookings`, `check_in_booking`,
  `check_out_booking`, `mark_no_show`.

---

## 6. Prevención de sobreventa bajo concurrencia [Propuesta]

1. **Restricción de exclusión** en `booking_rooms` (nivel de base, §3.5): aunque dos peticiones
   lleguen a la vez, la base rechaza la segunda.
2. **Función transaccional `create_booking()`**: valida reglas, comprueba disponibilidad e inserta
   cabecera + líneas en una sola transacción. Devuelve error claro si la habitación ya está tomada.
3. Para la reserva web (Etapa 3) se reutiliza la misma función: la web **no** puede saltarse el
   control.

---

## 7. Decisiones tomadas (21/11/2026)

| # | Tema | Decisión del responsable |
|---|---|---|
| 7.1 | Huéspedes | **(a)** tabla `guests` mínima ahora (nombre, email, teléfono). |
| 7.2 | Estados en Etapa 2 | **(b)** incluir `checked_in` / `checked_out` / `no_show` ya. |
| 7.3 | Orígenes de reserva | `phone` / `whatsapp` / `walk_in` / `web` / `email` / `ota`. |
| 7.4 | Reglas de estadía | **(b)** por categoría, con herencia del hotel. |
| 7.5 | Bloqueos | Incluir `room_blocks` en la Etapa 2. |
| 7.6 | Vencimiento automático | **(a)** `pg_cron` + respaldo bajo demanda si el plan no lo permite. |

---

## 8. Migraciones previstas (nuevas, secuenciales)

| Archivo | Contenido |
|---|---|
| `0008_room_categories.sql` | tabla + RLS |
| `0009_rooms.sql` | tabla + RLS |
| `0010_guests.sql` | tabla + RLS (si se aprueba 7.1a) |
| `0011_bookings.sql` | cabecera + RLS |
| `0012_booking_rooms.sql` | líneas + restricción de exclusión + RLS; **elimina** `booking_room_holds` |
| `0013_booking_functions.sql` | `create_booking`, `confirm_booking`, `cancel_booking`, `expire_pending_bookings`, `check_in_booking`, `check_out_booking`, `mark_no_show`, `validate_booking_rules` |
| `0014_room_blocks.sql` | bloqueos + RLS |
| `0015_audit_bookings.sql` | triggers de auditoría de reservas |

---

## 9. Capa de aplicación [Propuesta]

- Páginas bajo `(app)/dashboard`: **Habitaciones** (listado + categorías), **Calendario**,
  **Reservas** (nueva / detalle / lista).
- Acciones de servidor y rutas de API siguiendo los patrones existentes
  (`src/lib/auth/session.ts`, `src/lib/supabase/server.ts`, `src/lib/permissions.ts`).
- Los permisos se verifican **en servidor** con `requirePermission(hotel_id, module, action)`.

---

## 10. Pruebas y verificación [Propuesta]

- **Pruebas de base** (PostgreSQL efímero): restricción de exclusión, `create_booking` bajo
  concurrencia (dos inserciones simultáneas, una falla), vencimiento automático, reglas min/max,
  aislamiento por hotel.
- **Pruebas unitarias**: cálculo de noches, totales en centavos, validación de fechas.
- **Staging**: extender `scripts/verify-staging.ts` con las comprobaciones de la Etapa 2
  (crear categoría + habitación, crear reserva, intentar sobreventa → rechazada, vencimiento).

---

## 11. Tareas (granularidad de entrega)

| # | Tarea | Prio | Criterio de cierre |
|---|---|---|---|
| 2.1 | Categorías y habitaciones (modelo, RLS, CRUD) | P0 | Crear categoría y habitación; único por hotel; RLS verificado |
| 2.2 | Calendario central + bloqueos | P0 | Ver disponibilidad por día; bloquear habitación; bloqueo choca con reserva |
| 2.3 | Reserva manual con origen y multi-habitación | P0 | Crear reserva confirmada con N habitaciones; total en centavos correcto |
| 2.4 | Reserva pendiente con vencimiento | P0 | Crear pendiente, retiene, vence sola y libera |
| 2.5 | Reglas de estadía (min/max, ingreso/salida) | P1 | La base rechaza una reserva que viola una regla |
| 2.6 | Anti-sobreventa bajo concurrencia | P0 | Dos reservas superpuestas: una se rechaza |
| 2.7 | Trazabilidad y transiciones completas | P1 | Toda creación/edición deja registro de auditoría |
| 2.8 | Verificación de aceptación en staging | P0 | `verify:staging` ampliado en verde |

**Condición de salida de la Etapa 2:** la demo del recorrido funciona en staging con datos
ficticios y las comprobaciones automáticas están en verde.

---

## 12. Riesgos y supuestos

- **[Supuesto]** Una sola moneda por hotel (`hotels.currency`); precios en centavos.
  Si más adelante hay multi-moneda, se agrega `currency` a las líneas.
- **[Supuesto]** `booking_rooms.hotel_id` se desnormaliza para que el índice de exclusión aísle
  por hotel sin costo de JOIN.
- **[Riesgo]** La restricción de exclusión usa `btree_gist` (ya instalado [Hecho]); validar que
  Supabase gratuito la mantenga.
- **[Riesgo]** El vencimiento depende de un job periódico (`expire_pending_bookings`). En Supabase
  gratuito se puede usar un cron (`pg_cron`) o evaluar bajo demanda. [Decisión §7.6, ver abajo]

---

## 13. Vencimiento automático [Decisión 7.6]

- Se usa **`pg_cron`** de Supabase (se habilita en el dashboard) para ejecutar
  `expire_pending_bookings()` cada pocos minutos.
- **Respaldo**: si el plan gratuito no habilita `pg_cron`, la misma función se ejecuta bajo demanda
  al abrir el calendario o el listado de reservas (idempotente: solo vence lo ya vencido).

---

## 14. Cómo se entrega

1. Aprobás este plan (y respondés las decisiones §7).
2. Implemento por tareas (2.1 → 2.8), **una por vez**, con migración + código + pruebas en cada una.
3. Al final de la etapa: `verify:staging` ampliado, documentación y registro actualizados
   (`WORKLOG_AI.md`, `BACKLOG.md`, `DECISIONS.md`).
