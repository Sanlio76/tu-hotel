# WORKLOG_AI

Registro de trabajo del proyecto. Sin claves, secretos ni datos personales.

---

## 2026-11-21 · Etapa 0 · Paso 1 — Paquete de inicio

**Objetivo:** convertir el Plan Maestro v2.3 en un arranque ejecutable sin esperar entrevistas operativas.

### Hecho

- Lectura completa del Plan Maestro v2.3 (23 páginas) y de la Guía de inicio.
- Resumen de producto, usuarios, módulos y etapas → `docs/00_PAQUETE_DE_INICIO.md`.
- Backlog priorizado de la Etapa 1 y recorrido demostrable → `BACKLOG.md`.
- Arquitectura candidata comparada (4 opciones), con costos, límites y reversibilidad
  → `docs/01_ARQUITECTURA_INICIAL.md`.
- Separación de decisiones, supuestos, preguntas que pueden esperar y bloqueos → `DECISIONS.md`,
  `ASSUMPTIONS.md`, `docs/00_PAQUETE_DE_INICIO.md`.
- Ubicación autorizada y estructura vacía del proyecto nuevo creada.

### Decisiones tomadas en este paso

- **D-001** Ubicación: `D:\PROYECTOS\LaGiraldilla\plataforma` (autorizada por el responsable).
- **D-003** El editor anterior se usa solo como referencia funcional; no se reutiliza código.
  Resuelve la contradicción interna del v2.3 (§7, §8, §21 y §26 mencionan "preservar y auditar" el editor,
  mientras la nota de versión, el §34 y la Guía indican descartarlo como base).

### Verificación

- `D:\PROYECTOS\LaGiraldilla\plataforma` no existía antes de este paso: no se sobrescribió nada.
- El material anterior (`D:\PROYECTOS\PDF LA GIRALDILLA`) no fue modificado.
- No se crearon cuentas, no se contrataron servicios, no se conectó nada externo.
- No hay secretos ni datos reales en ningún archivo del repositorio.

### Pendiente

- Aprobación del responsable sobre la arquitectura propuesta (opción A: Next.js + Supabase).
- Arranque de la Etapa 1 · Fundación (ver `BACKLOG.md`).
- Confirmar dedicación semanal para recalibrar estimaciones (el plan asume 20 h/semana como base).
- Cerrar con el responsable si se mantiene la división MVP-A / MVP-B propuesta por el plan.

### Próximo paso

Etapa 1 · Fundación: repositorio Git, reglas, estructura, esquema base, RLS, autenticación, ADMIN global
mínimo, auditoría y staging con datos ficticios.

---

## 2026-11-21 · Etapa 1 · Fundación

**Objetivo:** base segura y verificable: multi-hotel, permisos en servidor, auditoría y staging.

### Hecho

- Repositorio Git inicializado con `.gitignore`, reglas (`AGENTS.md`) y estructura (`src/`, `supabase/`,
  `tests/`, `docs/`, `scripts/`).
- Aplicación Next.js 16 + TypeScript estricto + Tailwind 4 + Supabase SSR.
- Migraciones versionadas:
  - `0001_schema.sql`: perfiles, hoteles, roles, permisos, membresías, auditoría.
  - `0002_functions.sql`: `is_platform_admin`, `is_hotel_member`, `has_permission`, auditoría inmutable.
  - `0003_rls.sql`: RLS y políticas por tabla.
  - `0004_permissions_catalog.sql`: catálogo de permisos y plantillas de roles.
  - `0005_proto_exclusion.sql`: restricción de exclusión por hotel + habitación + fechas.
  - `0006_admin_functions.sql`: `create_hotel` y `set_hotel_status` atómicas.
- Autenticación con Supabase SSR, guardas `requireSession`, `requirePlatformAdmin`,
  `requireHotelAccess` y `requirePermission`.
- Pantallas: inicio, login, panel y administración global mínima (alta y suspensión de hoteles).
- Pruebas: **26 pasando** (15 de aislamiento/permisos/auditoría, 4 de exclusión, 7 unitarias).
- PostgreSQL efímero para pruebas, sin Docker, emulando `auth.uid()` como Supabase.
- CI en GitHub Actions (lint, typecheck, tests, build).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 3 archivos, 26 pruebas, 0 fallos |
| `npm run typecheck` | sin errores |
| `npm run lint` | sin errores |
| `npm run build` | build de producción correcto |
| `/api/health` en servidor local | `{"ok":true,...}` |
| Portada en servidor local | HTTP 200 |

Evidencia de aislamiento: el usuario del hotel A no ve el hotel B, no ve sus membresías ni su
inventario, no puede insertar una membresía en B (`42501`) y no puede modificar B (0 filas).
La auditoría no se puede borrar ni con el propietario de la tabla (`23001`).

### Staging verificado (21/11/2026)

Proyecto Supabase creado por el responsable (plan gratuito, datos ficticios).

| Comprobación | Resultado |
|---|---|
| `npm run env:check` | 4/4 valores correctos |
| `npm run db:migrate` | 7 migraciones aplicadas |
| `npm run seed:demo` | 2 hoteles y 6 usuarios ficticios |
| `npm run verify:staging` | **7/7 comprobaciones correctas** |
| `/api/health` | `env: staging`, `supabaseConfigured: true` |
| `/login` | HTTP 200, sin aviso de configuración |

Aislamiento verificado por la **API real** (PostgREST + RLS), no por SQL directo:
la dueña de La Giraldilla ve 1 hotel, no ve membresías del otro hotel y no puede crear hoteles;
el dueño del segundo hotel ve solo el suyo; el ADMIN global ve ambos; recepción no puede
administrar usuarios y la dueña sí.

### Pendiente

- Monitoreo de errores (tarea 1.10): no se conectó ningún proveedor externo.
- Primera ejecución del pipeline de CI: requiere repositorio remoto (GitHub), aún no autorizado.
- 2FA para administradores: pendiente de activar en Supabase Auth.
- Baja inmediata de sesiones: falta verificar el flujo real de desactivación.

### Próximo paso

Etapa 2 · Núcleo de reservas.

---

## 2026-11-21 · Etapa 2 · Tarea 2.1 — Categorías y habitaciones

**Objetivo:** modelo y CRUD de categorías comerciales y habitaciones físicas, con RLS por hotel.

### Hecho

- Migraciones nuevas:
  - `0008_room_categories.sql`: categorías con reglas de estadía por categoría (min/max stay,
    días de ingreso/salida), precio en centavos, baja lógica. RLS: `rooms.view` / `rooms.create` /
    `rooms.edit`.
  - `0009_rooms.sql`: habitaciones físicas, `code` único por hotel, `status` con `maintenance`.
    RLS por hotel, sin DELETE (baja lógica por edición de `status`).
- Seguimiento de migraciones en `apply-migrations.ts` (tabla `schema_migrations`): el CLI ahora es
  idempotente y solo aplica las nuevas. Backfill único de 0001–0007 en staging.
- Pantalla `/dashboard/[hotelId]/rooms` (listado + alta de categoría y habitación + dar de baja),
  con guard `requirePermission` en servidor. Enlace "Habitaciones →" desde el panel.
- Pruebas nuevas `tests/db/rooms.test.ts`: unicidad de `code` por hotel, aislamiento entre hoteles,
  recepción no crea ni da de baja (solo `rooms.view`), no se puede insertar para otro hotel.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 4 archivos, **33 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicadas `0008` y `0009` |
| Smoke en staging (PostgREST + RLS) | crear categoría ✓, crear habitación ✓, duplicado rechazado ✓, aislamiento ✓, recepción no crea ✓ |

### Decisión del responsable (registrada en DECISIONS.md)

- D-019 a D-024 (huéspedes ahora, check-in/out ahora, reglas por categoría, bloqueos incluidos,
  vencimiento con pg_cron + respaldo, orígenes de reserva).

### Próximo paso

Tarea 2.2 · Calendario central + bloqueos de disponibilidad.

---

## 2026-11-21 · Etapa 2 · Tarea 2.2 — Calendario central + bloqueos

**Objetivo:** calendario de disponibilidad por habitación y bloqueos manuales (mantenimiento,
uso propio, cierre), con aislamiento por hotel.

### Hecho

- Migración `0010_room_blocks.sql`: tabla `room_blocks` con `room_id` NULL = todo el hotel,
  FK compuesta `(hotel_id, room_id) → rooms(hotel_id, id)` que impide referenciar una habitación
  de otro hotel, `created_by` con `default auth.uid()`. RLS: `rooms.view` para leer, `rooms.edit`
  para alta/baja/modificación.
- Pantalla `/dashboard/[hotelId]/calendar`: grilla de 14 días × habitaciones activas, navegación
  por semana, alta de bloqueo (habitación o todo el hotel) y eliminación. Enlace "Calendario →"
  en el panel.
- Pruebas `tests/db/room_blocks.test.ts`: alta de bloqueo, bloqueo de todo el hotel, recepción no
  crea (`42501`), no insertar para otro hotel (`42501`), bloqueo no puede apuntar a habitación de
  otro hotel (`23503`), aislamiento de lectura.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 5 archivos, **39 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0010` |
| Smoke en staging (PostgREST + RLS) | crear habitación ✓, crear bloqueo ✓, recepción no crea ✓, aislamiento ✓ |

### Supuesto registrado

- Los bloqueos usan el módulo `rooms` (`view` para leer, `edit` para escribir). Si la propietaria
  quiere que recepción también pueda bloquear, se revisa en la matriz de permisos.
- El "choque entre bloqueo y reserva" se implementa en la 2.3 (cuando existan reservas).

### Próximo paso

Tarea 2.3 · Reserva manual con origen y multi-habitación.

---

## 2026-11-21 · Etapa 2 · Tarea 2.3 — Reserva manual con origen y multi-habitación

**Objetivo:** crear reservas confirmadas con una o varias habitaciones, origen y total en centavos,
con prevención de sobreventa a nivel de base.

### Hecho

- Migraciones nuevas:
  - `0011_guests.sql`: ficha básica de huésped (nombre, email, teléfono) con RLS.
  - `0012_bookings.sql`: cabecera de reserva (fechas, ocupación, origen, estado, total, vencimiento).
  - `0013_booking_rooms.sql`: líneas habitación × fechas con **restricción de exclusión**
    anti-sobreventa y FKs compuestas que impiden mezclar hoteles. Elimina el prototipo
    `booking_room_holds`.
  - `0014_booking_functions.sql`: `create_booking` transaccional (valida permisos, fechas, bloqueos
    y disponibilidad, crea huésped + cabecera + líneas, calcula el total) y `next_booking_code`.
  - `0015_audit_actor_no_fk.sql`: **corrección** — quita la FK de `audit_log.actor_user_id`
    (`on delete set null` chocaba con la inmutabilidad de la auditoría al borrar un usuario).
- Pantallas `/dashboard/[hotelId]/bookings` (listado) y `/bookings/new` (alta con selección de
  habitaciones, huésped, fechas y origen). Enlace "Reservas →" en el panel.
- Pruebas `tests/db/bookings.test.ts`: creación confirmada con total calculado, multi-habitación,
  origen, sobreventa rechazada, reservar habitación bloqueada, recepción crea, aislamiento y
  exclusión directa. Se reemplazó `exclusion.test.ts` (prototipo).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 5 archivos, **45 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicadas `0011`–`0015` |
| Smoke en staging | habitaciones ✓, reserva multi-habitación ✓, total 200000¢/2 líneas ✓, recepción crea ✓, sobreventa rechazada ✓ |

### Supuesto registrado

- Todas las líneas de una reserva usan las mismas fechas de la cabecera (el caso habitual). Las
  fechas por habitación independientes quedan para más adelante si el hotel lo necesita.

### Próximo paso

Tarea 2.4 · Reserva pendiente con vencimiento.

---

## 2026-11-21 · Etapa 2 · Tarea 2.4 — Reserva pendiente con vencimiento

**Objetivo:** reserva pendiente que retiene inventario y, al vencer, se libera sola.

### Hecho

- Migración `0016_expire_pending.sql`: `expire_pending_bookings()` (idempotente, con bloqueo por
  fila) marca `expired` las pendientes vencidas, libera sus líneas (`cancelled`) y deja auditoría.
- Vencimiento **bajo demanda**: el listado de reservas llama a `expire_pending_bookings()` al cargar,
  de modo que las pendientes vencidas se liberan aunque no haya cron.
- Alta manual con **estado** (`Confirmada` / `Pendiente`): `create_booking` ya soportaba `pending` con
  `expires_at` (por defecto 24 h); el formulario ahora lo expone.
- Pruebas nuevas: una pendiente retiene inventario (`23P01`), una vencida se expira y libera la
  habitación, una con vencimiento futuro no se vence.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 5 archivos, **48 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0016` |
| Smoke en staging | crear pendiente ✓, retiene ✓, expira (1 vencida) ✓, estado `expired` ✓, habitación liberada ✓ |

### Pendiente (no bloquea)

- **pg_cron**: automatizar el vencimiento con cron. Es un paso manual cuando se habilite la extensión
  en el dashboard: `select cron.schedule('expire-pending', '*/1 * * * *', $$select public.expire_pending_bookings()$$);`.
  Hasta entonces, el vencimiento bajo demanda cubre la demo.

### Próximo paso

Tarea 2.5 · Reglas de estadía (mín/máx, ingreso/salida).

---

## 2026-11-21 · Etapa 2 · Tarea 2.5 — Reglas de estadía

**Objetivo:** estadía mínima/máxima y días de ingreso/salida por categoría, con herencia del hotel,
rechazando en la base las reservas que violan una regla.

### Hecho

- Migración `0017_booking_rules.sql`:
  - `validate_booking_rules(hotel, ingreso, salida, habitaciones)`: valida cada habitación contra su
    categoría; si una regla es NULL, hereda el valor por defecto del hotel (`hotels.settings`).
  - Redefine `create_booking` para aplicar la validación antes de insertar (la reserva se rechaza con
    mensaje claro si viola una regla).
- Pruebas `tests/db/rules.test.ts`: mínima, máxima, ingreso/salida en días no permitidos, herencia del
  hotel, y una reserva válida dentro de las reglas.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 5 archivos, **54 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0017` |
| Smoke en staging | 1 noche rechazada ("La estadía mínima es de 2 noches") ✓, 2 noches aceptada ✓ |

### Supuesto registrado

- En una reserva con varias habitaciones de categorías distintas, se aplica la regla de **cada**
  categoría; si alguna se viola, la reserva se rechaza (enfoque estricto).
- El UI todavía no expone la configuración de reglas por categoría (se editan por SQL o en una etapa
  posterior); la validación en base ya está activa.

### Próximo paso

Tarea 2.6 · Prevención de sobreventa bajo concurrencia.

---

## 2026-11-21 · Etapa 2 · Tarea 2.6 — Prevención de sobreventa bajo concurrencia

**Objetivo:** demostrar que dos reservas simultáneas sobre la misma habitación no se solapan.

### Hecho

- Sin migración nueva: la barrera ya estaba construida (restricción de exclusión en `0013` y
  `create_booking` transaccional en `0014`). Faltaba **evidencia de concurrencia real**.
- Pruebas `tests/db/concurrency.test.ts`:
  - 5 intentos simultáneos de `create_booking` sobre la misma habitación y fechas superpuestas:
    **exactamente 1 gana** y 4 fallan con `23P01`.
  - Inserciones directas concurrentes en `booking_rooms` (dos conexiones): la restricción de
    exclusión deja pasar una y rechaza la otra (`23P01`).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 6 archivos, **56 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` | sin errores |

La restricción de exclusión usa el índice GiST de PostgreSQL, que es concurrency-safe por diseño
(speculative insertion): ni dos conexiones al mismo tiempo pueden dejar dos líneas superpuestas
en estado `pending`/`confirmed`.

### Próximo paso

Tarea 2.7 · Trazabilidad y transiciones completas (confirmar, cancelar, check-in/out, no-show + auditoría).

---

## 2026-11-21 · Etapa 2 · Tarea 2.7 — Trazabilidad y transiciones completas

**Objetivo:** ciclo completo de estados de la reserva, cada transición con auditoría.

### Hecho

- Migración `0018_booking_transitions.sql`: `confirm_booking`, `cancel_booking`,
  `check_in_booking`, `check_out_booking` y `mark_no_show`. Cada una valida el estado actual
  (`for update`), los permisos, actualiza cabecera y líneas, y deja auditoría.
- Permisos: confirmar usa `bookings.edit`, cancelar `bookings.cancel`, check-in/out y no-show
  `reception.operate` (recepción puede hacer todo el ciclo).
- Interfaz: el listado de reservas muestra botones según el estado (Confirmar, Cancelar, Check-in,
  Check-out, No show).
- Pruebas nuevas: confirmar (limpia vencimiento), transición inválida, cancelar/no-show liberan la
  habitación, ciclo check-in→check-out, auditoría por transición, aislamiento entre hoteles.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 6 archivos, **63 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0018` |
| Smoke en staging | crear pendiente ✓, recepción confirma ✓, check-in ✓, check-out ✓, estado final `checked_out` ✓, auditoría `[create, confirm, check_in, check_out]` ✓ |

### Próximo paso

Tarea 2.8 · Verificación de aceptación en staging (ampliar `verify:staging` y cerrar la etapa).

---

## 2026-11-21 · Etapa 2 · Tarea 2.8 — Verificación de aceptación y cierre

**Objetivo:** evidencia final de toda la etapa contra staging y cierre.

### Hecho

- `scripts/verify-staging.ts` ampliado: conserva las comprobaciones de la Etapa 1 y agrega 16 de la
  Etapa 2 (habitaciones, unicidad, bloqueos, reserva multi-habitación con total, anti-sobreventa,
  recepción crea reservas, aislamiento de habitaciones y reservas, regla de estadía mínima, pendiente
  que retiene y vence, ciclo de transiciones y auditoría). Idempotente: limpia los datos QA marcados
  (`qa-` / `QA `) al inicio y al final.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run verify:staging` | **18/18 comprobaciones correctas** |

### Cierre de la Etapa 2

Condición de salida cumplida: habitaciones y categorías, calendario con bloqueos, reservas manuales
multi-habitación con origen y total en centavos, reserva pendiente con vencimiento, reglas de estadía
por categoría, prevención de sobreventa bajo concurrencia y trazabilidad/transiciones, todo aislado
por hotel y verificado por la API real en staging.

- Migraciones `0008`–`0018` aplicadas en staging.
- `npm test` = 63 pruebas · `verify:staging` = 18/18 · typecheck/lint/build sin errores.

### Pendiente transversal

- **pg_cron** (automatizar vencimiento) y **pantalla de configuración de reglas** quedan para etapas
  posteriores; no bloquean la demo.

### Próximo paso

Etapa 3 · Web pública y primera demostración (HOME, habitaciones, disponibilidad conectada al
inventario, solicitud de reserva pendiente).

---

## 2026-11-21 · Etapa 3 · Tarea 3.1 — Publicación y lectura pública anónima

**Objetivo:** exponer en la web (sin login) un hotel publicado y activo, sin conceder escritura a `anon`.

### Hecho

- Migración `0019_hotel_publish.sql`: columna `hotels.published` + políticas `anon` de solo lectura
  sobre `hotels`, `room_categories` y `rooms`, filtradas a hoteles **publicados y activos**.
- Migración `0020_reharden_anon.sql`: **corrección** — Supabase otorga privilegios por defecto a
  `anon` sobre tablas nuevas, así que las tablas creadas después de `0007` (reservas, huéspedes,
  bloqueos…) tenían GRANT de anon (aunque RLS las bloqueaba). Se revoca `anon` sobre todo y se
  restauran solo las 3 lecturas públicas. Ahora staging coincide con las pruebas.
- Helpers de prueba: `asAnon` (rol `anon` sin sesión). Pruebas `tests/db/public.test.ts`: anon ve solo
  lo publicado, no ve categorías/habitaciones de hoteles no publicados ni suspendidos, no escribe
  (`42501`) y no lee reservas ni huéspedes (`42501`).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 8 archivos, **68 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` | sin errores |
| `npm run db:migrate` (staging) | aplicadas `0019` y `0020` |
| Smoke en staging | anon ve `demo-giraldilla` ✓, no lee reservas ✓, no lee huéspedes ✓ |

### Lección registrada

- Las migraciones nuevas de tablas deben **revocar `anon` explícitamente** (o re-endurecer), porque
  Supabase auto-otorga privilegios por defecto. Aplicar en las siguientes migraciones de la Etapa 3.

### Próximo paso

Tarea 3.2 · Páginas públicas (HOME, habitaciones, servicios, galería, contacto).

---

## 2026-11-21 · Etapa 3 · Tarea 3.2 — Páginas públicas

**Objetivo:** sitio público por hotel en `/h/[slug]` con contenido ficticio leído como anónimo.

### Hecho

- `src/lib/website.ts`: `getPublicHotel` (lee el hotel publicado por slug, 404 si no lo está) y
  `getPublicCategories`; parsea el contenido desde `hotels.settings.website`.
- Páginas públicas con layout de navegación: HOME (hero + servicios destacados), Habitaciones
  (categorías con precio y ocupación), Servicios, Galería y Contacto.
- `next.config.ts`: `images.remotePatterns` para el banco de imágenes (picsum.photos).
- Seed ampliado: contenido ficticio del sitio + `published` para `demo-giraldilla`; el otro hotel
  queda sin publicar. El seed ahora es idempotente sobre `settings` y `published`.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 68 pruebas (sin cambios de esquema) |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run seed:demo` | contenido aplicado |
| HTTP en local | `/h/demo-giraldilla` y subpáginas → **200**; `/h/demo-otro-hotel` → **404** |
| Contenido | nombre y tagline presentes; página de habitaciones renderiza |

### Próximo paso

Tarea 3.3 · Disponibilidad conectada al inventario (la web muestra fechas ocupadas).

---

## 2026-11-21 · Etapa 3 · Tarea 3.3 — Disponibilidad conectada al inventario

**Objetivo:** que la web muestre, para un rango de fechas, cuántas habitaciones hay libres por
categoría, según reservas y bloqueos del inventario central.

### Hecho

- Migración `0021_category_availability.sql`: función `category_availability(hotel, ingreso, salida)`
  que devuelve por categoría `total / reservadas / bloqueadas / libres`. Solo `anon` puede ejecutarla
  y valida que el hotel esté publicado (en la base).
- Cliente anónimo dedicado (`src/lib/supabase/anon.ts`): las páginas públicas leen **siempre** como
  `anon`, incluso si el visitante tiene sesión (evita que un usuario de otro hotel vea 404).
- `src/lib/website.ts` usa el cliente anónimo y agrega `getAvailability`.
- Página de habitaciones: formulario de fechas (GET) + disponibilidad por categoría
  ("X de Y libres" / "Sin disponibilidad").
- Seed ampliado con inventario ficticio: 3 categorías (Doble, Triple, Suite) y 6 habitaciones para
  `demo-giraldilla`, idempotente.
- Pruebas `tests/db/availability.test.ts`: todo libre, reserva reduce, bloqueo reduce, bloqueo total
  del hotel, y anon no consulta un hotel no publicado (`42501`). Se ajustó `public.test.ts` para
  aserciones por identificador único (las pruebas corren en paralelo y comparten la base).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 8 archivos, **73 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0021` |
| `npm run seed:demo` | inventario ficticio creado |
| HTTP en local | página de habitaciones muestra categorías y "libres" ✓ |

### Próximo paso

Tarea 3.4 · Solicitud de reserva web (pending + antiabuso).

---

## 2026-11-21 · Etapa 3 · Tarea 3.4 — Solicitud de reserva web

**Objetivo:** que un visitante anónimo mande una solicitud que se convierte en reserva `pending`
visible en el panel, con antiabuso.

### Hecho

- Migración `0022_web_booking.sql`: `create_web_booking` (única vía de escritura anónima). Crea una
  reserva `pending` (jamás `confirmed`) para un hotel publicado: valida fechas, categoría, email,
  reglas de estadía y disponibilidad; selecciona habitaciones libres; aplica **antiabuso por email**
  (una solicitud cada 10 min); y usa el vencimiento configurable (`web_booking_ttl_hours`, defecto 24 h).
- Formulario público en la página de habitaciones: nombre, email, teléfono, categoría, habitaciones y
  fechas, con **honeypot** (campo oculto). Acción de servidor `submitWebBooking` (usa el cliente anónimo).
- Pruebas `tests/db/web_booking.test.ts`: crea pendiente web con vencimiento, rechaza hotel no
  publicado (`42501`), email inválido (`23514`), sin disponibilidad (`23P01`) y límite por email.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 9 archivos, **78 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0022` |
| Smoke en staging | anon crea reserva web ✓, estado `pending`/origen `web` ✓, visible en el panel ✓ |

### Supuesto registrado

- `adults` se setea en 1 por habitación (la ocupación exacta la ajusta el hotel al confirmar).
- El antiabuso por IP se deja para una etapa posterior; hoy es honeypot + límite por email.

### Próximo paso

Tarea 3.5 · Notificaciones simuladas (tabla + aviso en el panel).

---

## 2026-11-21 · Etapa 3 · Tarea 3.5 — Notificaciones simuladas

**Objetivo:** que una solicitud web deje un aviso visible en el panel (sin envíos reales).

### Hecho

- Migración `0023_notifications.sql`: tabla `notifications` (hotel, tipo, título, cuerpo, leída,
  fecha) con RLS por hotel, y un **trigger** que crea una notificación al insertar una reserva
  `pending` con `origin = 'web'`.
- Panel: enlace "Notificaciones" con **badge** de no leídas en la cabecera, y página
  `/dashboard/notifications` (listado + marcar leída + marcar todas).
- Pruebas `tests/db/notifications.test.ts`: solicitud web genera notificación, reserva manual no,
  aislamiento entre hoteles, anon no lee notificaciones.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 10 archivos, **82 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0023` |
| Smoke en staging | notificación creada y visible para la dueña (1 sin leer) ✓, título correcto ✓ |

### Próximo paso

Tarea 3.6 · Imágenes optimizadas (WebP) — ya parcialmente activo con `next/image` y el banco de stock.

---

## 2026-11-21 · Etapa 3 · Tarea 3.6 — Imágenes optimizadas (WebP)

**Objetivo:** servir las imágenes del sitio optimizadas (WebP) y con placeholder de carga.

### Hecho

- `next/image` ya se usaba en la portada (hero) y la galería desde la 3.2, con `images.remotePatterns`
  para el banco de stock (`picsum.photos`). `next/image` negocia WebP/AVIF automáticamente.
- Placeholder de carga en la galería (fondo visible mientras la imagen se descarga).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| Imagen vía `/_next/image` con `Accept: image/webp` | **200 · `Content-Type: image/webp`** |
| `npm run typecheck` / `lint` | sin errores |

### Próximo paso

Tarea 3.7 · Verificación de aceptación (demo end-to-end) y cierre de la Etapa 3.

---

## 2026-11-21 · Etapa 3 · Tarea 3.7 — Verificación de aceptación y cierre

**Objetivo:** evidencia final de la Etapa 3 contra staging y cierre.

### Hecho

- `scripts/verify-staging.ts` ampliado con 7 comprobaciones de la Etapa 3: anon ve solo lo
  publicado, disponibilidad anónima, anon no escribe, solicitud web crea pendiente, visible en el
  panel y notificación creada. La limpieza QA ahora también borra notificaciones.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run verify:staging` | **25/25 comprobaciones correctas** |

### Cierre de la Etapa 3

Recorrido completo de la demo verificado en staging: web pública → disponibilidad → solicitud web →
reserva pendiente visible en el panel → notificación → confirmar/vencer. Todo con datos ficticios,
sin envíos reales y aislado por hotel.

- Migraciones `0019`–`0023` aplicadas en staging.
- `npm test` = 82 pruebas · `verify:staging` = 25/25 · typecheck/lint/build sin errores.

### Pendiente transversal (no bloquea)

- Dominios propios por hotel y fotos reales del establecimiento (futuro).
- Antiabuso por IP (hoy: honeypot + límite por email).

### Próximo paso

Etapa 4 · Editor visual fase 1 (contenido del sitio editable desde el panel).

---

## 2026-11-21 · Etapa 4 · Tarea 4.1 — Modelo de contenido + migración + RLS

**Objetivo:** base de datos del editor: contenido con borrador y versión publicada, migración del
contenido actual y lectura anónima segura.

### Hecho

- Migración `0024_website_content.sql`: tabla `website_content` (una fila por hotel, con `published`
  y `draft` jsonb), migración del contenido existente desde `hotels.settings->'website'`, y RLS:
  - `authenticated` con `website.view` lee; con `website.edit` edita el borrador.
  - `anon` lee **solo la columna `published`** (grant a nivel de columna) de hoteles publicados y
    activos; no puede leer `draft`.
  - Revocación explícita de `anon` (lección de `0020`).
- Pruebas `tests/db/website_content.test.ts`: admin edita el borrador, recepción no, anon lee
  published y no draft (`42501`), anon no lee contenido de hotel no publicado, aislamiento entre
  hoteles.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 11 archivos, **88 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0024` |
| Smoke en staging | migración de datos ✓, anon lee published ✓, anon no lee draft ✓ |

### Próximo paso

Tarea 4.2 · Storage (bucket + políticas de subida de imágenes).

---

## 2026-11-21 · Etapa 4 · Tarea 4.2 — Storage (subida de imágenes)

**Objetivo:** subir imágenes del sitio a Supabase Storage y obtener URLs públicas.

### Hecho

- `scripts/setup-storage.ts` (`npm run setup:storage`): crea el bucket público `website`
  (idempotente). Aplicado en staging.
- `src/app/api/upload/route.ts`: endpoint `POST /api/upload` que valida `website.edit` con
  `requirePermission` y sube el archivo con la **clave de servicio** a `website/{hotel_id}/{archivo}`,
  devolviendo la URL pública. Límite de 5 MB.
- `next.config.ts`: agrega `*.supabase.co` a `images.remotePatterns` para que `next/image` optimice
  las imágenes subidas.

### Decisión de implementación (ajuste al plan)

- En lugar de políticas RLS sobre `storage.objects`, la subida se hace **solo por el servidor** con
  clave de servicio, y el permiso se verifica en el endpoint. El bucket es público para lectura (las
  imágenes son contenido público). Esto simplifica y mantiene el aislamiento: nadie sube sin pasar por
  `requirePermission`, y la base sigue siendo la barrera de datos.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run setup:storage` | bucket `website` creado |
| Smoke en staging | subida ✓, URL pública ✓, lectura pública (200) ✓, limpieza ✓ |

### Próximo paso

Tarea 4.3 · La web pública lee la versión publicada desde `website_content`.

---

## 2026-11-21 · Etapa 4 · Tarea 4.3 — La web lee la versión publicada

**Objetivo:** que el sitio público lea el contenido desde `website_content.published` (y no del
jsonb anterior).

### Hecho

- `src/lib/website.ts`: `getPublicHotel` ahora lee el hotel y luego `website_content.published`
  (con el cliente anónimo, que solo tiene grant sobre la columna `published`).
- Seed actualizado: el contenido del demo se escribe en `website_content` (publicado + borrador)
  vía `ensureWebsiteContent`; `hotels.settings` conserva solo `web_booking_ttl_hours`.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run seed:demo` | contenido escrito en `website_content` |
| HTTP en local | `/h/demo-giraldilla` muestra tagline, nombre y servicios ✓ |

### Próximo paso

Tarea 4.4 · Editor con textos, servicios y galería + vista previa en vivo.

---

## 2026-11-21 · Etapa 4 · Tarea 4.4 — Editor con vista previa en vivo

**Objetivo:** editar el borrador del sitio (textos, servicios, galería) con vista previa en vivo.

### Hecho

- `/dashboard/[hotelId]/website` (server) carga el borrador y monta el editor; guard
  `requirePermission(website.edit)`.
- `WebsiteEditor` (cliente): formularios para tagline, descripción y contacto; CRUD de servicios y
  galería; **vista previa en vivo** al lado; subida de imágenes vía `/api/upload`; botón
  "Guardar borrador".
- `saveDraft` (server action): valida `website.edit` y guarda el borrador en `website_content.draft`.
- Enlace "Sitio web →" en el panel.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| Ruta `/dashboard/[...]/website` | registrada y protegida (307 → login sin sesión) |
| `/h/demo-giraldilla` | 200 tras el reinicio |

La lógica de servidor (permiso + actualización del borrador) está cubierta por las pruebas de
`website_content`; la subida por el smoke de Storage de la 4.2.

### Próximo paso

Tarea 4.5 · Publicar / despublicar.

---

## 2026-11-21 · Etapa 4 · Tarea 4.5 — Publicar / despublicar

**Objetivo:** publicar el borrador (hacer visible el contenido editado) y controlar la visibilidad
del sitio.

### Hecho

- Migración `0025_publish_website.sql`: `publish_website_content` (copia `draft` → `published`) y
  `set_site_published` (cambia `hotels.published`). Ambas SECURITY DEFINER, validan `website.publish`
  en la base (el flag de hotels solo lo escribe el ADMIN global por RLS).
- Acciones en el editor: `publishContent` y `setSitePublished`.
- Editor: botones **Publicar cambios**, **Publicar/Despublicar sitio**, con indicadores de estado
  ("Cambios sin publicar" / "Todo publicado" y "Sitio visible/oculto").
- Pruebas nuevas: publicar copia el borrador, publicar/despublicar cambia la visibilidad, recepción
  no puede publicar (`42501`).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 11 archivos, **91 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0025` |
| Smoke en staging | publicar ✓, despublicar ✓, anon deja de ver el hotel ✓, restaurado ✓ |

### Próximo paso

Tarea 4.6 · Verificación de aceptación y cierre de la Etapa 4.

---

## 2026-11-21 · Etapa 4 · Tarea 4.6 — Verificación de aceptación y cierre

**Objetivo:** evidencia final de la Etapa 4 contra staging y cierre.

### Hecho

- `scripts/verify-staging.ts` ampliado con 4 comprobaciones del editor: editar borrador, publicar,
  anon lee lo publicado y recepción no publica. Restaura el contenido publicado al final.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run verify:staging` | **29/29 comprobaciones correctas** |

### Cierre de la Etapa 4

El hotel ya edita el contenido de su sitio desde el panel (textos, servicios y galería) con vista
previa en vivo, guarda borrador, publica y controla la visibilidad, con subida de imágenes a Storage
y aislamiento por hotel.

- Migraciones `0024`–`0025` aplicadas en staging.
- `npm test` = 91 pruebas · `verify:staging` = 29/29 · typecheck/lint/build sin errores.

### Próximo paso

Etapa 5 · Editor visual fase 2 (Estudio ADMIN): plantillas, drag & drop y vista previa avanzada.

---

## 2026-11-21 · Etapa 5 · Tarea 5.1 — Modelo de bloques + migración + sitio de una sola página

**Objetivo:** reestructurar el contenido a bloques (theme + blocks) y pasar la web a una sola página.

### Hecho

- Migración `0026_website_blocks.sql`: función `website_to_blocks` que convierte el contenido plano
  (`tagline`, `description`, `services`, `gallery`, `contact`) a `{ theme, blocks }` con `es` por
  defecto, y migra `published` y `draft`.
- `src/lib/website.ts`: tipos nuevos (`Theme`, `Block`, `WebsiteContent`) y accesores por tipo de
  bloque (`heroOf`, `servicesOf`, `galleryOf`, `contactOf`, `textOf`).
- Sitio público **de una sola página**: `/h/[slug]` renderiza los bloques en orden (hero, habitaciones
  con disponibilidad + reserva, servicios, galería, contacto, texto). Se eliminan las subpáginas.
- Editor reescrito por bloques: lista con reordenar (arriba/abajo), agregar/quitar y edición por tipo.
  (El drag & drop real llega en 5.3.)
- Seed actualizado para escribir bloques.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 12 archivos, **91 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` + `seed:demo` (staging) | aplicadas |
| HTTP en local | una página muestra hero, servicios, contacto y habitaciones ✓; subpáginas → 404 ✓ |

### Próximo paso

Tarea 5.2 · Temas con colores libres (variables CSS).

---

## 2026-11-21 · Etapa 5 · Tarea 5.2 — Temas con colores libres

**Objetivo:** que cambiar un color del tema se refleje en toda la web.

### Hecho

- Variables CSS (`--site-primary`, `--site-accent`, `--site-background`, `--site-text`) con valores
  por defecto en `globals.css`.
- La web pública aplica el tema: el layout inyecta las variables según `website_content.theme`
  (fondo, texto y tipografía) y la portada/CTAs usan `var(--site-primary)` / `var(--site-accent)`.
- Editor: sección **Tema** con selectores de color (principal, acento, fondo, texto) y tipografía
  (sans/serif); la vista previa aplica el tema en vivo.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| HTTP en local | variables de tema presentes ✓, hero usa `var(--site-primary)` ✓ |
| Smoke en staging | cambiar el color principal se refleja en la web ✓ (y se restaura) |

### Próximo paso

Tarea 5.3 · Drag & drop de bloques en el editor.

---

## 2026-11-21 · Etapa 5 · Tarea 5.3 — Drag & drop de bloques

**Objetivo:** reordenar los bloques arrastrándolos (en lugar de flechas).

### Hecho

- Dependencia `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`.
- El editor reordena los bloques con **arrastrar y soltar**: cada bloque tiene un asa (⠿) para
  arrastrarlo; `DndContext` + `SortableContext` + `arrayMove` reordenan la lista. Se quitaron las
  flechas ↑↓.
- Cada bloque recibe un `id` interno para el arrastre (se genera al cargar/agregar; es inofensivo en
  el jsonb guardado).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| Ruta pública y editor | `/h/[...]` 200, editor 307 (protegido) |

La interacción de arrastre es del lado del cliente: se puede probar en el panel (arrastrar el asa ⠿
de un bloque para reordenarlo).

### Próximo paso

Tarea 5.4 · Bloques (hero, texto, servicios, galería, contacto, habitaciones) — edición y renderizado.

---

## 2026-11-21 · Etapa 5 · Tareas 5.4 y 5.6 — Bloques (cubierto) y vista previa responsive

**5.4 · Bloques:** ya quedó cubierta en la 5.1 — los 6 tipos de bloque (portada, texto, servicios,
galería, contacto, habitaciones) se editan y renderizan desde entonces.

**5.6 · Vista previa responsive:** se agregó un alternador **Escritorio / Celular** en la vista
previa del editor; en modo celular la vista previa se limita a un ancho de teléfono (390 px).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |

### Próximo paso

Tarea 5.5 · Idiomas ES/EN + selector (la parte más grande que quedó).

---

## 2026-11-21 · Etapa 5 · Tarea 5.5 — Idiomas ES/EN

**Objetivo:** contenido y textos de la web en español e inglés, con selector de idioma.

### Hecho

- `src/lib/translations.ts`: diccionario ES/EN para los textos fijos de la web y `parseLang`.
- Accesores por idioma en `website.ts` (`heroOf`, `textOf`, `servicesOf` aceptan `lang`, con
  respaldo a `es`).
- Web pública: el idioma se guarda en una **cookie `lang`** (los layouts no reciben `searchParams`);
  selector **ES/EN** en la cabecera (`LanguageSwitcher`), y todos los bloques y textos usan el idioma.
- Editor: pestaña **Idioma (Español/English)** para traducir portada, texto y servicios.
- Seed con contenido `en` para el demo.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| HTTP (cookie `lang=en`) | etiquetas "Book"/"View rooms"/"Services" ✓ |
| HTTP (contenido) | hero y servicios en inglés ✓; por defecto en español ✓ |

### Próximo paso

Tarea 5.7 · Verificación de aceptación y cierre de la Etapa 5.

---

## 2026-11-21 · Etapa 5 · Tarea 5.7 — Verificación de aceptación y cierre

**Objetivo:** evidencia final de la Etapa 5 contra staging y cierre.

### Hecho

- `scripts/verify-staging.ts` actualizado: los checks del editor usan ahora la estructura de bloques
  y agregan 6 comprobaciones de la Etapa 5 (contenido bilingüe es/en, tema guardado, editar bloques,
  publicar, anon lee el bloque publicado, recepción no publica).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run verify:staging` | **31/31 comprobaciones correctas** |

### Cierre de la Etapa 5

El hotel ya construye su sitio con un editor visual: bloques arrastrables, colores libres, vista
previa en escritorio/celular y contenido bilingüe ES/EN, con borrador + publicación.

- Migración `0026` aplicada en staging.
- `npm test` = 91 pruebas · `verify:staging` = 31/31 · typecheck/lint/build sin errores.

### Próximo paso

Etapa 6 · Operación diaria (check-in/out con cobros, limpieza, mantenimiento, huéspedes).

---

## 2026-11-21 · Etapa 6 · Tarea 6.1 — Pagos

**Objetivo:** registrar cobros de reservas, con saldo y **inmutabilidad**.

### Hecho

- Migración `0027_payments.sql`: tabla `payments` (reserva, importe en centavos, moneda, método,
  tipo), FK compuesta que impide mezclar hoteles, **inmutabilidad** (revoca update/delete a
  `authenticated` y trigger que bloquea incluso al propietario), RLS (`payments.view` /
  `payments.create`) y función `booking_balance` (total − cobrado).
- Pruebas `tests/db/payments.test.ts`: registrar pago + saldo correcto, inmutabilidad (usuario
  `42501` y propietario `23001`), recepción crea pagos, aislamiento entre hoteles, y no se puede
  pagar la reserva de otro hotel (`23503`).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 12 archivos, **97 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0027` |
| Smoke en staging (transacción revertida) | saldo correcto ✓, inmutabilidad ✓ |

### Próximo paso

Tarea 6.2 · Recepción: panel "Hoy" + check-in/out con cobro.

---

## 2026-11-21 · Etapa 6 · Tarea 6.2 — Recepción

**Objetivo:** panel "Hoy" y check-in/out con cobro.

### Hecho

- `/dashboard/[hotelId]/reception`: panel con **Llegadas de hoy** (reservas confirmadas) y
  **En casa** (reservas checked_in, con aviso "sale hoy"), mostrando saldo por reserva.
- Acciones: `checkIn` (hace check-in y registra una **seña** opcional), `checkOut` y
  `registerPayment` (cobrar el saldo). Permisos: `reception.operate` para check-in/out y
  `payments.create` para cobrar.
- Enlace "Recepción →" en el panel.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| Ruta `/dashboard/[...]/reception` | registrada y protegida (307 → login sin sesión) |

La lógica de servidor (check-in/out y pagos) está cubierta por las pruebas de DB (`bookings` y
`payments`); la interfaz los compone.

### Próximo paso

Tarea 6.3 · Limpieza (estado por habitación + pizarra).

---

## 2026-11-21 · Etapa 6 · Tarea 6.3 — Limpieza

**Objetivo:** estado limpia/sucia por habitación y pizarra de housekeeping.

### Hecho

- Migración `0028_room_clean_status.sql`: columna `rooms.clean_status`, función
  `set_room_clean_status` (valida `housekeeping.operate`) y `room_occupancy` (ocupación de hoy, para
  que housekeeping la vea sin `bookings.view`).
- Pizarra `/dashboard/[hotelId]/housekeeping`: lista habitaciones con estado (limpia/por limpiar) y
  ocupación (ocupada/libre), con botón para marcar el estado. Enlace "Limpieza →" en el panel.
- Pruebas `tests/db/housekeeping.test.ts`: housekeeping marca sucia, recepción no puede (`42501`),
  `room_occupancy` devuelve `occupied` con una reserva en curso.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 13 archivos, **100 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0028` |

### Próximo paso

Tarea 6.4 · Mantenimiento (incidencias).

---

## 2026-11-21 · Etapa 6 · Tarea 6.4 — Mantenimiento

**Objetivo:** registrar incidencias de mantenimiento y su resolución.

### Hecho

- Migración `0029_maintenance.sql`: tabla `maintenance_tickets` (habitación, descripción, estado
  `open`/`in_progress`/`done`, prioridad) con RLS (`maintenance.view`/`create`/`manage`).
- Página `/dashboard/[hotelId]/maintenance`: alta de incidencia y cambio de estado (En curso →
  Resolver). Enlace "Mantenimiento →" en el panel.
- Pruebas `tests/db/maintenance.test.ts`: admin registra incidencia, recepción no puede (`42501`),
  admin cambia el estado, aislamiento entre hoteles.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 14 archivos, **104 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0029` |

### Próximo paso

Tarea 6.5 · Huéspedes (ficha ampliada: documento, notas, preferencias).

---

## 2026-11-21 · Etapa 6 · Tarea 6.5 — Huéspedes (ficha ampliada)

**Objetivo:** editar documento, notas y preferencias en la ficha del huésped.

### Hecho

- Migración `0030_guests_ext.sql`: columnas `document`, `notes` y `preferences` en `guests`.
- Página `/dashboard/[hotelId]/guests`: listado + alta + edición de la ficha. Enlace "Huéspedes →".
- Pruebas `tests/db/guests.test.ts`: alta con ficha ampliada, recepción edita, aislamiento.
- Corrección: la prueba de concurrencia ahora acepta `40P01` (deadlock) además de `23P01` como
  rechazo válido.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 15 archivos, **107 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0030` |

### Próximo paso

Tarea 6.6 · Verificación de aceptación y cierre de la Etapa 6.

---

## 2026-11-21 · Etapa 6 · Tarea 6.6 — Verificación de aceptación y cierre

**Objetivo:** evidencia final de la Etapa 6 contra staging y cierre.

### Hecho

- `scripts/verify-staging.ts` ampliado con 8 comprobaciones de la Etapa 6: marcar habitación sucia,
  estado de limpieza, incidencia de mantenimiento, ficha de huésped, registrar pago, saldo correcto e
  inmutabilidad. La comprobación de pagos es idempotente (los pagos son inmutables y no se borran).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run verify:staging` | **38/38 comprobaciones correctas** |

### Cierre de la Etapa 6

El hotel ya tiene el día a día completo: recepción con check-in/out y cobros, pagos inmutables con
saldo, limpieza por habitación, mantenimiento con incidencias y ficha ampliada de huéspedes.

- Migraciones `0027`–`0030` aplicadas en staging.
- `npm test` = 107 pruebas · `verify:staging` = 38/38 · typecheck/lint/build sin errores.

### Próximo paso

Etapa 7 · Reportes, iCal y QR.

---

## 2026-11-21 · Etapa 7 · Tarea 7.1 — Funciones SQL de reportes

**Objetivo:** calcular ocupación, ingresos, llegadas/salidas y tarifa media en la base.

### Hecho

- Migración `0031_reports_functions.sql`: `occupancy_report`, `revenue_report`,
  `arrivals_departures` y `adr_report`. Todas SECURITY DEFINER, de solo lectura, y validan
  `reports.view`.
- Pruebas `tests/db/reports.test.ts`: ocupación por día, ingresos y cobros, llegadas/salidas, ADR
  y permiso (`housekeeping` no consulta, `42501`).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 16 archivos, **112 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0031` |

### Próximo paso

Tarea 7.2 · Pantalla de reportes + export CSV/PDF.

---

## 2026-11-21 · Etapa 7 · Tarea 7.2 — Pantalla de reportes + export CSV/PDF

**Objetivo:** ver las métricas y descargarlas en CSV o PDF.

### Hecho

- `src/lib/reports.ts`: helper `fetchReportData` (llama a las 4 funciones de reportes).
- Página `/dashboard/[hotelId]/reports`: selector de fechas, tarjetas de resumen (ingresos, cobros,
  tarifa media, ocupación promedio) y tablas de ocupación y llegadas/salidas. Enlace "Reportes →".
- Export en `/api/reports/export` (`format=csv|pdf`): CSV en texto y **PDF con `pdfkit`**, con
  `reports.export`.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| Ruta `/dashboard/[...]/reports` | protegida (307 → login) |
| Export sin sesión | 401 |

### Próximo paso

Tarea 7.3 · iCal (exportar reservas a `.ics` + feed de disponibilidad).

---

## 2026-11-21 · Etapa 7 · Tarea 7.3 — iCal

**Objetivo:** exportar reservas a `.ics` y publicar un feed de disponibilidad.

### Hecho

- Migración `0032_hotel_blocks.sql`: función `hotel_blocks` (bloqueos de un hotel publicado, solo
  `anon`).
- `src/lib/ical.ts`: generador de iCal (RFC 5545) para eventos de todo el día.
- `/api/ical?hotelId=...` (autenticado, `bookings.view`): exporta las reservas a `.ics`.
  Botón "Descargar iCal" en Reservas.
- `/api/public/ical?slug=...` (público): feed de disponibilidad (bloqueos) en `.ics`.
- Pruebas `tests/db/hotel_blocks.test.ts`: anon lee bloqueos de hotel publicado, no de no publicado.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | 17 archivos, **114 pruebas**, 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0032` |
| HTTP | feed público devuelve `text/calendar` ✓; export sin sesión 401 ✓ |

### Próximo paso

Tarea 7.4 · QR de check-in por reserva.

---

## 2026-11-21 · Etapa 7 · Tarea 7.4 — QR de check-in

**Objetivo:** generar un código QR por reserva en recepción.

### Hecho

- `src/lib/qr.ts`: `qrDataURL` (genera un QR PNG con `qrcode`).
- Recepción: cada llegada muestra su **QR de check-in** (codifica el código de la reserva).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |

### Próximo paso

Tarea 7.5 · Verificación de aceptación y cierre de la Etapa 7.

---

## 2026-11-21 · Etapa 7 · Tarea 7.5 — Verificación de aceptación y cierre

**Objetivo:** evidencia final de la Etapa 7 contra staging y cierre.

### Hecho

- `scripts/verify-staging.ts` ampliado con 4 comprobaciones de la Etapa 7: ocupación, ingresos,
  tarifa media y feed iCal de bloqueos.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run verify:staging` | **42/42 comprobaciones correctas** |

### Cierre de la Etapa 7

El hotel ya ve reportes (ocupación, ingresos, llegadas/salidas, ADR) con export CSV/PDF, exporta sus
reservas a iCal, publica un feed de disponibilidad y genera QR de check-in.

- Migraciones `0031`–`0032` aplicadas en staging.
- `npm test` = 114 pruebas · `verify:staging` = 42/42 · typecheck/lint/build sin errores.

### Próximo paso

Etapa 8 · Piloto y producción (requiere autorización explícita).

---

## 2026-11-21 · Cierre de Etapas 0–7

- Documento de cierre: `docs/11_CIERRE_ETAPAS_0_7.md` (estado, evidencia, pendientes).
- Evidencia final: `npm test` = **114 pruebas** (18 archivos) · `verify:staging` = **42/42** ·
  migraciones `0001`–`0032` · typecheck/lint/build sin errores.
- Pendientes clasificados: 9 técnicos reversibles + Etapa 8/transversal (requieren autorización).

---

## 2026-11-21 · Pendiente P-06 — Pantalla de configuración de reglas de estadía

**Objetivo:** dar al hotel una pantalla para editar las reglas de estadía que ya se validaban en la base.

### Hecho

- Migración `0033_stay_rules.sql`: funciones `set_hotel_stay_rules` y `set_category_stay_rules`
  (SECURITY DEFINER, validan `settings.manage`, auditan).
- Pantalla `/dashboard/[hotelId]/settings`: defaults del hotel + override por categoría
  (estadía mínima/máxima y días de ingreso/salida), con herencia (campo vacío = hereda del hotel).
- Acceso por `settings.manage` (dueño); enlace "Configuración" en el Panel solo si corresponde.
- Pruebas `tests/db/stay_rules.test.ts`: admin guarda reglas, recepción no puede, override por
  categoría, no cruza hoteles.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | **118 pruebas** (19 archivos), 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0033` |
| `npm run verify:staging` | **43/43 comprobaciones correctas** |

---

## 2026-11-21 · Pendiente P-07 — Antiabuso por IP en solicitudes web

**Objetivo:** limitar las solicitudes de reserva web por dirección IP (defensa en profundidad,
además del honeypot y del límite por email).

### Hecho

- Migración `0034_antiabuse_ip.sql`: columna `bookings.ip_address` + `create_web_booking` recibe
  `p_ip` y limita a 5 solicitudes web pendientes por IP en 1 hora.
- `src/lib/client-ip.ts`: lee la IP del cliente (best-effort, tras proxies).
- `submitWebBooking` envía `p_ip`; las solicitudes guardan la IP para auditoría.
- Pruebas: guarda la IP y limita la frecuencia por IP.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | **120 pruebas** (19 archivos), 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0034` |
| `npm run verify:staging` | **44/44 comprobaciones correctas** |

### Supuesto

La IP es una heurística best-effort (`x-forwarded-for`); en producción conviene complementarla
con un rate-limit en el borde (WAF/CDN).

---

## 2026-11-21 · Pendientes P-04 y P-05 — Baja de membresías y vencimiento automático

**Objetivo:** cerrar los dos pendientes de base restantes.

### Hecho

- P-04 (baja inmediata): migración `0035_membership_status.sql` → `set_membership_status`
  (desactiva/reactiva una membresía, valida `staff.manage`, audita). Al desactivar, `is_hotel_member`
  y RLS bloquean el acceso al instante.
- P-05 (pg_cron): `scripts/pg-cron-setup.sql` con los comandos exactos para programar
  `expire_pending_bookings()` cada minuto. Es un paso manual (habilitar la extensión `pg_cron`
  en el dashboard de Supabase y correr el script); el vencimiento bajo demanda sigue cubriendo la demo.
- Pruebas `tests/db/membership_status.test.ts`: desactivar bloquea, reactivar restaura, recepción no puede.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm test` | **123 pruebas** (20 archivos), 0 fallos |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run db:migrate` (staging) | aplicada `0035` |
| `npm run verify:staging` | **45/45 comprobaciones correctas** |

### Nota

La revocación del **token de Supabase Auth** (signOut global) al dar de baja a un usuario es una
llamada a nivel de aplicación y requiere una pantalla de gestión de personal (pendiente de Etapa 8).

---

## 2026-11-21 · Pruebas E2E (Playwright)

**Objetivo:** cubrir el recorrido completo en un navegador real, contra la build de producción.

### Hecho

- `@playwright/test` + `playwright.config.ts` + `e2e/` (5 pruebas) + `npm run test:e2e`.
- Suite: sitio público (render + hotel no publicado oculto + solicitud de reserva) y panel
  (login + recorrido de módulos + recepción sin Configuración).
- Corren contra `next start` (build de producción), **no** contra `next dev`: en modo dev
  (Turbopack) los formularios con server actions presentan un bucle de navegación en Next.js 16.
- `scripts/clean-stale-categories.ts`: higiene de categorías obsoletas del seed (se usó para quitar
  una categoría fantasma "Doble" heredada).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run test:e2e` | **5/5 pasaron** |
| `npm test` | 123 pruebas · `verify:staging` 45/45 |

### Notas

- El E2E escribe solicitudes "QA E2E" que limpia `verify:staging`.
- `notFound()` devuelve 200 en producción (streaming); se verifica el contenido, no el código HTTP.

---

## 2026-11-21 · UX/UI — Sitio público (verde laguna + crema)

**Objetivo:** identidad visual para la web pública, con la paleta confirmada por el responsable.

### Hecho

- Paleta **verde laguna + crema + dorado**: `primary #134e48`, `accent #b98a2e`,
  `background #f8f4eb`, `text #22302c` (en `globals.css`, `DEFAULT_THEME` y seed; re-seed aplicado).
- Hero: gradiente para legibilidad, tipografía más grande y botón CTA dorado con texto oscuro.
- Botones, tarjetas y formulario: radios `rounded-2xl`, sombras suaves y hover.
- Header sticky con blur y footer en crema.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run test:e2e` | 5/5 |
| QA numérico | colores `#134e48`, `#b98a2e`, `#f8f4eb` presentes en el HTML servido |

---

## 2026-11-21 · UX/UI — Panel (misma paleta)

**Objetivo:** llevar la identidad verde laguna + crema al panel de gestión.

### Hecho

- Escala `brand` y `accent` + `cream` en `@theme` (Tailwind 4), además de los `--site-*`.
- Botones primarios `bg-stone-900` → `bg-brand-800` en todo el panel (13 archivos); hover a
  `brand-700`; tabla/cabeceras `bg-stone-50` → `bg-brand-50`; fondo `bg-cream`.
- Header del panel: logo en verde laguna, badge de notificaciones en dorado.
- Dashboard: tarjetas con sombra, enlaces con hover de marca, y texto de estado actualizado
  (dejó de decir "Etapa 1 / pendiente conectar staging").
- `e2e/global-setup.ts`: limpia solicitudes "QA E2E" previas (las fechas fijas agotaban inventario).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm test` | 123 |
| `npm run test:e2e` | 5/5 |

---

## 2026-11-21 · UX/UI — Barra lateral de navegación

**Objetivo:** panel de gestión moderno con navegación lateral en lugar de botones sueltos.

### Hecho

- `src/app/(app)/sidebar.tsx`: barra lateral fija (escritorio, `w-64`, verde laguna oscuro) con
  marca, selector de establecimiento, módulos con íconos y permiso (`can`), estado activo, y
  notificaciones / administración global / salir al pie. En móvil, barra superior con píldoras.
- `(app)/layout.tsx`: layout de dos columnas (barra + contenido); se quitó el header viejo.
- `/dashboard`: tarjetas de hotel limpias (sin botones sueltos) que enlazan al calendario.
- E2E actualizado para navegar por la barra lateral.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run test:e2e` | 5/5 |

---

## 2026-11-21 · UX/UI — Rediseño estilo Odoo

**Objetivo:** que los módulos se vean de inmediato y un layout de administración más moderno.

### Hecho

- **Barra superior** fija (verde laguna oscuro) con marca, selector de establecimiento, campana de
  notificaciones, administración global y salir.
- **Menú lateral** claro, con módulos **agrupados** (Operación / Servicios / Gestión) e **íconos
  de color** (estilo ERP/Odoo), estado activo y permiso (`can`).
- Al entrar con un solo establecimiento, se redirige directo al calendario → los módulos se ven de una.
- E2E actualizado.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run test:e2e` | 5/5 |

---

## 2026-11-21 · Pendiente P-03 — 2FA (TOTP)

**Objetivo:** verificación en dos pasos para administradores.

### Hecho

- `/account/security`: enrolar TOTP (QR + clave manual + verificar código), desactivar y estado.
- `/mfa`: página de desafío tras el login (código de 6 dígitos).
- `(app)/layout.tsx`: si la sesión está en `aal1` y el siguiente nivel es `aal2`, redirige a `/mfa`.
- Enlace "Seguridad" (candado) en la barra superior.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm test` | 123 |
| `npm run test:e2e` | 5/5 |
| Smoke integral (`scripts/mfa-smoke.ts`) | enrolar ✓ · verificar ✓ · login → `/mfa` ✓ · desafío ✓ · alta/baja de usuario temporal ✓ |

---

## 2026-11-21 · Etapa 8 — Plan de piloto y producción (borrador)

- Redactado `docs/12_PLAN_ETAPA_8_PILOTO.md`: decisiones pendientes, tareas con criterios de
  aceptación, transversales y riesgos. **Sin ejecutar nada** (producción, pagos y envíos reales
  siguen requiriendo autorización explícita).
- Actualizado `BACKLOG.md` con la referencia al plan.
- Investigadas alternativas gratuitas (dominios, hosting, email, pagos, monitoreo, CI) →
  sección 8 del plan.

---

## 2026-11-21 · Etapa 8 — Configuración de despliegue (Netlify)

- `netlify.toml`: build (`npm run build`, `.next`, Node 22) + lista de variables de entorno.
- `docs/13_DESPLIEGUE.md`: pasos para publicar en Netlify (gratis, apto negocio), Supabase para el
  piloto, variables, verificación y alternativa Cloudflare Pages.
- **Sin desplegar**: preparar la configuración no publica nada; el despliegue sigue requiriendo
  autorización explícita del responsable.

---

## 2026-11-21 · Etapa 8 — Email y pagos preparados (simulados)

**Objetivo:** dejar listos los módulos de notificaciones y pagos para activarlos cuando se autorice.

### Hecho

- `src/lib/email.ts`: `sendEmail` vía Resend; si no hay `RESEND_API_KEY` + `EMAIL_ENABLED=true`,
  simula (loguea) sin contactar al proveedor. Conectado a la solicitud de reserva web (avisa al email
  de contacto del hotel).
- `src/lib/payments.ts`: `createPaymentPreference` (Mercado Pago Checkout Pro); si no hay
  `MERCADO_PAGO_ACCESS_TOKEN` + `PAYMENTS_ENABLED=true`, simula. Monto en centavos → ARS.
- `.env.example`: documenta `RESEND_API_KEY`, `EMAIL_ENABLED`, `EMAIL_FROM`,
  `MERCADO_PAGO_ACCESS_TOKEN`, `PAYMENTS_ENABLED`.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run test:e2e` | 5/5 |

---

## 2026-11-21 · Corregir errores — detalles menores

**Objetivo:** resolver los dos detalles menores detectados.

### Hecho

- `src/app/not-found.tsx`: página 404 en español (reemplaza la genérica "could not be found").
- **`notFound()` con 200**: es **comportamiento documentado de Next.js** (antes de empezar el
  streaming devuelve 404; después, queda 200 y Next.js inyecta `<meta name="robots" content="noindex">`
  en ambos casos). No es un bug: el contenido se oculta por RLS y el noindex cubre el SEO.
- **Warning `blocking-prerender-current-time`**: cosmético, solo en consola del servidor. Viene del
  `new Date()` legítimo (fecha de "hoy") en páginas marcadas `instant = false`; no afecta al usuario.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run test:e2e` | 5/5 |
| 404 en español + noindex | `Volver al inicio` ✓ · `noindex` ✓ |

---

## 2026-11-21 · Fix — Bucle de "Compiling" en el dev server

**Problema:** el indicador "Compiling" no paraba de parpadear y no se podía entrar a nada.

**Causa:** el dev server (`next dev`) estaba redirigiendo su salida a `dev.log` **dentro de la
carpeta del proyecto**. El watcher de archivos de Turbopack detectaba cada escritura de ese log y
volvía a recompilar, en un bucle infinito.

**Solución:** matar el proceso, borrar `dev.log`/`dev.err`/`prod.log`/`prod.err` de la raíz, y
reiniciar redirigiendo la salida a `%TEMP%` (fuera del proyecto). Verificado: `POST /login` +
redirect al calendario en dev.

**Nota:** el "bucle de navegación en dev" que se había atribuido a Turbopack era en realidad este
bucle de recompilación por el log. Dev funciona correctamente sin la redirección indebida.

---

## 2026-11-21 · Optimización — Contexto de sesión en una sola llamada

**Objetivo:** reducir el tiempo de render, que venía de las múltiples idas y vueltas a Supabase.

### Hecho

- Migración `0036_session_context.sql`: función `get_session_context()` que devuelve perfil +
  membresías + hoteles + permisos del usuario en **una sola llamada** (antes eran 3 consultas:
  `profiles` + `memberships` + `role_permissions`).
- `getSession` ahora hace **2 llamadas** (getUser + RPC) en vez de 4.

### Medición (application-code, páginas autenticadas)

| | Antes | Después |
|---|---|---|
| application-code | ~1,2–1,4 s | ~0,45–0,77 s |

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run db:migrate` | aplicada `0036` |
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm test` | 123 |
| `npm run test:e2e` | 5/5 |
| `npm run verify:staging` | 45/45 |

---

## 2026-11-21 · Editor de lienzo libre (tipo Illustrator)

**Objetivo:** que el sitio web se pueda diseñar en un lienzo con objetos posicionables, reglas y
guías de alineación.

### Hecho (primera versión)

- Nuevo bloque **"Lienzo"** en el editor del sitio (`canvas-editor.tsx`), que convive con los bloques
  funcionales (habitaciones/reserva, contacto).
- Lienzo con **reglas** (superior e izquierda, en píxeles), fondo y rejilla.
- **Objetos**: texto e imagen, posicionados libremente.
- **Arrastrar para mover** con **guías de alineación** (se alinea a bordes/centros de otros objetos
  y al centro del lienzo, con línea roja al encajar).
- **Editar texto**: tamaño, color, negrita, alineación (doble clic para editar el contenido).
- Render responsive en la web pública (posiciones en % y tipografía en `cqw`).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run test:e2e` | 5/5 |
| Smoke | agregar lienzo + texto → aparece el objeto ✓ |

---

## 2026-11-21 · Editor: sidebar auto-ocultable, resize y SVG

**Objetivo:** pulir el editor estilo Figma y el panel.

### Hecho

- **Panel de módulos auto-ocultable**: el menú lateral colapsa a íconos (`w-16`) y se expande
  (`w-64`) al pasar el mouse (`group-hover`), con transición.
- **Redimensionar objetos** en el lienzo: manija en la esquina inferior-derecha del objeto
  seleccionado (arrastrar para cambiar tamaño).
- **Soporte SVG/vectores**: botón "+ Vector" para subir archivos SVG (se renderizan escalables).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run test:e2e` | 5/5 |

---

## 2026-11-21 · Editor: orden de capas y snap a rejilla

- **Orden de capas**: botones ▲ (traer adelante) y ▼ (enviar atrás) para el objeto seleccionado.
- **Snap a rejilla**: toggle "Rejilla" (20 px) que ajusta la posición al arrastrar.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` / `lint` / `build` | sin errores |
| `npm run test:e2e` | 5/5 |

---

## 2026-11-21 · La web es un único lienzo

**Objetivo:** eliminar los bloques pre-armados; toda la web se diseña en UN lienzo libre, como Illustrator.

### Hecho

- Modelo de contenido: `{ theme, canvas: { width, height, background, objects } }` (antes era
  `blocks: [...]`).
- Objetos del lienzo: **texto**, **imagen** y **booking** (el widget de disponibilidad + reserva,
  que se puede colocar y mover como un objeto más).
- Editor: un solo lienzo central + propiedades (tema, ancho/alto, fondo); sin lista de bloques.
- Web pública: renderiza el lienzo (objetos posicionados + widget de reserva).
- Seed migrado a un lienzo de ejemplo (título, subtítulo, fotos, reserva y contacto).
- `verify:staging` actualizado al nuevo modelo (45/45).

### Nota

Se quitó el contenido bilingüe ES/EN de los textos del lienzo (cada objeto de texto es de un idioma).
El widget de reserva sigue traduciéndose por la cookie `lang`.

---

## 2026-11-23 · Editor: alineación, tipografía, formas y pluma

**Objetivo:** acercar el editor del sitio a Illustrator: alinear objetos, elegir tipografía por
objeto, crear colocando en el lienzo, formas y trazo libre.

### Hecho

- **Alinear al lienzo**: panel con 6 íconos SVG estilo Illustrator (izquierda, centrar horizontal,
  derecha, arriba, centrar vertical, abajo). Aplica sobre el objeto seleccionado.
- **Tipografía por objeto**: selector `Fuente` con 9 familias del sistema (sin servicios externos,
  sin pedidos a internet). Aplica en el editor y en la web pública.
- **Crear colocando**: `T Texto` y las formas ya no aparecen arriba; el siguiente clic (o arrastre)
  en el lienzo define posición y tamaño. Imagen y vector se colocan en el centro visible del lienzo.
- **Formas**: nuevo tipo de objeto `shape` con rectángulo, elipse y línea; relleno, borde, grosor y
  radio, editables en Propiedades.
- **Cajas de texto**: la caja se dibuja con clic/arrastre y se edita en el lugar.
- **Pluma / bézier**: nuevo tipo de objeto `path`. Clic agrega puntos de ancla, arrastrar desde un
  punto crea curvas simétricas, clic en el primer punto cierra el trazo, Enter termina y Esc cancela.
  El trazo se puede mover, redimensionar, reordenar y ajustar (relleno, borde, grosor).
- **Web pública**: renderiza formas y trazos (`viewBox` con escalado) y respeta `fontFamily`.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| Editor en navegador: texto por clic | creado en X=360/Y=760 (30 %/40 % del lienzo) |
| Editor en navegador: pluma | trazo de 3 puntos con `d="M 0 0 L 480 190 L 240 760"` |
| Editor en navegador: forma por arrastre | rectángulo 360×380 en la posición arrastrada |
| Editor en navegador: alinear izquierda | X pasó de 80 a 0 |
| Web pública `/h/demo-giraldilla` | 200 |

### Nota

La verificación en navegador fue sobre estado local del editor; no se guardó ni publicó nada y el
borrador en base quedó intacto. La edición de nodos de un trazo ya creado (mover anclas) queda como
mejora posterior.

### Pendiente detectado (sin corregir)

- "Publicar cambios" publica el borrador guardado, no lo que está en pantalla (hay que guardar antes).
- Aviso de desarrollo `Date.now()` en el layout (preexistente, también en `/calendar`; no rompe).

---

## 2026-11-23 · Correcciones E.9 y E.10

**Objetivo:** que "Publicar cambios" publique lo que se ve en el editor y quitar el aviso de
`Date.now()` al prerenderizar.

### Hecho

- **E.9**: nueva acción de servidor `saveAndPublish(hotelId, draft)` que exige permisos
  `website.edit` y `website.publish`, guarda el borrador y después ejecuta
  `publish_website_content` en un solo paso. El botón "Publicar cambios" ahora la usa.
  Se eliminó `publishContent`, que quedó sin uso.
  El mensaje distingue si el sitio está publicado o despublicado.
- **E.10**: `await connection()` dentro de `getSession()` (envuelto en `cache()`), que es el punto
  por el que pasa toda página autenticada antes de llamar a Supabase. Así el layout y las páginas
  del panel se renderizan siempre en la request y no durante el prerender. Se probó en `/website`
  y `/calendar`: el aviso desapareció de la consola del servidor.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| Consola del servidor en `/website` y `/calendar` | 0 avisos `unstable value` / `Date.now()` |
| Publicación real (prueba reversible autorizada) | **OK**: X 80 → 160 publicó `left:13.333 %` en la web; restaurado a 80 y republicado, HTML idéntico al inicial (solo cambia el id de request de Next) |

### Pendiente

- E.8: edición de nodos de un trazo ya creado.

---

## 2026-11-24 · E.8: editar nodos de un trazo

**Objetivo:** que un trazo creado con la pluma se pueda corregir después, sin rehacerlo.

### Hecho

- El objeto `path` guarda ahora sus nodos (`pts`) en coordenadas locales, además del `d`.
- **Doble clic** sobre un trazo en el lienzo entra en modo edición de nodos (con barra de ayuda).
- **Arrastrar un nodo** lo mueve junto con sus manejadores; el trazado se recalcula en vivo.
- **Clic sobre el trazo** agrega un nodo en el punto más cercano del segmento más cercano
  (muestreo del segmento; si el clic está a más de 20 unidades, no agrega nada).
- **Supr / Backspace** borra el nodo seleccionado, con un mínimo de 2 nodos.
- **Esc** o “Listo” sale del modo edición; también se sale al hacer clic fuera.
- En Propiedades, el trazo muestra una ayuda con estas instrucciones.
- Al redimensionar el trazo, los nodos se escalan con la caja (`baseW`/`baseH`).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| Trazo de 3 puntos con la pluma | `d="M 0 0 L 480 133 L 240 703"` |
| Doble clic en el trazo | 3 nodos visibles + barra “Editando nodos” |
| Arrastrar el nodo 2 | nodo de (480,133) a (851,318); `d` actualizado a `M 0 0 L 850.91 318.45 L 240 703` |
| Clic sobre el segmento | 4 nodos (nuevo en 424,153) |
| Supr sobre el nodo nuevo | vuelve a 3 nodos y al `d` anterior |
| Esc | sale del modo edición (sin nodos ni barra) |

### Nota

La prueba fue sobre el estado local del editor; no se guardó ni publicó. El borrador en base quedó
intacto (recargar descartó el trazo de prueba).

---

## 2026-11-25 · E.11: guías manuales desde las reglas

**Objetivo:** poder trazar guías de referencia propias, como en Illustrator, y que los objetos se
ajusten a ellas.

### Hecho

- Arrastrar desde la **regla superior** crea una guía **horizontal**; desde la **regla izquierda**,
  una guía **vertical**. Se ve una línea provisoria mientras se arrastra.
- Si se suelta fuera del lienzo, la guía no se crea.
- Las guías se dibujan en celeste sobre el lienzo, con un área de agarre de 7 px.
- **Doble clic** sobre una guía la elimina.
- Botón **“Guías (n) ✕”** en la barra del lienzo: aparece cuando hay guías y las quita todas.
- Al mover un objeto, se ajusta a las guías manuales con la misma tolerancia que a los otros
  objetos (5 unidades).
- Las guías son **de sesión**: no se guardan en el borrador ni se publican (son ayudas de edición).
- Se corrigió un error previo: las guías inteligentes **nunca** ajustaban (la comparación se hacía
  contra `0`, así que ninguna distancia podía ser menor). Ahora ajustan a otros objetos, al centro
  del lienzo y a las guías manuales, y muestran la línea de referencia.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| Arrastrar desde la regla superior | guía horizontal en `y = 950`; botón “Guías (1)” |
| Arrastrar desde la regla izquierda | guía vertical en `x = 360`; botón “Guías (2)” |
| Mover el título a (363, 948) | se ajusta a **(360, 950)**: ambas guías engancharon |
| Doble clic en cada guía | “Guías (1)” y luego ninguna |
| Recargar | sin guías y el título vuelve a (80, 80): no se guardó nada |

### Nota operativa (tests)

Después de matar el servidor de desarrollo, `npm test` falló con `No test files found` y
`Unknown Error: undefined`. La causa no era el código: había quedado un **PostgreSQL efímero** de
una corrida anterior escuchando en el puerto 55432, así que `globalSetup` no podía arrancar la base.
Se terminó ese proceso (`node_modules/@embedded-postgres/.../postgres.exe`) y los tests volvieron a
pasar 123/123. Si vuelve a aparecer ese mensaje, revisar el puerto 55432 antes de sospechar del código.

---

## 2026-11-25 · E.7: verificación de la pluma

**Objetivo:** cerrar el último punto del editor que estaba “Hecho” pero sin verificación en navegador.

### Verificación ejecutada (sin guardar ni publicar)

| Comprobación | Resultado |
|---|---|
| Arrastrar al colocar un punto | genera curva: `d` con `C` (manejadores simétricos) |
| Clic simple al colocar un punto | genera esquina (`L`) |
| Clic sobre el primer punto | cierra el trazo: `M 0 0 L 420 0 L 204 475 L 0 0 Z` |
| Estilo por defecto del trazo cerrado | relleno `#134e4822`, borde `#134e48`, grosor 2 |
| Cambiar relleno en Propiedades | el SVG pasa a `fill="#b98a2e"` en vivo |
| Cambiar grosor de borde a 4 | `stroke-width="4"` en vivo |
| Recargar | el borrador queda intacto (el trazo de prueba desaparece) |

### Observación menor (sin cambio)

El selector de color del panel usa `<input type="color">`, que no admite hex de 8 dígitos: el relleno
translúcido por defecto (`#134e4822`) se muestra como `#134e48` y, si se toca el selector, se pierde la
transparencia. Es solo una limitación del control; el valor guardado y el render son correctos.

---

## 2026-11-25 · E.13: deshacer / rehacer

**Objetivo:** poder equivocarse sin miedo en el lienzo.

### Hecho

- **Ctrl+Z** deshace y **Ctrl+Shift+Z** (o **Ctrl+Y**) rehace; también con ⌘ en macOS.
- Botones **↶ / ↷** al inicio de la barra del lienzo, deshabilitados cuando no hay nada que
  deshacer o rehacer.
- El historial guarda el **borrador completo** (tema + lienzo + objetos), hasta **60 pasos**.
- Los cambios seguidos se agrupan en **un solo paso**: un arrastre completo (muchos eventos de
  movimiento) se deshace de una vez; lo mismo un resize o el tipeo continuo. Se fusionan si pasan
  menos de 400 ms entre cambios.
- Al deshacer/rehacer, si el objeto seleccionado ya no existe, se limpia la selección.
- Aplicar una plantilla es un solo paso.
- Con el foco en un campo de texto, Ctrl+Z usa el **deshacer nativo** del campo y no toca el lienzo.
- El historial es de sesión: no se guarda en la base ni viaja al publicar.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| Carga inicial | ↶ y ↷ deshabilitados |
| Arrastrar el título 80 → 220 (varios movimientos) | 1 paso; ↶ habilitado |
| Ctrl+Z | vuelve a `left: 80px`; ↷ habilitado |
| Ctrl+Shift+Z | vuelve a `left: 220px` |
| Cambiar una propiedad y deshacer dos veces con el botón | primero revierte la propiedad, luego el arrastre |
| Ctrl+Z con el foco en el campo X | el lienzo **no** cambia (deshacer nativo) |
| Recargar | sin historial y el título en 80: no se guardó nada |

---

## 2026-11-25 · E.14: selección múltiple

**Objetivo:** mover y alinear varios objetos a la vez, sin repetir la operación uno por uno.

### Hecho

- **Shift+clic** en el lienzo (o en **Capas**) suma o quita objetos de la selección.
- Clic normal sobre un objeto ya seleccionado **conserva el grupo**, para poder arrastrarlo entero.
- **Arrastrar cualquier objeto del grupo mueve todos** por el mismo delta; el ajuste a guías,
  a otros objetos y a la rejilla se calcula con el objeto que se agarró.
- El grupo no puede salirse por el borde izquierdo/superior (se limita el delta, no cada objeto).
- **Alinear al lienzo** con varios seleccionados alinea la **caja que los contiene**.
- **Supr** borra todos los seleccionados; el historial lo revierte de una vez.
- Panel de propiedades: con varios seleccionados muestra el conteo, la alineación de grupo,
  “Eliminar seleccionados” y la ayuda de Shift+clic.
- La manija de redimensionar aparece solo con **un** objeto seleccionado (no se redimensiona en grupo).
- Clic en el fondo del lienzo limpia la selección.

### Arreglo asociado en el historial

La agrupación de pasos (E.13) fusionaba por tiempo cualquier cambio seguido: alinear y borrar
inmediatamente quedaban en un solo paso. Ahora además del tiempo se exige que sea el **mismo tipo
de cambio sobre los mismos objetos** (`continuousKey`): mover, redimensionar, tipear o ajustar el
tema se agrupan; crear, borrar, reordenar o cambiar una propiedad puntual **nunca** se agrupan.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| Clic en el título | 1 seleccionado (“Texto”) |
| Shift+clic en Contacto | 2 seleccionados; el panel lo indica |
| Shift+clic otra vez en Contacto | vuelve a 1 |
| Arrastrar el título con 2 seleccionados | ambos +100/+50: título (180,130), Contacto (800,850) |
| Ctrl+Z | ambos vuelven a (80,80) y (700,800) |
| Alinear a la izquierda en grupo | título x=0, Contacto x=620 (borde izquierdo del grupo en 0) |
| Supr con 2 seleccionados | 7 → 5 objetos |
| Ctrl+Z (borrado) | 7 objetos, en la posición alineada (0 / 620) |
| Ctrl+Z (alineación) | vuelve a 80 / 700 |
| Manija de redimensionar | 1 con un objeto, 0 con dos |
| Clic en el fondo | selección vacía, panel “Lienzo” |
| Shift+clic en Capas | 2 capas activas, panel “2 objetos seleccionados” |
| Recargar | sin cambios guardados |

---

## 2026-11-25 · E.15: duplicar, copiar y pegar

**Objetivo:** repetir objetos sin volver a crearlos (títulos, botones, tarjetas).

### Hecho

- **Ctrl+D** duplica la selección (uno o varios objetos) con un corrimiento de +20/+20 y deja
  seleccionadas las copias.
- **Ctrl+C / Ctrl+V** con portapapeles **interno del editor** (no toca el del sistema): pegar
  crea una copia +20/+20 y cada pegado sucesivo se corre otro tanto, para que no queden apiladas.
- **Botón “Duplicar”** en el panel de propiedades, tanto con un objeto como con varios
  (“Duplicar seleccionados”).
- Las copias se agregan arriba de la pila de capas, con **id nuevo** y copia profunda
  (incluye los `pts` de los trazos y los `c1/c2` de las curvas).
- Cada duplicado o pegado es **un paso propio del historial** (`applyDraft(..., false)`),
  aunque se hagan dos seguidos dentro de los 400 ms.
- El helper de ids se movió a `src/lib/canvas-ids.ts` para compartirlo entre el editor y el lienzo
  sin arrastrar código de servidor al bundle de cliente.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| Ctrl+D con el título | 7 → 8 objetos; copia en (100,100) seleccionada, original sin selección |
| Ctrl+Z | vuelve a 7 objetos |
| Ctrl+C / Ctrl+V | 7 → 8, copia en (100,100) seleccionada; aviso “Objeto copiado.” |
| Segundo Ctrl+V | 8 → 9, copia en (120,120) (cascada) |
| Ctrl+D con 2 seleccionados (botón) | 9 → 11 objetos, las 2 copias seleccionadas |
| Ctrl+Z ×3 | 11 → 9 → 8 → 7: cada pegado y el duplicado de grupo son pasos separados |
| Recargar | 7 objetos: no se guardó nada |

---

## 2026-11-28 · E.16: bloquear objetos

**Objetivo:** fijar fondo, fotos y textos ya aprobados para que no se muevan ni se borren por accidente.

### Hecho

- **Candado por capa** (🔒/🔓) en el panel de Capas; la capa bloqueada se muestra en cursiva.
- **Botón “Bloquear” / “Desbloquear”** en Propiedades, para un objeto o para varios
  (“Bloquear seleccionados”).
- Un objeto bloqueado **no se agarra desde el lienzo**: no se arrastra, no se redimensiona
  (no aparece la manija) y los clics lo atraviesan, así que se puede seguir trabajando sobre lo
  que está detrás. Se selecciona desde **Capas**.
- **Supr**, **alinear**, **duplicar**, **copiar** y el **arrastre en grupo** lo ignoran: si está
  dentro de una selección múltiple, los demás se mueven y él se queda quieto.
- X/Y/Ancho/Alto quedan deshabilitados y el panel muestra el aviso “🔒 Bloqueado: no se mueve ni
  se redimensiona”.
- El contorno de selección de un objeto bloqueado es **gris discontinuo** (ámbar = editable).
- Las **copias nacen desbloqueadas** (si no, no se podrían colocar).
- `locked?: boolean` es opcional: el contenido guardado y las 4 plantillas siguen siendo válidos
  sin migración. El sitio público ignora el campo.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| Bloquear el título | `pointer-events: none`, contorno gris discontinuo, X/Y/Ancho/Alto deshabilitados, capa con 🔒 |
| Clic sobre el objeto bloqueado | no lo selecciona (panel vuelve a “Lienzo”) |
| Seleccionarlo desde Capas | se selecciona y muestra el aviso de bloqueado |
| Supr / alinear / Ctrl+D | 7 objetos y posición (80,80) sin cambios |
| Arrastre sintético sobre el bloqueado | no se mueve |
| Desbloquear y arrastrar | pasa a (200,135) |
| Grupo con un bloqueado (título + Contacto) | el título se mueve +60/+60; Contacto queda en (700,800) |
| Recargar | vuelve a (80,80) desbloqueado: no se guardó nada |

---

## 2026-11-28 · E.17: atajos de precisión

**Objetivo:** acomodar sin mouse fino y repetir/agrupar bloques de objetos.

### Hecho

- **Flechas**: mueven la selección **1 px**; con **Shift, 10 px**. No salen por el borde
  izquierdo/superior. Varias pulsaciones seguidas se deshacen **en un solo paso**.
- **Alt+arrastrar**: arrastra **copias** y el original queda en su lugar; las copias quedan
  seleccionadas (2 pasos de historial: crear + mover).
- **Ctrl+G** agrupa la selección y **Ctrl+Shift+G** desagrupa. Un objeto agrupado se selecciona,
  arrastra, alinea, duplica y borra **con todo su grupo**; en Capas se marca con **⛓**.
- Botones **Agrupar / Desagrupar** en Propiedades (selección múltiple y objeto agrupado).
- Al duplicar un grupo, las copias forman **un grupo nuevo** (no se mezclan con el original).
- **Clic sin arrastre** sobre un objeto que ya estaba en una selección múltiple: la selección se
  reduce a ese objeto (o a su grupo), como en Figma/Illustrator. Arrastrar sigue moviendo todo.
- `cloneObjects` pasó a `src/lib/canvas-objects.ts` (junto con `newObjectId`), compartido entre
  editor y lienzo; `canvas-ids.ts` se eliminó.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| Flecha derecha ×2 | 80 → 81 → 82 px |
| Shift+abajo | +10 px en Y |
| Flecha derecha ×3 + Ctrl+Z | 81 → 84 y vuelve a 81 en un solo paso |
| Alt+arrastrar el título +50/+30 | 7 → 8 objetos: original en (81,90), copia en (131,120) seleccionada |
| Ctrl+G con 2 objetos | ambos con ⛓; al tocar uno se seleccionan los dos |
| Arrastrar un miembro del grupo | los dos se mueven (+40/+40) |
| Ctrl+Shift+G | desaparece ⛓ |
| Clic sin arrastre tras desagrupar | la selección baja a 1 objeto (“Texto”) |
| Arrastrar con 2 seleccionados | mueve ambos y conserva la selección |
| Ctrl+D sobre un grupo | 7 → 9 objetos; las copias (+20/+20) quedan como grupo nuevo |
| Recargar | 7 objetos en su posición original: no se guardó nada |

---

## 2026-11-28 · E.18: reglas con posición y unidades (px / cm)

**Objetivo:** saber en qué coordenada está el puntero y poder medir en cm, sin cambiar el lienzo.

### Hecho

- **Marca del puntero en las reglas**: una línea verde en la regla superior (X) y otra en la izquierda (Y),
  con una etiqueta que muestra el valor. Se apaga al salir del lienzo.
- **Botón de unidad** en la barra (px ↔ cm). Afecta las **reglas**, las etiquetas de las **guías** y el
  **lector mientras se arrastra una guía**; el lienzo se sigue guardando en px.
- **Reglas en cm**: marcas cada 1 cm (1 cm = 96/2.54 ≈ 37,8 px) con etiquetas cada 5 cm; en px queda
  como antes (marcas cada 50, etiquetas cada 100).
- **Guías**: al arrastrar desde la regla, la etiqueta azul muestra la posición en la unidad elegida;
  el tooltip de cada guía dice “Guía en 200 px” o “Guía en 5.3 cm” según la unidad activa.
- La unidad es una preferencia **de sesión**: no se guarda ni se publica.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| Reglas en px | etiquetas 0, 100, 200, 300… |
| Puntero en (250, 300) | marca en 250 px con “250 px”; regla izquierda “300 px” |
| Pasar a cm | etiquetas 0, 5, 10, 15; etiquetas “6.6 cm” y “7.9 cm” |
| Arrastrar guía desde la regla | lectura “5.3 cm” durante el arrastre |
| Guía creada | aparece “Guías (1)”; tooltip “Guía en 5.3 cm” |
| Volver a px | el tooltip pasa a “Guía en 200 px” |
| Doble clic en la guía | se elimina y desaparece el botón “Guías” |
| Recargar | sin guías y en px: no se guardó nada |

---

## 2026-11-28 · E.19: alinear entre objetos y distribuir

**Objetivo:** alinear objetos unos con otros (no solo con el lienzo) y repartirlos a distancias iguales.

### Hecho

- Nueva sección **“Alinear entre objetos”** en Propiedades, visible con 2 o más objetos seleccionados.
- **Objeto de referencia = el último seleccionado**; el panel lo muestra (“Referencia: Hotel Demo Giraldilla”).
  Si el último está bloqueado se usa el último desbloqueado de la selección.
- Seis botones (izquierda / centro H / derecha / arriba / centro V / abajo) que mueven **cada** objeto
  contra la referencia; la referencia no se mueve. Los objetos bloqueados se omiten.
- **Distribuir** horizontal (⇔) y vertical (⇕): se activan con 3 o más objetos, dejan quietos los dos
  extremos y reparten los centros equidistantes (deshabilitados con menos de 3).
- Cada acción es un paso propio del historial (deshacer revierte solo esa acción).
- La sección “Alinear al lienzo” sigue igual y con varios objetos alinea el **conjunto** (caja envolvente).

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| 3 objetos, referencia = último clic | panel muestra “Referencia: Hotel Demo Giraldilla” |
| Alinear izquierda con la referencia | Desayuno 800→80 y Contacto 700→80; el título (referencia) queda en 80 |
| Distribuir vertical | solo se mueve el del medio: 280→413 (centros 125 / 517,5 / 910); extremos intactos |
| Deshacer | vuelve el objeto del medio a 280 (la alineación anterior se mantiene: pasos separados) |
| 2 objetos | Distribuir aparece deshabilitado |
| Alinear al lienzo con 2 objetos | se desplaza el conjunto (700,800 → 0,100) |
| Recargar | objetos en su posición original: no se guardó nada |

---

## 2026-11-29 · E.20: editor de nodos ampliado

**Objetivo:** editar curvas de verdad: insertar nodos sin deformar el trazo y pasar de esquina a curva y viceversa.

### Hecho

- **Insertar nodo sobre una curva ya no deforma el trazo**: al hacer clic sobre un tramo curvo se divide el
  segmento con de Casteljau (se afina antes el parámetro `t` del punto más cercano) y se generan los
  manejadores de las dos mitades. En tramos rectos se inserta un nodo normal.
- **Botones “Curva” / “Esquina”** en la barra del modo nodos, activos según el tipo del nodo elegido:
  - *Curva*: crea manijas simétricas siguiendo la dirección entre los vecinos (en extremos de trazo abierto
    usa el único vecino); largo = 1/3 de la distancia a cada vecino.
  - *Esquina*: quita los manejadores del nodo.
- **Manijas visibles y arrastrables** del nodo elegido (línea celeste + cuadradito). Al arrastrar una manija,
  la opuesta se refleja conservando su largo (**Alt** mueve solo la manija agarrada).
- La barra muestra **“Nodo k de N · curva/esquina”**.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| Trazo cerrado de 4 nodos con la pluma | 4 nodos; barra “4 nodos” |
| Elegir el nodo 2 | “Nodo 2 de 4 · esquina”; Curva activo, Esquina deshabilitado |
| Botón Curva | “Nodo 2 de 4 · curva”; `d` pasa a C; aparecen 2 líneas y 2 manijas |
| Clic sobre un tramo curvo | 4→5 nodos; el tramo se parte en dos C; **desvío máximo 0,003 px** (forma intacta) |
| Clic sobre un tramo recto | 4→5 nodos; se inserta un nodo recto; desvío 0 |
| Arrastrar la manija de salida | c2 se mueve; c1 se refleja con su largo original (verificado numéricamente) |
| Botón Esquina | “Nodo 2 de 5 · esquina”; manijas y líneas desaparecen |
| Esc | sale del modo nodos |
| Recargar | 7 objetos y ningún trazo: no se guardó nada |

### Observación (sin corregir, fuera de alcance)

- Un trazo cerrado guarda el último segmento como `C`/`L` explícito hacia el primer nodo y además `Z`
  (el `d` repite el punto inicial). Es correcto y no duplica nodos, pero se podría simplificar.

---

## 2026-11-29 · E.21: equivalente en cm en Propiedades

**Objetivo:** leer en centímetros las medidas del panel sin dejar de guardar en px.

### Hecho

- **Nuevo módulo `src/lib/canvas-units.ts`** con `PX_PER_CM` (96/2.54) y `formatCm(px)`; lo usan el
  editor (panel) y el lienzo (reglas y guías), para no duplicar la conversión.
- `NumField` acepta un `hint` opcional. Se muestra en X, Y, Ancho y Alto del objeto seleccionado **y**
  en Ancho/Alto del lienzo (cuando no hay selección).
- Los px siguen siendo el valor editable y guardado; el cm es solo informativo y se actualiza al cambiar
  el valor o mover/redimensionar el objeto.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| Sin selección (lienzo 1200×1900) | Ancho “31.8 cm”, Alto “50.3 cm” |
| Título seleccionado (80,80,820×90) | X “2.1 cm”, Y “2.1 cm”, Ancho “21.7 cm”, Alto “2.4 cm” |
| Cambiar X a 200 | sugerencia “5.3 cm” y el objeto pasa a `left: 200px` |
| Botón px↔cm del lienzo tras el refactor | etiquetas 0, 5, 10… (sin regresión) |
| Recargar | X vuelve a 80 y la unidad a px: no se guardó nada |

---

## 2026-11-29 · E.22: doble clic en un nodo

**Objetivo:** alternar entre esquina y curva sin ir a los botones de la barra.

### Hecho

- Doble clic sobre un nodo en modo edición alterna **esquina ↔ curva** (usa la misma lógica que los botones).
- El evento se detiene en el nodo: no vuelve a disparar el doble clic del objeto (que reingresaba al modo
  nodos y limpiaba la selección), así que el nodo elegido y la barra se conservan.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| Doble clic en el objeto | entra en modo nodos, “Nodo 2 de 3 · esquina” |
| Doble clic en el nodo | “Nodo 2 de 3 · curva”, 2 manijas, `d` con C |
| Segundo doble clic | “Nodo 2 de 3 · esquina”, 0 manijas, `d` vuelve al original |
| Recargar | 7 objetos, ningún trazo: no se guardó nada |

---

## 2026-11-29 · E.23: atajos de alineación y referencia manual

**Objetivo:** alinear sin ir al panel y poder elegir contra qué objeto se alinea.

### Hecho

- **Selector “Referencia”** en la sección “Alinear entre objetos”: lista los objetos seleccionados y
  desbloqueados. Si el elegido deja de estar en la selección, se vuelve al último seleccionado automáticamente.
- **Atajos Ctrl/Cmd+Shift+1…6**: alinean (izquierda, centro H, derecha, arriba, centro V, abajo).
  Con 2+ objetos alinean contra la referencia; con 1 objeto alinean al lienzo.
- **Ctrl/Cmd+Shift+7 / 8**: distribuyen horizontal / verticalmente (solo con 3+ objetos).
- El panel muestra la lista de atajos como ayuda. Los atajos no se activan mientras un campo de texto,
  `select` o `textarea` tiene el foco.

### Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | 0 errores / 0 warnings |
| `npm run build` | OK |
| `npm test` | 123/123 |
| 3 objetos seleccionados | selector con 3 opciones; referencia por defecto = “Hotel Demo Giraldilla” |
| Elegir “Contacto” como referencia | el selector muestra Contacto |
| Alinear izquierda | título y habitación pasan a x=700; Contacto queda en 700 |
| Ctrl+Shift+3 | bordes derechos en 1120 → título 300, habitación 800, Contacto 700 |
| Ctrl+Shift+7 | Contacto 700→625, extremos quietos (300 y 800) |
| Ctrl+Shift+1 con 1 objeto | el título pasa a x=0 (alineado al lienzo) |
| Recargar | posiciones originales: no se guardó nada |

---

## 2026-11-29 · Etapa 8 — verificación local (8.0)

**Decisión del responsable:** autorizó avanzar con la Etapa 8 **en modo local** (D-055). No se
publicó ni desplegó nada, no se activaron pagos/envíos reales, no se usaron datos reales ni se
contactó a terceros.

**Artefacto:** `docs/14_CHECKLIST_ETAPA_8_LOCAL.md` con la evidencia.

### Hecho comprobado

| Comprobación | Resultado |
|---|---|
| `npm run env:check` | 4/4 variables OK, sin imprimir valores |
| Flags `EMAIL_ENABLED` / `PAYMENTS_ENABLED` | no definidas → modo simulado |
| `git grep` de secretos | solo placeholders en `.env.example`, `DECISIONS.md` y `docs/` |
| Migraciones | 36 (`0001`…`0036`) |
| `GET /api/health` local | 200 · `ok:true` · `env:"staging"` · `supabaseConfigured:true` |
| `npm test` | 20 archivos / 123 pruebas |
| `npm run test:e2e` | 5/5 sobre `next start` (3100) |
| `git status` | solo `next-env.d.ts` (generado por Next), no commiteado |

### Propuesta / observaciones

- Aviso de Supabase SSR sobre `getSession()` durante E2E; no hay llamadas en código versionado.
  Queda para la revisión de seguridad previa al piloto.
- Siguen abiertas D-08-01…D-08-09 (pasarela, envíos, dominio, monitoreo, CI). No se eligió
  proveedor.
- Próximo paso propuesto: revisión de seguridad local (8.6), sin despliegue.

---

## 2026-11-29 · Etapa 8 — revisión de seguridad local (8.6)

**Hecho comprobado (solo lectura, sin cambios de código):** informe en
`docs/15_REVISION_SEGURIDAD_LOCAL_8_6.md`.

- **Sin hallazgos críticos ni altos.** Render público sin `innerHTML` con datos del editor; RLS
  anónima restringida a hoteles publicados; 36 funciones `security definer` con `search_path` fijo;
  guards de servidor en actions y rutas revisadas; clave de servicio solo en `admin.ts`.
- **M-01 (medio):** `/api/upload` no restringe MIME; whitelist propuesta.
- **M-02 (medio):** `saveDraft`/`saveAndPublish` no validan el esquema del JSON del lienzo;
  esquema Zod + normalización defensiva propuestos.
- **Bajos:** sin cabeceras de seguridad en `next.config.ts`; IP antiabuso vía `x-forwarded-for`;
  filename de export sin sanear; QR 2FA vía `dangerouslySetInnerHTML` (origen confiable, aceptado).

**Decisión:** no se modifica código en esta entrega; los arreglos de M-01/M-02 son propuestas
pendientes de aprobación.

**Próximo paso propuesto:** corregir M-01 y M-02 en una entrega reversible con pruebas y volver a
verificar `tsc`/`lint`/`build`/`test`/E2E.

---

## 2026-11-29 · Etapa 8 — corrección de M-01 y M-02 (8.7)

**Decisión del responsable:** aprobó aplicar las correcciones propuestas en 8.6 ("Sí"). Sin
autorización para publicar ni desplegar.

**Cambios:**

- `src/lib/image-upload.ts` (nuevo): whitelist MIME + extensión + bytes mágicos para PNG/JPG/WebP/GIF,
  límite de 5 MB y nombre saneado. `src/app/api/upload/route.ts` usa la validación y el MIME normalizado.
- `src/lib/website-schema.ts` (nuevo): esquema Zod del lienzo (tipos, coordenadas, longitudes, URLs,
  colores y paths SVG acotados). `saveDraft`/`saveAndPublish` validan antes de escribir; `asContent()`
  valida lo publicado y cae a defaults si está malformado.
- Pruebas nuevas: `tests/unit/image-upload.test.ts` y `tests/unit/website-schema.test.ts`.
- Se recreó `docs/15_REVISION_SEGURIDAD_LOCAL_8_6.md` (la escritura anterior no había quedado en disco)
  y se actualizó con el estado corregido.

**Hecho comprobado:**

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | sin errores |
| `npm run lint` | sin errores |
| `npm test` | 22 archivos / 137 pruebas |
| `npm run build` | correcto |
| `npm run test:e2e` | 5/5 |

**Supuesto:** se mantienen sin aplicar los hallazgos bajos de 8.6 (cabeceras HTTP —aplicadas en 8.8—,
`x-forwarded-for`, nombre de export y QR 2FA), documentados en el informe.

**Pendiente:** las cuatro tareas de producción de D-055 siguen bloqueadas; próximo paso posible: cabeceras de
seguridad HTTP (bajo), solo si el responsable lo autoriza.

---

## 2026-11-29 · Etapa 8 — cabeceras de seguridad HTTP (8.8)

**Decisión del responsable:** aprobó aplicar las cabeceras de seguridad HTTP propuestas en 8.6 ("Sí").
Sin autorización para publicar ni desplegar.

**Cambios:**

- `next.config.ts` añade `headers()` para `/:path*`: CSP, `nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy` y `Permissions-Policy`. La CSP permite scripts en línea y estilos de Next.js
  y del lienzo; bloquea objetos, framing y `base-uri` externo.
- Prueba nueva `tests/unit/security-headers.test.ts` (3 pruebas).
- Informe `docs/15_REVISION_SEGURIDAD_LOCAL_8_6.md` actualizado con el estado corregido.

**Hecho comprobado:**

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` / `npm run lint` | sin errores |
| `npm test` | 23 archivos / 140 pruebas |
| `npm run build` | correcto |
| `npm run test:e2e` | 5/5 |
| `curl -I /login` sobre `next start` | HTTP 200 con las cinco cabeceras presentes |

**Supuesto:** los hallazgos bajos restantes siguen sin aplicación: `x-forwarded-for` requiere una
decisión de producto; el QR 2FA usa contenido de origen confiable. El nombre de export se aplicó en 8.9.

**Pendiente:** tareas de producción de D-055 bloqueadas.

---

## 2026-11-29 · Etapa 8 — nombre seguro de exportación (8.9)

**Decisión del responsable:** aprobó sanear el nombre de archivo de exportación ("Sí"). Entrega
local reversible, sin publicación ni despliegue.

**Cambios:**

- `src/lib/report-export.ts` (nuevo): valida que `from`/`to` sean fechas ISO reales y construye
  `reporte-YYYY-MM-DD-YYYY-MM-DD.csv|pdf`, o devuelve `null`.
- `src/app/api/reports/export/route.ts` usa el nombre seguro; las fechas inválidas responden 400
  antes de consultar la base de datos.
- Prueba nueva `tests/unit/report-export.test.ts` (5 pruebas). Informe 8.6 actualizado.

**Hecho comprobado:**

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` / `npm run lint` | sin errores |
| `npm test` | 24 archivos / 145 pruebas |
| `npm run build` | correcto |
| `npm run test:e2e` | 5/5 |
| `curl` a `/api/reports/export` con `from=../../etc/passwd` | HTTP 400 `Fechas inválidas.` |

**Supuesto:** no se modifica la detección de IP antiabuso (depende de la configuración del proxy
inverso); el QR 2FA se mantiene por origen confiable.

**Pendiente:** tareas de producción de D-055 bloqueadas.

---

## 2026-11-29 · Etapa 8 — estudio de confianza del proxy (8.10)

**Pedido del responsable:** estudiar el ajuste de confianza para la IP antiabuso. Solo análisis;
no se modificó código ni se desplegó.

**Hecho comprobado (fuentes públicas y código versionado):**

- `src/lib/client-ip.ts` toma la primera IP de `x-forwarded-for`; esa posición es controlable por el
  cliente, por lo que el límite de 5 solicitudes/h de `0034` es eludible.
- Netlify garantiza `x-nf-client-connection-ip` (no `x-forwarded-for` ni `client-ip`) y conserva esa
  cabecera al pasar las peticiones a Functions; Cloudflare garantiza `cf-connecting-ip`.
- El impacto está acotado: solo reservas `pending`, huéspedes y email al hotel; nunca confirma ni cobra.

**Propuesta:** configurar `TRUSTED_IP_HEADER` por entorno, leer solo esa cabecera, validarla con
`net.isIP` y devolver `null` en local; fail-open monitorizado, sin tocar la RPC ni permisos.
Detalle, opciones y decisiones abiertas en `docs/16_ESTUDIO_CONFIANZA_PROXY.md`.

**Decisión en ese momento:** pendiente. El responsable debía elegir plataforma del piloto,
fail-open/fail-closed, IP en claro o HMAC, y si se añade rate-limit en el borde.

**Pendiente en ese momento:** implementación no autorizada todavía; D-055 bloquea producción.

---

## 2026-11-29 · Etapa 8 — IP antiabuso de confianza (8.11)

**Decisión del responsable:** aprobó la opción recomendada del estudio ("La recomendada"): Netlify +
`TRUSTED_IP_HEADER` + fail-open. Sin autorización para desplegar.

**Cambios:**

- `src/lib/client-ip-address.ts` (nuevo): lee solo la cabecera configurada, valida una única IP
  IPv4/IPv6 con `node:net.isIP` e ignora `x-forwarded-for`/`x-real-ip`.
- `src/lib/client-ip.ts` adapta `next/headers`; sin variable en local devuelve `null` (fail-open).
- `/api/health` expone `trustedIpHeaderConfigured` para monitorizar la configuración.
- `docs/13_DESPLIEGUE.md` y `netlify.toml` documentan `TRUSTED_IP_HEADER=x-nf-client-connection-ip`.
  Informes 8.6 y 8.10 actualizados. No se cambió la RPC `0034` ni permisos.
- Prueba nueva `tests/unit/client-ip.test.ts` (5 pruebas).

**Hecho comprobado:**

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` / `npm run lint` | sin errores |
| `npm test` | 25 archivos / 150 pruebas |
| `npm run build` | correcto |
| `npm run test:e2e` | 5/5 |
| `curl /api/health` sobre `next start` | `trustedIpHeaderConfigured:false` en local (sin variable) |

**Supuesto:** en Netlify la cabecera es fijada por el borde; debe confirmarse en el piloto con una
petición con `X-Forwarded-For` falso. Siguen sin aplicar HMAC de IP, fail-closed y rate-limit en borde.

**Pendiente:** verificación en plataforma cuando se autorice el despliegue; D-055 sigue bloqueado.

---

## 2026-11-29 · Etapa 8 — cierre de la etapa local (8.12)

**Pedido del responsable:** cerrar formalmente la Etapa 8 en modo local y dejar el piloto como tarea
futura autorizable.

**Hecho comprobado:**

- 8.0: `env:check` OK, `/api/health` 200 con `env:"staging"`, 123 pruebas y 5/5 E2E.
- 8.6: revisión de seguridad local sin hallazgos críticos/altos; M-01 y M-02 corregidos en 8.7.
- 8.8: cabeceras HTTP; 8.9: nombre seguro de exportación; 8.10: estudio del proxy; 8.11: IP
  antiabuso de confianza (`TRUSTED_IP_HEADER`, XFF ignorado, fail-open).
- Estado final: `npx tsc --noEmit` y `npm run lint` sin errores, `npm test` 25 archivos / 150 pruebas,
  `npm run build` correcto, `npm run test:e2e` 5/5, árbol de trabajo limpio y sin remote.
- Commits locales de la etapa: `ef409f6`, `9d4254c`, `8615c7b`, `9134d40`, `bec5368`, `cda590f`.
- No se publicó ni desplegó; no se activaron pagos ni envíos reales; no se usaron datos reales.

**Decisión:** D-061. Etapa 8 local cerrada; D-055 sigue vigente para cualquier tarea de producción.

**Supuesto:** la cabecera `x-nf-client-connection-ip` debe confirmarse en plataforma durante el piloto.
Siguen sin aplicar IP con HMAC, fail-closed y rate-limit en el borde.

**Pendiente:** piloto en Netlify con datos ficticios y sin integraciones reales, solo si el responsable
lo autoriza expresamente como tarea puntual.

---

## 2026-11-29 · Cierre de decisiones de producto del piloto (8.13)

**Pedido del responsable:** cerrar las decisiones D-08-01 a D-08-09 del plan de la Etapa 8.
Se hizo una pregunta por vez; no se ejecutó ninguna de las opciones elegidas.

**Decisiones confirmadas (D-062…D-070):**

| Decisión | Resolución |
|---|---|
| D-08-01 · Pagos | Mercado Pago en sandbox (sin cuenta ni cobros) |
| D-08-02 · Notificaciones | Resend para email; sin WhatsApp en el piloto |
| D-08-03 · Hosting/dominio | Netlify + subdominio gratuito; dominio propio después |
| D-08-04 · Supabase | Reutilizar staging con datos ficticios y `APP_ENV=staging` |
| D-08-05 · Migración | Sin migración en el piloto; altas ficticias manuales |
| D-08-06 · Monitoreo | Sentry gratuito más adelante; sin cuenta conectada |
| D-08-07 · CI | GitHub Actions en repo privado; remoto no creado |
| D-08-08 · Precio | Tarifa fija por hotel y mes; monto definido por cada hotel (D-071) |
| D-08-09 · Entrega | Borrador local de términos y manual de uso |

**Hecho comprobado:** actualizados `docs/12_PLAN_ETAPA_8_PILOTO.md` (§3),
`docs/14_CHECKLIST_ETAPA_8_LOCAL.md`, `DECISIONS.md` y `BACKLOG.md`. No se contactó a proveedores,
no se crearon cuentas, no se desplegó, no se cobró, no se enviaron emails reales, no se usaron datos
reales y no se creó el remoto. No hubo cambios de código.

**Supuesto:** las preferencias quedan registradas, pero no autorizan su ejecución; D-055 sigue vigente.

**Pendiente:** la autorización puntual para desplegar el piloto en Netlify.

---

## 2026-11-29 · Aclaración del precio mensual (8.14)

**Decisión del responsable:** el monto de la tarifa mensual **lo ponen los hoteles**, no la plataforma;
están armando el sistema completo. Con esto D-08-08 queda cerrado (D-069 + D-071) y no hay un valor
global pendiente.

**Hecho comprobado:** actualizados `DECISIONS.md`, `docs/12_PLAN_ETAPA_8_PILOTO.md`,
`docs/14_CHECKLIST_ETAPA_8_LOCAL.md`, `BACKLOG.md` y esta entrada. Sin cambios de código.

**Supuesto:** la aclaración es comercial; **no** implica que ya exista un campo de precio por hotel en
la base de datos ni que se vaya a cobrar algo. D-055 sigue vigente.

**Pregunta abierta:** ¿debe el sistema guardar y mostrar ese monto por hotel (nueva tarea local
reversible: campo en ajustes, sin cobros), o queda solo como acuerdo comercial externo?


---

## 2026-11-29 · Borradores de términos y manual de uso (8.15)

**Pedido del responsable:** seguir con lo pactado (D-070): preparar en local el borrador de términos y el manual de uso.

**Hecho comprobado:**

- `docs/17_TERMINOS_BORRADOR.md`: borrador no aprobado, con campos pendientes y advertencia de que no es asesoramiento legal. No enviado ni firmado.
- `docs/18_MANUAL_USO.md`: basado en el código versionado; cubre acceso, administración, configuración inicial, operación diaria, editor web, reportes, seguridad, límites actuales y problemas frecuentes.
- Inventario de módulos revisado solo en lectura. No se contactó a terceros; no se desplegó, cobró ni envió nada. Sin cambios de código.

**Decisión:** D-070 ejecutado como tarea local reversible; D-055 sigue vigente para producción.

**Supuesto:** ambos textos son base de trabajo y requieren revisión del responsable o su asesoría antes de uso real.

**Pendiente:** revisión de los borradores y, si se autoriza, despliegue del piloto en Netlify.


---

## 2026-11-29 · Auditoría general del proyecto (8.16)

**Pedido del responsable:** análisis y auditoría de todo lo trabajado hasta ahora.

**Hecho comprobado:**

- `docs/19_AUDITORIA_GENERAL.md`: informe interno con alcance, evidencia, fortalezas y hallazgos de seguridad, documentación y QA. No es certificación externa.
- Tres revisiones paralelas de solo lectura más re-verificación local: `tsc`, lint, `npm test` (25 archivos / 150 pruebas), `npm run build` y `npm run test:e2e` (5/5). Todo pasa; árbol limpio; 110 commits; sin remote; 36 migraciones.
- Seguridad: sin críticos; 6 riesgos altos (S-01…S-06) y 5 medios/bajos (S-07…S-11). Documentación: 3 altos, 9 medios y 6 bajos. QA: 3 altos, 7 medios y 5 bajos.
- No se modificó código de aplicación, no se desplegó, no se cobró, no se enviaron emails ni se usaron datos reales.

**Decisión:** la auditoría es informativa; no crea ni modifica decisiones. D-055 sigue vigente.

**Propuesta:** bloque P0 antes del piloto: RPCs y 2FA, límites de reportes y alineación de `README`/`docs/12`.

**Supuesto:** los hallazgos S-01…S-11 son análisis estático y de tests locales; su corrección puede requerir migración `0037` y autorización explícita.

**Pendiente:** respuesta del responsable sobre las cinco preguntas abiertas de `docs/19`.


---

## 2026-11-29 · Endurecimiento de RPCs: S-01…S-04 (8.17)

**Pedido del responsable:** autorizó el bloque P0 de la auditoría con «SI». Se ejecuta primero el lote de RPCs; 2FA, límites de reportes y documentación quedan para los siguientes pasos.

**Hecho comprobado:**

- Migración `0037_rpc_hardening.sql`: `create_web_booking` ya no acepta `p_ip` y deriva la IP de `request.headers` mediante la nueva función `trusted_ip_from_headers()`; ignora `x-forwarded-for`. La app reenvía la cabecera de confianza desde el servidor.
- `booking_balance` y `room_occupancy` verifican hotel y permiso; `expire_pending_bookings()` quedó restringido a tareas programadas y se añadió `expire_pending_bookings_for_hotel(uuid)` para el panel.
- Cambios en `src/lib/client-ip-address.ts`, `src/lib/client-ip.ts`, `src/lib/supabase/anon.ts`, `src/app/h/[slug]/actions.ts`, el listado de reservas y `scripts/pg-cron-setup.sql`.
- Nuevas pruebas: firma sin `p_ip`, XFF falso ignorado, balances y ocupación entre hoteles denegados, vencimiento global denegado. `npm test`: 25 archivos / **157 pruebas** OK; `tsc`, lint, build y E2E 5/5 OK.
- Sin despliegue, cobros, envíos reales ni datos reales.

**Decisión:** D-072 registra la autorización y el matiz a D-060. D-055 sigue vigente para producción.

**Supuesto configurable:** la base usa `x-nf-client-connection-ip` por defecto; en otra plataforma debe configurarse `app.trusted_ip_header`. Sin cabecera se mantiene fail-open monitorizado, según D-060.

**Pendiente:** S-05/S-06 (2FA), S-07 (rangos de reportes) y A1/A2 (README y `docs/12`).


---

## 2026-11-30 · 2FA obligatoria y reautenticación: S-05/S-06 (8.18)

**Pedido del responsable:** continuar el bloque P0. Se aplica el supuesto de 2FA obligatoria para administradores.

**Hecho comprobado:**

- `src/lib/auth/mfa-policy.ts`: política pura (administrador de plataforma, `hotel_admin`, factor pendiente o ausente) con pruebas unitarias.
- `requireSession` verifica el nivel AAL además del layout: las server actions y rutas API ya no dependen solo del render. Si falta el desafío redirige a `/mfa`; si falta el factor, a `/account/security?requerido=1`.
- `/account/security` se movió fuera del layout del panel para que un administrador sin factor pueda enrolarse sin un bucle de redirección. La URL se conserva.
- Desactivar 2FA ahora pide un código TOTP vigente (`challenge` + `verify`) antes de `unenroll`.
- E2E: la cuenta dueña se limpia en `globalSetup`, se enrola desde la UI con TOTP y se comprueba que el panel la obligó; la recepción no recibe esa exigencia. `npm test`: 26 archivos / **166 pruebas**; `tsc`, lint, build y E2E 5/5 OK.
- Sin despliegue, cobros, envíos reales ni datos reales.

**Decisión:** D-073 fija el alcance de la obligatoriedad (administradores) y la reautenticación para desactivar.

**Pendiente:** S-07 (rangos de reportes) y A1/A2 (README y `docs/12`).


---

## 2026-11-30 · Límite de rango en reportes: S-07 (8.19)

**Pedido del responsable:** continuar el bloque P0 con el límite de reportes.

**Hecho comprobado:**

- Migración `0038_report_range.sql`: nueva `assert_report_range(date, date)` y las cuatro RPC de reportes la ejecutan. Rechaza fechas nulas, `from > to` y más de 366 días inclusive.
- `src/lib/report-range.ts`: misma regla en TypeScript; `fetchReportData` la aplica como defensa adicional.
- API de exportación: responde HTTP 400 con mensaje antes de consultar; la pantalla avisa y usa los últimos 7 días si el rango pedido no es válido.
- Pruebas: unitarias del rango (incluye borde de 366 días) y de base (borde válido, 367 días y fechas invertidas). `npm test`: 27 archivos / **175 pruebas**; `tsc`, lint, build y E2E 5/5 OK.
- Sin despliegue, cobros, envíos reales ni datos reales.

**Decisión:** D-074 fija el máximo de 366 días y los tres puntos de validación.

**Pendiente:** A1/A2 (alinear `README.md` y `docs/12_PLAN_ETAPA_8_PILOTO.md` con D-055…D-074).


---

## 2026-11-30 · Alineación documental: A1/A2 (8.20)

**Pedido del responsable:** continuar con la alineación de README y del plan de la Etapa 8.

**Hecho comprobado:**

- `README.md`: estado de la Etapa 8 como **cerrada solo en local**, 38 migraciones y 175 pruebas; se quitó el “próximo paso” obsoleto que volvía a la Etapa 2. Se enlazaron `docs/12` y `docs/19`.
- `docs/12_PLAN_ETAPA_8_PILOTO.md`: el piloto real y la producción quedan explícitamente **no autorizados**; D-065 reutiliza staging con datos ficticios; las tareas 8.1–8.8 pasan a “futuras, requieren autorización”; se registran D-072…D-074 y las decisiones aún abiertas.
- `BACKLOG.md`: P0 completo, incluido A1/A2; migraciones y pruebas actualizadas.
- Sin cambios de código, sin publicación, sin cuentas, sin cobros, sin envíos y sin datos reales.

**Verificación:** revisión de contradicciones contra D-055…D-074; `git diff --check`.

**Pendiente:** decidir si se autoriza el bloque P1/P2 de `docs/19_AUDITORIA_GENERAL.md`; el piloto sigue bloqueado.


---

## 2026-11-30 · Base de pruebas reproducible: P1.2 (8.21)

**Pedido del responsable:** continuar con el bloque P1 de la auditoría.

**Hecho comprobado:**

- `vitest.config.mts` quedó solo para unitarias (sin PostgreSQL); `vitest.db.config.mts` arranca la base efímera y corre en serie. `npm test` ejecuta ambas suites.
- El PostgreSQL embebido elige un puerto libre en runtime; `TEST_PG_PORT` permite forzarlo. `tests/db/helpers.ts` ya no cae a un puerto fijo: exige `TEST_DATABASE_URL`.
- `npm run test:e2e` encadena `npm run build`; el `globalSetup` E2E falla con mensaje claro si faltan `.env.local`/variables, el hotel demo o las cuentas demo, y ya no omite errores de limpieza.
- El servidor E2E no reutiliza una instancia vieja y admite `E2E_PORT`.
- Verificación: `tsc`, lint, **27 archivos / 175 pruebas** y E2E **5/5** con build previo. Sin despliegue ni datos reales.

**Pendiente:** P1.1 (cobertura y E2E del editor) y P1.3 (registrar bloques → lienzo y corregir `docs/14`).


---

## 2026-11-30 · Cobertura y E2E del editor: P1.1 (8.22)

**Pedido del responsable:** continuar con el bloque P1 de la auditoría.

**Hecho comprobado:**

- Se extrajo la lógica pura del editor a `src/lib/editor-history.ts` y `src/lib/canvas-geometry.ts`; `editor.tsx` y `canvas-editor.tsx` la consumen sin cambiar la UI. `continuousKey` ahora ignora copias estructuralmente iguales en vez de generar una clave vacía.
- Cobertura medible: `@vitest/coverage-v8`, script `npm run test:coverage` y umbrales sobre los módulos puros del editor. Resultado: **100% sentencias/funciones/líneas y 95,12% ramas**.
- Nuevas unitarias de historial, duplicado de objetos, geometría de trazos/nodos y unidades. `npm test`: **31 archivos / 207 pruebas** (83 unitarias + 124 de base).
- E2E `e2e/editor.spec.ts`: cuenta `content`, crear texto, deshacer/rehacer, bloquear y comprobar que Supr no borra, trazo libre con modo nodos, guardar borrador, publicar cambios y verificar el texto en `/h/demo-giraldilla`.
- `e2e/global-setup.ts` guarda y restaura borrador, publicado y flag del hotel demo al terminar la suite. Se añadieron solo atributos de prueba (`data-testid`, `data-canvas-object`).
- Verificación: `tsc`, lint, build, `npm test` y `npm run test:e2e` **6/6**. Sin despliegue, cobros, envíos reales ni datos reales.

**Decisión:** D-075 registra el alcance de la cobertura y la restauración automática del sitio demo.

**Pendiente:** P1.3 (registrar formalmente bloques → lienzo y corregir `docs/14_CHECKLIST_ETAPA_8_LOCAL.md`).


---

## 2026-11-30 · Alcance del editor y checklist local: P1.3 (8.23)

**Pedido del responsable:** continuar con el bloque P1 de la auditoría ("ok" a la propuesta de P1.3).

**Hecho comprobado:**

- D-076 registra formalmente el reemplazo del editor de bloques pre-armados (Etapa 5) por el **lienzo único** `{ theme, canvas }`, con su impacto: un idioma por objeto de texto, widget de reserva bilingüe por cookie y migración `0026` como historia.
- Se detectó un pendiente real del cambio de alcance: `src/app/h/[slug]/actions.ts` todavía busca el bloque `contact` legado para el aviso por email al establecimiento. No afecta la reserva ni el render público; queda registrado para corregir antes de activar envíos reales (tarea 8.4).
- `docs/14_CHECKLIST_ETAPA_8_LOCAL.md` actualizado: 38 migraciones (`0001`…`0038`), **31 archivos / 207 pruebas** (83 unitarias + 124 de base), cobertura del editor 100% líneas/funciones y 95,12% ramas, E2E **6/6**, puertos `TEST_PG_PORT` y `E2E_PORT`, árbol limpio.
- `docs/04` corregido en comandos y cifras; `docs/07`, `docs/08` y `docs/11` marcados como registro histórico; `docs/12`, `BACKLOG.md`, `README.md` y `docs/19` alineados con D-076.
- `npm run env:check`: 4/4 variables correctas, sin imprimir valores. Sin despliegue, cobros, envíos reales ni datos reales.

**Decisión:** D-076. El P1 de la auditoría queda cerrado; solo siguen abiertos los hallazgos P2.

**Pendiente:** corregir el aviso por email del sitio antes de la tarea 8.4 y, si se autoriza, abordar P2.

---

## 2026-11-30 · Aviso por email desde el lienzo (8.24)

**Pedido del responsable:** corregir el aviso por email de la solicitud web para que use el contenido del lienzo actual y no el bloque `contact` legado.

**Hecho comprobado:**

- Nuevo `src/lib/website-contact.ts`: extrae el primer email válido de los objetos de texto del lienzo publicado, en minúsculas y con tolerancia a contenido ausente o malformado. No lee `blocks`.
- `src/app/h/[slug]/actions.ts` usa ese helper para el aviso al establecimiento. Si no hay email en el lienzo, no envía aviso; la reserva no se ve afectada.
- 5 unitarias nuevas: email en el lienzo, objetos que no son texto, bloque `contact` legado ignorado, contenido malformado y orden/puntuación.
- Verificación contra el contenido publicado real del hotel demo: el lienzo tiene 3 objetos de texto y devuelve `hola@lagiraldilla.local`.
- `npm test`: **32 archivos / 212 pruebas** (88 unitarias + 124 de base). `tsc`, lint, build y E2E **6/6** OK.
- `EMAIL_ENABLED` nulo y sin `RESEND_API_KEY`: el E2E de reserva web no envió emails reales. Sin despliegue ni datos reales.

**Decisión:** D-077. `docs/12`, `docs/14`, `docs/19`, `BACKLOG.md`, `README.md` y `docs/04` actualizados.

**Pendiente:** antes de la tarea 8.4, verificar remitente y dominio autorizado en Resend. El piloto sigue bloqueado por D-055.

---

## 2026-11-30 · Bloque P2 de la auditoría y saneamiento documental (8.25)

**Pedido del responsable:** "terminemos todo así puedo ver con qué seguimos", interpretado como cerrar
todo lo pendiente que sea local y reversible. No se autorizó piloto, producción, envíos reales ni
cobros.

**Hecho comprobado:**

- **S-08:** nuevo `src/lib/slug.ts` con el patrón de la BD (2–63 caracteres) y validación en
  `src/app/h/[slug]/actions.ts` antes del honeypot y de cualquier `redirect`. Un `slug` manipulado
  ya no puede convertirse en una ruta externa ni en un `?error` fuera del hotel.
- **S-09:** `src/app/api/upload/route.ts` llama a `requirePermission(hotelId, "website", "edit")`
  justo después de leer `hotelId`, antes de comprobar el archivo y de `validateImage`.
- **S-10:** `src/lib/ical.ts` normaliza CR/LF y escapa también el `UID`, además de `;`, `,` y `\`.
- **S-11:** nuevo `src/lib/trusted-ip-env.ts` y aviso en `scripts/check-env.ts`. No cuenta en el
  4/4 obligatorio y no bloquea: en producción solo recuerda que debe verificarse la cabecera
  garantizada por la plataforma; `x-forwarded-for` y `x-real-ip` se marcan como no confiables.
- **B1-B6:** banners históricos en `docs/05`, `06`, `09` y `10`; series `P-001` (propuestas) y
  `P-01` (pendientes técnicos) diferenciadas en `DECISIONS.md` y `docs/11`; shadcn/ui marcado como
  **no instalado** en `docs/01` y P-001; redacción «en ese momento» corregida en `docs/15`;
  `pg_cron` matizado en `docs/17` y `docs/12`; hostname de staging y contraseña demo señalados
  como entorno de desarrollo / credencial ficticia en `docs/04`.
- Nuevas unitarias: `slug.test.ts` (2), `ical.test.ts` (3) y `trusted-ip-env.test.ts` (3): **8
  pruebas**. `npm test`: **35 archivos / 220 pruebas** (96 unitarias + 124 de base).
- Verificación completa: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build` y
  `npm run test:e2e` **6/6**. Sin despliegue, cobros, envíos reales, cuentas nuevas ni datos reales.

**Decisión:** D-078. `env:check` trata `TRUSTED_IP_HEADER` como aviso opcional; no se impone
obligatoriedad en producción sin una decisión explícita.

**Pendiente:** verificar la cabecera en la plataforma al desplegar, remitente/dominio de Resend,
HMAC/fail-closed/rate-limit en el borde, extender 2FA a otros roles, campo de monto mensual por
hotel (D-071) y elegir una tarea de `docs/12` §4.2 para autorizar el piloto.

---

## 2026-11-30 · Observaciones QA bajas finales (8.26)

**Pedido del responsable:** cerrar también lo pendiente local que no estaba incluido en el bloque P2.

**Hecho comprobado:**

- `src/lib/env-keys.ts` decodifica el payload JWT de las claves legacy y comprueba el `role`:
  `anon` solo sirve para la clave pública y `service_role` solo para la de servicio. Los prefijos
  nuevos (`sb_publishable_`, `sb_secret_`) siguen siendo válidos. `scripts/check-env.ts` usa este
  helper y actualiza las pistas sin mostrar valores.
- `e2e/public.spec.ts` exige ahora el encabezado «Página no encontrada» para el hotel no publicado,
  además de comprobar que no aparece su contenido.
- La contraseña `Demo1234!` quedó marcada como credencial ficticia de staging en `scripts/seed-demo.ts`,
  `scripts/mfa-smoke.ts` y `scripts/verify-staging.ts`, además de `docs/04`.
- Q-B3 no aparece ya como contradicción en los documentos vigentes. Q-B1 solo queda en su parte
  remota: no hay ejecución de CI; el E2E local existe y pasa.
- 3 unitarias nuevas (`env-keys.test.ts`). `npm test`: **36 archivos / 223 pruebas** (99 unitarias +
  124 de base). `tsc`, lint, `env:check` (4/4 + aviso opcional), build y E2E **6/6** OK.
- Sin despliegue, remoto, cuentas, cobros, envíos reales ni datos reales.

**Decisión:** D-079. Las credenciales legacy se validan por `role`; no se crea ni modifica ninguna clave.

**Pendiente:** únicamente tareas que requieren autorización explícita: CI remoto, verificación de
`TRUSTED_IP_HEADER` en plataforma, Resend real, HMAC/fail-closed/rate-limit en borde, 2FA para otros
roles, campo de monto mensual y cualquier tarea de piloto/producción del plan 8.

---

## 2026-12-01 · 2FA desactivada en local/staging (8.27)

**Pedido del responsable:** "Vamos a desactivarlo por ahora, agreguemos esa opción cuando esté en
producción", después de no tener el código TOTP disponible para entrar.

**Hecho comprobado:**

- `src/lib/auth/mfa-policy.ts` define `MFA_ENFORCEMENT_ENABLED = false` y `mfaRequirement` devuelve
  siempre `"ok"` con ese valor. La lógica anterior queda intacta detrás del tercer parámetro para
  reactivarla en producción sin reescribirla.
- El layout del panel y `requireSession` ya no redirigen a `/mfa` ni a `/account/security`, pero
  esas rutas siguen funcionando: `/account/security` permite enrolar/verificar/desactivar TOTP y
  `/mfa` permite completar un desafío manual si el usuario quiere usarlo.
- Pruebas: los casos «requerimiento desactivado» y «si se reactiva» están separados. `npm test`:
  **36 archivos / 225 pruebas** (101 unitarias + 124 de base).
- E2E adaptado: la dueña entra sin enrolar (`enrolledMfa === false`) y `scripts/mfa-smoke.ts`
  comprueba login sin exigencia más desafío manual opcional. `tsc`, lint, build y E2E **6/6** OK.
- Sin producción, despliegue, cuentas, cobros ni envíos reales. El servidor local sigue en `3000`.

**Decisión:** D-080 matiza D-073. La obligatoriedad de 2FA se reactiva solo en una tarea de
producción aprobada; en local/staging TOTP es opcional.

**Pendiente:** decidir el alcance de 2FA en producción y, si se autoriza, reactivar
`MFA_ENFORCEMENT_ENABLED` con su evidencia. El resto de tareas externas sigue igual.

---

## 2026-12-01 · Plantillas web de página completa (8.28)

**Pedido del responsable:** "procede a modificar esas plantillas por páginas completas", después de
pedir referencias de webs de hoteles y evaluar carrusel/GIF como opcionales.

**Hecho comprobado:**

- `src/lib/site-templates.ts` reescribe las 4 plantillas existentes como landing completa:
  - **Clásico laguna:** hero con overlay, bienvenida, 3 imágenes, habitaciones, experiencias,
    reserva + contacto y pie.
  - **Minimal:** hero centrado, esencia, 3 servicios, reserva centrada, contacto y pie.
  - **Galería:** cabecera oscura, grilla 2×2, detalles, reserva + contacto + imagen lateral y pie.
  - **Editorial:** retrato lateral, relato con serif, experiencias, reserva + contacto y pie.
- Se mantiene el esquema `{ theme, canvas }`, los tipos `text/image/booking/shape/path` y el render
  actual. No se agregan dependencias ni se toca la base de datos.
- Fotos: marcadores ficticios de `picsum.photos`; no se copiaron fotos, textos ni marcas de las
  referencias (Vesper, Hotel d'Angleterre, HotelTechReport). Se registra en A-15.
- Test nuevo en `tests/unit/website-schema.test.ts`: ids únicos, altura mínima de página, al menos 3
  imágenes, reserva, contacto y todos los objetos dentro del lienzo.
- Verificación: `tsc`, lint, build, `npm test` **36 archivos / 226 pruebas** (102 unitarias + 124 de
  base) y E2E **6/6**. Sin despliegue ni publicación.

**Decisión:** D-081 amplía las plantillas a página completa. Carrusel de fotos y GIF quedan como
paso separado para no mezclar un cambio de esquema/render en esta entrega.

**Pendiente:** si el responsable lo autoriza, agregar carrusel opcional y/o soporte explícito de GIF;
también revisar la adaptación mobile del lienzo (hoy escala proporcionalmente).

---

## 2026-12-01 — Carrusel opcional y GIF en el editor (8.29)

**Pedido del responsable:** "Ok continua" sobre la alternativa de agregar un carrusel de fotos
opcional y/o soporte de GIF.

**Hecho comprobado:**

- `CanvasObject` incorpora el tipo `carousel` con `images: { url, alt }[]` (1–12 fotos). El esquema
  Zod valida URL segura, máximo 12 y al menos una foto; los tests cubren aceptación, carrusel vacío,
  URL `javascript:` y exceso de fotos.
- El editor agrega el objeto desde **+ Carrusel**, con 3 fotos ficticias. El panel Propiedades permite
  editar URL y texto alternativo, subir un archivo y agregar/quitar fotos (mínimo 1, máximo 12).
- El sitio público monta `SiteCarousel` (cliente): navegación manual con flechas y puntos, sin
  autoplay, con `alt`, `aria-label`, `aria-current` y aviso `aria-live`. No hay dependencias nuevas.
- Los GIF animados ya estaban permitidos por `src/lib/image-upload.ts` (MIME, extensión y bytes
  mágicos) y se renderizan como `<img>`; no se crea un tipo de objeto separado.
- Se corrigió `TemplatePreview`: ahora dibuja imágenes, carruseles y formas, y ya no rotula las bandas
  de las plantillas como "Reservas".
- E2E del editor agrega un carrusel, suma una foto y verifica la región "Galería de fotos" en el sitio
  publicado; la suite restaura el sitio demo.
- Verificación: `tsc`, lint, build, `npm test` **36 archivos / 230 pruebas** (106 unitarias + 124 de
  base) y E2E **6/6**. Sin despliegue ni publicación real.

**Decisión:** D-082. El carrusel es un objeto opcional del lienzo, manual y sin autoplay; GIF se
mantiene como imagen admitida.

**Pendiente:** revisar la adaptación mobile del lienzo; el resto de tareas externas sigue bloqueado
por D-055.

---

## 2026-12-01 — Vista previa en pestaña y estilos de carrusel (8.30)

**Pedido del responsable:** "Necesitaria un preview. Que me abra otra pestaña para poder ir viendo
como va la pagina web. Tambien, agregar otros estilos de carrusel".

**Hecho comprobado:**

- El editor suma **Vista previa**: abre `/preview/[hotelId]` en otra pestaña. La ruta exige sesión y
  permiso `website.edit`; no expone el borrador a visitantes ni requiere publicarlo.
- El preview recibe el borrador por `BroadcastChannel` (`src/lib/site-preview.ts`) y se actualiza en
  vivo mientras se edita. Si se abre sin el editor, muestra el último borrador guardado. Permite
  alternar **Escritorio/Celular**. El formulario de reserva se dibuja como maqueta visual y no envía
  solicitudes.
- `src/components/site-visual.tsx` concentra el render del lienzo y lo comparten la web pública y el
  preview; el widget real de reserva se inyecta solo en el sitio público. `SiteCarousel` se movió a
  `src/components/site-carousel.tsx`.
- El carrusel suma tres estilos en `carouselStyle`: **Fundido**, **Deslizamiento** y **Miniaturas**.
  El editor los elige en Propiedades; los datos viejos sin campo caen en Fundido. El esquema Zod
  rechaza estilos desconocidos.
- E2E del editor abre el preview, comprueba el texto y el carrusel en vivo, publica y verifica el
  estilo Deslizamiento en `/h/demo-giraldilla`.
- Verificación: `tsc`, lint, build, `npm test` **36 archivos / 231 pruebas** (107 unitarias + 124 de
  base) y E2E **6/6**. Sin despliegue, publicación real ni cambios de infraestructura.

**Decisión:** D-083. La vista previa es de solo lectura y trabaja sobre el borrador; los estilos de
carrusel son opcionales y compatibles con datos existentes.

**Pendiente:** revisar la adaptación mobile del lienzo (hoy escala proporcionalmente). Las tareas de
producción, pilotos reales, cobros, envíos y servicios externos siguen bloqueadas por D-055.

---

## 2026-12-01 · Asistente de contenido y diseño local (8.31)

**Pedido del responsable:** "Mock local completo" sobre la propuesta de un asistente IA estilo Adobe,
empezando por contenido y diseño (no por edición generativa de imágenes).

**Hecho comprobado:**

- `src/lib/site-assistant.ts` concentra un motor **determinista** y puro: recibe el borrador y una
  acción, y devuelve una propuesta con el contenido completo ya modificado, sin tocar el original.
  Seis acciones de texto (mejorar redacción, acortar, ampliar, tono cercano, título, llamado a la
  acción) y cuatro de diseño (paleta, jerarquía tipográfica, márgenes parejos, contraste WCAG).
- La pestaña **✨ Asistente IA** del editor muestra el texto seleccionado, agrupa las acciones y arma
  una **propuesta revisable** con antes/después. Se aplica como un único paso de historial (Ctrl+Z) y
  se invalida si el borrador cambió mientras estaba abierta. No guarda ni publica por su cuenta.
- Sin red, sin API, sin claves y sin costos. `AI_ENABLED` / `AI_PROVIDER=mock` en `src/lib/env.ts`:
  sin definir queda activo en desarrollo/staging y apagado en la build de producción; cualquier otro
  proveedor deja el panel oculto hasta integrarlo con autorización.
- `.env.example`, `README.md`, `DECISIONS.md` (D-084), `ASSUMPTIONS.md` (A-17), `docs/04`, `docs/12`,
  `docs/14` y `docs/18` quedaron alineados.
- Pruebas nuevas: `tests/unit/site-assistant.test.ts` (21) y `tests/unit/ai-flags.test.ts` (5).
  E2E del editor: crea un texto, abre el asistente, mejora la redacción, aplica y deshace.
- Verificación: `tsc`, lint, build, `npm test` **38 archivos / 257 pruebas** (133 unitarias + 124 de
  base) y E2E **7/7**. Sin despliegue, publicación real ni cambios de infraestructura.

**Decisión:** D-084. El asistente es una demostración local reversible; un proveedor real sigue
bloqueado por autorización, presupuesto y credenciales.

**Pendiente:** elegir proveedor y presupuesto para IA si se quiere integrar de verdad (primero en
staging, con datos ficticios); el resto de tareas externas sigue bloqueado por D-055.

---

## 2026-12-06 · IA real en staging con OpenAI (8.32)

**Pedido del responsable:** retomar la IA real en staging, con proveedor **OpenAI** y **sin clave por
ahora** (implementar y probar sin llamadas reales ni gasto).

**Hecho comprobado:**

- `src/lib/ai/text-provider.ts`: adaptador server-side para OpenAI (`/chat/completions`) con modelo
  configurable, timeout, límite de entrada (1.500) y salida (2.000 caracteres), validación Zod de la
  respuesta y limpieza de comillas/cercas. Traduce fallas a códigos estables (`unconfigured`,
  `unauthorized`, `rate_limit`, `timeout`, `upstream`, `invalid_response`).
- `POST /api/assist`: exige sesión y permiso `website.edit`, valida el pedido, aplica un límite en
  memoria de **20 pedidos cada 5 minutos por usuario/hotel** y llama al proveedor solo si hay clave.
  No guarda el texto ni el borrador; registra únicamente acción, modelo, caracteres y duración.
- El panel del editor usa IA real para las **acciones de texto** cuando `AI_PROVIDER=openai` y hay
  `AI_API_KEY`; el **diseño** sigue calculándose localmente. Ante falta de clave, error o timeout,
  cae al motor local y lo avisa. La propuesta se sigue aplicando como un solo paso de deshacer.
- Flags nuevos en `src/lib/env.ts`: `AI_PROVIDER=mock|openai`, `AI_API_KEY` (solo servidor),
  `AI_MODEL` (por defecto `gpt-4.1-mini`), `AI_TIMEOUT_MS` (1–30 s) y `AI_BASE_URL` opcional para
  gateways compatibles. `aiAssistantMode()` decide la etiqueta “IA real” o “Asistente local”.
- Pruebas nuevas: `tests/unit/ai-provider.test.ts` (8, con `fetch` simulado, sin red) y
  `tests/unit/ai-rate-limit.test.ts` (2); `tests/unit/ai-flags.test.ts` ampliado a 7.
- Verificación: `tsc`, lint, build, `npm test` **40 archivos / 269 pruebas** (145 unitarias + 124 de
  base) y E2E **7/7**. Sin clave cargada, sin llamadas reales y sin gasto.

**Decisión:** D-085. La IA real queda detrás de flags, con fallback local; el límite en memoria, el
presupuesto y la auditoría de costo son requisitos antes de producción.

**Pendiente:** cargar una clave de staging (fuera del repo) y hacer una prueba real mínima con datos
ficticios cuando el responsable lo autorice. Reemplazar el límite en memoria por un almacén
compartido antes de producción. El resto de tareas externas sigue bloqueado por D-055.

---

## 2026-12-07 · Cierre de pendientes locales (8.33)

**Pedido del responsable:** cerrar todos los pendientes locales antes de la producción.

**Hecho comprobado (cinco pendientes):**

- **Tarifa mensual por hotel (D-071 → D-088):** migración `0039_billing.sql` con `set_hotel_billing`
  (`settings.manage`, centavos ARS, `monthly_fee_cents` en `hotels.settings`, auditoría); sección
  **Facturación** en `/settings` para definirlo o dejarlo sin definir. 4 pruebas de base nuevas.
- **2FA reactivable (D-080):** `mfaEnforcementEnabled()` ahora lee `MFA_ENFORCEMENT_ENABLED` del
  entorno, así en producción basta poner `=true` sin tocar código. Prueba unitaria nueva.
- **Auditoría de costo de IA (D-089):** `POST /api/assist` registra el uso en `audit_log`
  (`action = 'ai_assist'`, detalle sin texto) con la clave de servicio; un fallo de auditoría no
  rompe la respuesta. El límite compartido queda como requisito de producción.
- **IP de confianza (D-060 → D-087):** firma HMAC-SHA256 (hex) opcional
  (`TRUSTED_IP_HMAC_SECRET`/`TRUSTED_IP_HMAC_HEADER`) y toggle fail-closed (`TRUSTED_IP_REQUIRED`);
  `getClientIp` devuelve IP + firma y `submitWebBooking` rechaza sin IP verificada cuando se exige.
  3 pruebas unitarias nuevas. El rate-limit en borde queda como tarea externa.
- **Mobile del lienzo (D-086):** `SiteVisual` reacomoda el lienzo en una sola columna por debajo de
  640 px (textos legibles con mínimo 13 px, imágenes/carrusel/formas/trazos proporcionales, orden por
  `y`). El editor y el escritorio no cambian.

**Verificación:** `tsc`, lint, build, `npm test` **41 archivos / 277 pruebas** (149 unitarias + 128 de
base) y E2E **7/7**. Migración `0039` aplicada en staging. Sin claves nuevas, sin llamadas reales ni
gastos, sin despliegue.

**Decisiones:** D-086, D-087, D-088, D-089. Supuestos A-19 y A-20.

**Pendiente:** la producción sigue bloqueada por D-055 y requiere, tarea por tarea, autorización +
credenciales (despliegue, datos reales con revisión legal, pagos, email, dominio, monitoreo, CI).

---

## 2026-12-07 · Migración a Cloudflare Workers (8.34)

**Pedido del responsable:** usar **Cloudflare** para sacar el sitio por internet; arrancar la
migración de compatibilidad (sin desplegar).

**Hecho comprobado:**

- **D-090:** hosting elegido Cloudflare Workers vía `@opennextjs/cloudflare` (OpenNext), matiza D-064.
- Se quitó `node:net` del validador de IP: `src/lib/client-ip-address.ts` ahora usa `isValidIpLiteral`
  (IPv4/IPv6 propios), que corre igual en Node y en Workers. 1 prueba unitaria nueva.
- Instalado `@opennextjs/cloudflare` (devDependency, versión exacta **1.20.20**); creados
  `open-next.config.ts` y `wrangler.jsonc` (`nodejs_compat_v2`); `.gitignore` cubre `.open-next`,
  `.wrangler`, `.dev.vars`; `eslint.config.mjs` ignora la salida generada.
- **`npx opennextjs-cloudflare build` pasa** y genera `.open-next/worker.js`. Advertencias (no
  bloquean): Node middleware (`src/proxy.ts`) experimental, Cache Components no totalmente soportados
  en Cloudflare (PR #1318) y Windows (OpenNext recomienda WSL).
- **PDF (decisión "CSV primero, PDF después"):** nueva flag `REPORT_PDF_ENABLED` (por defecto `true`);
  con `false`, `/api/reports/export?format=pdf` responde 501 con aviso y la pantalla de Reportes oculta
  el botón PDF (queda solo CSV).

**Verificación:** `tsc`, lint, build, `npm test` **41 archivos / 278 pruebas** (150 unitarias + 128 de
base) y E2E **7/7**. Sin desplegar, sin crear cuenta ni dominio.

**Pendiente:** smoke de runtime local con `wrangler dev` (proxy, `/api/health`, login, reserva web),
revisar el tamaño del bundle del Worker (límite 3 MiB) y resolver el PDF en un Worker/function Node
aparte. El despliegue sigue bloqueado por D-055.

---

## 2026-12-07 · Smoke de runtime en Workers (8.35)

**Pedido del responsable:** "Si continua" — verificar en local que la app corre en el runtime de
Cloudflare Workers, sin publicar.

**Hecho comprobado:**

- Se instaló `wrangler` (devDependency, versión exacta) y se preparó `.dev.vars` local (gitignored)
  con las variables de Supabase.
- **Primer smoke:** `/api/health` 200 y `/api/assist` 401 funcionaron, pero las páginas SSR (`/`,
  `/login`, `/h/...`) colgaban y daban **500**. El log del worker mostró el motivo: Cache Components
  usa `setTimeout()` de una forma que el runtime de Workers no soporta (PR #1318).
- **Causa resuelta:** se desactivaron `cacheComponents` y `partialPrefetching` en `next.config.ts` y
  se quitó `export const instant = false` de **18 páginas** (esa directiva requiere Cache Components).
  Son optimizaciones de rendimiento, no funcionales.
- **Segundo smoke (verificado):** `wrangler dev` local → `/api/health` 200, `/api/assist` 401, `/`
  200, `/login` 200 y `/h/demo-giraldilla` 200 con el lienzo completo (textos, imágenes, widget de
  reserva con habitaciones y precios, y contacto) servido desde el runtime de Workers.

**Verificación:** `tsc`, lint, build, `npm test` **41 archivos / 278 pruebas** (150 unitarias + 128 de
base) y E2E **7/7** (el camino Node `next start` sigue intacto). Se corrigió además un test flaky de
concurrencia que solo aceptaba `23P01` y no el `40P01` (deadlock) ya documentado.

**Pendiente:** revisar el tamaño del bundle del Worker (límite 3 MiB), verificar la firma HMAC de IP
en el runtime con una cabecera firmada, y resolver el PDF en un Worker/function Node aparte. El
despliegue (`wrangler deploy`) sigue bloqueado por D-055 y requiere cuenta y autorización.

---

## 2026-12-07 · Smoke completo y cierre de la preparación de Cloudflare (8.36)

**Pedido del responsable:** "continua" — terminar la verificación local antes de publicar.

**Hecho comprobado:**

- **Bundle medido** con `wrangler deploy --dry-run`: 10 679,90 KiB sin comprimir / **2232,58 KiB
  comprimido (2,18 MiB)**, por debajo del límite de 3 MiB del plan gratuito.
- **Bloqueante real encontrado y corregido:** `pdfkit` se importaba en el nivel superior de
  `/api/reports/export`; en Workers intenta leer sus fuentes con `fs`
  (`readAll ... data.*.trie`) y **rompía también el CSV**. Ahora es un `import()` dinámico dentro de
  `toPDF()`, así el camino CSV nunca carga `pdfkit`.
- **Verificado en Worker** (`wrangler dev`, 8787) con `REPORT_PDF_ENABLED=false`: CSV 200
  `text/csv` y PDF 501 con aviso (la pantalla oculta el botón PDF). En Node el PDF sigue saliendo
  (`%PDF-1.3`, 200) con el import dinámico.
- `vars: { REPORT_PDF_ENABLED: "false" }` en `wrangler.jsonc` llega a `process.env` en runtime
  (verificado con una ruta temporal de diagnóstico, ya eliminada).
- **E2E 7/7 contra el runtime de Workers** sobre el build previo a eliminar la ruta de diagnóstico:
  público 3/3, panel 2/2, editor 2/2, incluida la server action de reserva web (POST
  `/h/demo-giraldilla` 200 con email simulado). El **build final** volvió a responder 200 en
  `/api/health`, `/`, `/login` y `/h/demo-giraldilla`.
- **HMAC de IP verificado en Workers** con un probe aislado: `createHmac("sha256")` da el mismo hex
  que Node (`459dae5e…713d`) y `timingSafeEqual` devuelve `true`. La ruta real con cabecera del borde
  no se ejercitó (Cloudflare no firma la IP por sí solo).
- **Verificación Node final:** `tsc`, lint, `npm test` **41 archivos / 278 pruebas** (150 unitarias +
  128 de base) y E2E **7/7**.

**Hallazgo de seguridad (pendiente antes de desplegar):** OpenNext hornea en
`.open-next/cloudflare/next-env.mjs` todas las variables de `.env.local`, incluidas
`SUPABASE_SERVICE_ROLE_KEY` y `DATABASE_URL` con contraseña. La app **no usa `DATABASE_URL` en
runtime** (solo `scripts/` y `tests/db`), así que antes de desplegar hay que sacarla del entorno de
build y cargar los secretos con `wrangler secret put`; publicar tal cual incrustaría la contraseña de
la base en el Worker. `.open-next/` está gitignored: no hay filtración en el repositorio.

**Nota operativa:** `wrangler dev` en Windows deja `workerd` huérfanos; con dos instancias en el
mismo puerto aparecen bindings fantasma (valores viejos de `.dev.vars`) y crashes en bucle. Antes de
cada smoke: matar `wrangler`/`workerd` y confirmar que el puerto está libre.

**Pendiente:** desplegar (autorización + cuenta Cloudflare, D-055), mover el PDF a un
Worker/function Node aparte, verificar `/api/upload` y la firma de IP del borde real, y definir
dominio y proyecto Supabase del piloto.

---

## 2026-12-07 · Saneado del entorno del Worker (8.37)

**Pedido del responsable:** punto 3 — dejar la build sin `DATABASE_URL` y documentar los secretos a
cargar antes de publicar.

**Hecho comprobado:**

- Alcance real medido: los valores de `DATABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` solo aparecían en
  `.open-next/cloudflare/next-env.mjs` (otras coincidencias eran literales de librerías, por ejemplo
  el prefijo `sb_secret_` de supabase-js). Ese archivo **sí** viaja dentro del bundle publicado.
- Nuevo **`scripts/worker-env.ts`**: parsea el módulo que genera OpenNext, quita las variables
  sensibles (`DATABASE_URL`, `*_SERVICE_ROLE_KEY`, `*_SECRET(_KEY)`, `*_PASSWORD`, `*_TOKEN`,
  `*_API_KEY`, `*_PRIVATE_KEY`) en los tres modos y conserva `NEXT_PUBLIC_*` y la configuración no
  secreta. Tiene modo `--check` que falla si quedó alguna.
- Nuevos scripts: **`npm run build:cloudflare`** (build + saneado), **`npm run check:cloudflare`**
  (verificación previa) y **`npm run deploy:cloudflare`** (build + chequeo + `wrangler deploy`, para
  que el orden no dependa de la memoria). 5 pruebas unitarias nuevas, incluida la de que el archivo
  saneado sigue siendo parseable por el adapter.
- Verificado sobre el artefacto: `--check` detectó `DATABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`; el
  saneado quitó **4 entradas** (2 modos) y el chequeo posterior pasó. Un barrido por todo `.open-next`
  ya no encuentra los valores reales.
- **Smoke del Worker saneado:** `/api/health` 200 (`supabaseConfigured: true`) y **E2E 7/7**
  (público 3/3, panel 2/2, editor 2/2). El login y las escrituras del panel usan
  `SUPABASE_SERVICE_ROLE_KEY`, que ahora llega desde `.dev.vars` y no del bundle.
- `npm test` **283 pruebas** (22 archivos/155 unitarias + 20/128 de base); `tsc` y lint OK.

**Decisión operativa:** `DATABASE_URL` no se usa en runtime (solo `scripts/` y `tests/db`), así que
**no** se carga en el Worker. `SUPABASE_SERVICE_ROLE_KEY` sí hace falta: en local la aporta
`.dev.vars` y en producción se carga con `wrangler secret put`. El saneado se mantiene como defensa
en profundidad aunque en el futuro la build se haga sin `.env.local`.

**Pendiente:** `wrangler deploy` y `wrangler secret put` (autorización + cuenta, D-055),
`/api/upload` end-to-end y la firma de IP del borde real.

---

## 2026-12-09 · Proyecto Supabase del piloto (8.38)

**Pedido del responsable:** definir el proyecto Supabase del piloto (segundo paso tras cerrar el
saneado de secretos).

**Hecho comprobado (verificación read-only del 09/12, sin escribir datos):**

- El piloto **reutiliza el proyecto Supabase de staging** (D-065): `seyzewovacqbgiowpdkh.supabase.co`,
  plan gratuito, región São Paulo. No se crea proyecto de producción.
- `npm run env:check` pasa (URL, anon/publishable, service role/secret y `DATABASE_URL` correctos;
  `TRUSTED_IP_HEADER` sigue opcional).
- Conexión a la base: **Postgres 17.12**, **39/39 migraciones aplicadas** (sin faltantes), **RLS activo
  en las 18 tablas públicas** (0 tablas sin RLS).
- Datos ficticios presentes: 2 hoteles (`demo-giraldilla`), 7 usuarios de auth, 6 habitaciones,
  3 reservas, 4 huéspedes.

**Decisión (D-091):** el proyecto del piloto es el de staging tal cual está, con `APP_ENV=staging`.
No requiere acciones de base ahora; queda **pendiente de configuración en Supabase Auth al desplegar**
(añadir la URL del despliegue a *Redirect/Site URLs*) y **cargar secrets** con `wrangler secret put`.

**Pendiente:** cuenta/dominio de Cloudflare (D-055) para poder fijar la URL del despliegue y completar
los *Redirect/Site URLs* de Auth; después, `wrangler secret put` + `wrangler deploy`.

---

## 2026-12-09 · Cuenta de Cloudflare + login del CLI (8.39)

**Pedido del responsable:** crear la cuenta de Cloudflare (tercer paso del despliegue, previo a
publicar).

**Hecho comprobado:**

- Cuenta **gratuita** creada (sin tarjeta ni compra) y **CLI autenticado** con `wrangler login`
  (OAuth). `wrangler whoami` confirma sesión activa; el token queda en
  `%APPDATA%\xdg.config\.wrangler\config\default.toml`, **fuera del repositorio**.
- `.wrangler/` y `.open-next/` siguen gitignored; `git status` limpio (el token no toca el repo).
- **No se desplegó** ni se compró dominio (D-055). Sigue pendiente fijar la URL del despliegue
  (workers.dev o dominio propio) y ejecutar `wrangler secret put` + `wrangler deploy`.

**Decisión (D-092):** cuenta creada y CLI autenticado; el email de la cuenta y el `account_id` no se
registran en el repo (dato personal), se resuelven con `wrangler whoami` (cuenta única).

**Supuesto a revisar (seguridad):** el token OAuth de `wrangler login` tiene **scopes amplios** por
defecto (incluye `billing:write`, `connectivity:admin`). Para CI/automatización futura conviene un
*API token* con scopes mínimos (`workers_scripts:write`, `workers_routes:write`, `secrets_store:write`,
etc.) en lugar de reutilizar este OAuth. No se toca ahora.

**Pendiente:** dominio/workers.dev y `wrangler deploy` (D-055), *Redirect/Site URLs* de Supabase Auth
(E.43), `wrangler secret put`.

---

## 2026-12-09 · Despliegue del piloto en Cloudflare Workers (8.40)

**Pedido del responsable:** "Hagamos todo ahora" (autoriza desplegar el piloto).

**Hecho comprobado:**

- `wrangler.jsonc`: se agregaron **vars** `APP_ENV=staging` y `TRUSTED_IP_HEADER=cf-connecting-ip`
  (Cloudflare fija esa cabecera y no la puede falsear el cliente; sin HMAC porque Cloudflare no firma).
  `REPORT_PDF_ENABLED=false` se mantiene.
- Build saneada (`npm run build:cloudflare`): quitó 4 entradas sensibles; `check:cloudflare` OK.
- Secret `SUPABASE_SERVICE_ROLE_KEY` cargado con `wrangler secret put` y **recargado byte-exacto** vía
  Node (para evitar la codificación de la consola de PowerShell). `wrangler secret list` lo confirma.
- Dry-run: 10 679,50 KiB sin comprimir / **2 232,46 KiB gzip (2,18 MiB)**.
- El primer `wrangler deploy` falló porque la cuenta **no tenía subdominio `workers.dev`**; se registró
  `lagiraldilla` por API y el deploy pasó.
- TLS del subdominio recién creado tardó ~1 min en emitir el certificado (handshake fallaba); luego
  200.
- **Verificación en producción:**
  - `/api/health` → `{"ok":true,"env":"staging","supabaseConfigured":true,"trustedIpHeaderConfigured":true}`.
  - `/`, `/login`, `/h/demo-giraldilla` → 200.
  - **E2E 7/7 contra el Worker desplegado** (público 3/3, panel 2/2, editor 2/2, reserva web). El
    global-setup limpió/restauró los datos demo.
- URL: **https://la-giraldilla-plataforma.lagiraldilla.workers.dev**.
- Sin secretos en el bundle (el service role llega por secret); `.env.local`/`.dev.vars`/`.wrangler`
  fuera del repo; árbol limpio salvo `wrangler.jsonc`.

**Corrección de alcance (E.43):** el login es `signInWithPassword` + redirect interno (`/dashboard`);
la app **no** usa OAuth, magic link, recuperación por email ni alta con confirmación. Por eso el
*Site URL*/*Redirect URLs* de Supabase **no hace falta** para esta funcionalidad; solo se necesitará si
se agregan esos flujos.

**Riesgos/deuda registrados:**

- El piloto es **público** en `workers.dev` y las credenciales demo son conocidas
  (`*.demo@lagiraldilla.local` / `Demo1234!`): cualquiera puede entrar al panel **del hotel ficticio**.
  Aceptable para un piloto técnico con datos ficticios; para un piloto con la propietaria hay que
  cambiar credenciales o restringir acceso.
- Preview URLs quedaron activas por defecto (`preview_urls`); se pueden desactivar en `wrangler.jsonc`.
- Token OAuth de wrangler con scopes amplios (ver 8.39); para CI, API token mínimo.
- PDF sigue en 501 en Workers (`REPORT_PDF_ENABLED=false`, solo CSV).

**Pendiente:** dominio propio (si se quiere), `/api/upload` end-to-end, y revisar preview URLs y
credenciales demo antes de cualquier piloto con personas reales.

---

## 2026-12-09 · Checklist del piloto con la propietaria (8.41)

**Pedido del responsable:** dejar una lista de comprobación para el piloto con la propietaria.

**Hecho comprobado:**

- Nuevo **`docs/21_CHECKLIST_PILOTO_PROPIETARIA.md`**: preparación previa (bloqueantes de seguridad),
  accesos/roles ficticios (sin contraseñas), recorrido de demo por módulo (público y panel),
  **límites del piloto** (pagos sandbox, emails simulados, PDF 501, datos reales prohibidos, sin
  dominio propio), **decisiones pendientes** de la propietaria, **criterios de aceptación** y
  preguntas abiertas, más un registro de la sesión para completar.
- El documento **no incluye contraseñas** ni datos personales; remite a rotar credenciales y
  entregarlas por canal seguro.

**Separación registrada en el documento:** hecho comprobado (sección 1) · límites (sección 4) ·
decisiones pendientes (sección 5) · criterios de aceptación (sección 6) · preguntas abiertas y
supuestos (sección 7).

**Pendiente:** que el responsable decida Q1 (acceso público vs restringido), Q2 (dominio) y el resto
de decisiones de negocio antes de la demo.

---

## 2026-12-09 · Usuarios del piloto y gestión de cuentas (8.42)

**Pedido del responsable:** borrar todos los usuarios, dejar solo un **Admin** (su cuenta, con acceso
total) y un **usuario demo** con control total del único hotel (`demo-giraldilla`), y poder crear
usuarios y contraseñas desde el admin.

**Hecho comprobado:**

- **Respaldo** de `auth.users` + `profiles` + `memberships` en JSON fuera del repo antes de borrar.
- **Borrados los 7 usuarios** ficticios (cascade limpia perfil y membresía; las reservas/auditoría
  quedan con `created_by`/`actor_user_id` en null). Datos demo intactos: 2 hoteles, 6 habitaciones,
  3 reservas, 4 huéspedes, auditoría conservada.
- **Altas nuevas**:
  - `leonellp76@gmail.com` → `is_platform_admin` + `hotel_admin` del hotel demo.
  - `usuario@lagiraldilla.local` → `hotel_admin` del hotel demo (39 permisos, incluye `website`).
- Contraseñas **aleatorias** (24 caracteres) generadas en el servidor, guardadas **solo** en un archivo
  local fuera del repo (`%TEMP%\opencode\lagiraldilla-credenciales-piloto.txt`); no se imprimen.
- **Migración `0040_staff_admin.sql`** (aplicada a staging): `admin_list_staff()`,
  `admin_upsert_staff_membership(...)` y `admin_set_staff_membership(...)`, `SECURITY DEFINER`, que
  **re-verifican `is_platform_admin()`**, validan rol del hotel y estado, y escriben en `audit_log`.
- **Pantalla `/admin` ampliada**: alta de usuario (nombre, email, hotel + rol, contraseña generada en el
  navegador), listado con membresías, cambio de rol, activar/desactivar acceso y restablecer contraseña.
  El alta usa la Admin API (clave de servicio, solo servidor) y **compensa** borrando la identidad si
  falla la asignación de hotel/rol.
- **Verificación end-to-end contra producción** (`https://…workers.dev`): login del admin, listado (2
  usuarios), alta, login del usuario nuevo (200), reset de contraseña + login con la nueva (200),
  desactivar y reactivar acceso. Usuario de prueba borrado.
- **Pruebas de autorización en la base**: un `hotel_admin` no puede listar ni alterar usuarios
  (rechazado); rol inexistente y estado inválido rechazados; auditoría con `staff.membership_*`.
- **E2E adaptado** a credenciales por entorno (`E2E_HOTEL_ADMIN_EMAIL/PASSWORD` en `.env.local`):
  **6/6 contra producción**, 1 omitida (recepción, sin cuenta de ese rol).
- **`verify:staging` adaptado**: crea usuarios temporales de recepción y otro hotel, y los borra al
  final; se corrigieron dos comprobaciones desactualizadas respecto de la migración 0037 (vencimiento
  por hotel y firma de `create_web_booking`). Resultado: **45/45**.
- `seed-demo.ts` ya no crea las cuentas viejas ni imprime contraseñas: usa `SEED_*`.

**Riesgo/uso:** el Admin es la cuenta personal del responsable; su contraseña se puede restablecer
desde `/admin` (mismo admin) y conviene activar 2FA en `/account/security`.

**Pendiente:** borrado de usuarios desde la UI (hoy solo activar/desactivar), E2E específico de `/admin`
y decidir si se restringe el acceso público del piloto.

---

## 2026-12-09 · Equipo por hotel (8.43)

**Pedido del responsable:** siendo admin global, poder darle a un admin de hotel el control total de
**su** hotel, sin que ese admin pueda crear usuarios de otros hoteles ni acceder a `/admin` global.

**Hecho comprobado:**

- **Migración `0041_hotel_staff.sql`** (aplicada a staging): `hotel_list_staff(uuid)`,
  `hotel_upsert_staff_membership(uuid,uuid,text,text)`, `hotel_set_staff_membership(uuid,uuid,text,text)`
  y `assert_hotel_staff_target(uuid,uuid)`, todas `SECURITY DEFINER` y re-verificando
  `has_permission(hotel_id,'staff','manage')` o `is_platform_admin()`. Bloquean: tocar cuentas de
  admin global, membresías de otro hotel, cambiarse el propio rol y desactivarse a sí mismo.
- **Pantalla `Equipo`** en `/dashboard/{hotelId}/team`: lista solo los usuarios del hotel, alta de
  usuario (nombre, email, rol del hotel, contraseña generada en el navegador), cambio de rol,
  activar/desactivar acceso y restablecer contraseña. **Sin** selector de hotel (se fija al de la ruta)
  y sin acceso a `/admin` global. Guard `requirePermission(hotelId,'staff','manage')` en cada acción.
- El componente de contraseña se movió a `src/components/password-fields.tsx` (compartido por `/admin`
  y `Equipo`). Ítem de menú "Equipo" (módulo `staff`, acción `manage`) agregado al sidebar.
- **Verificación en la base** (`scripts/verify-hotel-staff.ts`, npm `verify:hotel-staff`): lista
  limitada al hotel; no toca al admin global; no cambia su propio rol ni se desactiva; crea/cambia
  rol/desactiva un usuario de prueba; rechaza asignar a otro hotel. Todo OK.
- **Verificación contra producción** (Playwright): login del admin de hotel → página `Equipo` visible,
  lista con su propio email, sin selector de hotel. OK. `/api/health` 200 (`env: staging`).
- `typecheck`, `lint` y 155 unitarias OK. Desplegado en Workers (Version ID `e14dce71-…`).

**Incidente y corrección:** el test de UI de la sesión anterior había **restablecido las contraseñas**
del Admin y del Demo a valores que solo quedaron en el navegador; el archivo temporal quedó obsoleto.
Se regeneraron ambas con la clave de servicio y se actualizó el archivo temporal y el `.env.local`
(`E2E_*`). Login de ambas cuentas verificado OK.

**Pendiente:** borrado definitivo de usuario desde la UI (hoy solo activar/desactivar), E2E específico
de `Equipo` y de `/admin`, y decidir si se restringe el acceso público del piloto.

---

## 2026-12-09 · Baja definitiva de usuarios (8.44)

**Pedido del responsable:** agregar el **borrado definitivo** de usuarios, con confirmación, tanto en
`/admin` (global) como en `Equipo` (por hotel).

**Hecho comprobado:**

- **Migración `0042_delete_staff.sql`** (aplicada a staging): `hotel_remove_staff_membership(uuid,uuid)`
  `SECURITY DEFINER` que re-verifica `staff.manage`/`is_platform_admin()`, borra la membresía del hotel,
  audita (`staff.membership_removed`) y devuelve `true` si el usuario queda sin membresías. Bloquea la
  auto-eliminación y las cuentas de admin global.
- **Acciones de servidor**: `deleteStaffUser` (global, `requirePlatformAdmin`, no permite eliminar la
  propia cuenta ni otra cuenta global) y `deleteTeamMember` (hotel, `requirePermission`; si queda sin
  membresías borra también la identidad con la Admin API). Ambas compensan/auditan y usan `redirect` con
  mensaje.
- **UI con confirmación**: componentes cliente `DeleteUserButton` (`/admin`) y `DeleteMemberButton`
  (`Equipo`) con `window.confirm`; ocultos para la propia cuenta y para cuentas de admin global. El
  permiso se re-verifica en servidor y base, así que saltarse el diálogo no da más poder.
- **Verificación en la base** (`verify:hotel-staff` ampliado): auto-eliminación y eliminación del admin
  global rechazadas; eliminación de un usuario de prueba devuelve `isLast=true`. OK.
- **Verificación contra producción** (Playwright): alta de un usuario de prueba, eliminación por el admin
  de hotel vía UI con diálogo de confirmación; desaparece de la lista y se borra la cuenta. OK.
- `typecheck`, `lint` y 155 unitarias OK. Desplegado en Workers (Version ID `8f2a55ab-…`), `/api/health` 200.

**Semántica:** la baja es **física de la cuenta** (identidad + membresía), pero **conserva** reservas,
huéspedes y auditoría (`created_by`/`actor_user_id` a null). Si el usuario pertenece a otros hoteles, el
admin de hotel solo lo quita del suyo.

**Pendiente:** E2E dedicado de `Equipo` y de `/admin` en el repo (hoy solo smoke puntual), y decidir si se
restringe el acceso público del piloto.

---

## 2026-12-09 · Botón en el editor del sitio (8.45, Fase A)

**Pedido del responsable:** el editor "no toma los botones, ni distingue botones, ni lugares para
escribir (ej. el botón 'Reservar')"; la web será la página oficial de cada hotel. Se decide arrancar por
el bloque **Botón** y después la multi-página (D-097).

**Hecho comprobado:**

- **Nuevo bloque `button`** en el lienzo (sin migración de base: el contenido es JSON y el esquema es
  aditivo). Campos: `label` (texto), `action` (`reserve` | `whatsapp` | `phone` | `url`), `target`
  (destino) y reutiliza `fill`/`color`/`radius`/`fontSize`/`bold`.
- **Editor**: herramienta "+ Botón", doble clic para editar el texto en el lienzo, y panel de
  propiedades con Texto, Acción, Destino, colores, tamaño, radio y negrita. Capas lo muestra como
  "Botón · …".
- **Render público**: el botón se publica como `<a>` real según la acción: `reserve` → ancla
  `#site-booking` (el widget de reserva lleva ese id), `whatsapp` → `https://wa.me/<dígitos>`,
  `phone` → `tel:`, `url` → solo `http(s)://` o rutas internas. Sin destino válido, el botón se muestra
  inerte (defensa contra `javascript:` y esquemas raros).
- **Sanitización en `src/lib/site-button.ts`** (módulo puro, sin dependencias de servidor): `buttonHref`
  y `buttonLabel`. El esquema (`website-schema.ts`) acepta `button` y valida acción/destino.
- **Pruebas**: +11 unitarias (`website-button.test.ts`, casos de `website-schema`). Total **23 archivos /
  166 pruebas**. `typecheck`, `lint` OK.
- **Verificado contra producción**: el render público muestra el botón con su etiqueta y enlace a
  reserva (script autorestaurado), y el editor agrega/edita el botón (Playwright). Desplegado en Workers
  (Version ID `cc91a13f-…`).

**Pendiente:** Fase B (multi-página, para "ir a otra página") y Fase C (dominios por hotel). Se registró
como cambio de alcance (E.47–E.49, D-097/D-098).

---

## 2026-12-09 · Multi-página seleccionable en el editor (8.46, Fase B)

**Pedido del responsable:** que el hotel pueda **decidir** si su sitio es una página (scroll) o varias
páginas con menú de navegación.

**Hecho comprobado:**

- **"Tipo de sitio" seleccionable por hotel** en el editor: *una página (scroll)* o *varias páginas (con
  menú)*. Se cambia en cualquier momento; pasar a multi conserva el lienzo actual como "Inicio".
- **Modelo de datos aditivo** (sin migración de base): `WebsiteContent` suma `siteType` y `pages`
  (`{slug, title, canvas}`). Los contenidos existentes siguen siendo "una página" y funcionan igual.
- **Nuevo módulo puro `website-model.ts`**: tipos + constantes + `contentPages`/`pageBySlug` sin
  dependencias de servidor; `website.ts` lo re-exporta y conserva las funciones de Supabase. Evita el
  error de build al importar valores en componentes cliente.
- **Editor**: barra de páginas (cambiar de página, renombrar, reordenar ◀▶, eliminar ✕, agregar), con
  `activePage` como estado de vista (la navegación no ensucia el historial de deshacer). Los cambios se
  escriben en la página activa; el botón suma la acción **"Ir a otra página"** (selector de página).
- **Sitio público**: menú de navegación autogenerado (primera página = `/h/{slug}`, resto
  `/h/{slug}/{pagina}`) y botones que enlazan entre páginas. Ruta nueva `[page]/page.tsx` compartiendo
  `renderSitePage`.
- **Pruebas**: +6 unitarias (multi-página en el schema, acción "page" en `buttonHref`). Total **23
  archivos / 172 pruebas**. `typecheck`, `lint` OK.
- **Verificado contra producción**: sitio de 2 páginas con botón "ir a otra página" renderiza menú,
  página 2 y el enlace (script autorestaurado); el editor alterna de tipo y agrega páginas (Playwright).
  Desplegado en Workers (Version ID `8d626018-…`).

**Pendiente:** Fase C (dominios por hotel: subdominio nuestro o dominio propio), bloqueada por compra de
dominio + plan de Cloudflare (D-055).

---

## 2026-12-09 · Diseño técnico de dominios por hotel (8.47, Fase C)

**Pedido del responsable:** armar el detalle técnico de la Fase C, con la premisa de que **el hotel
decide** si el dominio lo ponemos nosotros (subdominio) o trae uno propio.

**Hecho comprobado (diseño, sin implementar ni comprar):**

- **Documento `docs/22_DOMINIOS_POR_HOTEL.md`** con el diseño completo: modelo de datos (`hotel_domains`),
  resolución `Host`→hotel en el borde (`proxy.ts` + caché), enlaces `basePath` host-aware, los dos
  escenarios (subdominio nuestro vs dominio propio), flujo de verificación, seguridad y costos.
- **Dato de Cloudflare verificado** (docs oficiales 2026): los *custom domains* de Workers existen en
  todos los planes, pero el dominio debe tener **nameservers en Cloudflare** (zona activa). Un dominio
  propio alojado en otro DNS **no** se apunta directo a un Worker por CNAME con TLS.
- **Conclusión técnica**: el **subdominio nuestro** (escenario A) es gratis y simple (zona Cloudflare +
  ruta comodín `*.dominio.com/*`). El **dominio propio** (escenario B) requiere Cloudflare for SaaS
  (custom hostnames, plan pago a confirmar) o que el hotel delegue su DNS a Cloudflare.

**Pendiente (decisiones del responsable):** nombre del dominio raíz, alcance (subdominios primero vs
dominio propio), modalidad de dominio propio (B1/B2/B3), y autorización de compra/plan (D-055).

---

## 2026-12-09 · Dominios por hotel — código de la Fase C1 (8.48)

**Pedido del responsable:** arrancar el código de la Fase C1 (subdominios), con dominio raíz en `.site`
(a confirmar el nombre) y dominio propio vía delegación de DNS (D-099).

**Hecho comprobado:**

- **Migración `0043_hotel_domains.sql`** (aplicada a staging): tabla `hotel_domains` (`domain` único,
  `kind` subdomain/custom, `verified`), RLS (anon lee verificados; el hotel ve/edita los suyos; los
  admins de hotel solo pueden crear `subdomain`), `normalize_domain()` y `resolve_hotel_slug_by_domain()`.
- **Ruteo por Host en el borde (`worker.ts`)**: OpenNext Cloudflare usa `main: worker.ts` para
  interceptar antes de Next. Si el Host no es de la app, resuelve `Host → slug` (con caché de 60 s) y
  reescribe a `/h/{slug}` marcando `x-site-base-path`. El resto delega al handler de Next. Se reemplaza
  el `proxy.ts` de Next 16 (que OpenNext no enruta bien: `middleware-manifest.json` vacío).
- **Enlaces host-aware**: `publicBasePath()` devuelve `""` por dominio o `/h/{slug}` por la app; el menú
  (`SiteNav`) y los botones ("ir a otra página") usan esa base.
- **UI**: sección "Dominio" en Configuración del hotel (listar, crear subdominio `hotel.{raíz}`, quitar)
  con `requirePermission(hotelId,'staff','manage')`. `SITE_ROOT_DOMAIN` configura la raíz (por ahora
  `lagiraldilla.site`).
- **Verificado**: `resolve_hotel_slug_by_domain` devuelve el slug del dominio verificado y `null` para
  desconocidos/no-verificados; el `worker.ts` despliega y deja pasar la app normal (health, login y
  `/h/demo-giraldilla` siguen en 200). `typecheck`, `lint` y 172 pruebas OK. Desplegado (Version ID
  `307515d5-…`).

**No verificado end-to-end:** el ruteo real por dominio propio no se puede probar contra `workers.dev`
porque Cloudflare rechaza (403) un `Host` que no coincide con el dominio de la conexión; requiere el
dominio real configurado por DNS (compra + zona Cloudflare).

**Pendiente:** comprar/decidir el dominio raíz `.site`, configurar la zona Cloudflare + ruta comodín, y
verificar un subdominio en vivo (D-055).

---

## 2026-12-09 — Reserva web: página dedicada con ocupación y precio por persona (8.49)

**Pedido del responsable:** la reserva debe ser una **página aparte**, simple e intuitiva, con fotos,
disponibilidad, cantidad de noches y total; que el formulario pregunte **cuántas personas** (el precio
cambia); que "Enviar solicitud" no quede bloqueado por el antiabuso; y opciones de pago (online o señar
por WhatsApp/email).

**Hecho comprobado:**

- **Página `/h/{slug}/reservar`** con tres pasos: fechas (y noches), tarjetas de habitación (foto
  ficticia `picsum`, unidades libres, precio por noche y total "desde") y formulario **"¿Quién reserva?"**
  con cantidad de personas y **total en vivo** (componente cliente `reservation-form.tsx`).
- **Migración `0050_web_booking_occupancy.sql`**: quita el límite de una solicitud por email (queda el
  límite por IP de 5/hora), agrega `room_categories.extra_guest_cents` y el parámetro `p_adults` a
  `create_web_booking`.
- **Migración `0051_web_booking_price_rule.sql` (D-108)**: si `extra_guest_cents = 0`, cada persona
  extra paga **lo mismo que la noche**; si tiene valor, se usa ese valor (política del hotel, ej. niños).
- **Confirmación** con número de reserva, botón **"Pagar online"** y **"¿Preferís reservar con una
  seña?"** con WhatsApp/email del hotel.
- **Cobro sandbox**: `createPaymentPreference` usa `sandbox_init_point` cuando la cuenta del hotel está
  marcada como sandbox (antes redirigía siempre al checkout de producción). Probado contra la API real
  con el token demo: preferencia creada (HTTP 201). 5 pruebas unitarias nuevas.
- **Verificado en staging**: 3 personas, 2 noches, base $90.000 → total **$540.000** (regla 0 = igual a
  la noche); con extra $5.000 → **$200.000**; el mismo email ya no bloquea. `typecheck`, `lint` OK y
  **177 pruebas unitarias** OK. Desplegado en Workers (Version ID `46879d7f-…`).

**Supuesto:** `max_occupancy` de la categoría limita la cantidad de personas del formulario; si viene
vacío se usa 20.

**Pendiente:** UI en el panel para editar `extra_guest_cents` y la foto por habitación; prueba E2E del
pago con Mercado Pago sandbox; verificación de firma del webhook antes de producción.

---

## 2026-12-09 — Foto y precio extra por categoría en el panel (8.50)

**Pedido del responsable:** que cada hotel cargue la **foto por habitación/categoría** y el **precio
por persona extra** desde el panel (continuación de D-107/D-108).

**Hecho comprobado:**

- **Migración `0052_room_category_photo.sql`** (aplicada a staging): columna `room_categories.photo_url`
  (http/https, hasta 500 caracteres, `NULL` = placeholder).
- **Panel → Habitaciones**: al crear o editar una categoría se cargan **precio base**, **persona extra**
  (0 = igual a la noche), ocupación, máximo y **foto**. La foto se puede **pegar como URL** o **subir**
  con el endpoint existente `/api/upload` (bucket `website`), con vista previa.
- **Listado de categorías**: miniatura de la foto (o "Sin foto"), precio y texto de persona extra, y un
  desplegable **"Editar categoría"** con el formulario completo.
- **Página de reserva**: usa `categoryPhotoUrl()`; si la categoría tiene foto válida muestra la del
  hotel y, si no, el placeholder de `picsum` (mismo seed por código).
- **Verificado contra producción** (Playwright + base): el panel muestra "Editar categoría", guarda
  $15.000 de persona extra y una foto de prueba; la base queda con `extra_guest_cents = 1500000` y la
  URL; la página pública muestra la foto, el extra y "¿Cuántas personas?". Se restauraron los valores
  originales. `typecheck`, `lint` y **182 pruebas unitarias** OK. Desplegado (Version ID `341448a7-…`).

**Supuesto:** subir archivo requiere `website.edit` (endpoint existente); un rol con solo `rooms.edit`
puede pegar la URL de la foto.

**Pendiente:** prueba E2E del pago sandbox y verificación de firma del webhook.

---

## 2026-12-09 — Botón "Ir a la web" en el editor del sitio (8.51)

**Pedido del responsable:** además de la vista previa del borrador y de publicar, tener un botón
**"Ir a la web"** para abrir la página original/publicada.

**Hecho comprobado:**

- La barra del editor del sitio suma el botón **"Ir a la web"**, junto a **"Vista previa"**. Abre en
  una pestaña nueva el sitio **publicado** (`/h/{slug}`), no el borrador.
- Si el sitio está **despublicado**, el botón aparece deshabilitado con el aviso "El sitio está
  despublicado: publicalo para verlo en la web".
- La página del editor pasa el `slug` del hotel (antes solo tenía el `hotelId`).
- **Verificado contra producción** (Playwright): el botón es visible, apunta a `/h/demo-giraldilla`,
  abre con `target="_blank"`; el sitio responde **200** y "Vista previa" sigue disponible.
  `typecheck`, `lint` y 182 pruebas unitarias OK. Desplegado (Version ID `2196a24a-…`).

---

## 2026-12-09 — Pago online: redirección arreglada (8.52)

**Reporte del responsable:** al tocar "Pagar online" aparecía *"No se pudo iniciar el pago. Intentalo
de nuevo."*

**Causa comprobada:** el `redirect()` de Next se implementa lanzando una excepción interna
(`NEXT_REDIRECT`). Estaba dentro del `try/catch` que envuelve la creación de la preferencia, así que el
`catch` atrapaba la redirección exitosa y mostraba el error. La preferencia sí se creaba.

**Hecho comprobado:**

- Se movió el `redirect(initPoint)` **fuera** del `try/catch`; el `catch` ahora solo cubre la llamada a
  Mercado Pago. Se agrega un `console.error` con el detalle (sin token) para diagnosticar fallas reales.
- Guarda adicional: si la reserva no tiene importe (`total_cents <= 0`) se avisa "La reserva no tiene un
  importe para cobrar" en vez de intentar una preferencia inválida.
- **Verificado end-to-end contra producción**: se creó la reserva de prueba `RG-000225`, se abrió su
  confirmación, se tocó **"Pagar online"** y el navegador redirigió a **`sandbox.mercadopago.com.ar`**
  (cuenta demo en sandbox). Reserva y huésped de prueba eliminados. `typecheck`, `lint` y 182 pruebas OK.
  Desplegado (Version ID `2222894d-…`).

---

## 2026-12-09 — Check-in web con huéspedes y QR (8.53)

**Pedido del responsable:** después de pagar, que el huésped complete los datos de las personas de
la reserva (nombre y, si el hotel lo pide, DNI), que se genere un QR de check-in, y que en recepción
se pueda escanear o buscar por número de reserva para registrar quién llegó y quién falta.

**Hecho comprobado:**

- **Migración `0053_web_checkin_guests.sql`** (aplicada a staging): `bookings.checkin_token` (uuid no
  adivinable) y `checkin_completed_at`; tabla `booking_guests` (posición, nombre, tipo y número de
  documento, `arrived_at`) con RLS de lectura para el personal del hotel.
- **Página pública `/h/{slug}/checkin/{token}`**: muestra la reserva, pide exactamente la cantidad de
  personas (adultos + niños, máximo 20), guarda nombre y documento y muestra el **QR de check-in** con
  el número de reserva. Se puede corregir mientras la reserva no esté finalizada.
- **Pago → formulario**: la URL de retorno de Mercado Pago ahora lleva directo al formulario de
  check-in (también la de pago pendiente); la confirmación de la reserva suma el botón **"Completar
  datos de los huéspedes"**.
- **Recepción**: buscador por número de reserva; cada reserva muestra **"X de Y llegaron"** y un botón
  **"Llegó"/"Desmarcar"** por persona; la primera llegada pasa la reserva a `checked_in`. El QR abre
  la reserva en el panel (`/dashboard/{hotelId}/reception?code=…`).
- **Configuración → Check-in del huésped**: el hotel elige si pide documento y cómo se llama
  (`DNI`, `Pasaporte`, etc.).
- **Verificado**: RPC contra la base (3 personas guardadas, cantidad incorrecta rechazada, token
  inválido sin datos, llegada anónima denegada) y E2E con Playwright contra producción: formulario
  público + QR, enlace desde la reserva, búsqueda por código, llegada parcial ("1 de 2", reserva
  `checked_in`) y total, y documento obligatorio tras activar la opción. `typecheck`, `lint` y **190
  pruebas unitarias** OK. Desplegado (Version ID `0c4558ca-…`).

**Supuesto:** el token del pase es un secreto portador; el documento es opcional por defecto. La
cantidad de personas no se edita desde el check-in: viene de la reserva.

**Pendiente:** verificación de firma del webhook y prueba de pago sandbox completa hasta el retorno
(hace falta un usuario de prueba de Mercado Pago); envío del pase por email cuando Resend esté activo.

---

## 2026-12-10 — Firma del webhook de Mercado Pago (8.54)

**Pendiente que se cierra:** verificar la firma del webhook antes de cobrar de verdad.

**Hecho comprobado:**

- **Migración `0054_payment_webhook_signature.sql`** (aplicada a staging): columna
  `hotel_payment_accounts.webhook_secret` y `confirm_web_payment` exige que el importe **cubra el
  total** de la reserva (un pago parcial no confirma; defensa en profundidad).
- **Endpoint `/api/payments/webhook`**: si la cuenta tiene clave, exige `x-signature` (`ts`, `v1`) con
  el manifiesto `id:{data.id};request-id:{x-request-id};ts:{ts};` (HMAC-SHA256, comparación en tiempo
  constante); si no coincide responde **401**. Sin clave, deja un aviso en el log y sigue validando el
  pago contra la API y su `external_reference`. Ignora eventos que no sean `payment` y el importe
  insuficiente no confirma.
- **Ajustes → Cobros**: campo **"Clave secreta del webhook"** (vacío = conservar la actual) y badge
  **"firma verificada"** cuando está cargada.
- **Verificado contra producción**: sin firma → 401; firma incorrecta → 401; firma válida → pasa a
  consultar la API; pago parcial rechazado en la base y pago completo confirmado; el panel guarda la
  clave y muestra el badge. `typecheck`, `lint` y **195 pruebas unitarias** OK. Desplegado (Version ID
  `c5e72c72-…`).

**Supuesto:** sin clave configurada el webhook sigue aceptando notificaciones, pero valida el pago
contra la API. Cargar la clave es requisito para producción.

**Pendiente:** prueba de pago sandbox completa hasta el retorno (usuario de prueba de Mercado Pago) y
envío del pase por email (Resend).

---

## 2026-12-10 — URL pública de la plataforma: `plataforma.tuhotel.site` (8.55, en curso)

**Pedido del responsable:** dejar de usar `la-giraldilla-plataforma.lagiraldilla.workers.dev` como URL
de la app (La Giraldilla es un hotel, no la aplicación) y pasar a algo como `plataforma.tuhotel.site`.

**Hecho comprobado:**

- La cuenta de Cloudflare (`leonellp76@gmail.com`) tiene **un solo Worker** y **cero zonas**; el token
  de Wrangler no puede crear zonas (403 `zone.create`). Por eso el alta del dominio va por el panel.
- `tuhotel.site` **ya está registrado** (DonDominio, NS `ns1/ns2.dondominio.com`); no hay que comprar
  nada. Cloudflare plan Free alcanza.
- **Preparado en código y desplegado** (Version ID `83fa9242-…`): `worker.ts` reconoce
  `plataforma.tuhotel.site` como host de la app y redirige la raíz `tuhotel.site` ahí (301); en
  `wrangler.jsonc` quedaron comentadas las rutas `custom_domain` para activar al estar la zona activa.
  La URL `workers.dev` actual sigue respondiendo **200**. `typecheck`, `lint` y 195 pruebas OK.

**Pendiente del responsable (una sola vez):** agregar `tuhotel.site` en Cloudflare (plan Free) y
cambiar los 2 nameservers en DonDominio por los que indique Cloudflare. Cuando la zona figure
**activa**, se activan las rutas, se crea el subdominio de prueba del hotel demo y se verifica
`https://plataforma.tuhotel.site` y el sitio del hotel por subdominio.

---

## 2026-12-10 — Corrección: `tuhotel.site` es de un tercero; URL interina `plataforma-tuhotel` (8.56)

**Hecho comprobado (corrige 8.55):** el responsable aclara que **nunca creó nada en DonDominio**.
Verificación RDAP de `tuhotel.site`: registrado el **2022-08-09** (vence 2027-08-09) por un tercero,
registrador Soluciones Corporativas IP, SL (DonDominio), NS `ns1/ns2.dondominio.com`,
`clientTransferProhibited`. **No podemos usar ese dominio.** La decisión D-113 queda reemplazada por
D-114.

**Hecho comprobado:**

- Intentado cambiar el subdominio de la cuenta `lagiraldilla → tuhotel`: Cloudflare responde **409**
  ("la cuenta ya tiene subdominio"); el sufijo `lagiraldilla.workers.dev` no se puede cambiar.
- **Worker renombrado** `la-giraldilla-plataforma → plataforma-tuhotel` y desplegado (Version ID
  `6635f8a5-…`): la URL pública ahora es **`https://plataforma-tuhotel.lagiraldilla.workers.dev`**.
- Los secretos **no se heredan** entre Workers (son de solo escritura): se recargaron los tres desde
  `.env.local` — `SUPABASE_SERVICE_ROLE_KEY`, `SENTRY_DSN` (versión `68da13d0-…`) y `AI_API_KEY`
  (clave `sk-…` válida de 164 caracteres, versión `015a8ead-…` al 100%). El asistente con IA real y
  Sentry quedan reactivados en el Worker nuevo.
- **Worker viejo eliminado**; la URL anterior responde **404** (error 1042). Verificado en la nueva:
  home, login, panel y `/h/demo-giraldilla/reservar` en **200**, con login real por navegador.
- `worker.ts` quedó genérico (`APP_HOST` por entorno) y `SITE_ROOT_DOMAIN=tuhotel.app` como raíz
  futura: `tuhotel.app` figura **libre** en RDAP (no comprado). No crear subdominios de hoteles hasta
  comprar el dominio.

**Pendiente:** comprar `tuhotel.app` en Cloudflare Registrar cuando se autorice (differido por
D-115 hasta terminar los demás detalles) y recién ahí publicar `plataforma.tuhotel.app` +
`{slug}.tuhotel.app`.

---

## 2026-12-10 — Subida real de fotos por el panel, verificada (8.57)

**Pendiente que se cierra:** `/api/upload` y el selector de archivo de la foto por categoría nunca
se habían ejercitado end-to-end (solo se probó pegar una URL).

**Hecho comprobado (contra producción, navegador real):**

- Con la sesión del admin demo en **Habitaciones → Editar categoría**, se eligió un archivo PNG real
  en el campo de foto: la UI lo subió a `/api/upload` (**200**), el campo `photoUrl` quedó con la URL
  pública del bucket `website` y se mostró la vista previa.
- Al guardar, la base quedó con esa URL en `room_categories.photo_url`; la URL pública responde
  **200 image/png** y la página `/h/demo-giraldilla/reservar` muestra la foto subida.
- Archivo de prueba eliminado del storage y foto original de la categoría restaurada.

**Pendiente:** enviar el pase de check-in por email (Resend) y la prueba de pago sandbox completa.

---

## 2026-12-10 — Pendientes programados a pedido del responsable (8.58)

**Decisión del responsable:** dejar programados como pendientes la prueba de pago sandbox completa,
el pase de check-in por email, la prueba de error en Sentry y el PDF en Workers, y pasar a otra
tarea de estética.

**Hecho comprobado:** quedan registradas como tareas **E.61–E.64** en `BACKLOG.md` (todas
**Programado/diferido**), con su bloqueo explícito: E.61 espera el usuario de prueba de Mercado Pago;
E.62 la API key de Resend; E.63 sin bloqueos (DSN ya activo); E.64 requiere runtime/servicio aparte.
La compra de `tuhotel.app` sigue diferida (D-115) y la URL interina se mantiene.

---

## 2026-12-10 — Paquete de diseño 1: identidad visual y portada (8.59)

**Pedido del responsable:** paquete de diseño acotado a estilos, textos y metadatos (sin lógica de
negocio, permisos, auth ni base de datos), con verificación `typecheck`/`lint`/`test:unit`.

**Hecho comprobado:**

- **Portada**: estado real desde la constante compartida `PLATFORM_STATUS` (`src/lib/platform-status.ts`,
  usada también por el dashboard: fuente única); eliminada la tarjeta pública "Estado del entorno"
  (movida al panel **Administración global**, solo `isPlatformAdmin`); footer nuevo
  `La Giraldilla · Plataforma hotelera · v{version}` leyendo `package.json`.
- **Acento unificado**: `amber-*` como marca → `accent-*` en la etiqueta de portada, links de login,
  layout de la app, seguridad, calendario, alta de reserva y el botón primario "Publicar cambios" del
  editor. Los `amber` **semánticos** (avisos `amber-50/300`, badges de estado, saldo pendiente en
  recepción, check-in pago pendiente) quedaron intactos a propósito.
- **Sidebar**: todos los ítems con chip `bg-brand-50 text-brand-700`; el activo `bg-brand-700 text-white`;
  eliminado el campo `color` del tipo `Item` y de los 11 ítems. Extra: `focus:border-accent-400`
  (clase inexistente en el tema) → `accent-600`.
- **Web pública**: Fraunces vía `next/font/google` (`--font-serif`, latin); si `theme.font === "serif"`
  se usa `var(--font-serif), Georgia, "Times New Roman", serif`. El panel sigue con Geist.
- **Metadatos**: raíz con `robots: noindex/nofollow` salvo `NEXT_PUBLIC_ALLOW_INDEXING="true"`; lugar
  del favicon preparado con TODO en el layout raíz. Sitio del hotel con `generateMetadata`: título =
  nombre del hotel, descripción = primer texto del inicio (limpio, ≤160 caracteres) y Open Graph con la
  primera imagen/carrusel válido como portada.
- **Verificado**: `typecheck`, `lint` y **195 pruebas unitarias** OK; desplegado (Version ID
  `ef3be52e-…`) y comprobado con navegador real contra producción: textos nuevos de portada, sin tarjeta
  de entorno ni footer viejo, versión visible, `robots noindex`, OG del hotel presentes, link de login
  en `accent` y chips del sidebar solo en `brand-50/700` (activo `brand-700`).

**Supuesto:** el botón "Publicar cambios" (CTA ámbar) se trató como uso de marca → `accent-600/500`;
los badges de estado se mantuvieron ámbar por su función semántica.

**Pendiente:** favicon/logo propio (diseño aparte); compra de `tuhotel.app` diferida (D-115).

---

## 2026-12-10 — Paquete 2: seguridad y robustez antes de producción (8.60)

**Pedido del responsable:** endurecer secretos de cobro, firma del webhook, errores/carga,
chequeos de despliegue y limpieza para producción, sin cambiar reglas de negocio ni permisos;
migraciones aditivas/reversibles con prueba en `tests/db`; verificación completa
(`typecheck`, `lint`, `test`, E2E).

**Hecho comprobado:**

- **Secretos en Vault (mig. `0055` + fix `0056`, aplicadas a staging)**: staging tiene
  `supabase_vault`; los valores existentes se migraron a `vault.secrets` y las columnas viejas quedaron
  en blanco (`access_token=''`, `webhook_secret=NULL`, refs `*_secret_id` presentes). Revocados SELECT
  de columnas sensibles y toda escritura directa de `authenticated`. RPCs: `payment_account_status`
  (solo booleanos, exige `settings.manage`/platform admin), `set_payment_account` /
  `delete_payment_account` (auditados, sin valores; producción activa sin clave → rechazado) y
  `payment_account_secrets` (descifra; solo rol JWT `service_role` o `postgres`, fix 0056 porque vía
  PostgREST `session_user` es `authenticator`). En Postgres efímero de tests (sin la extensión) la
  migración crea un shim `vault.*` acotado con la misma API.
  **Prueba DB nueva `tests/db/payment_secrets.test.ts` (9 tests)**: admin con `settings.manage` recibe
  **42501** al leer `access_token`/`webhook_secret` y al ejecutar el RPC de secretos; estado por RPC;
  conservación con valores vacíos; rechazo producción sin clave; borrado total.
- **Firma obligatoria fuera de sandbox**: Ajustes → Cobros frena la activación con el motivo visible
  (y el RPC también); el webhook responde **401** si la cuenta es producción sin clave, y en sandbox
  mantiene el comportamiento previo (valida contra la API). Verificado contra producción con reserva
  real: prod→401, sandbox→500 (consulta a MP sin pago válido), e inicio de pago con token de Vault
  creó la preferencia y redirigió a `sandbox.mercadopago.com.ar`.
- **Pie público por entorno**: texto ficticio solo si `APP_ENV≠production`; en producción
  `{hotel} · © {año}`.
- **Errores/carga**: `global-error.tsx`, `(app)/error.tsx`, `h/[slug]/error.tsx` (genéricos en
  castellano, Reintentar + volver, colores `--site-*` en el sitio público, sin detalle técnico) con
  reporte a Sentry vía `/api/client-error`; `loading.tsx` con esqueletos `animate-pulse` en dashboard
  por hotel y sitio público.
- **Chequeos de despliegue**: `scripts/worker-env.ts` (`productionEnvProblems` + prueba unitaria) y
  `scripts/check-env.ts` fallan en producción sin `MFA_ENFORCEMENT_ENABLED=true` o sin `SENTRY_DSN`.
  Botón **"Enviar error de prueba a Sentry"** en `/admin` (solo platform admin): verificado, evento
  `1072ebcb0dbc439e9258f9ab85e4faed` enviado.
- **Limpieza**: `picsum.photos` solo si `APP_ENV≠production`; CSP **sin `unsafe-eval`** (build local +
  E2E y producción en verde, sin errores de hidratación); `package.json` → `tuhotel-plataforma`;
  `netlify.toml` intacto.
- **E2E nuevos**: `e2e/admin.spec.ts` (platform-admin creado por el global-setup: crear usuario,
  cambiar rol, desactivar) y `e2e/team.spec.ts` (aislamiento entre hoteles). Fixes de harness:
  login acepta `/dashboard` exacto; cluster efímero forzado UTF-8 (`initdb --encoding=UTF8 --locale=C`,
  rol `service_role` en el bootstrap, skip de `0044` solo si falta `pg_cron`) y dos tests viejos de
  `web_booking` alineados a D-108/código de error por versión de PG.
- **Verificación total**: `typecheck`, `lint`, **199 unitarias**, **137 DB** y E2E **8 passed / 1 skipped**.
  Desplegado (Version ID `038c3e5e-…`).

**Manual (responsable):** confirmar en el panel de Sentry la llegada del evento de prueba
(`1072ebcb…`); al pasar a producción, cargar `MFA_ENFORCEMENT_ENABLED=true` + `SENTRY_DSN` como
secrets (los chequeos cortan el deploy si faltan). Sin acción urgente en staging.

**Pendiente:** pago sandbox completo con usuario de prueba (E.61), pase por email (E.62), favicon (E.65).

---

## 2026-12-10 — Paquete 3: tipografías self-hosted y versión celular (8.61)

**Pedido del responsable:** fuentes alojadas en el propio sitio (hoy Georgia/Palatino/etc. no existen
en Android) y lienzo celular sin salto de hidratación, con orden/ocultamiento por objeto y grupos
texto-sobre-fondo; compatibilidad total con contenido guardado.

**Hecho comprobado:**

- **Fuentes**: módulo compartido `src/lib/site-font-google.ts` con Fraunces, Cormorant Garamond,
  Playfair Display, Lora, Inter, DM Sans, Montserrat y Nunito Sans (`next/font/google`, `latin`,
  `swap`, `preload:false`, una variable `--font-*` por familia), aplicado en el layout público, el
  editor y `/preview`. `SITE_FONTS` usa `var(--font-…)` con fallback; las opciones viejas quedan al
  final como **"Sistema" con sus valores exactos**. `theme.font="serif"` usa Fraunces. CSP sin cambios
  (`font-src 'self'` alcanza: self-hosted).
- **Combinaciones en el editor** (panel Tema): Fraunces+Inter, Cormorant+Montserrat, Playfair+DM Sans,
  Lora+Nunito Sans — un clic aplica la serif a los textos grandes (títulos, ≥40) y la sans al resto de
  la página activa, en un paso de historial.
- **Celular**: `SiteVisual` renderiza ambas ramas y alterna con CSS (`hidden sm:block` / `sm:hidden`),
  sin `useState` de modo; `forceMobile` para el editor. Lógica pura nueva `buildMobileStack`
  (`src/lib/site-mobile.ts`): `mobileHidden` excluye; `mobileOrder` va primero (sin él, orden `y/x`
  histórico); texto contenido en imagen/forma se agrupa como overlay sobre su fondo; formas solas
  ocultas por defecto salvo `mobileHidden=false` explícito u `mobileOrder`. Modelo y schema suman
  `mobileHidden`/`mobileOrder` opcionales (aditivo).
- **Editor**: sección **Celular** por objeto ("Ocultar en celular" + "Orden en celular", con aviso para
  formas decorativas) y botón **"Vista celular"** con modal de 390 px reutilizando el render apilado.
- **Pruebas**: unitarias nuevas de orden/agrupamiento (`tests/unit/site-mobile.test.ts`, 8 casos);
  E2E del sitio público con viewport **390 px** (sin scroll horizontal, título y reserva visibles);
  aserciones del editor/público ajustadas a `.filter({visible:true})` por el DOM dual. Totales:
  `typecheck`, `lint`, **207 unitarias** y E2E editor+público **6 passed**. Desplegado (Version ID
  `a375ca2c-…`) y verificado contra producción (390 px sin scroll horizontal y con reserva visible;
  modal Vista celular, combos y sección Celular presentes en el editor).

**Supuesto:** "título" = texto con `fontSize ≥ 40`. El ancla `#site-booking` vive en la rama de
escritorio; en celular el widget queda en el flujo visible de la pila.

**Pendiente:** favicon/logo (diseño aparte); compra de `tuhotel.app` diferida (D-115).

---

## 2026-12-10 — Corrección paquete 3: ancla de reserva en celular (8.62)

**Reporte del responsable:** en `site-visual.tsx` el id `site-booking` existía en ambas ramas; el
navegador saltaba a la primera (escritorio, oculta en celular) y el botón "Reservar" no funcionaba en
el teléfono.

**Hecho comprobado:**

- **Ids únicos**: `site-booking-desktop` y `site-booking-mobile`. Auditoría de ids en
  `src/components/`: el de reserva era el **único duplicado** entre ramas (el carrusel no usa `id`).
- **Componente cliente nuevo** `src/components/site-reserve-button.tsx`: los botones de acción
  `reserve` (ambas ramas) buscan el widget visible (`offsetParent !== null`) y hacen
  `scrollIntoView({behavior:"smooth"})`; `href="#site-booking"` queda como respaldo sin JS.
- **Entrada con hash**: `SiteVisual` scrollea al widget visible al cargar si la URL trae
  `#site-booking` (efecto con `requestAnimationFrame`).
- **E2E nuevos**: botón Reservar creado desde el editor y publicado → clic real en escritorio y a
  390 px con el widget en pantalla; entrada con `#site-booking` en ambos viewports. Editor+público:
  **9 passed**. Desplegado (Version ID `ecfda8b2-…`) y verificado contra producción en ambos
  viewports (el scroll suave tarda >1,5 s en escritorio; con espera real llega).

---

## 2026-12-10 — Paquete 6: calendario con reservas y vista por habitación (8.63)

**Pedido del responsable:** el calendario solo consultaba bloqueos; agregar reservas visibles
(online y de panel), timeline general y vista mensual por habitación, sin tocar la lógica de reservas
ni la restricción de solapes. Estilos provisorios (el paquete 4 los unifica).

**Hecho comprobado:**

- **Migración `0057_room_occupancy.sql`** (aplicada a staging): `room_occupancy(hotel, desde, hasta)`
  SECURITY DEFINER que devuelve solo habitación/fechas/estado a miembros con `rooms.view`.
  Prueba DB `tests/db/room_occupancy.test.ts` (4 tests): ese rol ve la ocupación **sin** columnas de
  huésped/código, por RLS no lee `booking_rooms`/`bookings` (0 filas), y un no miembro recibe 42501.
- **Calendario reescrito** (`calendar/page.tsx`): consulta `booking_rooms` pending/confirmed con join a
  `bookings` (si hay `bookings.view`: código, huésped, estado; si no, RPC de ocupación y texto
  "Ocupada"). **General**: filas por habitación agrupadas por categoría, barras continuas
  check-in→check-out con nombre truncado y tooltip (código, fechas, estado), colores confirmada
  (brand) / pendiente (rayado ámbar) / en casa (brand oscuro) / bloqueo (stone con patrón) / bloqueo
  de hotel (columna sombreada), leyenda, sticky en habitación y fechas, hoy y fines de semana
  resaltados, rango 7/14/30 con Anterior/Hoy/Siguiente y filtro por categoría. Clic en barra → reserva
  (`/bookings#booking-{code}`, ancla nueva en la lista de Reservas); clic en bloqueo → lista con
  Eliminar (#bloqueos). **Por habitación**: pestaña `?view=room&room=ID`, selector de habitación,
  mensual lunes-domingo con franjas por estado y lista de reservas/bloqueos del mes debajo. En celular
  la vista por defecto (sin `?view`) es la mensual. **Nuevo bloqueo** ahora vive tras un botón
  desplegable (`<details>`), con el mismo formulario.
- **Verificado**: `typecheck`, `lint`, **207 unitarias**, DB `room_occupancy` 4/4; E2E nuevo
  `e2e/calendar.spec.ts` (reserva online por RPC pública + reserva creada desde el panel visibles en
  timeline y en la lista mensual de su habitación); desplegado (Version ID `8050a2ac-…`) y comprobado
  contra producción (timeline escritorio, mensual a 390 px y default celular mensual).

---

## 2026-12-10 — Paquete 4: sistema visual de los paneles (8.64)

**Pedido del responsable:** solo presentación (salvo Recepción), con componentes base nuevos,
reglas de espaciado documentadas, pantallas reordenadas con PageHeader/Alert/EmptyState/Badge/
DataTable, calendario sobre los componentes, recepción con Salidas/Stats/buscador en el encabezado,
sidebar expandible e íconos distintos, y renombre de la plataforma a **tuhotel** en la interfaz.

**Hecho comprobado:**

- **Base** en `src/components/ui/`: PageHeader, Card, Field (+`inputClass`), Button
  (primary/secondary/ghost/danger, sm/md, `loading` → "Guardando…"; hrefs `/api/` con `<a>` plano),
  Badge, Tabs por URL accesibles, EmptyState, DataTable (tabla escritorio + tarjetas apiladas),
  Alert, StatCard. Guía en **`docs/24_GUIA_DE_DISENO.md`**. Fechas con `src/lib/date-format.ts`
  (`formatStayRange` → "5 ene → 6 ene 2028 · 1 noche", con prueba unitaria).
- **Ajustes en tabs** (`?tab=`): General (Facturación), Reservas y estadías (reglas del hotel +
  por categoría), Cobros, Contacto, Web y dominio, Check-in — mismos formularios y acciones.
- **Pantallas**: Habitaciones (PageHeader, altas tras desplegable, EmptyState), Equipo
  (PageHeader, alta tras desplegable, Badges), Reservas (PageHeader con Nueva reserva/iCal, Badge de
  estado, fechas legibles, EmptyState con acción), Huéspedes (PageHeader, alta/edición tras
  desplegable con Field, lista en DataTable), Limpieza (PageHeader, Badge de estado, EmptyState),
  Mantenimiento (alta tras desplegable, Badge, EmptyState) y Reportes (PageHeader, Alert, StatCards).
- **Calendario**: pestañas General/Por habitación con el `Tabs` compartido y títulos de sección
  normalizados.
- **Recepción**: sección **Salidas de hoy** (check_out = hoy + `checked_in`, con cobro/check-out)
  entre Llegadas y En casa; 4 StatCards (Llegadas hoy, Salidas hoy, En casa, Ocupación % sobre
  habitaciones activas); buscador por código en las acciones del PageHeader con label accesible;
  tarjetas con habitación destacada, huésped, cantidad de personas, fechas legibles y pago con Badge
  (Pagado success / Pendiente warning / Cobrado de más danger "revisar antes del check-out");
  sin datos de huéspedes = Alert warning con **Completar datos** (formulario público de check-in) y
  **Copiar enlace de check-in** (componente cliente nuevo).
- **Sidebar**: botón expandir/contraer persistido en `localStorage` (try/catch, vía
  `useSyncExternalStore` sin flash), expandido muestra nombres y títulos de grupo; en celular siempre
  con nombres (pills actuales). Ícono de Huéspedes = tarjeta IdCard, distinto del de Equipo.
- **Renombre**: "tuhotel" en título de pestaña/metadatos, portada (etiqueta y footer con versión),
  login, encabezado del panel (sidebar) e issuer TOTP. Sin tocar datos del hotel ni su sitio público.
- **Verificado**: `typecheck`, `lint`, **212 unitarias**, E2E completo **13 passed / 1 skipped**
  (selectores intactos salvo los ajustes de visibilidad ya hechos en paquetes anteriores);
  desplegado (Version ID `b8c16eab-…`) y comprobado contra producción (marca tuhotel, tab Cobros de
  Ajustes visible con el resto oculto, stats y orden Llegadas·Salidas·En casa en Recepción).

---

## 2026-12-10 — Paquete 5: panel del administrador global (8.65)

**Pedido del responsable:** panel global separado del de hoteles, con secciones Resumen, Hoteles
(+ detalle con tabs, incluida la activación de módulos de la tarea 1.6), Usuarios, Auditoría y
Sistema, usando los componentes del paquete 4 y sin exponer datos de huéspedes ni secretos.

**Hecho comprobado:**

- **Layout propio** en `src/app/(platform)/`: encabezado oscuro "**Administración tuhotel**"
  (chip GLOBAL), navegación propia y selector **"Entrar al panel de un hotel"**. Verificación en
  servidor con `getSession()` + `isPlatformAdmin`; cualquier otro usuario recibe **404** (probado en
  E2E y en producción). Desde el panel de hoteles el acceso sigue en el encabezado (escudo).
- **Módulos por hotel** (mig. **`0058`**, aplicada): `get_session_context` suma
  `enabled_modules`/`modules_configured`; `set_hotel_modules` (solo platform admin, catálogo cerrado,
  audita). Sin configurar = todos habilitados (compatible). El gate vive en `requirePermission`
  (404 si está apagado, con pantalla `calendar` distinguida de `rooms`) y en el sidebar (desktop y
  celular). Probado en DB (`hotel_modules.test.ts`, 5 tests) y en producción apagando Reportes para
  el demo (404 + sin ítem), con restauración.
- **Secciones**: Resumen (hoteles activos/suspendidos, usuarios, reservas del mes por hotel solo
  números, hoteles sin cobros, sin clave de webhook y sin sitio publicado); Hoteles (DataTable con
  nombre/slug/estado/módulos/publicado/dominio/cobros/alta, buscador `q` y filtro por estado, alta
  con primer administrador vía RPC `create_hotel` + auth + membresía, con compensación); detalle
  `/admin/hoteles/[id]` con tabs General (suspender/reactivar), Módulos (checkboxes del catálogo),
  Usuarios, Web y dominio, Cobros (solo estado desde referencias a Vault) y Auditoría (saneada, sin
  claves de huésped); Usuarios (acciones existentes mudadas, mismos campos/botones); Auditoría global
  filtrable por hotel/actor/acción/fecha; Sistema (`/api/health`, `APP_ENV`, versión, estado del
  entorno y botón de Sentry del paquete 2).
- **Migración de rutas**: acciones y `DeleteUserButton` movidos con `git mv` a
  `(platform)/admin/` (ninguna acción borrada; redirects de usuario ahora a `/admin/usuarios`) y la
  página vieja eliminada; `/admin` es el Resumen.
- **Verificado**: typecheck, lint, **212 unitarias**, DB módulos 5/5, E2E admin/equipo/panel y
  completo previo del paquete 4 (13 passed), desplegado (Version ID `24674968-…`) y comprobado
  contra producción con la cuenta platform-admin de la suite (resumen, hoteles, módulos, sistema,
  404 para usuario de hotel y gate de módulo apagado).

---

## 2026-12-10 — Corrección 7: guardas del admin global y "hoy" por zona horaria (8.66)

**Pedido del responsable:** guarda `requirePlatformAdmin()` con 404 al inicio de cada página de
`(platform)` (antes de crear clientes), "hoy" según `hotels.timezone` en app y SQL, y límite de
400 días en `room_occupancy` por rango.

**Hecho comprobado:**

- **Guarda por página**: nueva `requirePlatformAdminPage()` en `src/lib/auth/session.ts` (sesión +
  `notFound()` si no es platform admin), llamada primero en Resumen, Hoteles, Hoteles/[id], Usuarios,
  Auditoría y Sistema — antes de cualquier `createAdminClient`/`createClient` — y también en el layout
  (que ahora la usa directamente). La guarda que lanza para server actions quedó como
  `requirePlatformAdminSession()` (renombre interno, mismas acciones).
- **"Hoy" por hotel**: `hotelToday(timezone, at?)` en `src/lib/hotel-today.ts` (Intl/`en-CA`, fallback
  UTC ante zona inválida), con prueba del caso 22:30 AR = 01:30 UTC → fecha argentina. Aplicado en
  recepción, reportes (rango por defecto desde el hoy del hotel), calendario (default y mes actual),
  `site-block` y `reservar` (defaults de fechas), exponiendo `timezone` en `HotelAccess` (sesión) y en
  `PublicHotel`. `date-format.ts` sin cambios (UTC correcto para fechas sin hora). En
  `report-export.ts` la validación de fecha ya no usa el slice ISO (compara componentes UTC).
- **SQL (mig. `0059`, aplicada)**: `room_occupancy(uuid)` y `hotel_blocks` usan
  `(now() at time zone h.timezone)::date`; `room_occupancy` por rango rechaza **>400 días**;
  `get_session_context` suma `timezone`. Pruebas DB nuevas `hotel_today.test.ts` (rango 400 ok / 401
  rechazado, ocupación `checked_in` según hoy del hotel, bloques vigentes por zona).
- **Verificado**: typecheck + lint + **215 unitarias** + `npm test` (DB **149 passed**) + E2E admin
  (2 passed, con loop 404 sobre `/admin`, `/admin/hoteles`, detalle y `/admin/auditoria` para usuario
  de hotel) y suite completa previa en verde; desplegado (Version ID `6e067cfa-…`) y comprobado en
  producción: las cuatro rutas responden 404 sin datos para el usuario de hotel demo.

---

## 2026-12-10 — Corrección: el menú lateral expandido corre el contenido (8.67)

**Reporte del responsable:** al fijar el menú expandido, el `<main>` conservaba `lg:pl-16` y el
aside (`w-64`) quedaba encima del contenido.

**Hecho comprobado:**

- **Cookie + atributo**: el toggle guarda `sidebar-expanded` en cookie (y `localStorage`); el layout
  del servidor lee la cookie y renderiza `data-sidebar="expanded|collapsed"` en `.app-shell`, así el
  primer render ya trae el padding correcto (sin salto al recargar). El `Sidebar` además actualiza el
  atributo al instante al alternar.
- **CSS, no props**: reglas en `globals.css` solo en `lg+` — expandido: `main` a `pl-16rem` (con
  `transition-[padding] duration-150` en el `<main>`) y aside a `16rem` sin sombra; contraído + hover:
  el aside se expande superpuesto **con sombra** y el contenido no se mueve. En celular/tablet no
  cambia nada. (Se evitó `group` en el contenedor: rompería el hover propio del aside.)
- **E2E nuevo** `e2e/sidebar.spec.ts` a 1440 px: expandir corre el título (x≈296 con el contenedor
  centrado), recargar mantiene la posición (cookie), contraer lo devuelve (x≈200). Verificado también
  contra producción con la misma secuencia. Desplegado (Version ID `482f5335-…`).

---

## 2026-12-10 — Paquete 8: cuenta del huésped y módulo Comercio (POS) (8.68)

**Pedido del responsable:** cuenta corriente por reserva (consumos), POS completo con ticket térmico,
check-out con saldo/motivo y detalle de cuenta — **sin facturación fiscal** (ajuste explícito: nada de
ARCA/facturadores ni CSV para facturar; el N° de comprobante del sistema propio del hotel se anota a mano).

**Hecho comprobado:**

- **Migraciones `0060`–`0063`** (aplicadas a staging): `booking_charges`, `pos_points`,
  `pos_products`, `pos_sales` (número correlativo por hotel, lock del hotel en el RPC) y
  `pos_sale_items` (nombre/precio copiados), RLS tipo `payments`; permisos nuevos `charges.add/void`
  y `pos.view/sell/void/manage` con backfill (hotel_admin todo, recepción vender+cargar, y rol nuevo
  **Cafetería** = view+sell, plantilla y por hotel). `bookings.invoice_number` y
  `set_hotel_ticket_width` (58/80, `settings.manage`). La 0062 agrega la FK venta→reserva y la 0063
  quita una FK redundante que volvía ambiguos los embeds.
- **Saldo centralizado**: `booking_balance` redefinida (alojamiento + consumos vigentes − pagos) y
  espejo TS `accountSummary` (`src/lib/booking-account.ts`), usada en Recepción y en el detalle de
  Reservas. RPCs auditadas `add_booking_charge`/`void_booking_charge` (solo `checked_in`, motivo
  obligatorio; los del POS solo se anulan anulando la venta), `create_pos_sale` (precios **siempre**
  de la base — el precio del cliente se ignora —; modo `paid` con medio de pago o `charge` a reserva
  `checked_in` con apellido coincidente sin acentos/mayúsculas, venta+consumo en la misma transacción)
  y `void_pos_sale` (anula venta y su consumo).
- **Comercio** (`/comercio`, módulo **apagado por defecto** también si el hotel no configuró módulos —
  verificado en producción 404 → visible al habilitar): venta pensada para tablet (punto de venta,
  productos por categoría, cantidades +/−, **Cobrar ahora** / **Cargar a habitación** con selector de
  huéspedes en casa + apellido), productos CRUD (precio/orden/activar, `pos.manage`), ventas del día
  con ticket y anulación, y cierre del día (por medio de pago, cargado a habitaciones, anulaciones)
  imprimible.
- **Ticket** (`/comercio/ticket/[saleId]`, 80 mm default / 58 mm desde Ajustes → Cobros): hotel, punto,
  número, fecha/hora en zona del hotel, ítems, total; si es cargo, línea de habitación+apellido y
  firma; si se pagó, el medio; siempre "Comprobante no válido como factura". El detalle de cuenta
  (`/bookings/cuenta/[id]`) usa el mismo pie y muestra el N° de comprobante si se cargó.
- **Recepción/check-out**: sección **Cuenta** en tarjetas y en Reservas (alojamiento, consumos con
  enlace al ticket, pagos, saldo; alta de consumo manual y anulación con motivo). Check-out con saldo
  > 0 exige motivo (queda en auditoría `check_out_with_balance`) y acepta N° de comprobante opcional
  (guardado en la reserva y auditado como `booking.invoice_number`). Sin CSV de facturación.
- **Reportes**: sección Comercio con ventas por día/punto/producto y cargado vs. cobrado en el momento.
- **Bug cazado en E2E**: el gate de módulos trataba el permiso `payments.*` (no es pantalla) como
  módulo apagado → 404 al cobrar; corregido en `isModuleEnabled` (fuera del catálogo no se gatea).
- **Verificación**: typecheck + lint + **215 unitarias** + `npm test` (DB **156 passed**, con
  `pos_charges.test.ts`: aislamiento entre hoteles, precio manipulado ignorado, apellido
  incorrecto/sin check-in rechazados, anulación con auditoría y saldo) + E2E completo **16 passed /
  1 skipped** (nuevo `comercio.spec`: café + 3 medialunas cargados a habitación, visibles en
  Recepción, cobro del saldo, check-out con comprobante y detalle de cuenta) + producción (módulo
  apagado por defecto). Desplegado (Version ID `3bcdb23d-…`).

---

## 2026-12-10 — Paquete 9: términos, privacidad y política publicada por hotel (8.69)

**Pedido del responsable:** actualizar los borradores legales (términos y privacidad) sin inventar
datos (todo lo no definido en **[pendiente]**), crear el acuerdo de encargo y la plantilla de política
por hotel, y publicar esa política desde el sistema solo cuando el hotel cargue sus datos legales.
Incluye el complemento fiscal (tuhotel no factura; aviso en check-out/detalle/Ajustes) y el de
titularidad/minimización (software de Leonel López; documento en check-in opcional/desactivable).

**Hecho comprobado:**

- **docs/17 reescrito**: fuera piloto/datos ficticios/pagos simulados/`*.netlify.app`/Sentry sin
  conectar y referencias técnicas en el texto entregable (quedan en un anexo interno). Objeto con
  **todos los módulos actuales** (incl. check-in web, cobros MP, asistente IA y Comercio) activables
  por hotel, dominio `tuhotel.app` **[pendiente de compra]**, cuentas/roles (incl. **Cafetería**),
  responsabilidad del hotel (**+ emitir sus facturas con su propio sistema**), rol responsable/
  encargado con AAIP a cargo del hotel, cobros sin intermediación de fondos, relación con el huésped
  (con **[pendiente]** de botón de arrepentimiento), sección fiscal completa del complemento,
  asistente IA (sugerencias, proveedor externo, no cargar datos de huéspedes), propiedad intelectual
  con la redacción de titularidad de **Leonel López** y licencia no exclusiva, uso aceptable,
  suspensión, fin del servicio con exportación, incidentes, backups **[pendiente plan Supabase]**,
  cambios con aviso **[pendiente: N días]**, tarifa mensual cuyo comprobante emite el prestador
  **[pendiente condición fiscal]** y responsabilidad/ley/jurisdicción **[pendiente revisión legal]**.
  Anexo A completo, con la fila de facturación del servicio aclarada y **"Facturación del hotel a sus
  huéspedes | Cada hotel | Fuera del alcance de tuhotel"**.
- **docs/23 reconvertida** en política de tuhotel: responsable solo de los datos de **cuentas del
  panel** (nombre, correo, rol, accesos/auditoría, 2FA); los de huéspedes quedan a cargo de cada hotel
  como responsable (remite al encargo y a su política); proveedores como encargados/subencargados
  (Supabase, Cloudflare, Mercado Pago, Resend, Sentry, OpenAI solo con el texto de indicaciones),
  transferencias internacionales **[pendiente]**; cookies de sesión y preferencias, sin publicidad ni
  seguimiento; derechos Ley 25.326, seguridad, cambios y contacto **[pendiente]**.
- **docs/25 nuevo** (acuerdo de encargo art. 25: objeto/duración, tipos de datos incl. documento y
  consumos, solo instrucciones del hotel, confidencialidad, seguridad, subencargados y aviso de
  cambios, asistencia a titulares, incidentes, devolución/eliminación, prohibición de fines propios;
  minimización explícita) y **docs/26 nuevo** (plantilla por hotel con `{razón social/CUIT/domicilio/
  email}`, minimización, encargado tuhotel, proveedores de pago, conservación **[pendiente]**,
  derechos y AAIP).
- **Sistema**: migración **`0064`** (`set_hotel_legal_data`, auditada sin valores; prueba DB
  `hotel_legal.test.ts`). Ajustes → Web y dominio: sección **Datos legales del hotel** con Alert
  warning "Completá los datos legales para publicar tu política de privacidad" si faltan. Ruta pública
  **`/h/{slug}/privacidad`** que renderiza la plantilla (espejo en `src/lib/legal-privacy-template.ts`,
  ES/EN) con los datos del hotel; sin datos completos → **404**. `PublicHotel.legal` nuevo. Links en el
  pie y junto a los formularios de reserva y check-in web ("Al enviar aceptás la política de
  privacidad"), solo cuando está publicada. Aviso fiscal chico bajo el total en check-out y detalle de
  cuenta + Alert info en Ajustes (ancho de ticket). Verificado que el documento en check-in ya era
  desactivable (configuración existente del hotel, sin cambios).
- **Verificación**: typecheck + lint + **215 unitarias** + `npm test` (DB **159 passed**) + E2E
  completo **18 passed / 1 skipped** (nuevos: privacidad con datos existe y link aparece; sin datos,
  404 y sin link); desplegado (Version ID `40dce67b-…`) y comprobado en producción (sin datos → 404
  visible y sin link en el pie).

---

## 2026-12-10 — Categorías predefinidas de Comercio y filtro en la venta (8.70)

**Consulta del responsable:** qué es el campo "Orden" al agregar un producto y si se pueden tener
categorías predefinidas para filtrar por ellas al vender.

**Hecho comprobado:**

- **"Orden" explicado en la UI**: es la posición del producto dentro de su categoría en la pantalla
  de venta (menor número = primero). Quedó como texto de ayuda visible en el alta de producto con esa
  explicación.
- **Categorías predefinidas** (mig. **`0065_pos_categories.sql`**, aplicada): tabla `pos_categories`
  por hotel con RLS (`pos.view` lee, `pos.manage` escribe), sembrada desde las categorías ya usadas
  en productos. Gestión en Comercio → Productos: alta de categoría (con su orden en el filtro) y lista
  con cantidad de productos; no se puede borrar una categoría con productos (la acción lo frena con el
  motivo). El alta de producto ahora elige la categoría de un **selector** con la lista (texto libre
  solo si todavía no hay ninguna cargada).
- **Filtro en la venta**: selector "Categoría" junto al punto de venta (Todas + categorías), que
  filtra la grilla sin recargar; las categorías heredadas de productos existentes ("legacy") también
  aparecen en el filtro. Prueba DB `pos_categories.test.ts` (aislamiento, `pos.manage` vs recepción,
  duplicados) y aserción del filtro en el E2E de Comercio.
- **Verificado**: DB categorías 3/3, typecheck/lint, build y E2E de Comercio en verde; desplegado
  (Version ID `805363f9-…`) y comprobado en producción (filtro y alta de categoría presentes; demo
  restaurado a sin-configurar).

---

## 2026-12-10 — Comercio separado en pestañas Vender / Productos (8.71)

**Pedido del responsable:** separar la venta de los productos y puntos de venta; la carga de
productos va en otra pestaña del mismo módulo y la parte de ventas solo se ocupa de vender.

**Hecho comprobado:**

- **Pestañas por URL** (`?tab=vender|productos`, `Tabs` del paquete 4) en `/comercio`:
  **Vender** (default) concentra la operación — panel de venta con filtro de categoría, ventas del
  día y cierre — y **Productos** concentra la gestión: alta de producto (categoría desde la lista
  predefinida), alta de punto de venta, alta/gestión de categorías y tabla de productos con
  precio/orden y activar/desactivar. Sin `pos.manage`, la pestaña Productos muestra un aviso informativo.
- El texto de ayuda de "Orden" y el cierre del día quedan cada uno en su pestaña; las acciones RPC y
  los permisos no cambian.
- **Verificado**: typecheck + lint + build + E2E de Comercio (navegación Vender→Productos→Vender
  dentro del flujo de venta completo) en verde; desplegado (Version ID `7cfe57e4-…`) y comprobado en
  producción (Vender por defecto sin la sección de productos en el DOM; Productos abre al hacer clic;
  demo restaurado a sin-configurar).

---

## 2026-12-10 — Productos/categorías solo con `pos.manage` (8.72)

**Pedido del responsable:** la carga de productos y categorías debe estar administrada por un usuario
con permisos, para que los empleados que solo venden no puedan tocar nada que el hotel no haya verificado.

**Hecho comprobado:**

- La pestaña **Productos** ya no se renderiza para quien no tiene `pos.manage` (solo ve **Vender**;
  si entra directo a `?tab=productos`, ve el aviso informativo). Las server actions de alta/edición de
  productos, puntos y categorías ya exigían `pos.manage`, y las políticas RLS de escritura de
  `pos_products`/`pos_points`/`pos_categories` también.
- **Prueba DB nueva** en `pos_categories.test.ts`: el rol **Cafetería** (`pos.view`+`pos.sell`) puede
  *ver* categorías y productos, pero crear un producto o una categoría devuelve **42501** por RLS.
- Verificado: typecheck + lint + DB categorías 4/4 + E2E de Comercio; desplegado (Version ID
  `db3c514e-…`) y comprobado en producción con el admin del demo (ambas pestañas visibles con
  permiso; demo restaurado).

---

## 2026-12-10 — Membresías multi-rol (8.73)

**Pedido del responsable:** que haya usuarios con más de un rol asignados por el administrador del
hotel; hoy solo se podía asignar uno por usuario.

**Hecho comprobado:**

- **Migración `0066_membership_roles.sql`** (aplicada a staging): tabla `membership_roles`
  (membresía × rol) sembrada desde `memberships.role_id`, trigger de siembra al crear membresías,
  `has_permission` por **unión de roles asignados** (con fallback al primario) y
  `get_session_context` con `roles[]` + permisos unificados. Nuevo RPC
  `set_membership_roles` (staff.manage del hotel o admin global, no auto-edición salvo platform,
  mínimo un rol, valida roles del hotel, audita sin datos sensibles).
- **Interfaz**: en **Equipo** el alta acepta varios roles tildados (el primero queda primario) y cada
  membresía edita su conjunto con checkboxes ("Guardar roles"); en **Usuarios** del panel global pasa
  lo mismo por membresía. El dashboard muestra todos los roles ("Rol: a, b") y el detalle de hotel del
  admin global lista un badge por rol.
- **Verificado**: DB `membership_roles.test.ts` 5/5 (unión de permisos, quitar un rol quita solo sus
  permisos, lista vacía y rol desconocido rechazados, no auto-edición); typecheck/lint/build; E2E
  admin/equipo/panel en verde (el spec de admin ahora cambia roles con checkboxes); desplegado
  (Version ID `6ad8b86d-…`) y comprobado en producción asignando Cafetería como segundo rol al
  usuario del demo desde Usuarios (persiste tras recargar) y retirándolo después.

---

## 2026-12-10 — Rol maestro Administrador del hotel en la asignación (8.74)

**Pedido del responsable:** el administrador hotelero tiene acceso a todos los módulos (y a crear
usuarios de su hotel); cuando ese rol está marcado, quiere que se marquen todos.

**Hecho comprobado:**

- **Componente compartido** `RoleCheckboxes` (cliente): tildar **Administrador del hotel** marca
  todos los demás roles y los deja deshabilitados (con la leyenda "(incluye todos)"); solo se guarda
  ese rol, suficiente porque ya incluye los permisos. Destildarlo rehabilita los demás con la
  selección previa para ajustar a mano. Una membresía que ya tiene ese rol se muestra con todo
  tildado y bloqueado, sin tocar la base.
- Aplicado en los tres lugares de asignación: alta y edición en **Equipo**, y edición por membresía
  en **Usuarios** del panel global.
- **Verificado**: typecheck + lint + build + E2E admin/equipo (el spec marca el rol maestro y
  comprueba que Cafetería queda tildada y deshabilitada antes de seguir el flujo); desplegado
  (Version ID `c06ea73e-…`) y comprobado en producción: la membresía administradora del demo se
  muestra con **7 de 7 roles tildados y deshabilitados**.

---

## 2026-12-10 — Huéspedes sin duplicados por email + expediente con historial (8.75)

**Pedido del responsable:** evitar duplicados de huéspedes (en el demo todos eran "Leonel Lopez")
y agregar un historial de visitas en una pestaña separada, estilo expediente.

**Hecho comprobado:**

- **Migración `0067_guests_dedup.sql`** (aplicada a staging): normaliza emails, fusiona los
  duplicados existentes por `(hotel, email)` (principal = más reservas; conserva datos faltantes;
  en el demo las 7 fichas "Leonel Lopez" quedaron en **1 con sus 6 reservas**, 23→17 fichas),
  índice único parcial por email normalizado, `merge_guests` auditada (permiso `guests.edit` o
  admin global; mismo hotel) y reuso por email en `create_web_booking` (sin pisar datos públicos)
  y `create_booking` de panel (completa solo el teléfono faltante). Sin email quedan permitidos
  los homónimos.
- **Interfaz**: la lista muestra conteo de visitas y botón **Expediente**, que abre la ficha con
  pestañas **Datos** (edición; aviso si el email ya existe — abre la ficha existente — y formulario
  para fusionar una duplicada) e **Historial de estadías** (tarjetas Estadías/Noches/Última
  visita/Próxima llegada y tabla de reservas; sin `bookings.view` muestra aviso).
- **Verificado**: DB `guests_dedup.test.ts` 6/6 (único por email, homónimos sin email, reuso web
  sin pisar datos, reuso de panel completando teléfono, fusión con traspaso de reservas,
  cross-hotel 23514 y sin permiso 42501); suites completas **174 DB + 215 unitarias**;
  typecheck/lint/build; E2E nuevo `guests.spec.ts` (alta, pestañas, duplicado bloqueado);
  desplegado (Version ID `0a7cef11-…`) y comprobado en producción (una sola fila "Leonel Lopez";
  su historial lista la reserva finalizada `RG-000009`).

---

## 2026-12-10 — Pop-up de posible duplicado: mismo nombre/teléfono, otro email (8.76)

**Pedido del responsable:** si nombre y apellido coinciden con una ficha pero el correo es otro,
avisar (pop-up para recepción) por si la persona cambió su email, ya que se detectó que estuvo antes.

**Hecho comprobado:**

- **Antes (situación consultada):** con email distinto se creaba una ficha nueva en silencio; el
  nombre repetido no frenaba nada.
- **Detector compartido** `src/lib/guest-duplicate.ts`: compara nombre normalizado (minúsculas, sin
  acentos ni espacios de más) y teléfono por dígitos (≥8 dígitos, sufijo). Las fichas con el
  **mismo** email no cuentan (sigue la deduplicación D-132). Aplica al crear **reserva de panel**
  (`createBooking`) y **huésped manual** (`createGuest`); no a la web pública (privacidad).
- **Pop-up** `DuplicateGuestDialog` (overlay en servidor): muestra cada ficha detectada con su
  contacto, el motivo ("mismo nombre" / "mismo teléfono") y las estadías registradas si hay permiso.
  En reservas ofrece **Usar esta ficha** con el checkbox "¿Cambió su email o teléfono? Actualizar la
  ficha existente con los datos cargados" (si el email nuevo ya es de otra ficha, la base rechaza
  con aviso claro) o **Crear reserva con un huésped nuevo**. En huéspedes ofrece ver la ficha
  existente o crearla de todos modos. En ambos flujos lo cargado se conserva al cancelar/confirmar.
- **Verificado**: unitarias 222 (7 nuevas del detector: acentos, mismo email excluido, teléfono por
  sufijo); typecheck/lint/build; E2E `guests.spec.ts` ampliado (pop-up en alta manual creando de
  todos modos, y pop-up en reserva usando la ficha y actualizándole el email); desplegado
  (Version ID `60d0a813-…`) y comprobado en producción cargando "Leonel Lopez" con un email distinto
  en Nueva reserva: aparece el pop-up con su ficha registrada, sin crear ninguna reserva.

---

## 2026-12-10 — Botón «Elegir foto» distinguible en Habitaciones (8.77)

**Pedido del responsable:** el botón de elegir archivo de las fotos de habitaciones no se distingue.

**Hecho comprobado:**

- Era el único input de archivo con el botón nativo del navegador (sin estilo propio): en el editor
  web los inputs ya iban ocultos detrás de botones con estilo. Se reemplazó por un botón visible
  **«Elegir foto…»** en `RoomPhotoInput` (label con borde/fondo, anillo de foco por teclado,
  deshabilitado mientras sube) junto al texto «PNG, JPG, WebP o GIF» / «Subiendo…». La subida sigue
  al elegir el archivo, igual que antes.
- **Verificado**: typecheck + lint + build; desplegado (Version ID `ea5ecb39-…`) y comprobado con
  navegador: el botón se muestra al abrir el formulario de categoría y al hacerle clic se abre el
  selector de archivos del sistema.

---

## 2026-12-10 — Error 1102: causa confirmada y pase a Workers Paid aprobado (8.78)

**Consulta del responsable:** qué es el Error 1102 y si pagando desaparece también en producción.

**Hecho comprobado:**

- Con `wrangler tail` y pedidos reales: `Exceeded CPU Limit` / `Worker exceeded CPU time limit`
  en `/login`, `/h/demo-giraldilla` y `/dashboard`; respuestas 503 intermitentes (200 y 503 en el
  mismo minuto). La cuenta está en el plan gratuito (**10 ms de CPU por request**), que el SSR de
  Next.js supera. Sin cambios de datos ni de código implicados.
- **Decisión**: el responsable aprueba comprar **Workers Paid (USD 5/mes)**. Se agregó
  `"limits": { "cpu_ms": 60000 }` a `wrangler.jsonc` (validado con `wrangler deploy --dry-run`).
  El despliegue de prueba fue rechazado por la API (`CPU limits are not supported for the Free
  plan`, código 100328) sin modificar la versión activa.
- **Pendiente del responsable**: contratar el plan en el dashboard de Cloudflare (requiere su
  tarjeta; el token de wrangler no tiene alcance de facturación). Al confirmar, se redespliega y
  se verifica con `wrangler tail` que no aparezca `Exceeded CPU Limit`. El límite es por request,
  así que el tráfico de producción no lo dispara por sí solo (escala el costo, no el error).

---

## 2026-12-11 — Workers Paid activado: Error 1102 subsanado (8.79)

**Hecho comprobado:**

- El responsable contrató **Workers Paid** en el dashboard de Cloudflare. Se redesplegó con
  `limits.cpu_ms = 60000` ya configurado (Version ID `3d78d46e-878f-482d-8c04-475ec9328ea1`); la
  API aceptó el límite (en Free lo había rechazado con código 100328).
- **Verificación**: `/login` (×4), `/h/demo-giraldilla` (×3) y portada en **200 sostenido**;
  `wrangler tail` durante pedidos a login/sitio/reserva/dashboard sin ningún
  `Exceeded CPU Limit` (rutas en `Ok`; único error logueado, el esperado de sesión requerida sin
  cookie); login real con navegador + panel de Habitaciones OK en producción (antes el login por
  navegador ni siquiera cargaba por el 1102).
- El límite de CPU es por request: el crecimiento de tráfico no lo dispara por sí solo; escala el
  costo variable del plan cuando se supera lo incluido.

---

## 2026-12-11 — Cargos a habitación con confirmación de adulto, configurable por hotel (8.80)

**Pedido del responsable:** en Comercio puede haber menores que pidan a la habitación solo con el
apellido; agregar que en ese caso se exija un adulto, decidible por cada hotel (algunos lo aceptan).

**Hecho comprobado:**

- El sistema no guarda edades (las personas declaradas no tienen fecha de nacimiento), así que la
  regla es operativa: con la política activa, el empleado confirma en el momento que un adulto
  responsable autorizó el consumo (presente o a distancia).
- **Migración `0068_pos_adult_confirmation.sql`** (aplicada a staging): clave
  `pos_charge_requires_adult` en `hotels.settings` (default apagado), RPC
  `set_hotel_pos_config` (`settings.manage`, auditada) y `create_pos_sale`/`add_booking_charge`
  redefinidas (firmas viejas eliminadas) exigiendo `p_adult_confirmed` cuando la política está
  activa; la confirmación queda en la auditoría. El modo `paid` no se afecta.
- **Interfaz**: Ajustes → Cobros suma el interruptor «Exigir la confirmación de un adulto…»;
  Comercio muestra el checkbox en «Cargar a habitación» (sin tildar, el botón de confirmar cargo
  queda deshabilitado) y Recepción en el cargo manual (tildado obligatorio). Con la política
  apagada no aparece nada nuevo (flujo actual intacto).
- **Verificado**: DB `pos_charges.test.ts` ampliada (rechazo sin adulto en POS y manual 23514,
  cobro inmediato intacto, con adulto pasa y se anula, recepción sin `settings.manage` 42501);
  typecheck/lint; E2E de Comercio en verde; desplegado (Version ID `b2d4cdf6-…`) y comprobado en
  producción activando la política solo para la prueba (checkbox visible en Comercio) y
  restaurándola a apagado.

---

## 2026-12-11 — Buscador de huésped en casa en Comercio (8.81)

**Pedido del responsable:** en el punto de venta, poder filtrar/escribir el número de habitación en
«Huésped en casa» (con muchas habitaciones el desplegable es difícil de recorrer), conservando la lista.

**Hecho comprobado:**

- El `<select>` de huéspedes en casa pasó a un **buscador con lista desplegable** (`SellPanel`):
  filtra por n.º de habitación, nombre del huésped y código de reserva (normalizado, sin
  acentos/mayúsculas), ordena primero las coincidencias por habitación y muestra hasta 8 opciones
  con aviso de cuántas más hay. Escribir en el campo invalida la selección previa hasta elegir una
  fila, para no cargar a una habitación equivocada por texto suelto. La página de Comercio ahora
  pasa habitación, huésped y código por separado (además del texto de la fila).
- **Verificado**: typecheck + lint + build; E2E de Comercio actualizado al nuevo control
  (escribe el código de la habitación de prueba, elige la fila y completa el cargo); desplegado
  (Version ID `307addf6-…`) y comprobado en producción con el módulo Comercio activado solo para
  la prueba (buscador visible con «Escribí el n.º de habitación…»); demo restaurado a
  sin-configurar.

---

## 2026-12-11 — Búsqueda de productos en la pantalla de venta (8.82)

**Pedido del responsable:** con muchos consumibles también se necesita un filtro para buscar en Comercio.

**Hecho comprobado:**

- La pantalla de venta suma el campo **«Buscar producto»** junto a Punto de venta y Categoría:
  filtra la grilla en vivo por nombre de producto o de categoría (normalizado, sin
  acentos/mayúsculas), combinado con los dos filtros existentes; muestra «N productos coinciden»
  con botón **Limpiar búsqueda** y, sin coincidencias, el aviso correspondiente para el
  punto/categoría elegidos. El carrito no se altera al buscar.
- **Verificado**: typecheck + lint + build; E2E de Comercio ampliado (busca «medialuna» en
  minúscula: oculta el café, muestra la medialuna, limpia y todo vuelve); desplegado
  (Version ID `4eb31396-…`) y comprobado en producción (buscador visible, aviso sin coincidencias
  y limpiar funcionando; demo restaurado a sin-configurar).

---

## 2026-12-11 — Ticket con habitación (foto en la venta) y buscador en Ventas del día (8.83)

**Pedido del responsable:** el ticket decía «cargado a la habitación» sin decir cuál (se mezclan) y
Ventas del día necesita un buscador por apellido o habitación para anular tickets de hace horas.

**Hecho comprobado:**

- **Causa del ticket sin habitación**: el ticket leía la habitación desde la reserva; un usuario
  solo de Comercio (rol Cafetería, sin `bookings.view`) no puede leer reservas por RLS, así que su
  ticket salía sin habitación ni código.
- **Migración `0069_pos_sale_room_snapshot.sql`** (aplicada a staging): `pos_sales` guarda
  `booking_code`, `room_code` y `guest_last_name` al vender (con backfill desde la reserva en las
  ventas cargadas existentes) y `create_pos_sale` redefinida para completarlos. Ticket y lista
  leen la foto de la venta, con respaldo en la reserva si faltara.
- **Ticket**: muestra «Cargado a la habitación: <habitación>» en negrita y «Titular: <apellido>
  (<código>)». **Ventas del día**: buscador (`?q=`) por apellido, habitación o código de reserva
  (normalizado, sin acentos) sobre las ventas de hoy (con búsqueda se revisan hasta 1000), badge
  «Cargada a habitación · Hab. X · Apellido», conteo de coincidencias y limpieza; el cierre del
  día se sigue calculando sobre todas las ventas, sin filtrar.
- **Verificado**: DB `pos_charges.test.ts` 9/9 (nueva aserción de la foto en la venta);
  typecheck/lint/build; E2E de Comercio ampliado (ticket con la habitación de prueba y búsqueda
  «gomez» encontrando el cargo); desplegado (Version ID `9abedc8b-…`) y comprobado en producción
  (buscador presente y aviso sin coincidencias; demo restaurado). Se limpió además el residuo de
  prueba de una corrida E2E fallida (venta QA huérfana sin habitaciones).

---

## 2026-12-11 — Cierre del día: impresión limpia y suma por medios seleccionados (8.84)

**Pedido del responsable:** «Imprimir cierre» imprimía toda la página del navegador; crear un
formulario limpio, con los medios de pago en columna y un filtro que sume los medios elegidos
(ej. tarjeta + QR + cargado a habitación).

**Hecho comprobado:**

- Nuevo componente cliente `CierreDia`: filas **en columna** (Efectivo, Débito, Crédito,
  Transferencia, QR según ventas de hoy, más «Cargado a habitaciones»), cada una con checkbox;
  el **total en vivo** suma solo lo tildado, mostrando la composición («Suma: Crédito + QR +
  Cargado a habitaciones») o «Total seleccionado» cuando es parcial. Presets: **Todos**, **Solo
  tarjetas** (débito + crédito) y **Solo cargados a habitación**. Las anulaciones se informan
  aparte y nunca suman. Sin selección, el total queda en $ 0 con el aviso correspondiente.
- **Impresión**: CSS `@media print` que muestra únicamente el resumen (encabezado con hotel,
  «Cierre del día» y fecha, filas con sus importes, total y línea de firma, en A4); el resto de
  la pantalla (venta, ventas del día, navegación) no sale impreso. La selección elegida es la
  que se imprime.
- **Verificado**: typecheck + lint + build (se corrigió un import servidor→cliente en el camino);
  E2E de Comercio ampliado (destildar «Cargado a habitaciones» baja el total y «Todos» lo
  recupera; en modo print solo se ve el cierre y «Vender» queda oculto); desplegado
  (Version ID `0546d239-…`) y comprobado en producción con el módulo activado solo para la
  prueba; demo restaurado a sin-configurar.

---

## 2026-12-11 — «Abrir venta»: pestaña solo para vender a pantalla completa (8.85)

**Pedido del responsable:** en Comercio → Vender, un botón «Abrir» que genere una pestaña nueva
para poner en pantalla completa y que solo permita vender, por comodidad.

**Hecho comprobado:**

- Nuevo botón **«Abrir venta»** en la sección Vender de Comercio: abre en pestaña nueva la ruta
  `/dashboard/{hotelId}/comercio/vender` (grupo `(pos)`, **sin el layout del panel**: no hay menú
  lateral, ventas del día ni cierre). La vista nueva muestra solo la pantalla de venta
  (`SellPanel` completa: punto, categoría, buscador, grilla, pedido, cargo a habitación con la
  política de adulto si aplica), un encabezado mínimo con el hotel, botón **«Pantalla
  completa»**/`«Salir de pantalla completa»` (API de fullscreen del navegador) y «Volver a
  Comercio».
- **Permisos y módulo**: la ruta exige el módulo Comercio activo (404 si está apagado) y
  `pos.view` para abrirla; sin `pos.sell` muestra el aviso y la venta sigue protegida en servidor
  y en la RPC como siempre. Al vender, se llega al ticket existente.
- **Verificado**: typecheck + lint + build; E2E de Comercio ampliado (el botón abre la pestaña
  nueva, se ven «Vender» y el buscador, no existe el link de menú «Comercio» y el botón de
  pantalla completa responde); desplegado (Version ID `931c14a1-…`) y comprobado en producción
  con el módulo activado solo para la prueba; demo restaurado a sin-configurar.

---

## 2026-12-11 — Cantidad borrador + «Añadir» y pedido editable antes de cobrar (8.86)

**Pedido del responsable:** dejar −/+ para fijar la cantidad pero agregar un botón «Añadir» que
vaya creando la lista de lo que se está comprando, para no agregar de más o de menos por error;
en la lista se puede modificar la cantidad o eliminar el consumible.

**Hecho comprobado:**

- En `SellPanel`, cada tarjeta ahora maneja una **cantidad borrador** propia (−/+): no entra al
  pedido hasta tocar **«Añadir»** (deshabilitado con cantidad 0, muestra la cantidad elegida). Si
  el producto ya está en el pedido, la tarjeta avisa «En el pedido: N» y Añadir suma sobre esa
  línea. El borrador se limpia al agregar.
- La **lista del pedido** muestra precio unitario, controles −/+ por línea y botón × para
  eliminar el producto; el total se calcula siempre desde la lista ya agregada (lo que está en
  borrador sin añadir no suma ni se vende). Topes de cantidad alineados con la RPC (máx. 999 por
  línea). Sin cambios de servidor: la venta confirmada sigue llevando los ítems de la lista.
- **Verificado**: typecheck + lint + build; E2E de Comercio actualizado al nuevo flujo
  (cantidad → Añadir → total $ 1.400 → eliminar línea de medialunas → $ 500 → re-agregar →
  $ 1.400, y la venta/cargo/check-out completan); desplegado (Version ID `b0ac85bf-…`) y
  comprobado en producción en la pantalla solo-venta (Añadir deshabilitado sin cantidad, se
  habilita con +, la línea aparece en el pedido y se elimina sin confirmar ninguna venta);
  demo restaurado a sin-configurar.

---

## 2026-12-11 — «Añadir» al tamaño de su texto, en la fila de cantidad (8.87)

**Pedido del responsable:** la caja del botón «Añadir» se ve muy grande; que tome tamaño según el
texto, respetando buena visión de los botones y el número.

**Hecho comprobado:**

- «Añadir» dejó de ocupar el 100% del ancho de la tarjeta en una fila propia: ahora vive en la
  **misma fila** que − / cantidad / +, con ancho según su texto (`px-4`, sin `w-full`) y la fila
  con `flex-wrap` para tarjetas angostas. Los botones −/+ y el número conservan su tamaño (44 px
  de alto; número legible en 16 px semibold).
- **Verificado**: typecheck + lint + build; E2E de Comercio en verde con el nuevo layout;
  desplegado (Version ID `e02e553f-…`) y medido en producción: botón de **76 px** de ancho sobre
  tarjeta de 280 px (antes ocupaba todo el ancho), 44 px de alto; demo restaurado.

---

## 2026-12-11 — Más margen en la pantalla de venta a pantalla completa (8.88)

**Pedido del responsable:** en pantalla completa los márgenes quedan muy arriba y hacia los
lados, pegados a los bordes; darle más margen.

**Hecho comprobado:**

- El contenedor de `/comercio/vender` pasó de `px-4 py-4 sm:px-6` a `px-6 py-7 sm:px-10 sm:py-10
  lg:px-14` (y `space-y-5`), manteniendo el máximo de 1600 px centrado. En pantallas grandes el
  centrado suma margen lateral extra sobre el padding.
- **Verificado**: typecheck + lint + build; E2E de Comercio en verde; desplegado
  (Version ID `4ffd14b8-…`) y medido en producción a 1920×1080: el título «Vender» quedó a
  **216 px del borde izquierdo** y **40 px del superior** (antes: 184/16 px); demo restaurado.

---

## 2026-12-11 — PIN de cargo por estadía: cargar a la habitación deja de depender solo del apellido (8.89)

**Pedido del responsable:** cargar por teléfono/celular puede ser un problema, porque un «vivo»
puede cargar en nombre de otra habitación sabiendo el apellido. Se propuso una tarjeta con el
número de habitación para room service, a mostrar al llevar/retirar lo pedido. Tras comparar
alternativas (constancia de llave, QR único, PIN), el responsable eligió el **PIN por estadía**.

**Hecho comprobado:**

- **Migración `0070_pos_charge_pin.sql`** (aplicada a staging): `bookings.charge_pin_hash`
  (sha256(reserva:pin), nunca el código en claro); `issue_charge_pin` emite/reemite el PIN de 6
  dígitos (recepción operativa, audita sin el código y devuelve el PIN una sola vez);
  `check_in_booking` y `set_booking_guest_arrival` (primera llegada) lo emiten automáticamente
  y lo devuelven; `set_hotel_pos_config` suma `pos_charge_requires_pin`;
  `create_pos_sale`/`add_booking_charge` exigen el PIN cuando la política está activa (errores
  claros: falta el código, todavía no emitido, o no coincide) y lo registran verificado en
  auditoría sin guardar el código. El cobro inmediato no se afecta.
- **Interfaz**: Ajustes → Cobros suma el interruptor del PIN; Comercio y la pantalla solo-venta
  piden el código al cargar a habitación (solo 6 dígitos, botón deshabilitado hasta completarlo
  si la política está activa); Recepción lo pide en el cargo manual y muestra la **tarjeta
  imprimible** del código tras el check-in/llegada («Código para cargos a la habitación» con
  habitación/apellido/reserva e instrucción de guardarlo), con reemisión en la cuenta si se
  pierde (el anterior deja de servir). Default apagado: el comportamiento actual no cambia.
- **Verificado**: DB `pos_charges` + `bookings` 31/31 (hash de 64 caracteres distinto del PIN,
  rechazos sin PIN y con PIN erróneo en POS y manual, aceptación con el emitido, cobro inmediato
  intacto); typecheck/lint/build; E2E Comercio y panel en verde (la tarjeta aparece tras
  check-in); desplegado (Version ID `0d47d3fc-…`) y probado punta a punta en producción
  (emisión, campo visible en la venta, rechazo sin PIN, cargo con PIN y anulación; política y
  demo restaurados, datos de prueba eliminados).

---

## 2026-12-11 — Recepción con refresco automático y «Llegaron todos» (8.90)

**Pedido del responsable:** la página de Recepción debería refrescarse sola cuando llega un
huésped, y el check-in necesita un «llegaron todos» para hacerlo más rápido.

**Hecho comprobado:**

- **Refresco automático** (`AutoRefresh` cliente): cada 15 segundos la página se actualiza
  desde el servidor, solo si la pestaña está visible y no se está escribiendo en un
  input/textarea/select (para no perder tipeo, ej. la seña). Así aparecen solos los check-ins
  web, las llegadas marcadas en otro mostrador y las reservas nuevas del día.
- **«Llegaron todos»**: en cada reserva con personas declaradas y pendientes, un botón marca
  todas las llegadas pendientes en una sola acción (`markAllGuestsArrived`, en orden de
  posición, reutilizando la RPC de llegada individual: la primera emite el PIN de cargo y la
  tarjeta se muestra como en el check-in individual). La marca individual por persona queda
  para correcciones.
- **Verificado**: typecheck + lint + build; E2E nuevo `reception.spec.ts` (0 de 3 → «Llegaron
  todos» → 3 de 3 con tarjeta de código, y una segunda reserva creada con la página abierta
  aparece sola por el refresco); desplegado (Version ID `040c93db-…`) y comprobado en
  producción con el mismo recorrido punta a punta; datos de prueba eliminados.

---

## 2026-12-11 — Recepción en pestañas y PIN también desde el check-in de Reservas (8.91)

**Pedido del responsable:** las listas «Llegadas de hoy», «Salidas de hoy» y «En casa» están todas
juntas y obligan a scrollear mucho; separarlas en pestañas. Además notó que un check-in agregado
por él no le dio el PIN de consumos.

**Hecho comprobado:**

- **Pestañas en Recepción**: nueva navegación por URL (`?tab=llegadas|salidas|en-casa`, con
  conteos en las etiquetas) que muestra **una sola lista por vez** bajo las estadísticas. La
  búsqueda por código de reserva queda visible sobre las pestañas. Cada formulario de la página
  envía la pestaña activa y las acciones la restauran al volver (check-in aterriza en «En casa»,
  check-out en «Salidas», cargos/pagos/llegadas en la suya).
- **Causa del PIN faltante**: el check-in desde **Reservas** (`checkInBooking`) usaba el helper
  genérico de transiciones y descartaba el PIN que devuelve la RPC —la tarjeta solo aparecía
  desde Recepción—. Ahora esa acción captura el código y redirige a Recepción
  (`?tab=en-casa&code=…&pin=…`) con la tarjeta imprimible visible, igual que el check-in de
  Recepción. El botón de reemisión ya existía en la cuenta del huésped en casa.
- **Verificado**: typecheck + lint + build; E2E `reception.spec.ts` ampliado (navegación entre
  pestañas con la sección correcta visible, refresco automático y check-in desde Reservas con
  tarjeta del PIN); desplegado (Version ID `6f082080-…`) y comprobado en producción (tab
  Salidas sin sección de llegadas; check-in desde Reservas aterrizando en «En casa» con la
  tarjeta); datos de prueba eliminados.

---

## 2026-12-11 — Escaneo PC↔celular: la cámara del celular abre la reserva en la PC (8.92)

**Pedido del responsable:** recepción tiene PC; hacer una opción que solo abra un link a la
cámara del celular, para no abrir todo el sistema en el celular o tablet. (Contexto: el QR del
huésped ya se abre con cualquier cámara sin instalar app; lo que faltaba era el puente al
mostrador, manteniendo la validación humana del check-in.)

**Hecho comprobado:**

- **Migración `0071_reception_scan_sessions.sql`** (aplicada a staging): tabla de sesiones de
  escaneo (hotel, creador, código escaneado, vence a los 5 minutos) con RLS
  (recepción operativa del hotel) y RPC `reception_booking_code_by_token` (solo recepción del
  hotel de esa reserva). Librería `jsqr` para decodificar en el navegador.
- **PC**: botón «Escanear con celular» en Recepción → QR de sesión con cuenta regresiva; cada
  2 segundos consulta la sesión y, al llegar el código, abre sola esa reserva en la pestaña
  Llegadas. **Celular**: página liviana sin menú lateral (`/reception/escanear/{sesión}`) con la
  cámara en vivo; al leer el pase (URL con token, URL con código, o código suelto —parser
  compartido con pruebas unitarias—) envía el código a la sesión y avisa «enviado a la
  computadora». Requiere sesión iniciada como recepción en ese navegador (una vez) y permiso de
  cámara; sin cámara, el código se sigue escribiendo en la PC como hasta ahora. La validación de
  personas y la emisión del PIN siguen a cargo de recepción.
- **Verificado**: unitarias del parser 4/4; DB `scan_sessions` 2/2 (creación/escritura por
  recepción del hotel, invisibilidad para otro hotel, token→código solo para su recepción,
  42501 para terceros) —incluye la corrección de un `GRANT EXECUTE` sin `FUNCTION` detectado en
  la primera corrida—; typecheck/lint/build; E2E de Recepción (QR de sesión visible en la PC);
  desplegado (Version ID `10045c6f-…`) y probado punta a punta en producción con dos contextos
  (PC crea la sesión → el «celular» abre solo la cámara, sin menú → guarda el código → la PC
  abre la reserva sola); datos de prueba eliminados.

---

## 2026-12-11 — Recepción móvil: escanear y validar el check-in desde el celular (8.93)

**Pedido del responsable:** si recepción tiene PC, el QR solo ahorra tipear (se deja el puente
anterior); para hoteles que usan celulares, un módulo de recepción adaptado al teléfono para
escanear directo y hacer un check-in rápido.

**Hecho comprobado:**

- Nueva **pantalla liviana** `/dashboard/{hotelId}/reception/movil` (grupo `(pos)`, sin menú
  lateral ni panel de escritorio), enlazada desde Recepción («Recepción móvil», pestaña nueva).
  Arriba, el **escáner directo** con la cámara del propio teléfono (`jsQR`): lee el pase del
  huésped (token o código) y abre su reserva en la misma pantalla, con búsqueda manual por
  código como respaldo. La resolución pase→reserva reutiliza la RPC de recepción.
- La tarjeta móvil muestra código, habitación, titular, fechas y la **lista de personas
  declaradas** con conteo, marca individual y el botón grande **«Llegaron todos»**; sin
  declarados, botón de check-in directo. Al validar se muestra la **tarjeta del PIN** en la
  misma pantalla (y reemisión si el hotel exige PIN). Las acciones de Recepción reutilizadas
  aceptan `returnTo=movil` para volver a la vista móvil con código/PIN, sin pisar el escritorio.
  Debajo, las llegadas de hoy como lista tocable. Permisos y módulo: los mismos de Recepción.
- **Verificado**: typecheck + lint + build; E2E de Recepción ampliado (flujo móvil completo:
  búsqueda por código → 0 de 3 → «Llegaron todos» → tarjeta del PIN en el celular); desplegado
  (Version ID `328f10a8-…`) y comprobado en producción con viewport de teléfono (390×844, sin
  menú lateral, escáner visible, misma validación con PIN); datos de prueba eliminados.

---

## 2026-12-11 — Corrección 10: PIN endurecido, check-out con saldo en la base y rol Administrador protegido (8.94)

**Pedido del responsable (Corrección 10):** tres endurecimientos con migración nueva y pruebas DB.

**Hecho comprobado:**

- **Migraciones `0072_correction10_hardening.sql` + `0073_charge_pin_search_path.sql`**
  (aplicadas a staging): el PIN se genera con `gen_random_bytes` (pgcrypto; en Supabase vive en
  el schema `extensions`, por eso 0073 suma ese schema al `search_path` de `issue_charge_pin` —
  el primer despliegue fallaba en staging con «gen_random_bytes does not exist» y quedó en evidencia
  en el E2E—). `bookings` pasa a **SELECT por columnas para `authenticated` sin
  `charge_pin_hash`** (revocado el de tabla; la única consulta `select *` del front, la lista de
  Reservas, pasó a columnas explícitas). Contadores `charge_pin_failed_attempts`/
  `charge_pin_locked_at`: PIN incorrecto suma intento y audita `charge_pin_failed` (sin el PIN);
  a los 5 bloquea y ambas RPC rechazan con el mensaje de bloqueo —devolviendo centinelas UUID
  (...0001 incorrecto, ...0002 bloqueado) porque un RAISE haría rollback del registro del
  intento—; el acierto reinicia y `issue_charge_pin` reinicia contador y bloqueo. Recepción
  muestra el badge «Código bloqueado» (la columna de bloqueo sí es legible) junto al botón de
  reemisión existente.
- **Check-out con saldo en la base**: `check_out_booking(p_booking_id, p_balance_reason)` exige
  motivo (≥2 caracteres) si `booking_balance > 0` y audita `check_out_with_balance` ahí mismo;
  la acción de Recepción pasa el motivo a la RPC y dejó de auditar el saldo por su cuenta (sigue
  registrando solo el N° de comprobante externo). Llamadas sin el segundo argumento (Reservas/
  Calendario) conservan la firma por default y la base las rechaza si hay saldo.
- **Rol Administrador protegido**: `set_membership_roles` solo permite asignar o quitar
  `hotel_admin` a un admin de plataforma o a un Administrador del hotel de ese hotel
  (`staff.manage` alcanza para el resto). En Equipo, la casilla de Administrador se deshabilita
  para quien no puede asignarla («solo administradores»), y el alta de usuario y el cambio de
  rol puntual aplican la misma guarda en la acción.
- **Verificado**: suites completas **226 unitarias + 182 DB** (nuevas: hash ilegible con
  `bookings.view` 42501, contador/bloqueo/desbloqueo por reemisión/reinicio por acierto,
  auditoría sin PIN, check-out directo sin motivo rechazado, gerente con staff.manage que no
  puede asignar/quitar Administrador pero sí el resto), typecheck/lint/build, E2E de Comercio,
  Recepción, Equipo y Admin en verde (se corrigió además la limpieza del E2E de Comercio, que
  dejaba reservas QA en casa y luego se sumaban al buscador), desplegado (Version IDs
  `ef567c02-…` tras 0073) y comprobado en producción punta a punta: hash ilegible para el dueño
  autenticado, 5 fallos→bloqueo→badge visible→reemisión→cargo OK, check-out con saldo rechazado
  sin motivo y aceptado con motivo; demo restaurado y datos de prueba eliminados.

---

## 2026-12-11 — Paquete 10: comodidad para el personal (8.95)

**Pedido del responsable (Paquete 10):** reservar desde el calendario (clic y arrastre en celdas
libres), buscador global, huésped recurrente con badge, libro de novedades entre turnos y PWA
instalable, con componentes `ui/`, `hotelToday()`, permisos existentes y pruebas DB/E2E.

**Hecho comprobado:**

- **Calendario**: `CalendarDragProvider`/`FreeCellLink` —clic en celda libre abre la reserva
  nueva precargada (habitación, entrada; salida = día siguiente) y arrastrar sobre celdas libres
  de la misma habitación precarga el rango completo (al soltar; salida = último día + 1), solo
  con `bookings.create`. Se corrigió el arrastre nativo del enlace (`dragstart` cancelado) que
  cortaba la selección. La reserva nueva acepta `roomId` además de los parámetros del aviso de
  duplicado. El arrastre del **borde de una reserva existente** quedó **diferido a BACKLOG**
  (no hay RPC de modificación de fechas; exige recalcular precio y validar disponibilidad).
- **Buscador global**: lupa en el encabezado y **Ctrl/Cmd+K**, diálogo con navegación por
  teclado (↑/↓/Enter/ESC), búsqueda en servidor (mínimo 2 caracteres, debounce, límite 5 por
  grupo) en reservas (código y huésped), huéspedes (nombre/email/documento) y habitaciones
  (código), mostrando solo los grupos con permiso.
- **Huésped recurrente**: en la reserva nueva, al escribir email/documento se sugiere la ficha
  existente (nombre, contacto, documento y visitas finalizadas) y «Usar este huésped» completa
  los datos y vincula la ficha (`guestId`); el documento de un huésped nuevo se guarda en su
  ficha tras crear. La ficha ya tenía historial/visitas (8.75) y ahora Recepción y Reservas
  muestran el badge **«Recurrente»** para huéspedes con estadías finalizadas anteriores.
- **Novedades**: migración `0074` (`shift_notes` con prioridad, habitación/reserva opcionales,
  resolución auditada; permisos `notes.view/create/resolve` a recepción y administración en
  plantillas y hoteles existentes), pantalla **Novedades** (ítem en Operación: alta con
  prioridad/habitación/reserva, pendientes primero, filtro por día del hotel y resolución),
  alerta de importantes sin resolver en Recepción (con resolución inline) y campana con conteo
  en vivo + sección en Notificaciones (desaparecen al resolverse, sin filas falsas).
- **PWA**: manifest `tuhotel` (`start_url=/dashboard`, `display=standalone`, tema brand
  `#134e48`), íconos provisorios 192/512/180 generados (fáciles de reemplazar por el logo),
  service worker que cachea **solo** estáticos/íconos/manifest y sirve `/offline` sin conexión
  (nunca documentos ni datos; API/RSC siempre a red), registro en el layout raíz y CSP con
  `worker-src 'self'`/`manifest-src 'self'` más `camera=(self)` en Permissions-Policy (los
  escaneos QR ya la necesitaban; antes estaba bloqueada).
- **Verificado**: typecheck + lint + build; unitarias **227** (parser de escaneo y cabeceras
  CSP/PWA); DB `shift_notes` 4/4 dentro de la suite; E2E de Calendario (clic y arrastre con
  fechas/habitación precargadas), Recepción (Ctrl+K, novedades→alerta→resuelta, móvil), Huéspedes
  (sugerencia recurrente) y Panel (manifest/SW/CSP); desplegado (Version ID `d960b48e-…`) y
  comprobado en producción punta a punta (manifest/SW/CSP, clic en calendario, sugerencia,
  Ctrl+K y novedad con alerta y resolución; datos de prueba eliminados).

---

## 2026-12-11 — Paquete 11: portal del huésped, reseña, indicadores del dueño y seña online (8.96)

**Pedido del responsable (Paquete 11):** portal público por token con wifi solo en estadía,
reseña tras el check-out, indicadores del dueño en Reportes (SQL) y seña online configurable;
lo de emails queda preparado pero apagado hasta Resend (E.62).

**Hecho comprobado:**

- **Migraciones `0075` + `0076`**: `guests.do_not_contact`; `bookings.deposit_cents`,
  `review_requested_at`, `review_email_sent_at`; RPCs `set_hotel_guest_portal_config` (wifi,
  indicaciones, enlace de reseña; audita sin secretos) y `set_hotel_deposit_config`
  (porcentaje/mínimo); `guest_portal_info` por token (reserva, horarios, dirección legal +
  indicaciones + mapa, wifi solo entre entrada y salida, consumos no anulados y saldo calculado
  en la RPC sin documentos ni otros huéspedes; vence a los 7 días del check-out);
  `pending_review_email_bookings` (preparación del email a 1 día, solo admin de plataforma);
  `owner_metrics_period`/`owner_metrics` (ocupación, ADR, RevPAR, noches, cancelaciones,
  estadía, origen y serie diaria prorrateando ingresos, con comparación al año anterior y
  chequeo `reports.view`); `create_web_booking` con la foto de la seña y
  `confirm_web_payment` validando contra ella (tipo `deposit`/`full`). La 0076 otorga SELECT por
  columna de las columnas nuevas (la lista de Reservas había quedado vacía sin eso).
- **Portal** (`/h/{slug}/mi-estadia/{token}`, bilingüe ES/EN con `T`, colores del sitio del
  hotel): tarjeta de reserva con horarios, cómo llegar con botón a Google Maps, wifi visible
  solo en estadía, consumos y saldo (con desglose de seña si aplica) y botón al WhatsApp del
  hotel.
- **Reseña**: Ajustes → Cobros suma portal y seña; en Reservas, la reserva finalizada muestra
  **«Pedir reseña»** (abre WhatsApp al teléfono del huésped con el mensaje y el enlace, registra
  la fecha una sola vez) o el badge «Reseña pedida», y no se muestra si el huésped está marcado
  «No contactar» (casilla nueva en la ficha) o si no hay enlace configurado. El email automático
  quedó solo preparado en la base, apagado hasta Resend.
- **Seña web**: el formulario muestra «Pagás ahora (seña)» y «Resto a pagar en el hotel» antes
  de pagar; Mercado Pago cobra la seña esperada y el webhook valida ese monto (el resto queda
  como saldo en Recepción y en el portal).
- **Verificado**: suites completas **227 unitarias + 190 DB** (portal vencido/puesto en fecha,
  pago menor que la seña rechazado, seña→saldo→pago en el hotel→saldo 0, métricas con prorrateo
  origen/diario/añ anterior y rechazo sin permiso), typecheck/lint/build, E2E público/panel/
  huéspedes en verde, desplegado (Version IDs `fabcf3ce-…` y `5b2eb3e5-…` tras 0076) y
  comprobado en producción: seña 30% = 30.000 de 100.000, portal con wifi y consumo durante la
  estadía, vencido con página no encontrada, indicadores visibles y reseña registrada al abrir
  WhatsApp; demo restaurado y datos de prueba eliminados.

---

## 2026-12-11 — Paquete 12: búsqueda y filtros en todo el sistema (8.97)

**Pedido del responsable (Paquete 12):** componentes `SearchSelect` y `ListToolbar`, regla en la
guía, calendario con búsqueda y arrastre, auditoría de los 37 `<select>` y de todos los listados,
sin cambiar lógica de negocio ni acciones.

**Hecho comprobado:**

- **Componentes** (`src/components/ui/`): `SearchSelect` accesible (combobox/listbox, flechas/
  Enter/Escape, filtro sin acentos por etiqueta+descripción+palabras clave, badge, «Ninguno»,
  input oculto con el valor para formularios existentes; local hasta ~1000 opciones mostrando
  50, o remoto con debounce de 250 ms y mínimo 2 caracteres) y `ListToolbar` (texto con debounce,
  filtros secundarios, contador, limpiar y paginación; estado en la URL
  `?q=&status=&category=&from=&to=&page=`, pensado para consultas de servidor). Helper
  `src/lib/pagination.ts` (rango + `sanitizeIlike`).
- **Calendario**: clic en celda libre y arrastre multi-día precargan la reserva nueva (con
  `preventDefault` del drag nativo del enlace, que cortaba la selección); buscador de filas en la
  grilla general (código/categoría/huésped) y casilla «Solo disponibles en este rango» en el
  servidor; la vista por habitación usa `SearchSelect`. El arrastre del borde de una reserva
  sigue diferido (E.95: no hay RPC de modificación de fechas).
- **Auditoría de selects** (tabla en D-150): migrados a `SearchSelect` los de habitaciones,
  huéspedes (fusión), categorías y puntos de venta (Comercio y venta, controlados), y hoteles
  (Auditoría global y switch de plataforma). Quedan como `<select>` simple los de opciones fijas
  y cortas (origen/estado de reserva, idioma, documento, método de pago/seña, prioridades,
  ancho de ticket, modo de seña, controles del editor y widgets públicos, selector de hotel del
  propio usuario en el encabezado) —porque no crecen o por espacio del chrome—.
- **Listados con `ListToolbar` + paginación de servidor**: Reservas (q + estado), Huéspedes (q),
  Habitaciones (q), Mantenimiento (q + estado), Limpieza (q + estado de limpieza), Ventas del día
  (q por apellido/habitación, migrado al componente) y Productos (q), Novedades (q + rango de
  fechas, pendientes primero), Auditoría global (q + hotel con `SearchSelect` + actor/acción/
  desde, con debounce en textos) y Hoteles (q + estado) y Usuarios (q) del admin global. La
  reserva nueva suma buscador de habitaciones por código/categoría sobre la lista con tilde.
- **Verificado**: typecheck + lint + build; unitarias **227** (filtro de `SearchSelect` sin
  acentos por etiqueta y palabras clave, valor oculto en el componente, paginación) y DB sin
  cambios; E2E de Calendario (con 80 habitaciones de prueba: la «47» se encuentra en el
  calendario y en la reserva nueva; clic y arrastre precargan), Recepción (Ctrl+K, filtros de
  Reservas que persisten al recargar, novedades), Huéspedes (sugerencia recurrente) y Comercio
  (punto/categoría buscables en la venta); desplegado (Version ID `ff0727d2-…`) y comprobado en
  producción (Ctrl+K con resultados, filtros persistentes, selector de habitación del calendario
  y Novedades con toolbar). Guía de diseño actualizada con la regla obligatoria.

---

## 2026-12-11 — Paquete 13, Parte A: tipos de cuenta y aislamiento de editores (8.98-A)

**Pedido del responsable (Paquete 13 completo, un commit por parte):** tres tipos de cuenta
mutuamente excluyentes, portal propio de editores y garantía en la base de que un editor no lee
ningún dato de hotel.

**Hecho comprobado (mig. 0077, D-151):**

- Tablas `agenda_organizers` y `agenda_editors` (nivel plataforma) con RLS: el editor lee solo su
  organizador y su registro; helpers `is_agenda_editor()`/`agenda_organizer_id()`.
- Exclusión mutua en la base: triggers en `memberships` y `agenda_editors` (23514 en ambos
  sentidos) + RPCs `set_agenda_editor`/`remove_agenda_editor` solo admin global, auditados.
  `get_session_context` suma `agenda_editor` (null u organizador/activo).
- Portal `src/app/(editor)`: layout con «tuhotel · Agenda» y navegación propia (Mis eventos,
  Nuevo evento, Estadísticas, Pagos, Mi cuenta), `requireAgendaEditorPage()` en layout y en cada
  página; login redirige por tipo y el layout de hoteles da 404 a un editor activo.
- **Verificado**: typecheck + lint + build; unitarias **232**; DB **196** (nueva
  `agenda_isolation`: editor lee 0 filas con `hotel_id` en todas las tablas de hotel —las
  plantillas `hotel_id null` no son datos de hotel—, exclusión en ambos sentidos, solo admin
  global asigna); E2E nuevo `agenda-editor` (login → /editor/eventos, /dashboard y /admin → 404).
  Migración aplicada a staging. Sin desplegar todavía (se despliega al cerrar el paquete o por
  parte si hace falta).

---

## 2026-12-11 — Paquete 13, Parte B: modelo de datos y gestión de eventos (8.98-B)

**Hecho comprobado (mig. 0078, D-152):**

- `hotels.city` normalizada + RPC `set_hotel_city` (solo admin global) y campo en el detalle del
  hotel; módulo `agenda` apagado por defecto (también sin configurar) con permisos
  `agenda.view`/`agenda.highlight`.
- Tablas de eventos/ocurrencias/fotos (máx. 6, bucket `agenda` creado)/destacados del hotel/
  estadísticas, con RLS por organizador, por ciudad publicada (anónimo) y por membresía de ciudad
  (personal), y RPCs auditadas de todo el flujo: municipal publica directo; privado
  `draft → in_review → approved_unpaid/rejected`; cambio mayor en privado publicado vuelve a
  revisión, links/fotos/alt no; mínimo una fecha para enviar; duplicar copia fechas y fotos.
- Portal del editor completo: Mis eventos con `ListToolbar` (estado/categoría/fechas), formulario
  con fechas múltiples, «Buscar en mapa» (Google Maps), redes, campos EN opcionales, subida de
  fotos al bucket `agenda` y vista previa de la tarjeta; admin global `/admin/agenda`
  (organizadores, editores con contraseña temporal, cola con aprobar/rechazar, todos los eventos
  y detalle) + ítem en el nav.
- **Verificado**: typecheck + lint + build; unitarias 232; DB **207** (nueva `agenda_events`: flujo
  completo, aislamiento entre organizadores, público solo published de su ciudad, tope de fotos,
  duplicado, ciudad normalizada); E2E `agenda-events` (municipal publica; privado envía → admin
  rechaza con motivo visible → corrige → admin aprueba) y `agenda-editor`. Migración aplicada a
  staging y bucket `agenda` creado; eventos E2E de prueba limpiados de staging.
- **Corrección de paso**: `/admin/usuarios` daba 500 desde el Paquete 12 (`normalizeSearchText`
  vivía en el componente cliente y se llamaba desde el servidor). Movido a
  `src/lib/search-text.ts` (re-exportado para compatibilidad); `admin.spec` en verde de nuevo.

---

## 2026-12-11 — Paquete 13, Parte C: lo que ven huéspedes y hoteles (8.98-C)

**Hecho comprobado (mig. 0079, D-153):**

- `agenda_featured` (RLS: solo publicados), `record_agenda_stat` (anon, valida publicado +
  ciudad del hotel, suma contadores) y `set_agenda_hotel_highlight` (`agenda.highlight`, auditado).
- Público `/h/[slug]/agenda`: tema del hotel, ES/EN con fallback, secciones Hoy/Fin de
  semana/Próximos, chips, orden pago → hotel → fecha; detalle con galería, fechas, «Cómo
  llegar» (Google Maps sin embebidos), entradas/redes seguras, .ics propio + Google Calendar,
  compartir WhatsApp/Web Share y OG por evento. Módulo apagado → 404.
- Kiosco a pantalla completa sin chrome del sitio: carrusel, reset a los 60 s sin uso, QR en
  vez de abrir links externos y QR fijo «Llevate la agenda».
- Panel del hotel con la misma agenda, `ListToolbar`, destacar/quitar, estadísticas propias
  del último mes, QR imprimible (tarjeta/A4) y enlace al kiosco; ítem Agenda en el sidebar.
- PWA: el SW cachea solo rutas de agenda pública (network-first, caché `tuhotel-agenda-v1`).
- **Verificado**: typecheck + lint + build; unitarias 232; DB **212** (nueva `agenda_public`:
  conteos, rechazos por borrador/otra ciudad/tipo, destacado con y sin permiso);
  E2E `agenda-public` (listado/detalle/kiosco con espera real de 62 s/panel/QR/404 con módulo
  apagado) y regresión `public` + `agenda-editor`. Migración aplicada a staging.

---

## 2026-12-11 — Paquete 13, Parte D: pagos de anunciantes (8.98-D)

**Hecho comprobado (mig. 0080–0083, D-154):**

- Cuenta MP de la plataforma separada (secrets del Worker `PLATFORM_MP_*`, en `check-env`,
  `worker-env` y `.env.example`); precios versionados solo admin global; órdenes con copia del
  monto, vencimiento 48 h y reuso de la pendiente; confirmación solo `service_role`
  (idempotente, monto exacto) que publica o crea el destacado; factura externa a mano.
- Webhook `/api/agenda/payments/webhook` con firma obligatoria y validación contra la API de MP.
- Editor: pagar publicación/destacado desde el evento aprobado, Pagos con historial, cancelar y
  comprobante no fiscal imprimible. Admin: `/admin/agenda/pagos` con precios, órdenes, totales
  del mes y factura.
- **Verificado**: typecheck + lint + build; DB **221** (nueva `agenda_payments`: precios solo
  admin, copia de monto, reuso, monto errado rechazado, confirmación idempotente, destacado con
  fila, vencimiento, factura solo admin); E2E `agenda-payments` (401 sin firma, orden creada con
  precio copiado, orden visible en admin). El sandbox completo queda pendiente de las
  credenciales de prueba de la cuenta de la plataforma (criterio E.61). Migraciones aplicadas.

---

## 2026-12-11 — Paquete 13, Parte E: estadísticas del editor y cierre (8.98-E)

**Hecho comprobado (mig. 0084, D-155):**

- RPC `agenda_editor_stats`: totales por evento/día del organizador y cantidad de hoteles, sin
  `hotel_id` ni nombres en la salida. Pantalla de Estadísticas del portal con selector de
  evento, tarjetas (vistas, aperturas, calendario, compartidos, kiosco, hoteles) y vistas por día.
- Documentos: `docs/17` §20 (agenda de terceros: organizador responsable de información y
  fotos; tuhotel puede rechazar/retirar; el hotel puede desactivar el módulo), nuevo
  `docs/27_CONDICIONES_ANUNCIANTES_BORRADOR.md` (publicación, aprobación, pago posterior,
  productos, vigencia, responsabilidad, baja con lo pagado `[pendiente: abogado]`, precios
  `[pendiente]`, facturación fuera del sistema) y `docs/23` §3 bis (datos de editores y
  estadísticas anónimas).
- **Verificado**: typecheck + lint + build; unitarias **232**; DB **222** (RPC sin `hotel_id`,
  rechazo a no editores); E2E `agenda-stats` (totales 5 vistas/3 aperturas, 2 hoteles, nombres
  ausentes) y la suite completa de agenda (6 tests: editor, flujos municipal/privado, público,
  kiosco, pagos, estadísticas). **Desplegado** (Version `5a2ec617-…`) y comprobado en
  producción: login de editor a `/editor/eventos`, 404 en `/dashboard` y `/admin`, agenda
  pública 404 con el módulo apagado en el demo. El webhook sin secreto configurado responde
  500 (rechazo seguro) hasta cargar `PLATFORM_MP_*` del titular como secrets del Worker.

**Corrección (mismo día)**: al activar el módulo Agenda desde `/admin` salía «Módulo
desconocido»: el catálogo de `set_hotel_modules` (0061) no incluía `agenda`. Mig. 0085 lo suma
(D-156), aplicada a staging/producción (misma base; sin redeploy de app) y cubierta por una
prueba nueva en `hotel_modules`.

**Agenda simulada (pedido del responsable)**: script `scripts/seed-agenda-demo.ts` (idempotente)
que crea dos organizadores simulados (Municipalidad de Chascomús y Productora del Lago) con 7
eventos publicados —hoy, mañana, fin de semana y próximos; gratis y pagos, con foto, lugar,
coordenadas reales de Chascomús y redes—, activa el módulo en el hotel demo, deja el tango como
destacado pago vigente y como destacado propio del hotel. Verificado en producción: listado con
7 fotos, detalle con «Cómo llegar» a Google Maps y acciones de calendario, y panel con «Tu
destacado». Para quitarla: borrar los eventos de esos dos organizadores (o pedírmelo).

**Correcciones (pedido del responsable)**: (1) Auditoría daba 500: los hijos de `ListToolbar`
se pasaban como función desde el servidor. Nuevo `audit-filters.tsx` (cliente) —la página carga
y filtrar por hotel/actor/acción/desde funciona— con E2E `audit.spec`. (2) Mig. 0086: el admin
global ahora puede **cargar un evento** desde `/admin/agenda` → tarjeta «Nuevo evento»
(organizador, título, resumen, descripción, lugar, dirección, lat/lng, fecha, precio, entradas,
redes), publicarlo/enviarlo desde el listado o el detalle, y **editarlo** desde el detalle. El
portal del editor en `/editor` sigue para las cuentas de cada organizador. Verificado: DB (test
0086), typecheck/lint/build, E2E auditoría + pagos, despliegue `a04a17a9-…` y prueba en
producción (auditoría OK; evento creado/publicado desde admin y visible en la agenda pública;
evento de prueba eliminado). D-157.

**Ajuste (pedido del responsable)**: «Nuevo evento» salió de la pila de tarjetas de
`/admin/agenda` a su **tab propio** (`?tab=nuevo`, junto a Eventos/Organizadores/Editores; la
página de Agenda quedó en tabs). El formulario del tab (`new-event-form.tsx`, cliente) trae
organizador buscable, todos los campos y fechas múltiples, con **vista previa en vivo** de la
tarjeta del huésped a la derecha (título/lugar/precio/fecha se reflejan al tipear). La acción
acepta varias ocurrencias. Verificado: typecheck/lint/build, despliegue `4d5d68e6-…` y prueba
en producción del tab completo (preview en vivo → crear → publicar → visible en la agenda
pública; evento de prueba eliminado).

**Ajuste ubicación (pedido del responsable)**: fuera los campos visibles de latitud/longitud en
los tres formularios de carga (tab «Nuevo evento» del admin, edición del detalle y portal del
editor). En su lugar, junto a la dirección, el botón **«Abrir en Google Maps»** abre
`maps/search` con lugar+dirección para verificar el punto (las coordenadas ya guardadas viajan
como campos ocultos y se preservan al guardar). En el detalle público el botón ahora dice
**«Cómo llegar desde tu ubicación»** con una línea aclaratoria: abre Google Maps Directions con
destino en las coordenadas del evento y **sin origen fijo**, así Maps usa la ubicación actual del
huésped y muestra recorrido, distancia y tiempo. Verificado en producción (Version `aa17e240-…`):
detalle del tango con href `maps/dir?destination=-35.5762,-58.4331` y tab nuevo sin campos de
latitud visibles.

**Ajuste mapa interno + Editar (pedido del responsable)**: nuevo `LocationMapButton` compartido
que abre un modal **dentro del sistema** con OpenStreetMap embebido (CSP con `frame-src`
acotado; geocodifica con Nominatim si faltan coordenadas), con adentro «Cómo llegar desde tu
ubicación» (Directions de Google con origen actual) y enlace externo de respaldo. Se aplica en
el tab «Nuevo evento», la edición del detalle admin, el portal del editor y el detalle público
(botón primario «Ver mapa y cómo llegar»). Botón **Editar** explícito en cada fila del listado
admin y siempre «Editar» en Mis eventos del editor. Verificado en producción (Version
`b7c661d0-…`): iframe interno de OSM en el modal, indicaciones visibles, Editar en el listado y
mapa interno en el tab nuevo. D-158 (reemplaza el «sin mapas embebidos» de la Parte C por pedido
explícito).

**Ajuste preview/kiosco + evento completo (pedido del responsable)**: la tarjeta de vista previa
(`EventPreviewCard`) acepta un `footer` opcional: el preview del portal del editor y del tab
«Nuevo evento» del admin ahora lleva el botón **«Ver ubicación»** con el mismo modal interno (se
actualiza con lo que se tipea). El **kiosco** suma el botón «Ver ubicación» en cada slide (con
dirección y coordenadas; el mapa se abre sin salir de la pantalla, y adentro quedan las
indicaciones desde tu ubicación), y el **panel del hotel** también lo muestra por fila. Nuevo
evento ficticio **completo** en el seed (`Festival de la Laguna…`: todos los campos, EN, las 5
redes, entradas, precio, 3 fotos, 2 fechas, destacado pago). Verificado en producción (Version
`2a548e3b-…`): detalle completo con modal interno, kiosco con botón y modal funcionando.

**Puntos de venta por usuario (pedido del responsable)**: mig. 0089 (`pos_points_restricted` +
`membership_pos_points`, helper `user_can_sell_at_point`, RPC auditada
`set_membership_pos_points` y trigger guarda en `pos_sales`, más `pos_restricted/pos_point_ids`
en el contexto de sesión). UI: en **Equipo**, cada usuario con permiso de venta muestra
«Puntos de venta para vender» (Todos / Solo los elegidos; debe elegir al menos uno); Comercio y
«Abrir venta» solo ofrecen los puntos asignados (sin ninguno, aviso claro). Decisiones del
responsable: alcance solo-venta, sin configuración = todos, Administrador del hotel siempre
todos. Verificado: DB (nueva `pos_point_restrictions`: sin restricción vende, restringido solo en
su punto, contexto, vuelta a todos, admin siempre, sin staff.manage no asigna) + suites completas
(unitarias y DB en verde), E2E `pos-points` (cafetería restringida ve solo su punto; la dueña
cambia la asignación desde Equipo y al volver solo ve el nuevo), despliegue `a1cd723f-…`. D-161.

**Cierre del día con filtros que ocultan (pedido del responsable)**: los checkboxes de medios de
pago pasan a chips multi-selección («Todos» restablece): lo no elegido **desaparece** de la lista
y de la impresión, y el total suma solo lo visible («Total visible»). El cierre siempre incluye
los seis métodos disponibles (Efectivo/Débito/Crédito/Transferencia/QR/Cargado), aunque estén en
$ 0. E2E de Comercio actualizado y en verde; verificado en producción (Version `b08de362-…`:
filtrando solo Efectivo, el resto se oculta y «Todos» restaura). Ajusta D-139 (D-162).

**Precio propio por habitación (pedido del responsable)**: mig. 0090 (`rooms.base_price_cents`/
`extra_guest_cents` anulables + RPC auditada `set_room_prices`) y 0091 (restaura
`create_web_booking` de 0075 con `deposit_cents`, perdido al redefinirla en 0090 desde la 0067;
detectado por la suite DB). Reservas web y de panel cobran el precio efectivo. UI: en
Habitaciones, cada habitación ahora se puede **editar** (código, categoría, piso y precios
propios opcionales; antes solo crear/baja) con badge «Precio propio» y precio efectivo en la
lista; la reserva nueva muestra el precio de cada habitación y la web pública muestra «desde» el
menor precio efectivo. Verificado: DB (nueva `room_price_overrides`: manual/web con override,
extra propio, permisos y negativos) + suite completa 235, despliegue `f359b458-…` y producción
(badge y edición visibles en Habitación 101; override temporal revertido). D-163.

---

## 2026-12-11 — Paquete 14: correcciones de agenda + contactos y video (8.99)

**Hecho comprobado (mig. 0095–0099, D-165):**

- **CSP**: `frame-src` +youtube-nocookie/vimeo, `media-src 'self' https://*.supabase.co`;
  `frame-ancestors 'none'` intacto. Verificado en producción (headers + video del bucket).
- **Validación**: trigger central en `agenda_events` (ticket/redes solo http/https; video solo
  YouTube/Vimeo/bucket mp4-webm; teléfono/WhatsApp/email con formato) + filtrado al renderizar.
  Subida de video ≤20 MB mp4/webm al bucket `agenda`.
- **Contactos**: columnas + RPC auditada `update_agenda_event_contacts`; bloque Contacto en el
  detalle (wa.me con mensaje armado, tel:, mailto:) solo con `show_*`; QR por contacto en el
  kiosco; formularios del editor y admin con «Mostrar al público» + aviso de spam; redes
  +YouTube/Spotify y hasta 3 «otros enlaces» con etiqueta libre.
- **Video**: `video_url` público (backfill del de kiosco) con reproductor diferido en el detalle;
  el kiosco respeta `prefers-reduced-motion` (sin autoplay, solo póster).
- **Seguridad**: tracking con límite 30/min por IP + dedup 10 min (id anónimo de sesión) +
  ignore de bots (probado con 1000 llamadas: ≤1 vista); `pos_payment_accounts` sin columnas en
  texto plano (migración a Vault 0096/0097); kiosco sin pedido de GPS (solo hotel+evento; el GPS
  solo con botón explícito en el celular); geocodificación server-side al guardar (UA propio,
  máx. 1/s, sin Nominatim en el navegador).
- **Precio propio + seña (verificación)**: E2E nuevo `room-price-web` (reserva web sobre
  habitación con override: total y seña 30% del precio propio, confirmación por seña y saldo en
  Recepción coincidentes).
- **Verificado**: typecheck/lint/build; DB completa en verde (nueva `agenda_contacts_video`);
  E2E `agenda-track`, `pos-qr`, `room-price-web`, `comercio` y `audit` en verde; despliegue
  `5c0effb9-…` y producción (CSP, video diferido del bucket, bloque Contacto con wa.me armado,
  kiosco OK). El evento completo del seed quedó con contactos activos y video del bucket propio.

---

## 2026-12-11 — Paquete 15: pulido visual (solo presentación)

**Hecho comprobado (mig. 0100 solo para el ajuste de modo de agregado; D-166):**

- **Globales**: botón principal único brand-800 (fuera botones negros en venta, recepción, web,
  check-in, imprimir y chips del cierre) con deshabilitado de marca apagada en `ui/button`;
  sidebar con scroll fino y grupos plegables persistidos; breadcrumbs «Panel · {hotel}»
  eliminados de todas las pantallas del panel; tooltips/aria en íconos del encabezado y
  notificaciones agrupadas por tipo con contador; helper `src/lib/format` (`formatMoney` sin
  decimales en ,00 y cero sin signo; `titleCaseName` solo al mostrar) aplicado en dinero y
  nombres; «Agregar» en lugar de «Añadir» en toda la interfaz.
- **Comercio/Vender**: cobro como segmentado; **tocar un producto suma 1** (el modo cantidad +
  Agregar queda como opción `pos_add_mode` en Configuración → Cobros, mig. 0100); tarjetas
  ≥120 px con precio destacado; filtros alineados con `Field`.
- **Kiosco**: QR ≥180 px y leyenda ≥18 px; botones ≥56 px unificados; descripción ≥20 px con
  degradé inferior más fuerte y «Ver más» tras 3 líneas; logo ≥72 px; puntos táctiles ≥16 px +
  barra de progreso fina; tocar pausa 60 s; **deslizar cambia de evento**; guía de foto
  horizontal 1920×1080 validada al subir en el portal del editor.
- **Recepción**: alturas parejas y buscador con estilo normal; acción principal arriba a la
  derecha de la tarjeta; «Cuenta» plegada con saldo en el título y «Total · Pendiente»;
  indicadores clicables a su pestaña; «En casa» solo con check-in hecho y estadía que incluye
  hoy (coherente con Ocupación).
- **Calendario**: rango «11 dic – 24 dic 2026»; «Nuevo bloqueo» como botón de esquina en el
  encabezado (desplegable); filtros automáticos con debounce de 300 ms (sin botón Filtrar);
  Confirmada celeste vs En casa verde con ✓ (AA/daltonismo); líneas finas, zebreado suave,
  resaltado de fila y columna, y barras que empiezan/terminan a mitad de celda.
- Guía de diseño `docs/24` actualizada con la sección de pulido visual.
- **Verificado**: typecheck + lint + build; unitarias **237** (nuevas de formato); DB completa
  en verde (mig. 0100); E2E `comercio`, `reception` y `calendar` actualizados a la UI nueva en
  verde; despliegue `c9e6d9e3-…` y producción (encabezado de calendario sin Filtrar y con
  «Nuevo bloqueo», indicadores de Recepción, kiosco con swipe tango→Festival). Nota: el módulo
  Agenda del demo quedó reactivado (una restauración de specs lo había dejado afuera) y la
  agenda simulada regenerada.

**Cobro QR dinámico (pedido del responsable, pensando en teléfono/tablet)**: mig. 0092–0094.
Cuenta MP **por punto** (`pos_payment_accounts`, Vault, `settings.manage`) con fallback a la del
hotel; venta QR nace `pending_payment` (trigger en `pos_sales` + constraint de método ajustada),
preferencia Checkout Pro con referencia `pos:{venta}`, QR en el ticket con polling de estado, y
webhook propio `/api/pos/payments/webhook` (firma, API de MP, monto exacto, confirmación
idempotente). Sin cuenta resoluble no se crea la venta; si MP falla al generar, la pendiente se
anula sola. Extra: la 0094 corrige las guardas `session_user` a JWT `service_role` (patrón 0056)
también en la confirmación de Agenda, que tenía el mismo problema latente. Verificado: DB 240
(nueva `pos_qr_payments`), E2E `pos-qr` (401 sin firma; token falso avisa sin dejar pendientes),
despliegue `c8e1a271-…` y producción (webhook 401; sección de cuenta por punto visible). El
pago sandbox completo espera credenciales de prueba de MP (criterio E.61). D-164.

**Ajuste mapa con hotel + foto expandible (pedido del responsable)**: mig. 0087 suma
`hotels.latitude/longitude` (backfill demo en Chascomús) y `getPublicHotel` los expone. El modal
de mapa interno ahora marca **evento + hotel + tu ubicación** (geolocalización del dispositivo,
CSP `geolocation=(self)`), con encuadre que incluye todos los puntos y leyenda; las indicaciones
de Google salen con origen en tu posición. En el **kiosco**, tocar la foto la **expande** a
pantalla completa (se cierra tocando o con Escape) y el carrusel se pausa mientras está abierta
la foto o un QR. Verificado en producción (Version `a100855d-…`): foto expandida y cerrada con
Escape; modal con 2 marcadores (evento y hotel; la ubicación quedó denegada en el navegador
headless, como corresponde sin GPS). D-159.

**Diseño de pantalla por evento (pedido del responsable)**: mig. 0088 (layout/fondo/logo/video/
acento/descripción) + RPC auditada; `KioskSlide` compartido entre kiosco y previews (video
.mp4/YouTube de fondo o en zona de imagen, logo superpuesto, 4 layouts); `KioskSettingsForm`
con subidas al bucket `agenda` (el admin global también puede subir desde `/api/upload`) y
preview en vivo, montado en el portal del editor y en el detalle admin. El seed suma el Festival
con fondo_completo + video de muestra + logo + overlay + acento. Verificado: typecheck/lint/
build, DB (RPC: menor queda publicado, video en privado publicado vuelve a revisión, ajeno
denegado), despliegue `53334b5d-…` y producción (slide del Festival con video y logo en el
kiosco; tarjeta de diseño con preview en el admin). D-160.

---

## 2026-12-11 — Paquete 16: calendario mensual y mover reservas arrastrando (8.100)

**Hecho comprobado (mig. 0101; D-167):**

- **Vista mensual por defecto**: al abrir el calendario sin parámetros se ve el mes completo
  (día 1 a último día, 28–31 columnas compactas ≥32 px, scroll horizontal suave, grilla a todo
  el ancho). Título tipo «Diciembre 2026» con Mes anterior/Hoy/Mes siguiente; modo «Mes» junto a
  7/14/30 días. Encabezado de dos líneas (inicial del día + número), hoy resaltado, fin de semana
  sombreado, separación visible entre semanas, columna de habitación sticky con código y
  categoría, encabezado fijo y fila «Ocupadas» al pie con la cantidad por día. Pestañas
  renombradas a «Todas las habitaciones» y «Una habitación» (volver a la grilla regresa al modo
  Mes del mes visible). Los filtros automáticos preservan `days=month`.
- **Detalle rápido**: clic en una barra abre un panel lateral sin navegar (huésped, fechas,
  habitación/categoría, estado, total, seña esperada si aplica, pagado y saldo) con acciones
  según permisos (abrir reserva, check-in, cancelar) y, con `bookings.update`, el formulario
  «Cambiar fechas / habitación» (ruta celular).
- **Arrastrar para mover/modificar**: arrastrar la barra mueve fecha y habitación; los bordes
  (10 px) cambian entrada/salida. Durante el arrastre las celdas destino se pintan verdes si
  cabe y rojas si choca (contra reservas y bloqueos); soltar en inválido no hace nada y
  `pointercancel` aborta sin confirmar. Al soltar válido, confirmación con resumen
  (fechas, habitación, noches, total antes→después y diferencia); si el precio cambia y hay
  pagos, confirmación explícita adicional sin tocar lo ya pagado. Toast «Reserva movida» con
  Deshacer por 10 s. Táctil: presión sostenida (350 ms) para arrastrar; las barras son
  `select-none` y cancelan el arrastre nativo de texto (bug detectado en el E2E: un primer
  arrastre dejaba texto seleccionado y el segundo disparaba `dragstart`/`pointercancel`).
- **Movimiento en la base**: RPC auditada `move_booking_room` (mig. 0101, `bookings.update`)
  reutilizando `validate_booking_rules` y las reglas de precio vigentes con el precio efectivo
  por habitación (web: persona extra; panel: base × noches), guarda de cambio de precio con
  pagos, recálculo del encabezado (fechas mín/máx y total por suma de líneas; seña web solo si
  sigue pendiente y sin pagos) y auditoría antes/después. La validación final es la base
  (reglas + restricción de no superposición); si falla, mensaje claro y la barra vuelve
  (refresco). Ruta `POST /api/bookings/move`.
- **Verificado**: typecheck + lint + build; unitarias **237**; DB `move_booking` 5/5
  (superposición `23P01`, precio con pagos sin confirmación `23514`, permiso denegado `42501`,
  auditoría antes/después, precio por noches y precio propio de habitación); E2E
  `calendar-move` 2/2 (mover a otra habitación con confirmación extra por pago y diferencia,
  soltar en ocupada sin efecto, deshacer restaura; mes por defecto con columnas del mes,
  navegación Mes anterior/siguiente, pestañas renombradas y fila «Ocupadas») y regresión
  `calendar` en verde. Despliegue `1c59a914-…` y producción verificada (mes por defecto
  «Diciembre 2026» con 31 columnas, pestañas «Todas las habitaciones»/«Una habitación»,
  «Ocupadas» y navegación a «Enero 2027» con `days=month`). Cierra E.95.

---

## 2026-12-12 — Dominio tuhotel.app conectado (8.101)

**Hecho comprobado (D-168):**

- El responsable compró **`tuhotel.app`** en Cloudflare Registrar y pidió que la plataforma se
  llame `tuhotel.app` a secas (**sin subdominio «plataforma»**).
- `wrangler.jsonc`: custom domain en el apex + ruta de zona comodín `*.tuhotel.app/*` (los
  custom domains rechazan `*`: «Wildcard operators (*) are not allowed in Custom Domains») y
  `workers_dev` explícito para no apagar la URL de transición al definir rutas. Vars:
  `SITE_ROOT_DOMAIN=tuhotel.app`, `APP_HOST=tuhotel.app`.
- `worker.ts`: el apex se sirve como la app (fuera el 301 apex→plataforma) y
  `plataforma.tuhotel.app` redirige 301 al apex conservando la ruta (quedaba un DNS residual
  del custom domain ya borrado, servido por la ruta comodín).
- DNS: el token OAuth de wrangler no tiene permiso de DNS (403), así que el registro
  `* AAAA 100::` proxiuado se cargó en el panel de Cloudflare (con asistencia sobre la PC del
  responsable). Subdominio `demo-giraldilla.tuhotel.app` registrado en `hotel_domains`
  (verificado, como lo hace Ajustes → Dominios).
- **Verificado en producción** (Version `fd230d9b-…`): `tuhotel.app/login` 200 con sesión real
  y calendario del mes; `tuhotel.app/` 200 sin redirect; `demo-giraldilla.tuhotel.app` 200 con
  título «Hotel Demo Giraldilla»; `plataforma.tuhotel.app/login` 301 → `tuhotel.app/login`;
  `…workers.dev/login` 200 (transición). Cierra E.60 y la parte de dominio de E.49. Ese mismo
  día, a pedido del responsable, se apagó `workers_dev`: la URL provisoria responde 404 y todo
  el trabajo continúa en `tuhotel.app`.

---

## 2026-12-12 — Editor: enlaces, menú y lienzo tipo Figma (recuperado de OpenCode) + acentos (8.102)

**Hecho comprobado:**

- OpenCode se quedó sin crédito con el trabajo en un commit local (`wip-opencode`) que no
  llegó a subirse. Se recuperaron los 15 archivos modificados/nuevos desde la PC del
  responsable (acceso de solo lectura) y se subieron tal cual a la rama `wip-opencode`.
- Contenido del trabajo (D-169): enlace opcional en cualquier objeto (`link-editor.tsx`),
  menú editable (`nav` + `navItems`), panel de páginas (`pages-panel.tsx`) y mejoras de
  lienzo (pan con espacio, zoom con Ctrl+rueda, redimensión en 8 puntos, selección por área,
  cortar/copiar/pegar entre páginas, secciones plegables, ayuda de primer uso). También
  ajustó dos pruebas de Agenda (`getByLabel("Lugar", { exact: true })` y video de YouTube en
  `agenda_payments`), coherentes con el Paquete 14.
- Completado en esta sesión: `linkHref` exige slug válido para el destino de página (evita
  `../`), 2 pruebas nuevas; acentos rotos de `platform-nav.tsx` corregidos y test
  `no-mojibake` (D-170).

**Verificación:** `tsc --noEmit` OK, `eslint` OK, `npm run test:unit` **35 archivos / 259
pruebas** OK.

**E2E en la PC del responsable** (staging, `npm run test:e2e`): primera corrida 33 OK,
4 fallas y 1 omitida. Las 4 fallas eran ajenas al editor (las 4 del editor pasaron, incluida
la nueva de tres páginas): prueba de Agenda con texto ambiguo («tuhotel» aparecía dos veces),
kiosco que asumía que los eventos E2E salen primeros (staging tiene eventos cargados),
huéspedes sin tiempo suficiente (30 s → 90 s) y puntos de venta, que destapó un problema
real: la tarjeta de producto en modo «tocar suma 1» era un `div` sin botón (D-171,
corregido). Segunda y tercera corrida de las afectadas (+ comercio y QR): **todas OK**.

**Pendiente:** revisión del responsable y merge del PR #1 a `master`. Sin despliegue.
Siguiente paso de diseño: vista de páginas con flechas (Paquete 17, Parte A) e identidad
visual tuhotel.

---

## 2026-12-12 — Publicación del PR #1 y CLAUDE.md (8.103)

**Hecho comprobado:** PR #1 aprobado (merge `6a29e01`) y publicado con
`npm run deploy:cloudflare` desde `master` en la PC del responsable, a su pedido (versión
`e2b5205e`); `tuhotel.app/api/health` y `demo-giraldilla.tuhotel.app` responden. Se agrega
`CLAUDE.md`, que importa `AGENTS.md`, para que Claude Code trabaje con las mismas reglas que
OpenCode.

---

## 2026-12-12 — Paquete 17, paso 1: `board` y revisión de vínculos (8.104)

**Decisión del responsable:** seguir con el Paquete 17 (vista general de páginas) antes de
elegir la identidad visual. Se divide lo que falta en pasos; este es el primero (solo datos y
lógica pura, sin interfaz).

**Hecho comprobado:**

- `website-model.ts`: `WebsitePage.board?: { x, y }` (tipo `PageBoardPosition`).
- `website-schema.ts`: `board` opcional, números finitos entre −20000 y 20000.
- Nuevo `src/lib/website-links.ts`: `pageLinkTarget`, `pageLinks`, `outgoingLinkCounts`,
  `brokenLinks`, `incomingLinks`, `unreachablePages` y `retargetPageLinks` (inmutable).
  Los vínculos salen de cualquier objeto con `link` de página, o de botones viejos con
  `action: "page"`.
- Nuevo `src/lib/website-board.ts`: `boardPositions` (fila automática, 80 px) y
  `nextBoardPosition`.
- Pruebas nuevas `website-links.test.ts` y `website-board.test.ts` y 2 casos de esquema con y
  sin `board`. Los dos módulos se suman al umbral de cobertura del editor.
- No hizo falta consultar la guía de Next.js: no se tocó código de Next, solo TypeScript puro.

**Verificación:** `tsc --noEmit` OK, `eslint` OK, `npm run test:coverage` **37 archivos / 281
pruebas** OK. Cobertura del conjunto: 100 % de líneas, 94,5 % de ramas. Sin E2E: no hay
cambios de interfaz. Sin migraciones ni despliegue.

**Integración con `master`:** mientras se trabajaba entró el PR #4 (identidad visual), que usó
D-172. Se incorporó `master` a la rama y esta decisión quedó como **D-173**.

**Pendiente:** revisión y merge del PR #5. Siguiente paso: modo Páginas en el editor (A1–A2).

---

## 2026-12-12 — Paquete 18: identidad visual tuhotel aplicada (8.105)

**Decisión del responsable:** aplicar el Paquete 18 antes de seguir con el Paquete 17 (el
PR #5 del Paquete 17, paso 1, queda abierto en paralelo).

**Hecho comprobado:**

- `src/components/brand-logo.tsx`: ícono + logotipo «tuhotel» en Quicksand 700, variantes
  `light`/`dark`, tamaños `sm`/`md`/`lg` y `showText`. Ícono con `alt=""` y conjunto con
  `aria-label="tuhotel"`.
- Logo en portada (`lg`), login (flecha + logo, nombre accesible «Volver a tuhotel»), barra del
  panel (`bg-brand-900`, variante oscura), admin global (variante oscura; badge «Administración
  global» en `#E0B65C` con tinta, contraste 8,2:1) y portal de Agenda (logo + «· Agenda»).
- `layout.tsx`: `Quicksand` con `next/font/google` (700, `swap`, variable `--font-quicksand`);
  `globals.css`: token `--font-brand`, acento 300/500/600/700, `arena` y `tinta`.
  El favicon `.ico` lo agrega Next por convención (`app/favicon.ico`); `icon.svg` se declara en
  `metadata.icons` junto al de iOS, porque con `icons` definido Next no agregaba su link
  (comprobado en el `<head>` con `next dev`).
- `scripts/brand-icons.ts` (sharp + armado de .ico propio) regeneró `favicon.ico`, `icon.svg`,
  `icon-192/512.png`, `apple-touch-icon.png` e `icon-maskable-512.png`. Manifest: fondo
  `#f6f3ec`, color `#134e48` y entrada maskable. Caché estática del SW a `v2`.
- E2E: `agenda-editor.spec.ts` busca el logo por rol en la barra en lugar del texto
  «tuhotel · Agenda»; prueba nueva en `panel.spec.ts` para favicon, `icon.svg`, íconos del
  manifest, apple-touch y SVG de marca.

**Verificación:** `tsc --noEmit` OK, `eslint` OK, `npm run test:unit` **36 archivos / 264
pruebas** OK (5 nuevas). Revisión visual local con `next dev` de portada y login (logo, Quicksand cargada, links de íconos); las barras con sesión quedan cubiertas por las E2E. **E2E en la PC del
responsable** (staging, `npm run test:e2e`, build de producción incluido): **38 OK y 1 omitida
(9,1 min)**. Pasaron la prueba nueva de identidad (favicon, `icon.svg`, íconos del manifest),
la de PWA y la del portal de Agenda con el logo en la barra. La omitida es la de recepción en
`panel.spec.ts`, que se salta por diseño si no están `E2E_RECEPTION_*` (no tiene relación con
este cambio). Sin migraciones ni despliegue.

**Pendiente:** revisión y merge del PR. Al mergear este PR y el #5, resolver el orden de las
filas nuevas en los registros (E.102/E.103, A-32/A-33, 8.104/8.105).

---

## 2026-12-12 — Merge de los PR #6 y #5 a `master` (8.106)

**Decisión del responsable:** «mergealos» (incorporar los dos PR a `master`).

**Hecho comprobado:** PR #6 (Paquete 18) mergeado primero. En la rama del PR #5 se incorporó
`master` y se resolvieron los conflictos, solo de registros, conservando las dos entradas de
cada uno (D-173/D-172, A-32/A-33, E.102/E.103, 8.104/8.105) y unificando el traspaso. Con el
código combinado: `tsc`, lint y unitarias en verde (**38 archivos / 286 pruebas**). Después se mergeó
el PR #5. Sin despliegue: `tuhotel.app` sigue con la versión `e2b5205e` hasta que se pida
publicar.

---

## 2026-12-12 — Publicación de identidad visual y Paquete 17 paso 1 (8.107)

**Decisión del responsable:** «Publicar».

**Hecho comprobado:** `npm run deploy:cloudflare` desde `master` actualizado (`ff40955`, PR #6
y #5). Sin migraciones nuevas desde la publicación anterior (`supabase/` sin cambios desde
`6a29e01`). Build saneado y `check:cloudflare` OK; versión del Worker **`b6dd70d0`** en
`tuhotel.app` y `*.tuhotel.app`.

**Verificación en producción:** `/api/health`, `/`, `/login` y `demo-giraldilla.tuhotel.app`
responden 200. `favicon.ico`, `icon.svg`, `icon-maskable-512.png`, `apple-touch-icon.png` y
`brand/tuhotel-icon-inverse.svg` responden 200 con el tipo correcto; el manifest trae fondo
`#f6f3ec` y la entrada maskable; `sw.js` usa la caché `tuhotel-static-v2`. La portada muestra
el logo nuevo (revisión en el navegador).

**Observaciones (sin cambios):** wrangler avisa una clave duplicada `axisIndex` dentro de una
dependencia empaquetada (no es código del proyecto). En la consola del navegador, la CSP
bloquea el script de Cloudflare Web Analytics (`static.cloudflareinsights.com`), que inyecta
Cloudflare desde la zona; no afecta a la app. Decidir más adelante si se apaga esa opción en
Cloudflare o se permite en la CSP.

---

## 2026-12-12 — Paquete 17, paso 2: modo Páginas del editor (8.108)

**Decisión del responsable:** mergear el PR #7 y seguir con el modo Páginas.

**Hecho comprobado:**

- PR #7 (registro de la publicación) mergeado.
- `editor.tsx`: estado `editorMode` (`pages`/`edit`, inicia en `edit`), selector «Páginas /
  Editar» (`role="group"`, «Vista del editor») en sitios multi y botón «Convertir en varias
  páginas» en sitios de una página. En «Páginas» se ocultan las capas y el panel derecho
  muestra la página seleccionada con «Editar esta página». Esc sin selección en «Editar»
  vuelve a «Páginas». `movePageFrame` guarda `board` con `applyDraft(…, false)` (un paso de
  deshacer).
- Nuevo `pages-board.tsx`: lienzo con puntitos, marcos con miniatura real (`SiteVisual`,
  `inert`, sin eventos), nombres en px de pantalla (⌂ en inicio), contorno en la seleccionada,
  pan (espacio + arrastre, botón del medio, rueda), zoom (Ctrl + rueda hacia el cursor y
  − / Ajustar / +, 10–100 %), doble clic o Enter para editar, mover marcos por el nombre y
  virtualización con más de 8 páginas.
- `website-board.ts`: `boardFrames`, `fitBoard`, `visibleFrameSlugs`, `movePageOnBoard`,
  `clampBoardZoom`, con 5 pruebas nuevas.
- `pages-panel.tsx`: `aria-current="page"` en la página activa.
- E2E: prueba nueva «vista Páginas» en `editor.spec.ts` (convertir, marcos, doble clic,
  Esc, Enter, mover y deshacer); la de tres páginas ya no busca el texto «Páginas» (ahora
  también es el botón del selector).
- Guía de Next: no se usó ninguna API de Next nueva (componentes cliente y `SiteVisual`).

**Verificación:** `tsc --noEmit` OK, `eslint` OK, `npm run test:unit` **38 archivos / 291
pruebas** OK. **Sin revisión visual con sesión:** las credenciales de prueba viven en
`.env.local` y el login va al Supabase de staging, así que no se ingresaron desde el
asistente; la cobertura con sesión queda en la E2E, a correr en la PC del responsable.

**Integración con `master`:** el PR #9 (documento del Paquete 19) usó D-174; esta decisión
quedó como **D-175**.

**Corrección tras la primera E2E del responsable:** 1 falla en la prueba nueva («mover un
marco»): el primer tamaño medido del lienzo de páginas era provisorio (el cartel de ayuda
aparece un instante después) y «Ajustar» dejaba los nombres de los marcos fuera de la vista.
Ahora la vista se reajusta al cambiar el tamaño del visor hasta que el usuario mueve o hace
zoom, y la prueba compara la posición guardada del marco en lugar de su lugar en pantalla.

**Pendiente:** E2E en la PC del responsable, revisión y merge del PR. Siguiente: paso 3
(flechas de vínculos y crear vínculos arrastrando, A3–A4).

## 2026-12-12 — Paquete 19, Fase A: editor a pantalla completa y guardado automático (8.109)

**Decisión del responsable:** «empezá el Paquete 19 … solo la Fase A. Rama nueva, pruebas
completas y pull request. Avisame antes de publicar.» El documento decía «después del
Paquete 17»; se adelantó por pedido explícito. La rama `paquete-19-fase-a` sale de
`paquete-17-modo-paginas` (PR #8), así que incluye ese paso.

**Hecho comprobado:**

- La ruta del editor pasó al grupo `(studio)` con un layout propio (sesión, MFA, sin menú
  lateral ni cabecera del panel); la URL `/dashboard/{hotel}/website` no cambia.
- Barra superior de 56 px: «← Panel» (guarda lo pendiente antes de salir), ícono tuhotel +
  nombre del hotel, selector de página y «Páginas / Editar» (sitios multi), deshacer/rehacer,
  Escritorio/Celular, menú de zoom (acercar, alejar, ajustar al ancho, ver todo, 50 %, 100 %),
  estado del guardado, «Sin publicar/Publicado», «?» de ayuda, Vista previa, **Publicar** y
  menú «⋯» (Plantillas, Ir a la web, Despublicar/Publicar el sitio).
- Guardado automático (`src/lib/autosave.ts`, 6 pruebas): 1,5 s después del último cambio
  con `saveDraft`, nunca publica. Estados «Guardando…», «✓ Guardado hace N s», «Sin conexión:
  se reintenta» (reintento cada 5 s) y «No se pudo guardar: …». Aviso del navegador al cerrar
  con cambios sin guardar. Publicar primero vacía lo pendiente. Se quitó «Guardar borrador».
- Riel izquierdo de 64 px con paneles de 272 px: Agregar (Texto, Imagen, Botón, Carrusel,
  Forma, Reserva, Vector/SVG), Capas, Páginas (tipo de sitio + panel de páginas), Estilo
  (tema, tipografía, plantilla) y Asistente (si está habilitado).
- Barra flotante abajo al centro: Mover (V), Mano (H), Texto (T), Imagen (I), Forma (R) con
  su tipo, Pluma (P), Rejilla y unidad de reglas; cada botón con `aria-label` y el atajo en
  la ayuda emergente. La herramienta Mano es nueva.
- Barrita negra sobre la selección (abajo si no entra): texto → fuente, tamaño, negrita,
  color, enlace; imagen → cambiar foto, enlace; botón → texto y acción.
- El zoom inicial ajusta al ancho disponible. El cartel fijo de ayuda se reemplazó por el «?».
- E2E de `editor.spec.ts` adaptadas y dos nuevas: guardado automático (estados, sin conexión
  y reintento, recarga, el público no cambia hasta publicar) y barrita + menú «⋯» + ayuda.
- Guía de Next consultada: `useRouter` (`next/navigation`) y `Link`.

**Verificación:** `npm run typecheck` OK, `npm run lint` OK, `npm test` 297 unitarias + 250
de integración OK, `npm run build` OK. **Sin revisión visual con sesión** (credenciales de
staging en `.env.local`, no se ingresan desde el asistente). Falta la E2E en la PC del
responsable.

**Primera E2E del responsable:** 39 OK, 1 omitida, 2 fallas, las dos con Esc:
(1) con el foco en el botón «⋯», Esc no cerraba el menú (el filtro de «tocar afuera» también
descartaba el teclado); (2) Esc después de entrar con Enter no volvía a «Páginas». Arreglo:
Esc siempre cierra los menús, y «Esc → Páginas» usa un solo listener que lee el estado
copiado en cada render (`useLayoutEffect`), sin closures de un render anterior; un selector
cerrado ya no bloquea Esc. La E2E espera la página elegida antes de Esc. tsc, lint, 297 + 250
pruebas y build OK.

**Segunda E2E del responsable:** **41 OK, 1 omitida** (recepción, sin credenciales de ese rol), incluidas las dos nuevas (guardado automático; barrita y menú «⋯») y la de la vista Páginas del PR #8.

**Pendiente:** revisión y merge (primero el PR #8, después el #11). No se publicó. Siguiente: Fase B.

## 2026-12-12 — Publicación de Paquete 17 paso 2 y Paquete 19 Fase A (8.110)

**Decisión del responsable:** mergear los PR #8 y #11 y publicar. El responsable ejecutó la
publicación en su PC.

**Hecho comprobado:** `master` en `28cbd7f` (PR #11; el #8 lo mergeó el responsable). Sin
migraciones nuevas desde la publicación anterior. `npm run deploy:cloudflare`: versión del
Worker **`22182e83`** en `tuhotel.app` y `*.tuhotel.app` (salida pegada por el responsable).
Avisos conocidos sin cambios: clave duplicada `axisIndex` en una dependencia y
`DEP0190` de Node.

**Sin verificar desde el asistente:** las comprobaciones en producción (health, demo, editor)
quedan a cargo del responsable.


## 2026-12-12 — Paquete 19, Fase B: panel de propiedades por tipo (8.111)

**Decisión del responsable:** «Vamos con la fase B del paquete 19». Rama `paquete-19-fase-b`
desde `master` (`28cbd7f`).

**Hecho comprobado:**

- `src/lib/site-object-style.ts` (9 pruebas): estilos de texto Título / Subtítulo / Párrafo /
  Detalle (tamaño + negrita; la fuente sigue al tema), recorte de imagen, esquinas Rectas /
  Suaves / Redondas (radio 0 / 12 / 32), aspecto de botón Lleno / Borde / Texto, lista de fotos
  sin descripción y su mensaje.
- Modelo y esquema: campos opcionales `fit` (`cover`/`contain`) en imágenes y `variant`
  (`filled`/`outline`/`text`) en botones. Datos viejos sin cambios.
- Panel por tipo: **texto** (texto, estilo, colores del tema a un toque + «Otro», negrita y
  alineación; plegado: fuente y tamaño), **imagen** (vista previa, «Cambiar foto», Llenar /
  Entera, esquinas, descripción obligatoria; plegado: URL), **botón** (texto, «Al tocarlo…»,
  aspecto, color; plegado: letra y bordes). Posición, enlace y celular quedan plegados en esos
  tres tipos. Con el lienzo sin selección se ve «Estilo del sitio» (lo que era «Tema»), igual
  que en el riel «Estilo».
- Sitio público y lienzo respetan recorte, esquinas y aspecto del botón.
- Publicar se frena si hay fotos sin descripción: el editor selecciona la primera y avisa; el
  servidor (`saveAndPublish`) también lo rechaza. Las plantillas ya cumplen (prueba).
- E2E: nueva «panel por tipo» (estilo Título, color del tema, botón Borde → WhatsApp, freno por
  descripción y publicación); la de tres páginas completa la descripción de la foto que sube.

**Verificación:** `npm run typecheck` OK, `npm run lint` OK, `npm test` 306 unitarias + 250 de
integración OK, `npm run build` OK. Sin revisión visual con sesión; falta la E2E del
responsable.

**Primera E2E del responsable:** 5 fallas.
- «Bloqueado» quedó dentro de «Posición y tamaño», ahora plegada: el aviso pasa arriba del panel.
- La prueba nueva buscaba «Título» sin `exact` y también encontraba «Subtítulo».
- **Error previo, ahora visible:** en sitios de varias páginas, la propuesta del asistente
  cambiaba `canvas` pero no la página activa, así que no se veía. Ahora se vuelca a la página.
- Las dos del sitio público fallan porque la demo de staging ya no tiene el contenido de la
  semilla (es un sitio multi de una página con la plantilla «Clásico»). Las tres primeras E2E
  del editor no restauraban la demo; ahora guardan y restauran el sitio como las demás.
  Recuperar la demo: `npm run seed:demo` (datos ficticios de staging), a cargo del responsable.

**Segunda E2E del responsable** (después de `npm run seed:demo`): 40 OK, 1 omitida, 2 fallas,
las dos de `public.spec.ts`. Todas las del editor pasan. Esas dos esperaban «Conocé nuestros
espacios», un diseño hecho a mano en el editor de staging que la semilla no recrea (la semilla
publica un sitio simple). Ahora verifican el hotel (enlace del encabezado), que el lienzo tenga
fotos y el widget de reserva («Enviar solicitud»), sin depender del diseño publicado.

**Tercera E2E del responsable** (rama `paquete-19-fase-b`): 41 OK, 1 omitida, 1 falla: la de
guardado automático agotó los 30 s por prueba mientras publicaba (paso final). Se le da 90 s
con `test.setTimeout`; no hubo error de la aplicación. Antes, una corrida se hizo por error
desde otra rama (`muse-busqueda-guion-bajo`, creada fuera de esta sesión) y no cuenta.

**Confirmación:** la prueba de guardado automático, sola, pasa (24 s). Con la corrida anterior, todas las E2E quedan en verde (42 OK / 1 omitida).

**Pendiente:** revisión y merge. No se publicó. Siguiente: Fase C.

## 2026-12-12 — Paquete 19, Fase C: primer arranque y secciones listas (8.112)

**Decisión del responsable:** «Vamos con la fase C del paquete 19». Rama `paquete-19-fase-c`
desde `master` (`cd1eb0c`).

**Hecho comprobado:**

- `src/lib/site-onboarding.ts`: `isBlankSite`, `personalizeText` / `personalizeCanvas`
  (reemplazan «Tu hotel», el teléfono, el email y la dirección ficticios de las plantillas y
  quitan «datos ficticios de demostración»; el logo va arriba a la izquierda) y
  `buildStartContent` (plantilla o en blanco, una o varias páginas).
- `src/lib/site-sections.ts`: 8 secciones listas (portada con foto, habitaciones con precio,
  servicios con íconos, galería, ubicación y contacto, reserva destacada, opiniones de
  huéspedes, pie con redes) hechas con objetos existentes, colores del tema, escaladas al ancho
  del lienzo y con `groupId` común. `insertSection` las pone al final o donde se sueltan y corre
  hacia abajo lo de debajo; el lienzo crece. Opiniones: lugares para **opiniones reales** que
  carga el hotel (no se inventan reseñas). Precios: «Precio por noche: completalo» (no se
  inventan valores).
- Editor: con el sitio vacío aparece «¿Cómo querés que arranque tu sitio?» (4 plantillas +
  «Empezar en blanco», Una página / Varias páginas, «Ahora no») y el paso 2 «Datos de tu hotel»
  (nombre, WhatsApp, dirección y email precargados desde Ajustes; logo opcional). **No se
  escribe nada en Ajustes.** En «Agregar», «Secciones listas»: clic → al final; arrastrar al
  lienzo → donde se suelta (`clientToCanvas` del controlador). Cada sección es un paso de deshacer.
- `page.tsx` lee `contact` y `settings.legal_address` del hotel (solo lectura).
- Pruebas: 11 unitarias nuevas (las 8 secciones y los 8 arranques pasan el esquema; fotos con
  descripción; desplazamiento; datos volcados) y una E2E (primer arranque con plantilla, varias
  páginas y nombre cambiado; sección con clic; sección arrastrada arriba; deshacer).

**Verificación:** `npm run typecheck` OK, `npm run lint` OK, `npm test` 317 unitarias + 250 de
integración OK, `npm run build` OK. Sin revisión visual con sesión; falta la E2E del responsable.

**E2E del responsable** (rama `paquete-19-fase-c`): **43 OK, 1 omitida** (recepción), incluida la nueva de primer arranque y secciones.

**Pendiente:** revisión y merge. No se publicó. Siguiente: Fase D.

## 2026-12-12 — Rótulo “Habitaciones” en el widget de reserva pública (8.113)

**Decisión del responsable:** tarea chica acotada en la rama `muse-rotulo-habitaciones`: agregar etiqueta visible y `aria-label` al `<select name="rooms">` del widget de la home, sin cambiar otros campos, DB, migraciones, permisos ni `.env`; PR sin publicar ni desplegar.

**Cambio:** `src/app/h/[slug]/site-block.tsx` envuelve el selector de cantidad de habitaciones en un `<label>` visible «Habitaciones» y agrega `aria-label="Cantidad de habitaciones"`. Sin cambios de lógica ni de diseño general.

**Verificación:** `npm run typecheck` OK; `npm run lint` OK; `npm test` OK (317 unitarias + 250 DB, exit 0, sobre el `master` actualizado). No se corrió E2E en esta tarea acotada.

**Pendiente:** revisión del PR y, antes de mergear según `CLAUDE.md`, la verificación E2E correspondiente. No publicado ni desplegado.

## 2026-12-12 — Búsqueda ILIKE: conservar guion bajo escapado (8.114)

**Decisión del responsable:** tarea chica acotada en la rama `muse-busqueda-guion-bajo` (worktree `plataforma-muse`): corregir `sanitizeIlike` para que `_` se conserve escapado en búsquedas ILIKE, manteniendo neutralizados `%` y `\`; sin DB, migraciones, permisos ni `.env`; PR sin publicar ni desplegar.

**Cambio:** `src/lib/pagination.ts` elimina `%() ,\` y escapa `_` como `\_`; se agregaron pruebas unitarias en `tests/unit/search-select.test.ts` (`pos_sale`, `%` y `\`). Se revisaron los usos de `sanitizeIlike` en Auditoría, Agenda (admin y editor), Huéspedes, Limpieza, Reservas, Comercio, Novedades, Mantenimiento y Habitaciones: todos arman patrones `ilike('%…%')`, sin cambios de interfaz.

**Verificación:** `npm run typecheck` OK; `npm run lint` OK; `npm test` OK (319 unitarias + 250 DB, exit 0, sobre el `master` actualizado). No se corrió E2E en esta tarea acotada.

**Pendiente:** revisión del PR y, antes de mergear según `CLAUDE.md`, la verificación E2E correspondiente. No publicado ni desplegado.

## 2026-12-12 — Enlaces de “Mi estadía” desde Recepción y la cuenta (8.115)

**Decisión del responsable:** tarea chica acotada en la rama `muse-enlaces-mi-estadia` (worktree `plataforma-muse`, D-179): agregar junto a “Copiar enlace de check-in” los botones “Copiar enlace de Mi estadía” y “Ver como huésped”, con el mismo token y permiso; sin token no se muestran. En Configuración → Portal del huésped, una línea que explique dónde se copian/abren.

**Cambio:** `copy-checkin-link.tsx` acepta etiqueta configurable; Recepción muestra los botones de Mi estadía junto a los de check-in (incluida la vista con datos ya cargados); el detalle de cuenta suma copiar check-in/Mi estadía y ver como huésped solo si la reserva tiene token. Sin cambios de permisos, DB ni lógica.

**Verificación:** `npm run typecheck` OK; `npm run lint` OK; `npm test` OK (319 unitarias + 250 DB, exit 0, sobre el `master` actualizado). No se corrió E2E en esta tarea acotada.

**Pendiente:** revisión del PR y, antes de mergear según `CLAUDE.md`, la verificación E2E correspondiente. No publicado ni desplegado.

## 2026-12-12 — Paquete 19, Fase D: versión celular (8.116)

**Decisión del responsable:** «Vamos con la fase D del paquete 19». Rama `paquete-19-fase-d`
desde `master` (`72d1709`).

**Hecho comprobado:**

- `src/lib/site-mobile.ts`: `mobileOrderEntries` (filas en el orden de la pila celular, con los
  textos que viajan sobre su fondo, y después lo oculto), `moveInList`, `applyMobileOrder`
  (`mobileOrder` de 10 en 10) y `mobileVisibilityPatch` (las formas se muestran con
  `mobileHidden: false`). 4 pruebas nuevas.
- Modo Celular del editor: panel «Orden en celular» al lado del teléfono; arrastrar o ↑ / ↓
  para ordenar, 👁 para ocultar solo en celular y «Ocultos en celular» para volver a mostrar.
  Cada cambio es un paso de deshacer y la vista del teléfono se actualiza en el momento.
- **Editor en el teléfono** (< 640 px, `matchMedia` con `useSyncExternalStore`): barra con
  volver, nombre, estado del guardado y Publicar; aviso «El diseño fino se hace en la compu»;
  selector de página; la página en orden celular; tocar un texto / foto / botón abre una hoja
  inferior (texto y color; cambiar foto y descripción; texto, color y acción del botón; enlace).
  No se mueve ni se redimensiona (no hay lienzo). Lo demás figura como «se edita en la compu».
  Si publicar se frena por una descripción faltante, se abre esa foto en la hoja.
- E2E (con un sitio de prueba fijo, sin depender de la demo): ordenar con flechas y
  arrastrando, ocultar solo en celular y deshacer; editar desde 390 px (texto, color, botón a
  WhatsApp), guardado automático y recarga.

**Verificación:** `npm run typecheck` OK, `npm run lint` OK, `npm test` 321 unitarias + 250 de
integración OK, `npm run build` OK. Sin revisión visual con sesión; falta la E2E del responsable.

**E2E del responsable** (rama `paquete-19-fase-d`): corrida completa con 43 OK, 1 omitida y 2
fallas. (1) La prueba nueva del teléfono buscaba «Texto» sin `exact` y también encontraba
«Color del texto»: se corrigió la prueba. (2) Calendario «clic y arrastre»: el buscador de
habitación quedaba vacío porque la prueba escribía «47» antes de que la página terminara de
hidratarse; la prueba ahora reintenta escribir hasta ver «T47» (`toPass`), sin cambios en la app.
Al volver a correrlas, las dos pasaron. **Las 46 E2E quedan en verde.**

**Pendiente:** revisión y merge. No se publicó. Con esto se completan las cuatro fases
del Paquete 19.

## 2026-12-12 — Noche: B1, E2E de punta a punta de la Fase B (8.117)

**Decisión del responsable:** trabajo nocturno autónomo (D-181). Rama `noche-b1-e2e-fase-b` desde `master` (`af43f3d`).

**Paso 0 (hecho comprobado):** Fases B, C y D del Paquete 19 mergeadas (PRs #13, #18, #19). C2 (PR #14), H13 parte 1 (PR #15, `sanitizeIlike` escapa `_` y tiene pruebas) y H24 (PR #17, «Copiar enlace de Mi estadía» y «Ver como huésped» en Recepción y la cuenta) ya están en `master`: no se rehacen. B1 estaba cubierta a medias por la E2E «panel por tipo…» (publicar bloqueado sin descripción, estilo Título, botón Borde y su render público).

**Hecho comprobado:** E2E nueva «Fase B de punta a punta» sobre un sitio de prueba fijo (`fixtureSite` + foto picsum + dos botones): recorte «Entera» y esquinas «Redondas» en la foto, estilo «Subtítulo» en un texto, aspectos Lleno / Borde / Texto en tres botones; publica y verifica en `/h/demo-giraldilla` `object-fit: contain`, radio > 12 px, fondo, borde y subrayado de cada botón y negrita del subtítulo. Restaura el sitio demo al terminar.

**Verificación:** typecheck OK, lint OK, `npm test` 323 unitarias + 250 de base OK. E2E: la
primera corrida completa dio 45 OK / 1 omitida / 1 falla (la prueba nueva): el editor mostró
un borrador del demo con dos páginas, galería y opiniones que no venía de ninguna prueba de la
corrida (sola y junto a la anterior pasa, y el borrador restaurado es el demo original). Se
atribuye a una escritura externa sobre el borrador del demo en staging (sin identificar). La
segunda corrida completa: **46 OK / 1 omitida**.

## 2026-12-12 — Noche: B5, «Color de la letra» en botones Borde/Texto (8.118)

**Decisión del responsable:** trabajo nocturno autónomo (D-181). Rama `noche-b5-color-letra` desde `master` (`69946d9`).

**Hecho comprobado:** en el panel del botón, «Letra y bordes → Color de la letra» se muestra solo con el aspecto «Lleno». Con «Borde» o «Texto» aparece la aclaración «la letra usa el color de arriba («Color del borde y la letra»)». No cambia el modelo ni el render: `obj.color` se conserva por si se vuelve a «Lleno». La E2E «Fase B de punta a punta» verifica que el campo no está en «Texto» y sí en «Lleno».

**Verificación:** typecheck OK, lint OK, `npm test` 323 unitarias + 250 de base OK, `npm run test:e2e` **46 OK / 1 omitida**.

## 2026-12-12 — Noche: B6, el lienzo usa el color principal del tema (8.119)

**Decisión del responsable:** trabajo nocturno autónomo (D-181). Rama `noche-b6-primario-lienzo` desde `master` (`9dd684f`).

**Hecho comprobado:** `CanvasEditor` recibe `primaryColor` (el editor pasa `draft.theme.primary`) y lo usa en `buttonPaint` para los botones sin color propio, igual que `site-visual.tsx` con `var(--site-primary)`. Los botones nuevos ya no se crean con `fill: #134e48`: siguen el color principal del tema, en el lienzo y en el sitio público. Los botones existentes con color propio no cambian. La E2E «Fase B de punta a punta» usa un tema con principal `#7a3e9d` y verifica ese color en el lienzo y en el sitio público.

**Observación (no se cambió):** el radio por defecto del botón difiere: el lienzo usa `radius ?? 10` y el sitio público `radius ?? 0`. Los botones nuevos guardan `radius: 10`, así que solo afecta a botones viejos sin radio. Queda anotado como pregunta.

**Verificación:** typecheck OK, lint OK, `npm test` 323 unitarias + 250 de base OK, `npm run test:e2e` **46 OK / 1 omitida**.

## 2026-12-12 — Noche: B7, registros con el estado real (8.120)

**Decisión del responsable:** trabajo nocturno autónomo (D-181). Rama `noche-b7-registros` desde `master` (`bb19cad`).

**Hecho comprobado:** la incidencia B7 decía que BACKLOG E.104 seguía en «Fase A… pendiente de merge. Faltan Fases B–D» y que WORKLOG no registraba la Fase B. WORKLOG ya registraba las Fases B, C y D (8.111, 8.112 y 8.116). Se reescribió E.104 con el estado real: las cuatro fases en `master` (PRs #11, #13, #18 y #19), solo la A publicada (`22182e83`), con el seguimiento nocturno (E.108–E.110) y lo que queda con decisión del responsable (B2, B3, B4). E.102 y `docs/28_TRASPASO_ESTADO_ACTUAL.md` ahora dicen que el paso 2 del Paquete 17 está en `master` (PR #8). En el documento de traspaso, la Fase D figura en `master` (antes decía que estaba en la rama `paquete-19-fase-d`).

**Verificación:** typecheck OK, lint OK, `npm test` 323 unitarias + 250 de base OK, `npm run test:e2e` **46 OK / 1 omitida** (cambio solo de documentación).

## 2026-12-12 — Noche: H3, mensajes de create_booking (8.121)

**Decisión del responsable:** trabajo nocturno autónomo (D-181), migración nueva sin aplicar en remoto. Rama `noche-h3-mensajes-reserva` desde `master` (`1bdb784`).

**Hecho comprobado:**

- Causa: la definición vigente de `create_booking` es la de `0090_room_price_overrides.sql`. Informaba `v_room.id` (UUID) en «La habitación % está bloqueada / ya está reservada en esas fechas» y todos sus textos tenían doble codificación. La 0101 tiene el mensaje correcto, pero en `move_booking_room`, no en `create_booking`.
- Búsqueda de otras RPC: se revisó la última definición de cada función en todas las migraciones. Solo `create_booking` informa el UUID de la habitación en un mensaje. `set_room_prices` (también de la 0090) tenía «Habitación no encontrada» con acentos rotos. Ninguna otra función vigente tiene textos rotos en sus mensajes.
- Nueva migración `supabase/migrations/0102_create_booking_messages.sql`: vuelve a definir `create_booking` (mismo cuerpo y firma; el `select` incluye `r.code` y los mensajes usan `v_room.code`, con todos los textos en UTF-8) y `set_room_prices` (solo el texto). Los permisos se conservan (`create or replace`). No se modificó ninguna migración aplicada (D-182).
- Pruebas de base (PostgreSQL efímero local): superposición → «La habitación 101 ya está reservada en esas fechas»; bloqueo → «La habitación 102 está bloqueada en esas fechas»; sin UUID ni acentos rotos; «Indicá al menos una habitación», «No tenés acceso a este hotel», «Origen de reserva inválido» y «Habitación no encontrada». Sin la migración, las 4 pruebas nuevas fallan; con ella, pasan.
- `tests/unit/no-mojibake.test.ts`: nueva prueba que revisa las migraciones desde la 0102.

**No se aplicó la migración en ningún entorno remoto** (staging ni producción). Hasta que se aplique, staging y producción siguen mostrando el mensaje viejo.

**Verificación:** typecheck OK, lint OK, `npm test` 324 unitarias + 253 de base OK. E2E: la
primera corrida dio 45 OK / 1 omitida / 1 falla en el calendario («clic y arrastre»): el reintento
agregado en el PR #19 buscaba el buscador con `getByLabel` y, al abrirse la lista de opciones (con el
mismo nombre accesible), encontraba dos elementos. Se cambió a `getByRole("combobox")` (3 de 3 OK
repetida). Segunda corrida completa: **46 OK / 1 omitida**.

## 2026-12-12 — Noche: H16, disponibilidad en Nueva reserva (8.122)

**Decisión del responsable:** trabajo nocturno autónomo (D-181). Rama `noche-h16-disponibilidad` desde `master` (`4ae180d`).

**Hecho comprobado:**

- `src/lib/room-availability.ts` (puro, 4 pruebas): mismas reglas que `create_booking`. Una habitación no está libre si tiene una línea pendiente o confirmada que se superpone, o un bloqueo propio o de todo el hotel, con rangos semiabiertos (salida e ingreso el mismo día no chocan). Si hay bloqueo y reserva a la vez, se informa el bloqueo. Motivos: «Ocupada · RG-…», «Bloqueada · motivo», «Bloqueo de todo el hotel · motivo».
- Acción de servidor `getRoomAvailability` (en `bookings/actions.ts`): exige `bookings.create`, consulta con el cliente de servicio filtrando por hotel y muestra códigos solo con `bookings.view` y motivos solo con `rooms.view` (A-39).
- `RoomCheckboxList`: escucha las fechas del formulario. Con un rango válido deshabilita las no disponibles con «No disponible: …», destilda las que estaban tildadas y lo avisa, y las vuelve a habilitar si cambian las fechas. También revisa al abrir con fechas precargadas (desde el calendario o tras un error). Las casillas que no coinciden con la búsqueda quedan ocultas pero siguen en el formulario: antes, filtrar las quitaba y una habitación tildada y filtrada no se enviaba.
- La validación de la base al guardar no cambia (cierre ante cambios simultáneos).
- E2E `e2e/new-booking-availability.spec.ts`: bloqueo ficticio en fechas lejanas al azar; con la habitación preseleccionada queda deshabilitada, destildada y con el motivo; al pasar a fechas libres se habilita y se puede tildar; al volver a fechas bloqueadas se destilda. Borra el bloqueo al terminar.

**Verificación:** typecheck OK, lint OK, `npm test` 328 unitarias + 253 de base OK. E2E: la
primera corrida dio 46 OK / 1 omitida / 1 falla en `comercio.spec.ts` (el clic en «Productos»
no navegó en 10 s; no la toca este cambio). Sola pasó 2 de 2: se considera intermitente. Segunda
corrida completa: **47 OK / 1 omitida**.

## 2026-12-12 — Noche: H22, código a mano en la pantalla de escaneo (8.123)

**Decisión del responsable:** trabajo nocturno autónomo (D-181). Rama `noche-h22-codigo-manual` desde `master` (`b3ec829`).

**Hecho comprobado:** en `reception/escanear/[sessionId]` (celular) se agregó, debajo de la cámara, el formulario «¿No anda la cámara? Escribí el código de la reserva» con «Enviar código a la computadora». Usa la misma acción `submitScan` (exige `reception.operate`, verifica la sesión y su vencimiento y busca la reserva en el hotel de la sesión). El código se pasa a mayúsculas. Si la cámara no abre, el mensaje dice «escribí el código abajo». E2E `e2e/scan-manual.spec.ts`: reserva ficticia, la PC crea la sesión, una segunda pestaña a 390 px escribe el código en minúsculas, ve la confirmación y la PC abre la reserva sola. Limpia la reserva, el huésped y la sesión.

**Verificación:** typecheck OK, lint OK, `npm test` 328 unitarias + 253 de base OK, `npm run test:e2e` **48 OK / 1 omitida**.

## 2026-12-12 — Noche: informe final (8.124)

**Decisión del responsable:** trabajo nocturno autónomo (D-181). Rama `noche-informe` desde `master` (`c75289a`).

**Hecho comprobado:** `docs/INFORME_NOCTURNO_12-12.md` con lo hecho (B1, B5, B6, B7, H3, H16 y H22 mergeados en los PRs #20 a #26; C2, H13 parte 1 y H24 ya estaban en `master`), la migración nueva 0102 sin aplicar en remoto, el estado de las pruebas, los hechos operativos (cambio de rama externo a las 07:22 y escritura externa en el borrador del demo), los supuestos y las preguntas abiertas. No se publicó ni se aplicó ninguna migración remota.

**Verificación:** typecheck, lint y `npm test` (328 + 253) OK. Solo documentación: no se repitió la E2E; la última corrida completa (rama de H22, mismo código) dio 48 OK / 1 omitida.

## 2026-12-12 — Migración 0102 aplicada en la base remota (8.125)

**Decisión del responsable:** «Sí, aplicala» (12/12/2026), a la pregunta de aplicar la 0102 en la base de Supabase que comparten staging y producción.

**Hecho comprobado:** desde `master` (`45caf73`), `npm run db:migrate` aplicó solo `0102_create_booking_messages.sql`. Al revisar las definiciones en la base, `create_booking` usa `v_room.code` y dice «ya está reservada»; `set_room_prices` dice «Habitación no encontrada»; ninguna tiene acentos rotos. No se publicó la aplicación: el sitio en línea sigue en su versión anterior, pero solo cambian los textos de error de esas funciones, con la misma firma.

## 2026-12-12 — Publicación de master (8.126)

**Decisión del responsable:** «Publicá master con npm run deploy:cloudflare» (12/12/2026).

**Hecho comprobado:** `master` igual a `origin/master` (`d4b0d5f`); sin migraciones pendientes (la 0102 se aplicó en 8.125). `npm run deploy:cloudflare` terminó bien: compilación, chequeo y `wrangler deploy` de `plataforma-tuhotel`, versión `856b91f8-68cf-4d99-a8d9-b055035aec89`. Sube las Fases B, C y D del Paquete 19, B5, B6, H16 y H22, y lo mergeado en los PRs #14, #15 y #17. Comprobación rápida: `/`, `/login` y `/h/demo-giraldilla` responden 200. No se volvieron a correr las E2E contra producción.

## 2026-12-12 — Anti-spam de estadísticas de Agenda en la base (8.127)

**Decisión del responsable:** «Sí, implementalo» (D-183). Rama `agenda-antispam` desde `master` (`07a56f0`).

**Hecho comprobado (diagnóstico en producción, con eventos ficticios borrados al terminar):** 40 visitas seguidas de un dispositivo → 1 vista y bloqueo desde la 31; 200 en tandas paralelas de 50 → **32 vistas**; 10 llamadas directas a `record_agenda_stat` con la clave pública → **10 aceptadas**. Causas: límite y deduplicación en memoria por instancia; función abierta a anon; IP desde `x-forwarded-for`.

**Cambios:**

- Migración `0103_agenda_stats_antispam.sql`: `record_agenda_stats_guarded` (solo `service_role`) con límite de 30/min por hash de IP y deduplicación de 10 min por hash de dispositivo+evento+acción, ambos atómicos en la base; sal secreta en `agenda_stat_secret`; tablas sin acceso para anon/authenticated y purga ocasional. `record_agenda_stat` queda solo para `service_role`.
- `/api/agenda/track`: IP por `getClientIp()` (cabecera de confianza), lote de hasta 100 eventos, cliente de servicio, 429 cuando la base limita.
- Páginas públicas de la Agenda (lista y detalle): ya no cuentan en el servidor; `AgendaStatTracker` cuenta desde el navegador.
- Pruebas de base: anon y usuarios reciben 42501; deduplicación, límite, borradores en el lote, IP distinta, sin IP y que solo se guarden hashes. E2E: `agenda-track` manda una IP de documentación en `cf-connecting-ip` (Playwright define `TRUSTED_IP_HEADER` como en Cloudflare); `agenda-public` comprueba que la lista suma 1 vista y el detalle 1 apertura, y que recargar no vuelve a sumar.

**Verificación:** typecheck OK, lint OK, `npm test` 328 unitarias + 255 de base OK (con 0103 en la base local efímera), build OK.

**Después, con autorización del responsable («Sí, hacé todo», «Crea la cuenta vos»):**

- **Cuenta demo del dueño recreada.** Usa el correo y la contraseña que ya estaban en `.env.local`, sin leerlos ni mostrarlos, y tiene rol `hotel_admin` en el hotel demo.
- **Migración 0103 aplicada** en la base compartida con `npm run db:migrate`.
- **Primera corrida E2E completa: 47 OK / 1 omitida / 1 falla** en Comercio. La causa: la reserva de prueba `QA-POS-1797096711987` quedó «en casa» en la 101, porque la corrida contra producción (8.126) cortó la prueba antes de limpiar. Se **canceló** (no se borró).
- Después de eso, Comercio pasó 2 de 2. **Segunda corrida completa: 48 OK / 1 omitida.**

## 2026-12-12 — Publicación del anti-spam de Agenda (8.128)

**Decisión del responsable:** «Sí, hacé todo» (aplicar 0103, probar, mergear y publicar).

**Hecho comprobado:** PR #30 mergeado (`eb413ea`); `npm run deploy:cloudflare` desde `master` actualizado, versión `c1f6f349-c94c-4298-9048-e8715565b1a7`. Medición en producción con un evento ficticio, borrado al terminar:

- 200 visitas en paralelo de un mismo dispositivo: **1 vista**. Respuestas: 170 «Demasiadas solicitudes» y 29 deduplicadas.
- Llamadas directas con la clave pública a `record_agenda_stat` y a `record_agenda_stats_guarded`: **rechazadas**.
- `/h/demo-giraldilla/agenda` responde 200.

Antes, las mismas pruebas habían dado 32 vistas y 10 de 10 llamadas directas aceptadas (8.127).

Entre la aplicación de 0103 y esta publicación (unos 45 minutos), el sitio en línea no sumó estadísticas de la Agenda.

## 2026-12-12 — Decisiones pendientes cerradas con el responsable (8.129)

**Decisión del responsable:** respondió las preguntas abiertas del informe nocturno y de `DATOS_PARA_CLAUDE_v2` (I6 y las preguntas siguientes), y propuso el alta de hotel con primer ingreso guiado.

**Hecho:** D-184 a D-192 en `DECISIONS.md`, A-41 y A-42 en `ASSUMPTIONS.md`, y el plan en `BACKLOG.md` (E.116 a E.125), en el orden sugerido y aceptado. El alta de hotel (E.119) se ubicó tercera como **propuesta**, a confirmar. Sin cambios de código. Sobre quién más usa el demo, el responsable no sabe de nadie: queda como hecho sin explicar.

**Próximo paso:** E.116, la lista de datos E2E/QA para el OK del responsable; después E.117.

## 2026-12-12 — Paso 0: limpieza de datos E2E/QA y pruebas que limpian (8.130)

**Decisión del responsable:** «Sí, aplicala» sobre la lista mostrada (D-192). Rama `e2e-limpieza` desde `master` (`f023387`).

**Hecho comprobado (base compartida, hotel demo):** una sola transacción, con una entrada `maintenance.e2e_cleanup` en la auditoría:

- 67 reservas QA activas canceladas: 9 «en casa», 57 confirmadas a futuro y 1 pendiente web.
- 17 incidencias QA «Todo el hotel» resueltas.
- 52 eventos «Fiesta E2E» / «Show E2E» archivados.
- 1 punto «Punto QR E2E» desactivado.
- 1 bloqueo «QA H16» borrado.
- 28 avisos de solicitudes QA marcados leídos.

No se tocaron los datos SIM, las 48 reservas QA finalizadas, las fichas QA ni las cuentas E2E.

**Hallazgo grave en las pruebas:** la limpieza de `e2e/pos-qr.spec.ts` borraba `pos_sale_items` filtrando por **hotel**. En cada corrida se eliminaba el detalle de productos de todas las ventas del hotel demo (hoy: 10 ventas, 0 con ítems, incluidas las SIM N°4 a N°10). Los totales de las ventas quedan; el detalle no se recupera sin un respaldo de la base.

**Cambios en las pruebas:**

- `pos-qr`: se quita ese borrado; los ítems caen en cascada con las ventas de la prueba.
- `agenda-events`: borra al terminar los eventos que creó.
- `public`: la solicitud web usa una fecha lejana al azar (C3) y borra su reserva, sus líneas, el aviso y la ficha.
- `global-setup`: red de seguridad que, antes de cada corrida, neutraliza lo que dejó una corrida cortada (cancela reservas `QA-` activas, borra bloqueos «QA H16», archiva eventos de los organizadores E2E y apaga puntos «Punto QR E2E»).

Las 11 pruebas tocadas pasan, sin restos después.

**Verificación:** typecheck OK, lint OK, `npm test` 328 unitarias + 255 de base OK, `npm run test:e2e` **48 OK / 1 omitida** (la red de seguridad no encontró restos).


## 2026-12-12 — Paso 1: editor y CSP (8.131)

**Decisión del responsable:** D-184 («Sí, seguí» para el paso 1). Rama `paso1-editor-csp` desde `master` (`da5be1b`).

**Cambios:**

- **B2, descripción del carrusel:** `imagesMissingAlt` (`src/lib/site-object-style.ts`) ahora también cuenta cada foto de carrusel con dirección y sin descripción, e informa su posición. Así lo bloquean el botón Publicar del editor y la acción del servidor (`saveAndPublish`). En el editor el campo pasa a llamarse «Descripción (obligatoria para publicar)», se marca en rojo si falta, y al publicar lleva al carrusel y enfoca la foto que falta.
- **B4, «Rectas»:** el editor guarda radio 0 (antes guardaba sin valor, que en el celular se veía con el redondeo suave). Lo viejo sin elegir sigue igual.
- **Radio de botones viejos:** si no tienen valor guardado, usan 10 px en editor y sitio público (`buttonRadius`). Antes el sitio público mostraba 0.
- **C4, CSP:** `script-src` permite `https://static.cloudflareinsights.com`. El envío de datos ya lo cubría `connect-src https:`.

**Pruebas nuevas:** unitarias de carrusel sin descripción, «Rectas» = 0, radio por defecto de botones y CSP con Cloudflare Insights.

**Verificación:** typecheck OK, lint OK, `npm test` 332 unitarias + 255 de base OK, `npm run test:e2e` **48 OK / 1 omitida**. Sin migraciones. Falta publicar (solo cuando lo pida el responsable).

## 2026-12-12 — Paso 2: reservas web, vencimiento y límite por IP (8.132)

**Decisión del responsable:** D-185 («Sí, seguí» para el paso 2). Rama `paso2-vencimiento-web` desde `master` (`b912694`).

**Hecho comprobado (base compartida, solo lectura):**

- **El vencimiento ya funciona.** El job `expire-pending-bookings` (0044) está activo y corrió 1.440 veces en el último día sin fallas. No hay pendientes vencidas sin liberar. Usa `web_booking_ttl_hours` (24 h en el demo).
- **El límite por IP nunca se aplicaba.** Ninguna reserva web de los últimos 30 días guardó IP: la función lee la IP de una cabecera cuyo nombre sale de `app.trusted_ip_header`, sin configurar en la base (toma el de Netlify). Además, `create_web_booking` se podía ejecutar con la clave pública por anon y authenticated, saltando el servidor.

**Cambios:**

- **Migración `0104_web_booking_server_only.sql`:** nueva `create_web_booking_server`, con el mismo cuerpo que la 0091 pero con la IP como parámetro. La ejecuta solo service_role. Límite: 5 por IP y hotel en 1 hora, en cualquier estado, y tope de 10 por hotel y hora sin IP. Tiene candado para pedidos en paralelo (A-43). No toca la función vieja, para que el sitio publicado siga andando.
- `src/app/h/[slug]/actions.ts`: el formulario llama a la función nueva con el cliente de servicio y la IP de `getClientIp()` (Cloudflare). Valida que hotel y categoría sean UUID.
- **Pruebas de base:** helper `asServiceCommitting`, pruebas de IP inválida, rechazo a anon y usuario, tope sin IP y límite que cuenta también las vencidas. Se adaptaron las que creaban reservas web como anon.
- `e2e/calendar.spec.ts` y `scripts/verify-staging.ts` usan la función nueva. `verify-staging` además comprueba que anon no crea reservas directo.

**Orden de puesta en marcha:**

1. Aplicar 0104.
2. Publicar.
3. Aplicar 0105, que quita la función vieja a anon y authenticated (PR aparte).

**Migración 0104 aplicada** en la base compartida («Sí, aplicala», 12/12). Se comprobó que la función nueva solo la ejecutan postgres y service_role, y que la vieja sigue igual.

**E2E:** la primera corrida dio 47 OK y 1 falla. La prueba del calendario se cortó por tiempo, y la causa no quedó confirmada. Al repetirla se vio un efecto: el corte dejó una ficha con el mismo nombre, y el aviso de homónimo trababa el formulario. Se borró ese resto y la prueba ahora usa nombres únicos por corrida (pasó 4 de 4).

**Hallazgo en `room-price-web`, anterior a este cambio:** su limpieza intentaba borrar una reserva con pago. Los pagos son inmutables, el borrado fallaba sin avisar y la reserva quedaba «confirmada» sin habitación. Ahora, si no se puede borrar, se cancela. Quedan 3 confirmadas sin habitación de corridas anteriores (RG-000437, RG-000442, RG-000447), que no se tocaron.

**Verificación final:** typecheck OK, lint OK, `npm test` 332 unitarias + 257 de base OK, `npm run test:e2e` **48 OK / 1 omitida**.

## 2026-12-12 — Paso 2b: publicación y cierre de la función pública vieja (8.133)

**Decisión del responsable:** «Sí, publicá y aplicá».

- **Publicado** `master` (`82421c7`) con `npm run deploy:cloudflare`: versión `a9313c97-83df-40a5-8530-9b60b71c1206`.
- **Migración `0105_web_booking_close_public.sql`:** `create_web_booking` deja de ejecutarse por anon, authenticated y service_role (queda solo para postgres). **Aplicada** en la base compartida después de publicar.
- **Comprobado en producción, sin crear datos:**
  - anon con la función vieja: 42501;
  - anon con la nueva: 42501;
  - el servidor con la nueva llega a la validación: «Fechas inválidas», a propósito, para no escribir.
- **No se envió** una solicitud real por el formulario de producción para ver la IP guardada. Necesita el permiso del responsable.
- **Prueba de base nueva:** la función vieja rechaza a anon, usuario y service_role.
- **E2E:** la prueba del calendario se volvió a cortar por tiempo en la corrida completa, pero llegaba al último paso con la reserva en pantalla. Recorre seis pantallas y 30 s no alcanzaban, así que pasó a 90 s. Corrida completa con 0105 aplicada: **48 OK / 1 omitida**. `npm test`: 332 unitarias + 258 de base OK.

## 2026-12-12 — Verificación de IP en producción (8.134)

**Decisión del responsable:** «Sí, mandala».

- Se envió una solicitud ficticia por el formulario de `tuhotel.app`: «QA Verificación IP», demo, Habitación Doble, 10/03/2041. Se creó RG-000471, pendiente, origen web.
- **Comprobado:** la reserva guardó la IP del visitante (IPv4; no se registra el valor) y vence a 1 día (`web_booking_ttl_hours` = 24). El límite por IP queda efectivo en producción.
- **Limpieza:**
  - la reserva y su línea quedaron canceladas (baja lógica);
  - el aviso se marcó como leído;
  - la auditoría registra `cancel` con el motivo;
  - la ficha ficticia del huésped quedó.

## 2026-12-12 — Paso 3a: alta de hotel con ubicación, contacto y contraseña temporal (8.135)

**Decisión del responsable:** D-191 («Sí, seguí»). El paso 3 se dividió en dos: 3a (alta y contraseña) y 3b (asistente y bloqueo). Rama `paso3a-alta-hotel`.

**Cambios:**

- **Migración `0106_hotel_profile_onboarding.sql`:** columna `hotels.address` y función `platform_set_hotel_profile`.
  - La función guarda ciudad (normalizada), dirección, coordenadas, contacto y, si se pide, `settings.onboarding.required = true`.
  - Solo la usa el admin global, valida coordenadas y email, y queda en la auditoría.
  - Los hoteles existentes no cambian.
- **Alta en `/admin/hoteles`:** formulario nuevo (`create-hotel-form.tsx`, con `useActionState`) con ubicación, contacto y dueño.
  - La acción `createHotelWithOwner` reemplaza a `createHotelWithAdmin`.
  - Si faltan coordenadas, las busca con Nominatim (`geocodeAddress`).
  - Genera la contraseña temporal (`src/lib/auth/temp-password.ts`), crea al dueño con `app_metadata.must_change_password = true` y muestra la contraseña una sola vez, sin URL.
- **Cambio obligatorio:**
  - `src/proxy.ts` redirige todo a `/account/cambiar-contrasena` mientras la marca está activa; las APIs privadas responden 403.
  - El login va directo al cambio, porque si pasaba primero por el panel, el formulario se enviaba a una dirección vieja.
  - La página de cambio actualiza la contraseña, quita la marca con la clave de servicio y registra `auth.temporary_password_changed`.

**Pruebas:**

- **Unitarias:** generador, marca y rutas permitidas.
- **De base:** perfil del hotel (`tests/db/hotel_profile.test.ts`).
- **E2E (`e2e/temp-password.spec.ts`):**
  - un usuario con la marca es llevado al cambio, las APIs privadas le responden 403, se valida que las contraseñas coincidan, entra al panel y se le quita la marca;
  - el alta valida las coordenadas antes de crear nada, así que no se crean hoteles en la base compartida (A-44).

**Orden de puesta en marcha:** aplicar 0106 antes de publicar, porque el alta nueva llama a `platform_set_hotel_profile`.

**Verificación:** typecheck OK, lint OK, `npm test` 336 unitarias + 262 de base OK, `npm run test:e2e` **50 OK / 1 omitida**, incluidas las 2 nuevas.

## 2026-12-12 — Paso 3b: asistente de primer ingreso y bloqueos (8.136)

**Decisión del responsable:** «Seguir con 3b». Rama `paso3b-asistente`.

**Cambios:**

- **Migración `0107_hotel_onboarding_wizard.sql`:**
  - `hotel_onboarding_pending`.
  - `_onboarding_mark_step`, interna: con los 4 pasos fija `completed_at` y lo audita.
  - `save_onboarding_basics`: nombre, zona horaria validada contra `pg_timezone_names` y contacto.
  - `set_web_booking_ttl`: de 1 a 168 h.
  - `complete_onboarding_step`: habitaciones (exige una activa con precio), reservas y cargos. Todas piden `settings.manage`.
  - **Bloqueos:** `publish_website_content`, `set_site_published(true)` y `create_web_booking_server` rechazan mientras el asistente está pendiente. Solo afecta a hoteles con la marca.
- **Pantalla `/dashboard/[hotelId]/inicio`:** 4 pasos, con «Seguir después».
- **Aviso en el panel:** `dashboard/[hotelId]/layout.tsx` muestra «faltan N de 4 pasos», con botón para quien administra.
- **Entrada al asistente:** `/dashboard` lleva al asistente al dueño de un solo hotel con el asistente pendiente.
- **Estado:** `src/lib/onboarding.ts`.

**Pruebas:**

- **Unitarias:** estado del asistente.
- **De base (`tests/db/hotel_onboarding.test.ts`):** bloqueos, que los hoteles existentes no cambian, permisos, validaciones y cierre con los 4 pasos.
- **E2E (`e2e/onboarding.spec.ts`):** marca el demo temporalmente y recorre el bloqueo de reservas, la entrada, la pausa con aviso, los 4 pasos y el panel habilitado. Restaura nombre, zona horaria, contacto y configuración.

**Verificación parcial:** typecheck OK, lint OK, `npm test` 341 unitarias + 267 de base OK. La primera corrida terminó con código 1 aunque todo pasó; la segunda terminó con 0. Las E2E necesitan 0106 y 0107 en la base compartida.

**Migraciones 0106 y 0107 aplicadas** en la base compartida («Sí, aplicalas»). Se comprobó que ningún hotel existente quedó pendiente.

**E2E:** la primera corrida dio 50 OK y 1 falla, la prueba nueva, por dos razones:
- el demo no tiene email de contacto y el campo es obligatorio;
- el demo tiene el PIN desactivado, y el asistente respeta lo cargado (el «sugerido sí» es solo sin valor previo).

La prueba ahora completa el email y simula un hotel sin PIN configurado. Se comprobó que el demo quedó restaurado. Corrida completa: **51 OK / 1 omitida**.

## 2026-12-12 — Publicación del paso 3 (8.137)

**Decisión del responsable:** «Sí, publicá».

- **Publicado** `master` (`3b8152c`) con `npm run deploy:cloudflare`: versión `e4843899-c34f-4819-ba34-9cb41ec046e3`. Incluye los pasos 3a y 3b (D-191). Las migraciones 0106 y 0107 ya estaban aplicadas.
- **Comprobado en producción sin sesión ni datos nuevos:**
  - `/`, `/h/demo-giraldilla`, `/login` y `/api/health` responden 200;
  - `/account/cambiar-contrasena` redirige al login;
  - `/admin/hoteles` da 404 sin sesión, como antes.
- **No verificado de punta a punta en producción:** el alta de un hotel real, con la contraseña temporal y el asistente. Se ve con el primer hotel que cree el responsable.

## 2026-12-12 — Paso 4: mantenimiento «fuera de servicio» (8.138)

**Decisión del responsable:** «Sí, seguí» (D-187, H14). Rama `paso4-fuera-de-servicio`.

**Cambios:**

- **Migración `0108_maintenance_out_of_service.sql`:**
  - `maintenance_tickets` suma `out_of_service`, `oos_from`, `oos_until` y `room_block_id`.
  - **Triggers:**
    - al crear fuera de servicio, valida (habitación del hotel, desde ≥ hoy del hotel, hasta posterior y a menos de un año) y crea un bloqueo `room_blocks` «Fuera de servicio: …», con auditoría;
    - los datos de fuera de servicio no se editan;
    - al pasar a resuelta, libera el bloqueo: lo borra si no empezó o lo cierra hoy, con auditoría `release`.
  - `maintenance_ticket_conflicts(ticket)` devuelve código y fechas de las reservas activas superpuestas, solo con `maintenance.view` del hotel.
  - Como usa `room_blocks`, frena las reservas del panel y de la web y se ve en el Calendario por los caminos existentes.
- **Pantalla Mantenimiento:**
  - casilla «Deja la habitación fuera de servicio» con desde y hasta;
  - mensaje con las reservas a reubicar;
  - etiqueta del período en la lista;
  - mensaje de liberación al resolver.

**Pruebas:**

- **De base (`tests/db/maintenance_out_of_service.test.ts`, 6):** bloqueo y freno de reservas, validaciones, inmutabilidad, liberación en los dos casos con auditoría, y conflictos aislados por hotel.
- **E2E (`e2e/maintenance-out-of-service.spec.ts`):** crea la incidencia desde la pantalla, comprueba el bloqueo, la resuelve y comprueba que se liberó. Limpia la incidencia y el bloqueo.

**Verificación parcial:** typecheck OK, lint OK, `npm test` 341 unitarias + 273 de base OK. Las E2E necesitan 0108 en la base compartida.

**0108 aplicada** en la base compartida («Sí, aplicala»).

**E2E:** la corrida completa dio 51 OK y 1 falla, la prueba nueva. El mensaje verde se mostraba bien, pero el componente `Alert` en tono ok no tiene el rol `alert` que buscaba la prueba. La prueba ahora lo busca por texto y pasa sola. Se comprobó que no quedaron incidencias ni bloqueos de prueba. El resto de la suite no cambió.

## 2026-12-12 — Publicación del paso 4 (8.139)

**Decisión del responsable:** «Sí, publicá».

- **Publicado** `master` (`65a2247`) con `npm run deploy:cloudflare`: versión `bde993a7-00c0-406c-bd92-e0aa97399aa1`. Incluye el fuera de servicio en Mantenimiento (D-187). La 0108 ya estaba aplicada.
- **Comprobado en producción sin sesión ni datos nuevos:** `/`, `/h/demo-giraldilla`, `/login` y `/api/health` responden 200; `/dashboard` redirige al login.
- **No verificado de punta a punta en producción:** marcar una incidencia fuera de servicio. Está cubierto por la E2E contra la base compartida.

## 2026-12-12 — Paso 5: pase de check-in condicionado y «paga en el hotel» (8.140)

**Decisiones del responsable (D-193):**
- «Paga en el hotel» se marca de las dos formas: opción del hotel y excepción por reserva.
- La seña de las reservas manuales espera el módulo de tarifas; mientras tanto, provisorio: alcanza con algún pago.
- El paso va todo junto.

Rama `paso5-pase-paga-en-hotel`.

**Cambios:**

- **Migración `0109_checkin_pass_pay_at_hotel.sql`:**
  - `bookings` suma `pay_at_hotel`, con motivo, autor y fecha, legibles por `authenticated`.
  - `_booking_pass_status` (interna) calcula si el pase está listo:
    - confirmada o en casa;
    - y, además, seña guardada acreditada, o algún pago si no hay seña guardada, u opción del hotel, o excepción.
    - Si no está listo, da el motivo: pendiente, falta pago o cerrada.
  - Funciones nuevas:
    - `booking_pass_status`: para el panel, pide `bookings.view` del hotel.
    - `set_booking_pay_at_hotel`: pide `bookings.authorize` y motivo; se audita.
    - `set_hotel_pay_at_hotel`: pide `settings.manage`; se audita.
    - `record_pass_delivery`: audita los envíos por email y WhatsApp.
  - `web_checkin_info` suma `pass` y la seña.
- **Pase del huésped:**
  - el QR solo aparece si la base lo habilita; si no, dice qué falta;
  - los datos se cargan igual;
  - «Guardar como PDF» abre la impresión del navegador;
  - cancelada o vencida: sin QR.
- **Detalle de cuenta de la reserva:**
  - panel «Pase de check-in» con el estado;
  - «Enviar enlace por email»: simulado y lo dice;
  - «Enviar por WhatsApp»: abre `wa.me`;
  - marcar o quitar «paga en el hotel», con motivo, solo para encargados.
- **Configuración y asistente:** opción «Pago en el hotel» en Configuración y en el paso 3 del asistente.

**Pruebas:**
- **De base (`tests/db/checkin_pass.test.ts`, 8):** estados, seña web, pago provisorio de manuales, canceladas, excepción con permisos y motivo, opción del hotel, pase público por token y aislamiento, y auditoría de envíos.
- **E2E (`e2e/checkin-pass.spec.ts`):** el recorrido del huésped y del encargado; limpia lo que crea.

**Verificación parcial:** typecheck OK, lint OK, `npm test` 341 unitarias + 281 de base OK. Las E2E necesitan 0109 en la base compartida.

**0109 aplicada** en la base compartida («Sí, aplicala»). E2E completas: **53 OK / 1 omitida**. Se comprobó que no quedaron reservas ni huéspedes de prueba. Además, por pedido del responsable (D-194), `CLAUDE.md` pasa a pedir en cada paso las E2E de lo tocado, y la suite completa antes de publicar.

## 2026-12-12 — Publicación del paso 5 (8.141)

**Decisión del responsable:** «Sí, publicá».

- **Regla nueva (D-194):** el código de `master` (`ec1b3b3`) es idéntico al que pasó la suite E2E completa en la rama (53 OK / 1 omitida); solo difiere `WORKLOG_AI.md`.
- **Publicado** con `npm run deploy:cloudflare`: versión `22ff6eab-b1c7-456f-9136-0a8fcf55384c`. La 0109 ya estaba aplicada.
- **Comprobado en producción sin sesión ni datos nuevos:**
  - `/`, `/h/demo-giraldilla`, `/login` y `/api/health` responden 200;
  - `/dashboard` redirige al login;
  - un pase con token inexistente muestra la página «no existe».
- **Observación, no investigada:** las páginas inexistentes del sitio público responden con código 200 en vez de 404. Ya pasaba antes y no expone datos.

## 2026-12-12 — Paso 6: traslado de huéspedes en casa por tramos (8.142)

**Decisión del responsable:** «Sí, seguí» (D-188, H18, H21). Rama `paso6-traslado-por-tramos`.

**Cambios:**

- **Migración `0110_transfer_in_house.sql`:** `transfer_booking_room(línea, destino, motivo, desde, incidencia)`.
  - Requisitos: `reception.operate`, reserva en casa, motivo obligatorio y fecha desde hoy dentro del tramo.
  - Valida que el destino esté activo, sea del hotel, distinto, libre y sin bloqueos.
  - **Tramos:** la línea original termina en la fecha del traslado y se crea una nueva en el destino hasta la salida. Si llegó hoy, solo cambia la habitación.
  - **Precio:** se reparte proporcional; el total de la reserva no cambia.
  - Si el traslado es hoy, la habitación de origen queda «Por limpiar».
  - Se audita con el motivo y la incidencia.
- **Pantalla `/dashboard/[hotelId]/reception/traslado/[lineId]`:**
  - destino entre las habitaciones libres hasta la salida;
  - fecha desde;
  - motivo, que viene completado si llega desde una incidencia.
- **Recepción, pestaña En casa:** botón «Trasladar de la N».
- **Mantenimiento:**
  - las incidencias abiertas en una habitación con huéspedes en casa muestran «Trasladar huéspedes»;
  - al crear una incidencia ahí, el mensaje lo avisa.
- **Habitación de hoy:** `src/lib/booking-lines.ts` (`currentLines`) hace que Recepción (tarjetas, ocupación y PIN) y el POS muestren la habitación de hoy y no las dos.

**Observación, no cambiada:** `move_booking_room` (0101) pide `bookings.update`, una acción que no existe en la lista de permisos. Solo pasa quien tiene `bookings.manage` o es admin de plataforma, así que Recepción no puede mover reservas desde el Calendario. Queda para revisar.

**Pruebas:**
- **De base (`tests/db/transfer_in_house.test.ts`, 5):** partición y total, llegada de hoy, destino ocupado o bloqueado o de otro hotel, motivo, permisos y estado, y enlace a la incidencia.
- **Unitarias:** `currentLines` (4).
- **E2E (`e2e/transfer-in-house.spec.ts`):** desde la incidencia hasta el traslado; restaura todo.

**Verificación parcial:** typecheck OK, lint OK, `npm test` 345 unitarias + 286 de base OK. La E2E necesita 0110 en la base compartida.

**0110 aplicada** en la base compartida («Sí, aplicala»). E2E de lo tocado, según D-194 (traslado, Recepción, Mantenimiento y POS): **4 OK**. Se comprobó que no quedaron reservas, huéspedes ni incidencias de prueba. La suite completa se corre antes de publicar.

## 2026-12-12 — Publicación del paso 6 (8.143)

**Decisión del responsable:** «Sí, publicá».

- **Suite E2E completa sobre `master` (`1f8af7b`), según D-194:** 54 OK / 1 omitida.
- **Publicado** con `npm run deploy:cloudflare`: versión `c9cd1acb-a35e-42e0-b6cd-43ca2ca3d8f8`. Incluye el traslado por tramos (D-188). La 0110 ya estaba aplicada.
- **Comprobado en producción sin sesión ni datos nuevos:** `/`, `/h/demo-giraldilla`, `/login` y `/api/health` responden 200; `/dashboard` redirige al login.

## 2026-12-12 — Paso 7: cargos a la habitación, primera etapa (8.144)

**Decisión del responsable:** «Sí, seguí» y respuestas: encargado desde su propia cuenta, umbral puesto por el hotel, PIN nuevo en «Mi estadía» (D-195). Rama `paso7-cargos-habitacion`.

**Cambios:**

- **Migración `0111_room_charges_first_stage.sql`:**
  - `booking_charges` y `pos_sales` suman `requested_by`, `request_channel` y `request_note`; `add_booking_charge` y `create_pos_sale` los exigen al cargar a la habitación.
  - `surname_matches`: cualquier apellido del titular, sin acentos ni mayúsculas, no el nombre de pila.
  - Permiso `charges.authorize` (Administrador) y trigger `booking_charges_void_guard`: anular lo propio o lo que llega al umbral (`settings.charge_void_authorize_cents`, RPC `set_hotel_charge_void_threshold`) exige ese permiso.
  - PIN: `issue_charge_pin` ya no reemite; `reissue_charge_pin(reserva, motivo)` no lo devuelve y lo deja pendiente; `stay_pin_pending` y `reveal_stay_pin` (anónimas, por token) lo muestran una vez. `check_in_booking` emite solo si no hay código.
- **Migración `0112_charge_pin_search_path.sql`:** la 0111 recreó `issue_charge_pin` con `search_path = public, pg_temp` y pisó el ajuste de la 0073 (pgcrypto vive en `extensions`): **el check-in falló en producción** entre la aplicación de 0111 y la de 0112. Lo detectó la E2E de Recepción; se corrigió con `alter function ... set search_path` en las dos funciones que generan el PIN.
- **Pantallas:** POS y cargo manual de Recepción con «Quién lo pidió», «Por qué canal» y nota; la cuenta muestra quién y canal; el mensaje de éxito dice si el aviso fue simulado o no hubo email. Reemisión con motivo en Recepción y en la vista móvil, y botón «Enviar enlace de «Mi estadía» por WhatsApp». «Mi estadía» muestra el código con un botón «Ver mi código nuevo». Configuración: umbral de anulación.
- Nuevos `src/lib/charge-request.ts`, `src/lib/charge-notice.ts` y `src/components/charge-request-fields.tsx`.

**Pruebas:**
- **De base:** `tests/db/room_charges_first_stage.test.ts` (4) y `tests/db/pos_charges.test.ts` adaptado a las reglas nuevas.
- **Unitarias:** `tests/unit/charge-request.test.ts` (3).
- **E2E:** `e2e/room-charges.spec.ts` nueva y `e2e/comercio.spec.ts` ajustada.

**Verificación:** typecheck OK, lint OK, 348 unitarias + 290 de base OK, build OK. **0111 y 0112 aplicadas** en la base compartida («Sí, aplicala» / «Sí, aplicala ya»). E2E de lo tocado (cargos, Comercio, Recepción): **3 OK**; configuración del demo restaurada.

**Lección:** cambiar la firma o las reglas de funciones que usa el código publicado deja producción a medias hasta publicar. Mientras este paso no se publique, en producción fallan los cargos a la habitación (piden «quién pidió») y la reemisión del PIN (pide motivo); las ventas cobradas en el momento funcionan. Próximas veces: migraciones compatibles con el código anterior o publicar junto con la migración.

**Pendientes:**
- Quedan en el demo reservas QA viejas de corridas de Comercio/Recepción (QA-POS-…, QA-REC-…) y una de este paso (QA-CARGO-1797130057443, cancelada, con su huésped), de una corrida que falló por codificación del archivo de prueba. No se borraron.
- `move_booking_room` sigue pidiendo `bookings.update` (observado en el paso 6).


## 2026-12-13 — Publicación del paso 7 (8.145)

**Decisión del responsable:** «Sí, publicá».

- **Suite E2E completa sobre `master` (`c6e47ab`), según D-194:** 55 OK / 1 omitida.
- **Publicado** con `npm run deploy:cloudflare`: versión `f5d340bf-c210-4422-8777-4f5e1d41a167`. Incluye los cargos a la habitación, primera etapa (D-195). 0111 y 0112 ya estaban aplicadas; con esta publicación vuelven a funcionar en producción los cargos a la habitación y la reemisión del PIN.
- **Comprobado en producción sin sesión ni datos nuevos:** `/`, `/h/demo-giraldilla`, `/login` y `/api/health` responden 200; `/dashboard` redirige al login.

## 2026-12-13 — Paso 8: no-show, limpieza y daños (8.146)

**Decisión del responsable:** «Sí, seguí» (paso 8, D-190) y «Sí, aplicala» (0113). Registrada como D-196; supuestos en A-50.

**Cambios:**
- **Migración `0113_noshow_checkout_damages.sql`** (compatible con el código publicado): `mark_no_show_with_reason` y `undo_no_show` (con motivo; deshacer solo si las habitaciones siguen libres y la estadía no terminó); `check_out_booking` marca la habitación «Por limpiar» según `settings.checkout_marks_dirty`; `booking_charges` suma `post_checkout`, `maintenance_ticket_id` y `charge_reason`; `add_post_checkout_charge` (pide `charges.authorize`, motivo, incidencia de una habitación de la reserva y plazo `settings.post_checkout_charge_days`); `set_hotel_reception_rules`.
- **Pantallas:** Reservas pide motivo para el no-show y ofrece «Deshacer no-show»; el detalle de cuenta finalizada tiene «Cargo posterior al check-out»; Configuración, «Check-out y cargos posteriores».
- **Corrección encontrada por la E2E:** la lista de Reservas recortaba los desplegables (`overflow-hidden`); en la última fila el botón «Volver a confirmada» no se podía tocar.

**Pruebas:** `tests/db/noshow_checkout_damages.test.ts` (4), `e2e/noshow-damages.spec.ts` nueva (limpieza en `afterEach`, para que corra aunque el test se corte por tiempo) y `e2e/comercio.spec.ts` restaura la limpieza de la habitación.

**Verificación:** typecheck OK, lint OK, 348 unitarias + 294 de base OK, build OK. **0113 aplicada** en la base compartida. E2E de lo tocado (no-show/daños, Comercio, Recepción): **3 OK**. Sin restos QA del paso en el demo y configuración restaurada (se borraron a mano los de dos corridas cortadas: 4 reservas y 2 huéspedes de prueba).

**Pendientes:** publicar (pide la suite completa antes); después, E.126 (retirar el no-show de un clic). Siguen las reservas QA viejas de pasos anteriores y `move_booking_room` con `bookings.update`.


## 2026-12-13 — Publicación del paso 8 (8.147)

**Decisión del responsable:** «Sí, publicá».

- **Suite E2E completa sobre `master` (`6afe99c`), según D-194:** 55 OK / 1 omitida / 1 falla en `calendar.spec.ts`. No la causaba el paso 8: el demo tiene un bloqueo manual en la 101 (24–27/12) y la reserva web del test (hoy+10) cayó en la 103, mientras el test la buscaba en la 101. Se corrigió el test para usar la habitación asignada (PR #50, `c3356da`); `calendar.spec.ts` 2 OK. El bloqueo no se tocó.
- **Publicado** con `npm run deploy:cloudflare` desde `master` `c3356da`: versión `52836618-74f1-4a1a-ab3c-f591b7731324`. Incluye no-show con motivo y deshacer, «Por limpiar» al check-out y cargo por daño posterior (D-196). La 0113 ya estaba aplicada.
- **Comprobado en producción sin sesión ni datos nuevos:** `/`, `/h/demo-giraldilla`, `/login` y `/api/health` responden 200; `/dashboard` redirige al login.
- **Próximo:** E.126 (retirar el no-show de un clic, ahora que el código publicado ya no lo usa) y E.125 (paso 9, portal del editor de Agenda).

## 2026-12-13 — E.126: retirar el no-show de un clic (8.148)

**Decisión del responsable:** «Sí, seguí».

- **Migración `0114_revoke_one_click_no_show.sql`:** quita el permiso de ejecución de `mark_no_show(uuid)` a `public`, `anon` y `authenticated`. No se borra la función: volver atrás es un `grant`. Desde la versión publicada `52836618` el panel solo usa `mark_no_show_with_reason`, así que la migración no rompe el código publicado.
- **Pruebas:** `tests/db/bookings.test.ts` pasa a usar el no-show con motivo; `tests/db/noshow_checkout_damages.test.ts` suma que el de un clic se rechaza (42501).
- **Verificación:** typecheck OK, lint OK, 295 de base OK. Sin cambios de pantallas, así que no hay E2E que repetir.
- **0114 aplicada** en la base compartida («Sí, aplicala»): comprobado que `authenticated` y `anon` ya no pueden ejecutar `mark_no_show(uuid)` y que `mark_no_show_with_reason` sigue disponible. No hace falta publicar: el código no cambia.

## 2026-12-13 — Paso 9: portal del editor de Agenda (8.149)

**Decisión del responsable:** «Sí, seguí» y respuestas: guardado automático «Solo borradores», «Nuevo evento» que «Pide solo el título», y «Todo el portal» en formato estudio; «Sí, aplicala» (0115). Registrada como D-197; supuestos en A-51.

**Cambios:**
- **Migración `0115_agenda_incomplete_drafts.sql`** (compatible con el código publicado): en borrador y rechazado, resumen, descripción y lugar pueden quedar vacíos; `submit_agenda_event` los exige y dice qué falta («Falta completar: …»). El título sigue obligatorio y un evento publicado no puede quedar vacío. `agenda_event_missing` es interna (sin permiso para la API).
- **Portal:** `(editor)/layout.tsx` y `editor-nav.tsx` con barra superior, riel izquierdo (pestañas en el celular) y área de contenido; el estudio del evento usa todo el ancho.
- **Nuevo evento:** solo título → `createEditorDraft` crea el borrador y abre el estudio.
- **Estudio (`event-form.tsx`, `[id]/page.tsx`):** barra con volver, título y estado, guardado, vista previa y acción principal; secciones plegables; tarjeta en vivo con faltantes. Guardado automático (`autosaveEditorEvent`, sin geocodificar) en borrador y rechazado; antes de agregar fecha o foto se guarda lo pendiente. `submitEditorEvent` geocodifica una vez antes de enviar.

**Pruebas:** `tests/db/agenda_incomplete_drafts.test.ts` (5) y `e2e/agenda-events.spec.ts` adaptada (alta con título, guardado antes de agregar fecha, rechazado se guarda solo).

**Verificación:** typecheck OK, lint OK, 348 unitarias + 300 de base OK, build OK. **0115 aplicada** en la base compartida. E2E de Agenda (eventos, pagos, estadísticas, portal, público, tracking): **7 OK**. Capturas del portal en escritorio y celular revisadas.

**Pendientes:** publicar (suite completa antes).

## 2026-12-13 — Publicación del paso 9 (8.150)

**Decisión del responsable:** «Sí, publicá».

- **Suite E2E completa sobre `master` (`4e5f23c`), según D-194:** 56 OK / 1 omitida.
- **Publicado** con `npm run deploy:cloudflare`: versión `8b6ff8bb-ccac-4b9b-a534-48ba3ed45f02`. Incluye el portal del editor de Agenda en formato estudio (D-197). La 0115 ya estaba aplicada.
- **Comprobado en producción sin sesión ni datos nuevos:** `/`, `/h/demo-giraldilla`, `/login` y `/api/health` responden 200; `/dashboard` redirige al login; `/editor/eventos` da 404 sin sesión de editor (igual que antes).
- **Plan del 12/12 (E.116–E.125) completo.** Quedan anotados: el bloqueo manual de la 101 en el demo, reservas QA viejas de pasos anteriores y `move_booking_room` con `bookings.update`.

## 2026-12-13 — Plan: H25, H26 y H27 registrados (8.151)

**Pedido del responsable:** registrar en el plan, sin implementar, tres decisiones del 12/12/2026.

- **D-198 / E.127 (H25):** cambio de contraseña propio en `/account/security` y cambio obligatorio tras un reinicio hecho por un administrador. **Hecho comprobado:** el cambio obligatorio ya existe (D-191, `src/lib/auth/temp-password.ts`, `/account/cambiar-contrasena`), pero solo para el dueño al crear un hotel; los reinicios de `team/actions.ts` y `admin/actions.ts` no lo marcan. E.119 ya estaba hecha y publicada, así que H25 queda como tarea propia que reutiliza ese mecanismo.
- **D-199 / E.129–E.132 (H26):** tarifas, fin de semana, promos y aviso por dólar, en 4 etapas. Antes de E.129 se muestra el diseño; antes de E.132 se comparan dos fuentes de cotización gratuitas y sin clave.
- **D-200 / E.128 (H27):** Calendario a pantalla completa en pestaña nueva. E.120 ya estaba hecha, así que no hay que esperarla.
- **Supuestos:** A-52 (contraseñas), A-53 (valores por defecto de tarifas y promos), A-54 (refresco del Calendario).
- **Orden propuesto (a confirmar por el responsable):** E.127 → E.128 → E.129 → E.130 → E.131 → E.132.

**Verificación:** solo documentación; sin código ni migraciones.

## 2026-12-13 — E.127: cambio de contraseña propio y obligatorio tras reinicio (8.152)

**Decisión del responsable:** D-198 (H25); «Sí, seguí».

**Cambios (sin migraciones):**
- **Cambio propio** en `/account/security` (`password-actions.ts`, `password-form.tsx`) para toda cuenta: pide la actual (verificada con un cliente aparte, que cierra solo su propia sesión), guarda la nueva con la sesión del usuario, cierra las demás sesiones y audita `auth.password_changed` sin la contraseña. Con 2FA, `requireSession` exige el mismo nivel que el resto del sistema. Enlace «Seguridad» en la barra de la plataforma y en «Mi cuenta» de Agenda; «← Volver» lleva al inicio de cada tipo de cuenta.
- **Cambio obligatorio** (mecanismo de D-191) también en: alta y reinicio desde Equipo, alta y reinicio desde Usuarios de la plataforma, y alta de editores de Agenda. El cambio obligatorio ahora cierra las demás sesiones y lleva a cada cuenta a su inicio (antes un editor de Agenda caía en `/dashboard`, que le da 404).
- Ayudas nuevas: `newPasswordError` (reglas compartidas) y `src/lib/auth/landing.ts` (inicio por tipo de cuenta, también usado por el login).

**Hallazgo durante la prueba:** cerrar la sesión de verificación con `signOut()` (alcance global por defecto) cerraba **todas** las sesiones del usuario, incluida la abierta; se usa alcance `local`.

**Pruebas:** `e2e/own-password.spec.ts` (cambio propio con actual incorrecta, otra sesión cerrada, auditoría sin contraseña, vieja rechazada y nueva aceptada; reinicio desde Equipo que obliga a cambiarla) y unitarias de `newPasswordError` y `landingPath`.

**Verificación:** typecheck OK, lint OK, 350 unitarias + 300 de base OK, build OK. E2E de lo tocado (contraseña propia, temporal, admin, equipo, portal de Agenda): **8 OK**; los usuarios de prueba se borran al terminar.

**Pendientes:** publicar (suite completa antes). «Olvidé mi contraseña» sigue esperando a E.62.

## 2026-12-13 — E.128: Calendario a pantalla completa en pestaña nueva (8.153)

**Decisión del responsable:** D-200 (H27); «Seguir con E.128».

**Cambios:**
- El Calendario pasa a una vista compartida (`calendar/calendar-view.tsx`); el panel y la pestaña nueva usan los mismos datos, permiso (`rooms.view`) y aislamiento por hotel.
- **Pestaña nueva** `/dashboard/{hotel}/calendar/completo` en el grupo `(pos)`: sin menú ni encabezado del panel, más densa (30 días por defecto), saltos −14 / −7 / −1 / Hoy / +1 / +7 / +14, «Ir a fecha», 7/14/30 días, filtros y «Volver al panel». Se llega con «Abrir en pestaña nueva» desde el Calendario.
- **Refresco automático** (`auto-refresh.tsx`): cada minuto y solo con la pestaña visible pide de nuevo los datos al servidor sin recargar. Espera si hay un campo en uso, un menú abierto, el panel de una reserva, una confirmación, un movimiento en curso o un arrastre (marcas `calBusy*` en `booking-drag.tsx` y `free-cell.tsx`).
- **Crear y mover reservas** igual que en el panel; desde la pestaña nueva, la reserva nueva se abre en otra pestaña.
- **Choque entre dos personas:** la base sigue frenando la superposición; la API responde 409 con «Puede que otra persona la haya ocupado recién: actualizamos el calendario», y el calendario se actualiza.
- **Hallazgo corregido (mig. 0116):** mover reservas pedía el permiso `bookings.update`, que no existe en el catálogo. Solo podían el administrador del hotel (`bookings.manage`) y el admin global; Recepción no. La 0116 recrea `move_booking_room` igual que la 0101 pidiendo `bookings.edit`, y la API y la página piden lo mismo. Compatible con el código publicado.

**Pruebas:** `e2e/calendar-full.spec.ts`, nueva: botón de pestaña nueva, sin menú, 30/7 días, saltos, ir a fecha y refresco con reloj simulado (no se dispara con un campo en uso y sí al soltarlo, sin recargar). `tests/db/move_booking.test.ts`: Recepción puede mover.

**Verificación:** typecheck OK, lint OK, 350 unitarias + 301 de base OK, build OK. E2E del calendario (completo, general, mover, disponibilidad de reserva nueva, panel): 9 OK, 1 salteada (necesita la credencial opcional de Recepción).

**Pendientes:** aplicar la 0116 en la base compartida (pedir OK) y publicar (suite completa antes).

## 2026-12-13 — E.129: Tarifas, etapa 1 — catálogo de tarifas (8.154)

**Decisión del responsable:** diseño aprobado («Sí, aprobado», D-201 sobre D-199); «Sí, aplicala» para la 0117.

**Cambios:**
- **Migración 0117** (`0117_rates_catalog.sql`):
  - tabla `rates` con RLS de lectura (`rates.view`);
  - `rate_id` en categorías, habitaciones (FK compuesta con `hotel_id`) y líneas de reserva;
  - una tarifa automática por categoría con sus precios;
  - `room_effective_price`, única fuente del precio, usada por `create_booking`, `create_web_booking_server`, `move_booking_room` y `complete_onboarding_step`;
  - `hotel_room_prices` (panel) y `public_category_prices` (web);
  - `create_rate`, `update_rate`, `archive_rate` y `assign_rate`, auditadas;
  - `set_room_prices` pasa a pedir `rates.edit`;
  - permisos `rates.*` para todo rol con el mismo nivel en `rooms`;
  - trigger de convivencia: una categoría nueva crea su tarifa automática y un cambio de precio de la categoría la actualiza.
- **Pantalla Tarifas** (`rates/`), con entrada en el menú: crear, editar, archivar (solo sin uso) y asignar a categorías o a varias habitaciones.
- **Habitaciones:** origen del precio por habitación; precio de la categoría editable solo con su tarifa automática; el precio propio pide `rates.edit`.
- **Reserva nueva, Calendario (vista previa al mover), Inicio y web pública** leen el precio de la base (`src/lib/room-prices.ts`, `getPublicCategories`).

**Hallazgo:** auditar la creación automática de la tarifa al dar de alta una categoría impedía borrar los hoteles de prueba (`audit_log` frena el borrado del hotel). Se quitó esa auditoría; los cambios de precio sí se auditan.

**Pruebas:** `tests/db/rates.test.ts` (10) y `e2e/rates.spec.ts` (crear, asignar a una habitación, auditoría, precio en la reserva nueva; limpia en `afterEach`).

**Verificación:**
- typecheck OK, lint OK, 350 unitarias + 311 de base OK, build OK.
- E2E de lo tocado (tarifas, calendario, mover, reserva nueva, asistente, sitio público, precio propio web, panel): **17 OK**, 1 salteada (credencial opcional).
- **Aplicada la 0117 en la base compartida:** las 11 habitaciones tienen el mismo precio que antes (foto previa de solo lectura), 3 categorías con tarifa automática, 24 roles con permiso `rates`. La E2E no dejó tarifas ni asignaciones.

**Pendientes:** publicar (suite completa antes); E.130 (semana y fin de semana).

## 2026-12-13 — E.130: Tarifas, etapa 2 — semana y fin de semana (8.155)

**Decisión del responsable:** D-199 y A-53 (valores por defecto); «Seguir con E.130»; «Sí, aplicala» para la 0118.

**Cambios:**
- **Migración 0118** (`0118_rates_weekend.sql`):
  - `rates.weekend_night_cents` y `weekend_extra_guest_cents` (vacío = igual que en semana);
  - `hotels.weekend_nights` (por defecto viernes y sábado) y `mixed_stay_rule` (por defecto `per_night`);
  - `room_night_prices` y `room_stay_price`: el precio de la estadía noche por noche, usado por `create_booking`, `create_web_booking_server` y `move_booking_room`;
  - `hotel_room_prices` y `public_category_prices` devuelven también fin de semana y la configuración;
  - `create_rate` y `update_rate` con fin de semana;
  - `set_weekend_settings` (`rates.edit`, auditada).
- **Tarifas:** precio de fin de semana en alta y edición; sección «Fin de semana» con noches y regla de estadía mixta.
- **Estimaciones** de la reserva nueva (muestra «fin de semana $X»), la vista previa al mover en el Calendario y la reserva web, con `src/lib/stay-price.ts` (misma regla que la base).

**Pruebas:**
- `tests/unit/stay-price.test.ts` (8).
- `tests/db/rates_weekend.test.ts` (6).
- `e2e/rates.spec.ts`: suma precio de fin de semana y guardado de la configuración; restaura la del hotel demo en `afterEach`.

**Verificación:**
- typecheck OK, lint OK, 358 unitarias + 317 de base OK, build OK.
- E2E de lo tocado (tarifas, mover en el calendario, reserva nueva, sitio público, precio propio web, asistente): **16 OK**. En la primera corrida falló un selector de la prueba («Por noche» también coincidía con «Fin de semana, por noche»); corregido.
- **Aplicada la 0118 en la base compartida:** 2310 estadías comparadas (11 habitaciones × 14 fechas × 1 a 5 noches × sin, 1 o 3 personas) dan el mismo precio que la regla anterior; ninguna tarifa tiene aún precio de fin de semana. La E2E no dejó tarifas activas ni cambió la configuración del hotel demo.

**Pendientes:** publicar (suite completa antes); E.131 (promos y combos).

## 2026-12-13 — E.131: Tarifas, etapa 3 — promos, combos y estadía mínima (8.156)

**Decisión del responsable:** D-199 y A-53 (valores por defecto); «Seguir con E.131»; «Sí, aplicala» para la 0119.

**Cambios:**
- **Migración 0119** (`0119_promos_min_stay.sql`):
  - `promos` y `promo_rates`: paquete o descuento, fechas opcionales, noches de más, prioridad, mínimo de noches, alcance por tarifa; con RLS por `rates.view`;
  - `stay_restrictions` (fechas especiales con estadía mínima) y `rates.min_nights`;
  - `booking_rooms.promo_id` como referencia;
  - `room_stay_quote` (noche por noche + promo que gana): `room_stay_price` la usa, igual que `create_booking`, `create_web_booking_server` y `move_booking_room`;
  - `validate_booking_rules` suma la estadía mínima de la tarifa y de las fechas especiales;
  - `public_category_quotes` (web, anónima);
  - `save_promo`, `archive_promo`, `set_rate_min_nights`, `create_stay_restriction` y `archive_stay_restriction`: con `rates.edit` y auditadas.
- **Pantalla «Promos y estadía mínima»** (enlace desde Tarifas): alta y edición de promos, aviso de vencimiento, promos sin vencimiento, vencidas, estadía mínima por tarifa y fechas especiales.
- **Reserva web:** listado y formulario con el precio de la base, con la promo y el precio normal tachado.

**Pruebas:**
- `tests/unit/promos.test.ts` (2).
- `tests/db/promos.test.ts` (11).
- `e2e/promos.spec.ts`: promo a 200 días, vista en la web y archivada; fecha especial creada y quitada.

**Verificación:**
- typecheck OK, lint OK, 360 unitarias + 328 de base OK, build OK.
- **Aplicada la 0119 en la base compartida:** 1260 estadías del hotel demo comparadas antes y después dan el mismo precio.
- E2E (promos, tarifas, sitio público, precio propio web, reserva nueva, mover en el calendario): **15 OK**. En la primera corrida falló un selector de la prueba («Descuento (%)» también es una opción del tipo); corregido.
- Después de la E2E: 0 promos y 0 fechas especiales activas, 0 tarifas con mínimo.

**Pendientes:** publicar (suite completa antes; E.127 a E.131 sin publicar); E.132 (aviso por dólar: antes, comparar dos fuentes gratuitas y sin clave).

## 2026-12-13 — E.132: Tarifas, etapa 4 — aviso de tarifa desactualizada por dólar (8.157)

**Decisión del responsable:** D-199; fuente DolarApi (D-202), elegida tras comparar con Bluelytics; «Sí, aplicala» para la 0120.

**Cambios:**
- **Migración 0120** (`0120_rates_usd_alert.sql`):
  - `rates.reference_usd_cents`;
  - en `hotels`: `usd_rate_kind` (oficial por defecto), `usd_alert_margin_percent` (10), `usd_manual_cents` y `usd_manual_at`;
  - tabla `usd_quotes`: dato público sin hotel, la leen los usuarios del panel y la escribe solo el servidor;
  - `set_rate_reference_usd`, `set_usd_alert_settings` y `set_manual_usd_quote`, con `rates.edit` y auditadas.
- `src/lib/usd-alert.ts`: lectura y validación de DolarApi, elección de cotización y comparación (funciones puras).
- `src/lib/usd-quotes.ts`: refresco como mucho una vez por hora, 5 s máximo, nunca rompe la página.
- Sección «Aviso por dólar» en Tarifas: muestra la cotización usada con fuente y fecha, el estado de cada tarifa con el sugerido, la configuración y la cotización a mano. **Nunca cambia precios.**

**Pruebas:**
- `tests/unit/usd-alert.test.ts` (5).
- `tests/db/usd_alert.test.ts` (4).
- `e2e/usd-alert.spec.ts`: cotización a mano + referencia → «Desactualizada: -50 %» y el precio no cambió; restaura el hotel demo.

**Verificación:**
- typecheck OK, lint OK, 365 unitarias + 332 de base OK, build OK.
- **Aplicada la 0120 en la base compartida.** E2E (aviso por dólar, tarifas, promos): **4 OK**.
- DolarApi leída y guardada (7 tipos). El hotel demo quedó con su configuración (oficial, 10 %, sin cotización a mano) y sin referencias en dólares.

**Pendientes:** H26 completo (E.129 a E.132). Publicar: suite completa antes; E.127 a E.132 sin publicar.

## 2026-12-13 — Publicación de E.127 a E.132 (8.158)

**Decisión del responsable:** «Sí, publicá».

**Antes de publicar:**
- `master` actualizado (último merge: PR #62), build OK.
- Suite E2E completa: **62 OK, 1 omitida, 1 falla** en `reception.spec.ts`: la nota de novedades resuelta tardó más de 20 s en desaparecer. Esa zona no se tocó en E.127–E.132 y la prueba **pasó sola al repetirla** (1 OK): se toma como intermitente.
- Migraciones 0116 a 0120 ya estaban aplicadas en la base compartida y son compatibles.

**Publicación:** `npm run deploy:cloudflare` desde `master`, versión del Worker `d681595b-3fff-4423-abef-1d0f9b1a7bde`.

**Verificación en producción:**
- `/`, `/login`, `/h/demo-giraldilla` y la reserva web con fechas responden 200; las páginas del panel sin sesión redirigen (307).
- La estimación web de 2 noches es 2 × el precio por noche ($500 → $1.000).

**Pendientes:**
- `reception.spec.ts` intermitente (esperar más o refrescar antes de verificar que la nota desaparece).
- Bloqueo «Jose» en la habitación 101 del hotel demo.
- Limpieza de reservas QA viejas (mostrar la lista antes, D-192).

## 2026-12-13 — Prueba intermitente de Recepción (8.159)

**Pedido del responsable:** «Sí, arreglala» (falla intermitente vista en la suite completa, 8.158).

**Causa:** `e2e/reception.spec.ts` hacía clic en el primer botón «Resolver» de las novedades importantes de Recepción. Si había otra novedad importante en el hotel demo, resolvía esa y la nota de la prueba seguía visible.

**Cambio:** el clic se hace en el botón de la fila que contiene la nota de la prueba. Solo cambia la prueba; el código de la aplicación no.

**Verificación:** `reception.spec.ts` repetida 3 veces: 3 OK. Lint OK.

## 2026-12-13 — Tarifa en Habitaciones y precio web por habitación (8.160, E.133)

**Pedido del responsable:** «tarifa-en-habitaciones» y su ajuste del 13/12/2026. Decisiones: «Desde + la más barata» (D-204) y «Sí, aplicalas» (0121, 0122).

**Cambios:**
- **Mig. 0121:** `assign_rate` acepta rooms.edit + rates.view, además de rates.edit, y audita también los nombres de la tarifa anterior y la nueva.
- **Mig. 0122:**
  - `create_web_booking_server` asigna primero la habitación libre más barata para la estadía (a igual precio, el orden manual);
  - `public_category_quotes` estima con la más barata libre.
- **Habitaciones:**
  - En la habitación, «Tarifa» va primero (buscador, «La de su tipo»); debajo «Precio especial para esta habitación», con el precio de la tarifa como ayuda en lugar de la palabra «Tarifa».
  - En el tipo, el mismo selector.
  - Un solo «Guardar cambios», que llama a `assign_rate` solo si la tarifa cambió.
  - Línea «Hoy cobra $X por noche: tarifa Y, heredada del tipo / elegida para esta habitación / precio especial de esta habitación», con fin de semana si hoy lo es.
- «Categoría» → «Tipo de habitación» en Habitaciones, Tarifas, Promos, Calendario, Reserva nueva, Inicio, Configuración y buscador. Comercio y Agenda no se tocan: ahí son categorías de productos y eventos.

**Investigación de la web (antes de cambiar el cálculo):**
- El «desde» y la estimación con fechas salían de la habitación más barata del tipo, libre o no.
- La asignación iba por orden manual, así que se podía cobrar más de lo mostrado.

**Pruebas:**
- `tests/unit/room-prices.test.ts` (2).
- `tests/db/assign_rate_rooms.test.ts` (4): permisos, auditoría, reservas hechas sin cambios.
- `tests/db/web_cheapest_room.test.ts` (1).
- `e2e/rooms-rate.spec.ts`: elige una tarifa al editar una habitación, ve el precio, verifica la base y la auditoría, y vuelve a «La de su tipo».
- `e2e/calendar.spec.ts`: ahora elige una habitación con tipo. La habitación demo 102 no tiene tipo y, a igual orden, a veces era la elegida.

**Verificación:**
- typecheck, lint, 367 unitarias, 337 de base y build: OK.
- 0121 y 0122 aplicadas en la base compartida.
- E2E de lo tocado OK. Suite E2E completa antes de mergear: **64 OK, 1 omitida**. En la primera corrida falló la prueba nueva por una carrera: el aviso del segundo guardado es igual al del primero. Ahora espera el cambio en la línea «Hoy cobra»; repetida 3 veces de a una, 3 OK.

**Diferencia con CLAUDE.md:** la suite E2E completa se corrió antes de mergear, por pedido explícito del responsable (CLAUDE.md la pide solo antes de publicar).

**Pendientes:**
- E.134 (precio escrito en un tipo; espera OK).
- La habitación demo 102 sin tipo (avisar al responsable; no se tocó).
- No publicado.

## 2026-12-13 — Precio escrito en un tipo de habitación (8.161, E.134)

**Decisión del responsable:** «Sí, implementalo» (propuesta del 13/12/2026) y «Sí, aplicala» (0123). Registrada como D-205.

**Cambios:**
- **Mig. 0123:** `set_category_own_price(tipo, noche, extra)`, con rates.edit y auditada (`room_category`, `set_own_price`).
  - Reusa la tarifa propia del tipo si no está archivada; si no, crea «Tarifa <tipo>» automática.
  - La asigna y fija el precio en una sola escritura. El disparador existente sincroniza y audita la tarifa.
- **«Editar tipo»:** campos «Precio del tipo por noche ($)» y «Persona extra ($)».
  - Con tarifa propia muestran su precio.
  - Con una compartida quedan vacíos, con su precio como referencia y una ayuda que explica qué pasa al escribir.
  - Sin rates.edit, bloqueados.
- **`updateCategory`:**
  - aplica el precio solo si cambió respecto de lo mostrado, y gana sobre el selector;
  - si no hay precio nuevo, vale la tarifa elegida.

**Pruebas:**
- `tests/db/category_own_price.test.ts` (4): compartida → propia sin tocar la compartida ni el otro tipo; cambio de la propia; propia archivada → nueva; permiso y auditoría.
- `e2e/rooms-rate.spec.ts`: prueba nueva con una tarifa compartida de prueba; restaura el tipo del demo.

**Verificación:**
- lint OK, 367 unitarias + 341 de base OK, build OK.
- 0123 aplicada en la base compartida. E2E `rooms-rate` 2 OK; los tipos del demo quedaron con sus tarifas propias y precios ($650, $900, $500) y sin tarifas QA activas.
- Suite E2E completa antes de mergear (pedido del responsable): **65 OK, 1 omitida**. En la primera corrida falló `calendar-move.spec.ts`: eligió la habitación demo 102, que no tiene tipo. Ahora elige habitaciones con tipo; repetida, 2 OK.

**Pendientes:** la habitación demo 102 sin tipo (avisado, no tocada). No publicado.

## 2026-12-13 — Habitación demo 102 con su tipo (8.162)

**Decisión del responsable:** «Sí, asignale uno».

**Cambio (solo datos del hotel demo `demo-giraldilla`, ficticios):**
- La habitación 102 estaba sin tipo, sin historial en la auditoría de cuándo lo perdió.
- `scripts/seed-demo.ts` la define como Doble (101, 102 y 103), así que se le asignó «Habitación Doble».
- Quedó registrado en `audit_log` (`room`, `update`, de sin tipo a Habitación Doble).

**Verificación:** `room_effective_price` da $500 por noche, origen `category_rate`. Las pruebas E2E que ahora eligen habitaciones con tipo (`calendar`, `calendar-move`) siguen siendo válidas.

## 2026-12-13 — Publicación de E.133 y E.134 (8.163)

**Decisión del responsable:** «publica».

**Qué se publicó:** `master` en el commit `1fb6416` (PR #65, #66 y #67), con `npm run deploy:cloudflare`. Worker version `c0881085-0007-490c-9585-60aab277afc0`.
- Tarifa en Habitaciones (D-203).
- Reserva web con la habitación libre más barata (D-204).
- Precio escrito en un tipo de habitación (D-205).
- «Tipo de habitación» en el panel.

**Migraciones:** 0121, 0122 y 0123, ya aplicadas antes en la base compartida.

**Verificación previa:** `master` tiene el mismo código que pasó la suite E2E completa (65 OK, 1 omitida); solo suma la entrada 8.162 del WORKLOG.

**Verificación posterior:** `tuhotel.app`, `/login`, y la web y `/reservar` del hotel demo responden 200.

## 2026-12-13 — Paquete 17, paso 3: flechas y vínculos arrastrando (8.164, E.102, D-206)

**Pedido del responsable:** «Seguir con la próxima tarea del BACKLOG». E.61 y E.62 siguen bloqueadas por credenciales externas, y E.64 diferida. La próxima sin bloqueo era E.102, paso 3 (A3–A4).

**Cambios:**
- `src/lib/website-links.ts`: `setPageLink(contenido, página, objeto, destino)`, inmutable. Usa `link` si el objeto lo tiene, si no `action`/`target` del botón. Devuelve el mismo contenido si no cambia nada.
- `src/lib/website-board.ts`:
  - `linkArrowPoints(objeto, marco)`: ruta en ángulo recto, entrada acotada al marco;
  - `frameAtPoint`.
- `pages-board.tsx`:
  - capa SVG de flechas: gris punteada; azul y continua las de la página seleccionada o del botón señalado;
  - botón «Vínculos»;
  - zonas sobre los botones de las miniaturas con el punto azul;
  - arrastre con línea provisoria y contorno azul en la página destino; Esc lo cancela.
- `editor.tsx`: `linkObjectToPage` es un paso de deshacer y avisa «Vínculo creado…».

**Pruebas:**
- 7 unitarias nuevas: `setPageLink`, `linkArrowPoints`, `frameAtPoint`.
- E2E nueva en `e2e/editor.spec.ts`:
  - flecha Inicio → Habitaciones; «Vínculos» la oculta y la vuelve a mostrar;
  - crear un vínculo arrastrando y deshacerlo; soltar en el vacío no cambia nada;
  - publicar y comprobar que el botón del sitio público lleva a `/h/demo-giraldilla/contacto`;
  - el sitio demo se restaura al terminar.

**Verificación:**
- typecheck, lint, 374 unitarias + 341 de base y cobertura del editor: OK. Build OK.
- `e2e/editor.spec.ts` completo: 13 OK.
- Captura revisada: flechas y punto azul en su lugar.

**Pendiente del Paquete 17:**
- paso 4: «Revisar vínculos», borrar una página con vínculos entrantes y aviso al publicar (A5–A6);
- paso 5: el resto de las E2E (A8).

Sin migraciones. No publicado.

## 2026-12-14 — Paquete 17, paso 4: panel Páginas y revisión de vínculos (8.165, E.102, D-207)

**Pedido del responsable:** «Sí, seguí» (paso 4 del Paquete 17).

**Ya existía de A5 (sin cambios):** reordenar arrastrando, renombrar en el lugar sin cambiar el slug, `+ Página` a la derecha de la última y el editor del menú.

**Cambios:**
- `pages-panel.tsx`:
  - conteo «N →» por página y renombrar con doble clic;
  - bloque «Revisar vínculos», con avisos y acción;
  - confirmación al borrar con el número de vínculos entrantes y la opción de pasarlos a la página de inicio.
- `editor.tsx`:
  - `removePage(índice, pasarAInicio)` usa `retargetPageLinks` en el mismo paso de deshacer;
  - `goToObject` (va al botón);
  - avisos armados con `brokenLinks` / `unreachablePages`;
  - aviso no bloqueante al publicar con botones sin destino, en los dos botones «Publicar».

**Pruebas:** E2E nueva en `e2e/editor.spec.ts`:
- avisos y conteo; «Ir al botón»;
- renombrar con doble clic sin romper el vínculo;
- borrar pasando el vínculo a Inicio y deshacer;
- aviso al publicar: «Revisar vínculos» y «Publicar igual»;
- el sitio demo se restaura al terminar.

Sin unitarias nuevas: la lógica usa funciones de `website-links.ts` ya probadas.

**Verificación:**
- typecheck, lint, 374 unitarias + 341 de base y cobertura: OK. Build OK.
- `e2e/editor.spec.ts` completo: 14 OK.

**Pendiente del Paquete 17:** paso 5, revisión final de las E2E (A8); casi todo lo de A8 ya quedó cubierto en los pasos 3 y 4.

Sin migraciones. No publicado.

## 2026-12-14 — Paquete 17 cerrado: revisión de pruebas (8.166, E.102, D-208)

**Pedido del responsable:** «Sí, cerralo».

**Revisión de A8:** cada punto de la especificación tiene su prueba.
- **Unitarias:** `website-links.ts`, `website-board.ts` y el esquema con y sin `board`.
- **E2E:** las tres de la vista y el panel de páginas en `e2e/editor.spec.ts`.
- **Cobertura:** el umbral incluye los dos módulos.
- **Se sumó:** la verificación de que la flecha es azul con la página de origen seleccionada y gris punteada con otra.

**Diferencias con la especificación** (registradas en D-208):
- sitio de prueba fijo en las E2E;
- orden del menú en «Menú de navegación»;
- flechas desde cualquier objeto con vínculo de página.

**Verificación:** las E2E de la vista Páginas: 2 OK. El código de la aplicación no cambió en este paso.

**Estado:** E.102 hecho. Sin migraciones. No publicado. Desde la última publicación (8.163) hay en `master` sin publicar los pasos 3 y 4 del Paquete 17.

## 2026-12-14 — Publicación del Paquete 17, pasos 3 y 4 (8.167)

**Decisión del responsable:** «Sí, publicá».

**Qué se publicó:** `master` en el commit `573a0eb` (PR #69, #70 y #71), con `npm run deploy:cloudflare`. Worker version `66a403f4-5d48-4449-b9f8-d040a1a92323`.
- Vista Páginas del editor: flechas de vínculos, botón «Vínculos» y crear vínculos arrastrando (D-206).
- Panel Páginas: «Revisar vínculos», borrar una página con vínculos entrantes y aviso al publicar (D-207).

**Migraciones:** ninguna nueva.

**Verificación previa:** suite E2E completa sobre `master` actualizado: **67 OK, 1 omitida**.

**Verificación posterior:** `tuhotel.app`, `/login`, y la web y `/reservar` del hotel demo responden 200.

## 2026-12-14 — BACKLOG: fila 1.10 actualizada (8.168)

**Pedido del responsable:** «Sí, corregila».

La fila 1.10 (monitoreo de errores) seguía diciendo «Pendiente: no se conectó proveedor externo». Sentry ya está conectado desde E.53 (D-105), y el error de prueba se envió en E.63 (D-117). Ahora la fila lo dice, con lo único pendiente: la confirmación visual del responsable en su panel de Sentry. Solo cambia documentación.

## 2026-12-14 — Sentry confirmado por el responsable (8.169)

**Decisión del responsable:** «Ya lo vi en Sentry, marcalas como hechas».

El responsable confirmó que el error de prueba enviado desde `/admin` (evento `1072ebcb…`) llegó a su panel de Sentry. En el BACKLOG quedan **hechas** la fila 1.10 (monitoreo de errores) y E.63. En E.53 se quita el pendiente de la prueba de error. Solo cambia documentación.

## 2026-12-14 — Paquete 20, Fase A: «Alojamiento y tarifas» (8.170, E.135, D-209)

**Pedido del responsable:** «Hacé solo la Fase A, en una rama nueva y con pull request. No publiques ni toques otros módulos.» Especificación en `docs/paquetes/Paquete-20-orden-visual-alojamiento-y-tarifas.md`.

**Qué cambió (solo interfaz):**
- `rooms/page.tsx`: pantalla única con título, frase, botón principal por pestaña y pestañas con contador en la URL. Una pestaña por archivo: `rooms-tab.tsx`, `types-tab.tsx`, `rates-tab.tsx`, `promos-tab.tsx`.
- Paneles laterales abiertos por la URL (`edit`, `nuevo`), con pie fijo de acciones y un solo «Guardar cambios».
- `room-price-mode.tsx`: las tres opciones de precio de la habitación se traducen a los campos de siempre de `updateRoom`.
- `rates/page.tsx` y `rates/promos/page.tsx`: redirigen a su pestaña y conservan el aviso. `usd-alert-section.tsx` pasa a `rooms/` como opción avanzada plegada; la referencia en dólares se carga en el panel de la tarifa.
- Menú lateral: un ítem «Alojamiento y tarifas» en lugar de Habitaciones y Tarifas.
- Componentes genéricos nuevos: `page-template`, `side-panel`, `filter-table`, `confirm-submit`. `Tabs` suma contador y tono (Configuración no cambia).
- `rooms/actions.ts`: las acciones de Tipos vuelven a la pestaña Tipos (solo el destino del aviso).

**Verificación:**
- `npm run typecheck`, `npm run lint`: OK. `npm test`: unitarias 378 OK (con `tests/unit/lodging-url.test.ts` nuevo) y de base 341 OK. `npm run build`: OK.
- E2E de lo tocado: `lodging.spec.ts` (nuevo: pestañas, URL, recarga, menú, rutas viejas, crear/editar/dar de baja, caso Doble $100.000/$130.000 con la 102 a precio propio y reservas hechas sin cambios), `rates`, `rooms-rate`, `usd-alert`, `sidebar`: **10 OK**.
- `promos.spec.ts` falla en un paso ajeno al cambio: la web pública del hotel demo da 404 porque el hotel está despublicado (`hotels.published = false`). Lo demás del spec se comprobó con una copia temporal sin ese paso: OK.
- Capturas de las cuatro pestañas y los paneles, en escritorio y celular, en la carpeta temporal de la sesión.

**Pendiente:** foto de habitación (E.136, necesita migración); «Cargar varias a la vez» (E.137); Fases B y C del Paquete 20; republicar la web del hotel demo, si corresponde (decisión del responsable).

**Estado:** sin migraciones. No publicado.

## 2026-12-14 — Web pública del hotel demo republicada (8.171)

**Decisión del responsable:** «Sí, republicala».

**Qué pasó:** la web pública del hotel demo daba 404 (en `tuhotel.app` y en local) porque el hotel estaba despublicado (`hotels.published = false`). No hay registro en la auditoría de quién lo cambió. El global-setup de las E2E restaura el valor que encuentra al empezar, así que no lo corregía.

**Qué se hizo:** solo en `demo-giraldilla`, `published = true`, en una transacción con su registro en `audit_log` (`maintenance.republish_site`, antes y después). No se tocaron `demo-otro-hotel` ni `lagiraldilla`, ni el código.

**Verificación:** `tuhotel.app/h/demo-giraldilla` y `/reservar` responden 200. `e2e/promos.spec.ts` completo: OK (antes fallaba en el paso de la web pública). Después de la corrida, el hotel sigue publicado.

## 2026-12-14 — Publicación del Paquete 20, Fase A (8.172)

**Decisión del responsable:** «si» (correr la suite completa y publicar).

**Qué se publicó:** `master` en el commit `39bafe6` (PR #75 y #76), con `npm run deploy:cloudflare`. Worker version `f6ed28c7-1052-45b6-8b38-3251ba08eebe`. Pantalla «Alojamiento y tarifas» con pestañas (D-209).

**Migraciones:** ninguna nueva.

**Verificación previa:** suite E2E completa sobre `master` actualizado: **69 OK, 1 omitida, 1 falla intermitente**. La falla fue en `rates.spec.ts` (fin de semana): 10 s después de guardar, la página seguía cargando. Corrido aparte dos veces: 4 de 4 OK. Se publicó el mismo commit que corrió la suite.

**Verificación posterior:** `tuhotel.app`, `/login`, y la web y `/reservar` del hotel demo responden 200. `/dashboard/{hotel}/rates` sin sesión lleva al login.

**Pendiente:** darle más margen a esa espera de la prueba (la acción redirige dos veces: `/rates` → `/rooms?tab=tarifas`).

## 2026-12-14 — Prueba de fin de semana con más margen (8.173)

**Pedido del responsable:** «Sí, ajustala».

En `e2e/rates.spec.ts`, la prueba de fin de semana espera hasta 30 s el aviso «Fin de semana guardado» (antes 10 s), con 60 s de límite total. Guardar redirige dos veces y la pestaña Tarifas puede consultar el dólar; en la suite completa de 8.172 la respuesta tardó más de 10 s. Solo cambia la prueba; la aplicación no cambia y no hace falta publicar.

**Verificación:** typecheck y lint OK; `rates.spec.ts` corrido dos veces: 4 de 4 OK.

## 2026-12-14 — Paquete 20, Fase B: componentes y glosario únicos (8.174, E.138, D-210)

**Pedido del responsable:** «Sí, arrancá con la Fase B».

**Qué cambió (solo interfaz y textos):**
- `page-header.tsx`: es el único encabezado del panel, con título de marca. `page-template.tsx` lo usa por dentro. Panel, Notificaciones y Nueva reserva pasan a `PageHeader`.
- `button.tsx`: suma `buttonClass(variant, size)` y el tamaño `lg` (44 px). `primaryActionClass` sale de ahí.
- `confirm-submit.tsx`: confirmación única en dos pasos, `ConfirmSubmit` (formulario) y `ConfirmButton` (función). Reemplaza `window.confirm` al eliminar un usuario en Equipo y en /admin.
- Configuración: «Tarifa mensual del servicio» pasa a «Plan del servicio» (sección, etiqueta, botón y avisos). Se quita el «/ mes» repetido.
- `docs/24_GUIA_DE_DISENO.md`: componentes nuevos y sección «Glosario único».

**Verificación:**
- `npm run typecheck`, `npm run lint`: OK. `npm test`: unitarias 378 OK y de base 341 OK. `npm run build`: OK.
- E2E: `calendar`, `guests`, `new-booking-availability`, `public`, `rates`, `team`, `admin`, `lodging`, `panel` y `onboarding`: **25 OK, 1 omitida**. `sidebar`: OK.
- `admin.spec.ts` ahora prueba la confirmación: preguntar, cancelar sin borrar, y confirmar para borrar la cuenta de prueba. `team.spec.ts` la prueba cuando el equipo tiene a quién mostrarle «Eliminar» (en el demo no hay).

**Fuera de la fase** (D-210): la cancelación del Calendario, los avisos de «cambios sin guardar», el detalle de cuenta imprimible, el calendario de pantalla completa y las pantallas de error.

**Estado:** sin migraciones. No publicado.

## 2026-12-14 — Paquete 20, Fase C: Equipo en pestañas (8.175, E.139, D-211)

**Pedido del responsable:** «Arrancar la Fase C». Una rama por módulo: primero Equipo.

**Qué cambió (solo interfaz):**
- `team/page.tsx`: pestañas Personas · Roles con contador, en la URL.
- **Personas:** filas con buscador. La fila abre un panel lateral con roles, puntos de venta, contraseña, desactivar acceso y eliminar con confirmación. «+ Nuevo usuario» abre el panel de alta.
- **Roles:** de solo lectura, con qué puede hacer cada rol y cuántas personas lo tienen.
- Las acciones de servidor no cambian.

**Verificación:**
- `npm run typecheck`, `npm run lint`: OK. `npm test`: unitarias 378 OK y de base 341 OK. `npm run build`: OK.
- E2E: `team` (2, uno nuevo con pestañas, alta, roles y eliminar con confirmación), `pos-points` y `own-password` (actualizados al panel), `panel`: OK. Las cuentas de prueba se borran al terminar (verificado: 0 restos).
- Capturas en escritorio y celular, en la carpeta temporal de la sesión.

**Observación:** en el equipo del hotel demo quedan dos usuarios «E2E Temporal» de corridas anteriores (no de esta tarea).

**Estado:** sin migraciones. No publicado.

## 2026-12-14 — Paquete 20, Fase C: Reservas en pestañas por estado (8.176, E.140, D-212)

**Pedido del responsable:** «Sí, seguí con Reservas».

**Qué cambió (solo interfaz):**
- `bookings/page.tsx`: pestañas Todas · Pendientes · Confirmadas · En hotel · Finalizadas · Canceladas, en la URL y con contador (respeta la búsqueda).
- Las pestañas reemplazan al desplegable de estado. `?status=` sigue funcionando.
- Cancelar una reserva ahora pide confirmación en la misma pantalla (antes era un clic).
- Las acciones de servidor no cambian.

**Verificación:**
- `npm run typecheck`, `npm run lint`: OK. `npm test`: unitarias 378 OK y de base 341 OK. `npm run build`: OK.
- E2E: `bookings-tabs` (nuevo: pestañas, búsqueda, `?status=` viejo, cancelar con confirmación), `reception` (actualizado a la pestaña), `noshow-damages`, `own-password`, `temp-password`, `guests`: 10 OK. La reserva de prueba se borra al terminar (verificado: 0 restos).
- Capturas en escritorio y celular, en la carpeta temporal de la sesión.

**Estado:** sin migraciones. No publicado.

## 2026-12-14 — Paquete 20, Fase C: Configuración, títulos y «Opciones avanzadas» (8.177, E.141, D-213)

**Pedido del responsable:** «Sí, seguí con Configuración».

**Qué cambió (solo interfaz):**
- `settings/page.tsx`:
  - título «Configuración» y pestañas con el estilo del panel; «Check-in» pasa a «Check-in y portal»;
  - cada bloque es una tarjeta con título de marca;
  - lo que casi no se toca queda plegado en «Opciones avanzadas»: en Reservas, las reglas por tipo de habitación; en Cobros, consumos, check-out, anulaciones y ticket;
  - el portal del huésped pasa de Cobros a «Check-in y portal»;
  - quitar la cuenta de Mercado Pago y quitar un dominio piden confirmación.
- `settings/actions.ts`: cada acción vuelve a su pestaña (`?tab=`). Antes volvía siempre a General. La lógica no cambia.

**Verificación:**
- `npm run typecheck`, `npm run lint`: OK. `npm test`: unitarias 378 OK y de base 341 OK. `npm run build`: OK.
- E2E: `settings` (nuevo: pestañas, plegado, guardar dentro de avanzadas vuelve a Cobros con el valor guardado; restaura la configuración del demo al terminar), `panel` (título nuevo), `public`: 13 OK, 1 omitida.
- Capturas en escritorio y celular, en la carpeta temporal de la sesión.

**Estado:** sin migraciones. No publicado.

## 2026-12-14 — Paquete 20, Fase C: Reportes con una sola cifra de ocupación (8.178, E.142, D-214)

**Pedido del responsable:** «Seguí con Reportes».

**Hecho comprobado (antes):** había dos ocupaciones distintas.
- «Ocupación promedio» no contaba las estadías finalizadas (`occupancy_report`): 14,3 % contra 23,8 % en la semana 8–14/12 del demo.
- Además, «Tarifa media» (`adr_report`) y «Tarifa promedio por noche ocupada» daban dos tarifas distintas.

**Qué cambió (sin migraciones):**
- **`reports/page.tsx`:**
  - arriba quedan una sola «Ocupación» y una sola tarifa, más ingresos y cobros;
  - «Más indicadores» muestra ingreso por habitación disponible, noches vendidas, estadía promedio y cancelaciones;
  - la tabla «Ocupación por día» usa la misma serie que el gráfico.
- **`lib/reports.ts`:**
  - nuevo `occupancyPct(daily)`, la cifra única;
  - deja de pedir `occupancy_report` y `adr_report`. Siguen en la base.
- **`api/reports/export`:** CSV y PDF usan las mismas cifras que la pantalla.

**Hallazgo (pendiente, E.143, pide migración):** `owner_metrics` suma noches por línea de reserva. Por eso «Noches vendidas» da 12 en el demo cuando las reales son 10. Los dos excesos son reservas de prueba ya finalizadas, superpuestas en la habitación 101 del 12 al 14/12.

**Verificación:**
- `npm run typecheck`, `npm run lint`: OK. `npm test`: unitarias 381 OK (3 nuevas de `occupancyPct`) y de base 341 OK. `npm run build`: OK.
- E2E: `reports` (nuevo: una estadía finalizada en 2020 se cuenta igual en la tarjeta, la tabla y el CSV; se borra al terminar, verificado), `panel`: OK.
- Capturas en escritorio y celular, en la carpeta temporal de la sesión.

**Estado:** no publicado.

## 2026-12-14 — Paquete 20, Fase C: Calendario, confirmación única (8.179, E.144, D-215)

**Pedido del responsable:** «Seguí con Calendario».

**Qué cambió (solo interfaz):**
- `calendar/booking-drag.tsx`: cancelar desde el panel de la reserva usa `ConfirmSubmit`, en lugar de `window.confirm`.
- `calendar/calendar-view.tsx`:
  - «Eliminar bloqueo», en la lista de bloqueos y en la vista por habitación, pide confirmación. Antes borraba en un clic;
  - el título de la pantalla completa toma el estilo de marca.

**Hecho comprobado:** el refresco automático ya espera mientras el panel de la reserva está abierto (`calBusyPanel`). Por eso la confirmación no se pierde, y la duda de la Fase B (A-54) no aplica.

**Verificación:**
- `npm run typecheck`, `npm run lint`: OK. `npm test`: unitarias 381 OK y de base 341 OK. `npm run build`: OK.
- E2E: `calendar-confirm` (nuevo: «Cancelar» no cancela; «Sí» cancela y lo comprueba en la base; lo mismo con el bloqueo; limpia al terminar, verificado 0 restos), `calendar` y `calendar-full`: 5 OK.
- Captura del panel con la pregunta, en la carpeta temporal de la sesión.

**Estado:** sin migraciones. No publicado.

## 2026-12-14 — Paquete 20, Fase C: Recepción, ajustes menores; Fase C completa (8.180, E.145, D-216)

**Pedido del responsable:** «Seguí con Recepción».

**Qué cambió (solo interfaz):**
- `reception/page.tsx`:
  - «Ocupación» pasa a «Ocupación hoy», con la explicación «con huéspedes en casa». Así no se confunde con la ocupación del período de Reportes;
  - pestañas con el estilo del panel y contador;
  - el título de la búsqueda toma el estilo de marca.
- «Anular» un cargo queda como estaba: pide motivo y es un movimiento compensatorio auditado.

**Verificación:**
- `npm run typecheck`, `npm run lint`: OK. `npm test`: unitarias 381 OK y de base 341 OK. `npm run build`: OK.
- E2E: `reception` (actualizado: pestañas y «Ocupación hoy»), `checkin-pass`, `noshow-damages`: OK.
- Capturas en escritorio y celular, en la carpeta temporal de la sesión.

**Fase C completa:** Equipo (#80), Reservas (#81), Configuración (#82), Reportes (#83), Calendario (#84) y Recepción.

**Estado:** sin migraciones. No publicado. Antes de publicar corresponde la suite E2E completa sobre `master`. Queda pendiente E.143 (doble conteo en `owner_metrics`, pide migración).

## 2026-12-14 — Publicación del Paquete 20, Fases B y C (8.181)

**Pedido del responsable:** «Sí, suite y publicar».

- **Suite E2E completa** sobre `master` actualizado (`fc6e84e`): 75 OK, 1 omitida, 0 fallas (20,5 min).
- **Migraciones:** ninguna nueva. La última, 0123, ya estaba aplicada.
- **Publicado** con `npm run deploy:cloudflare` desde `master`. Versión del Worker: `e0f84f85-dd93-48c0-be09-f7f26e939247`.
- **Comprobación en producción:** `/`, `/login` y `/favicon.ico` responden 200; `/dashboard` sin sesión redirige a `/login`.
- **Pendiente:** E.143 (doble conteo de noches en `owner_metrics`, pide migración).

## 2026-12-14 — E.143: migración 0124, noches sin doble conteo (8.182, D-217) — preparada, sin aplicar

**Pedido del responsable:** «Sí, prepará la migración».

**Causa (hecho comprobado):** el check-out (0113) y el no-show marcan las líneas como `cancelled` para liberar la habitación, pero conservan sus fechas. Si la habitación se revende, `owner_metrics_period` sumaba las dos líneas.

**Qué cambia (`supabase/migrations/0124_owner_metrics_room_nights.sql`):**
- Reemplaza solo `owner_metrics_period`. Cada habitación y noche cuenta una vez; si hay superposición, la noche es de la línea activa.
- El ingreso por origen sale del ingreso por reserva, igual que el total.
- Repite el `revoke` de 0075. Es solo lectura: no cambia datos.

**Verificación:**
- **`tests/db/owner_metrics.test.ts`:** caso nuevo con una estadía finalizada y la habitación revendida, más una reserva de dos habitaciones. Con la migración: 8 noches, igual a la suma por día; el ingreso de la reserva de dos habitaciones cuenta una vez; noches e ingresos por origen suman el total.
- **Sin la migración** la misma prueba falla («expected 10 to be 8»).
- **Base temporal:** `owner_metrics` y `reports` pasan, 11 OK.
- **Datos reales del demo, sin aplicar nada:** copia de la función en `pg_temp` dentro de una transacción con `rollback`. Semana 8–14/12: noches 12 → 10 (igual a la suma por día), ocupación 28,57 % → 23,81 % (igual a la que ya muestra Reportes), ADR $19.537,50 → $23.445. Noviembre sin cambios.

**Hallazgo (E.146):** el hotel demo tiene 77 reservas de prueba «QA-POS-…» finalizadas, de $3.000 cada una y sin líneas de habitación. Inflan «Ingresos» en Reportes del demo. No se borraron: pide confirmación.

**Estado:** PR abierto, **sin mergear y sin aplicar** la migración. Falta la confirmación del responsable.

## 2026-12-14 — E.143: migración 0124 aplicada (8.183, D-217)

**Pedido del responsable:** «Sí, aplicala».

- **Antes de aplicar:** en la base compartida, la única migración pendiente era `0124_owner_metrics_room_nights.sql`.
- **Aplicada** con `npm run db:migrate`, que la registra en `schema_migrations`.
- **Comprobado después:**
  - semana 8–14/12 del demo: 10 noches (igual a la suma por día), ocupación 23,81 %, tarifa por noche ocupada $23.445;
  - permisos sin cambios (`owner_metrics_period` sin acceso directo; `owner_metrics` para `authenticated`).
- **E2E contra la base ya migrada:** `reports` y `panel`: 4 OK, 1 omitida.
- **Código publicado:** no cambia. La pantalla usa `owner_metrics` desde la Fase C, así que el arreglo ya se ve en producción sin redeploy.
- **Sigue pendiente:** E.146 (reservas de prueba «QA-POS-…» sobrantes en el demo; borrarlas pide confirmación).

## 2026-12-14 — E.146: pruebas E2E sin restos con pago (8.184, D-218)

**Decisión del responsable:** «Solo arreglar la prueba». No se borraron las reservas que ya existen.

**Hecho comprobado:**
- Las 77 reservas «QA-POS-…» tienen un pago en efectivo cada una. Los pagos no se pueden borrar (trigger `payments_no_delete`), así que la reserva tampoco. `comercio.spec` intentaba borrarlos sin revisar el error.
- Además, la limpieza borraba las ventas antes que los cargos que apuntan a ellas: esa venta tampoco se borraba.
- `calendar-move.spec` deja una reserva «MOV-…» con pago por corrida: hay 53, 27 confirmadas.

**Cambios:**
- `e2e/comercio.spec.ts`: «Cobrar» con importe 0 («Importe inválido.»). Check-out con el saldo de $4.400, motivo y comprobante. Cargos antes que ventas en la limpieza. Si la reserva no se puede borrar, lo avisa en consola.
- `e2e/calendar-move.spec.ts`: la reserva con pago que no se puede borrar queda cancelada.

**Verificación:**
- E2E `comercio` y `calendar-move`, conteo de reservas y pagos antes y después:
  - `comercio`: OK, sin reservas ni pagos nuevos;
  - `calendar-move`: OK, una «MOV-…» cancelada con pago, lo esperado.
- typecheck y lint: OK.
- Una corrida intermedia fallida dejó `QA-POS-1797231738493`, sin pago. Se borró con su huésped de prueba.

**Pendiente:** nada de E.146. Los restos existentes quedan como están (A-66).

## 2026-12-14 — E.137: «Cargar varias a la vez» habitaciones (8.185, D-219, A-67)

**Pedido del responsable:** «Seguí con E.137».

**Cambios:**
- `src/lib/room-range.ts`: `roomCodeRange(desde, hasta)` arma los códigos. Solo enteros, «Hasta» ≥ «Desde», máximo 50, respeta los ceros a la izquierda.
- `rooms/actions.ts`: `createRoomRange`.
  - Pide `rooms.create`.
  - Busca los códigos que ya existen en el hotel y, si hay alguno, avisa cuál y no crea ninguno.
  - Si no, inserta todas en un solo insert.
- `rooms/rooms-tab.tsx`: enlace «Cargar varias a la vez» debajo de la tabla y panel «Cargar varias habitaciones» (`?varias=1`), con Desde, Hasta, piso y tipo.
- `rooms/lodging-url.ts`: parámetro `varias`.

**Verificación:**
- Unitarias `room-range` (4).
- `npm test`: 385 unitarias y 342 de base, OK. typecheck, lint y build: OK.
- E2E nueva `rooms-range` y además `lodging` y `rooms-rate`: 6 OK.
  - La nueva crea 9901–9903 con su piso.
  - Con el rango 9903–9905 avisa «Ya existe la habitación 9903» y no crea las otras.
- Después de las pruebas no quedan habitaciones 990x en la base.

**Sin migración.** Publicar queda para cuando el responsable lo pida.

## 2026-12-14 — E.136: foto de habitación (8.186, D-220, A-68) — migración preparada, sin aplicar

**Pedido del responsable:** «Seguí con E.136».

**Cambios:**
- `supabase/migrations/0125_room_photo.sql`: columna opcional `rooms.photo_url` con el control `rooms_photo_url_check` (http/https, hasta 500). No cambia datos ni permisos.
- **Pestaña Habitaciones:** el panel de la habitación suma el grupo «Foto (opcional)». Reutiliza `RoomPhotoInput`, que ahora recibe su rótulo.
- **`updateRoom`:** valida la foto y la guarda solo si el formulario trae el campo.
- `tests/db/rooms.test.ts`: tres casos.
  - el administrador guarda una https;
  - se rechazan javascript:, ftp: y las de más de 500 caracteres (23514);
  - recepción y el administrador de otro hotel no la cambian.
- `e2e/room-photo.spec.ts`: guarda desde el panel, la vuelve a mostrar, rechaza ftp: y restaura la foto original.

**Verificación:**
- `npm test`: 385 unitarias y 345 de base, OK, con 0125 aplicada en la base temporal.
- typecheck y lint: OK.
- La E2E se corre después de aplicar 0125: la pantalla lee la columna nueva.

**Orden obligatorio:** primero aplicar 0125 y después publicar el código. Si se publica antes, la lista de habitaciones falla al pedir `photo_url`.

## 2026-12-14 — E.136: migración 0125 aplicada (8.187, D-220)

**Pedido del responsable:** «Sí, aplicala».

- **Antes de aplicar:** en la base compartida la única pendiente era `0125_room_photo.sql`.
- **Aplicada** con `npm run db:migrate`.
- **Comprobado después:** existen la columna `rooms.photo_url` (text, admite vacío) y el control `rooms_photo_url_check`; ninguna habitación tiene foto.
- **Con la base ya migrada:** build OK. E2E `room-photo` (nueva), `lodging`, `rooms-rate` y `rooms-range`: 7 OK.
  - La prueba de la foto restaura el valor original.
  - Quedan 0 habitaciones con foto y 0 restos 990x.
- **Producción:** sigue funcionando (login 200). El código nuevo no está publicado: publicar queda para cuando el responsable lo pida.

## 2026-12-14 — E.147: `noshow-damages.spec` estable (8.188)

**Contexto:** pedido del responsable «Sí, suite y publicar». La suite completa sobre `master` `4033400` dio 76 OK, 1 omitida y 1 fallida: `noshow-damages`, «Expected dirty, Received clean». Corrida sola, falló una vez y pasó otra.

**Causa (hecho comprobado):**
- En el demo las seis habitaciones tienen `sort_order` 0, así que «las dos últimas» cambiaban en cada corrida.
- Si tocaba la 103 (RG-000334 en casa del 12 al 14/12), la línea de la reserva de prueba chocaba con la restricción de superposición.
- El error no se revisaba: sin línea, el check-out no tenía habitación que marcar «Por limpiar».

**Cambio (`e2e/noshow-damages.spec.ts`):**
- elige habitaciones libres en las fechas de la prueba, ordenadas por código;
- verifica que la línea se cree.

**Verificación:** la prueba pasó 5 veces seguidas (3 antes de elegir habitaciones libres, 2 después). typecheck y lint: OK. Solo cambia la prueba.

## 2026-12-14 — Publicación de E.136, E.137 y E.143 (8.189)

**Pedido del responsable:** «Sí, suite y publicar».

- **Suite completa** sobre `master` `4033400`: 76 OK, 1 omitida, 1 fallida (`noshow-damages`, intermitente por la prueba, no por la aplicación). Se corrigió en E.147 (8.188, PR #91); la prueba pasó 5 veces seguidas.
- **Qué se publicó:** desde `master` `4dd8412`, que solo difiere de `4033400` en esa prueba y en los registros. El código de la aplicación es el mismo que corrió la suite.
- **Deploy:** `npm run deploy:cloudflare`, Worker versión `2b88e8b1-826d-4efd-97fb-7be9831a508c`.
- **Migraciones:** ninguna nueva. 0124 y 0125 ya estaban aplicadas.
- **Comprobación en producción:** `/`, `/login` y `/favicon.ico` responden 200; `/dashboard` responde 307 a `/login`.
- **Qué entra:** «Cargar varias a la vez» (E.137) y la foto de habitación (E.136). El arreglo de noches de E.143 ya estaba activo por la migración.

## 2026-12-14 — E.148: plan «Conectar con Mercado Pago» (8.190) — propuesta

**Pedido del responsable:** «Planificar “Conectar”». Antes preguntó cómo hace cada hotel para poner su propia cuenta.

**Hecho comprobado:**
- Cada hotel ya cobra con su cuenta (D-100) y la plata va directo al hotel.
- Las claves se pegan en Configuración → Cobros y quedan en Vault (0055).
- El hotel demo tiene la cuenta activa en sandbox, pero **sin clave del webhook**. En producción, sin esa clave, el webhook rechaza el aviso (8.54), así que hoy la reserva no se confirmaría.
- La pantalla la muestra como «(opcional)».

**Documento:** `docs/paquetes/Plan-E148-conectar-mercado-pago.md`. Contiene:
- el flujo OAuth según la documentación oficial leída hoy;
- el diseño: `state` de un solo uso más PKCE, tokens en Vault, renovación con refresh de un solo uso, desconexión y estado «Reconectar»;
- seis fases (0 a 5), criterios de aceptación, riesgos y preguntas abiertas: firma del webhook con OAuth, comisión de plataforma y a nombre de quién está la aplicación.

**Sin código ni migraciones.** Nada se activó.

## 2026-12-14 — Cobros: sin comisión, cuenta propia y cláusula en los términos (8.191, D-221)

**Respuestas del responsable:**
- comisión: «No cobra»;
- cuentas: cada hotel conecta su propia cuenta; la del responsable es solo para pruebas; el responsable no debe tener acceso a las cuentas de los hoteles, y eso tiene que quedar en los contratos;
- «Sí, agregala».

**Cambios:**
- **`docs/17_TERMINOS_BORRADOR.md` §6:**
  - sin comisión;
  - tuhotel no ingresa a la cuenta del hotel ni dispone de sus fondos;
  - autorización limitada, cifrada, usada solo para crear cobros y verificar pagos;
  - el hotel la revoca cuando quiere.
  - También: una fila en el Anexo A (revisión legal) y una nota en el anexo técnico interno, que explica por qué no se escribe «ningún acceso».
- **`docs/26`:** no se tocó. Es la política que el hotel muestra al huésped, no el contrato con tuhotel.
- **Plan E.148:** preguntas de comisión y cuentas resueltas. Queda pendiente a nombre de quién se registra la aplicación de la plataforma.

**Supuesto evitado:** no se afirmó qué permisos técnicos tiene la credencial de Mercado Pago más allá de los que usa el sistema. Se verifica en la Fase 2.

## 2026-12-14 — E.148 Fase 0: texto de la clave del webhook, y corrección de un diagnóstico (8.192)

**Pedido del responsable:** «Sí, Fase 0».

**Corrección (hecho comprobado al leer `src/app/api/payments/webhook/route.ts`):** en 8.190 y en lo que se le dijo al responsable figuraba que el demo, sin clave del webhook, no confirmaría la reserva. **Era incorrecto.**
- La clave es obligatoria solo para cuentas en **modo real** (`!account.sandbox`).
- En sandbox el aviso se acepta sin clave y el pago se verifica igual consultando la API de Mercado Pago con el token del hotel.
- `savePaymentAccount` y `set_payment_account` ya impiden activar el modo real sin clave (`tests/db/payment_secrets.test.ts`).
- Para la prueba E.61 en el demo (sandbox) **no hace falta** cargar la clave. Tampoco configurar la URL en el panel: cada cobro ya lleva su `notification_url`. Alcanza con el usuario comprador de prueba.

**Cambio (`settings/page.tsx`):**
- el rótulo pasa de «(opcional)» a «(obligatoria para cobrar en modo real)»;
- el texto de ayuda explica la diferencia entre sandbox y modo real;
- el estado de una cuenta en sandbox sin clave dice «sin clave de webhook (hace falta para el modo real)».

Sin cambios de lógica ni de base. Plan E.148 y BACKLOG corregidos.

**Verificación:**
- typecheck, lint y build: OK.
- E2E `settings` (ahora verifica el rótulo nuevo) y `panel`: OK.

## 2026-12-14 — E.61: pago sandbox completo verificado (8.193)

**Pedido del responsable:** «Destrabar Mercado Pago». El responsable creó el comprador de prueba e hizo el pago él mismo: el asistente no carga claves ni tarjetas.

**Preparación:** reserva ficticia creada desde la web pública del demo (`/h/demo-giraldilla/reservar`).
- Habitación Doble, 10–11/3/2027, $500.
- Huésped «QA Pago Sandbox» con email `@example.test`.
- Quedó como RG-000589, pendiente, con vencimiento a 24 h.

**Primer intento:** Mercado Pago mostró «Seguimos resolviendo el problema» (código `COW00-…`) al iniciar sesión con el comprador de prueba dentro del checkout. En la base no quedó ningún pago. El responsable lo resolvió y pagó en el segundo intento.

**Hecho comprobado en la base:**
- **Webhook:** llegó a las 08:34 UTC y la auditoría registró `confirm` con `via: mercadopago` y `payment_id` 195173419050.
- **Reserva:** pasó de `pending` a `confirmed`, con su línea confirmada.
- **Pago:** quedó registrado por $500 (`full`, nota «Mercado Pago <id>»).
- **Vuelta y check-in:** el responsable confirmó que volvió al formulario de check-in. `checkin_completed_at` quedó a las 08:35 UTC, con el huésped «PRUEBA 01» sin documento.
- **Seguridad:** el importe cubre la seña esperada y el pago se validó contra la API, como pide D-112.

**Limpieza:**
- Se borró el huésped del check-in.
- Se cancelaron la reserva y su línea, en una transacción con una entrada de auditoría `cancel` que dice el motivo.
- El pago no se puede borrar (inmutable): queda registrado y suma en «Cobros» del 14/12 del demo (A-66).

**Observación (propuesta, sin cambiar):** el pago web se guarda con `method = 'other'`. En el detalle por medio de pago figura como «Otro» y no como Mercado Pago, aunque la nota lo dice. Sumar un medio propio pide migración y es decisión del responsable.

**E.50:** su flujo de pago quedó verificado de punta a punta en sandbox. Pasar a cobros reales sigue pendiente de autorización aparte (E.148, Fase 5).

## 2026-12-14 — E.148 Fase 2a: conexión OAuth de prueba verificada (8.194)

**Pedido del responsable:** «Sí, Fase 2».

**Qué se hizo:**
- **Script local** `scripts/mp-oauth-poc.ts`:
  - genera el enlace de autorización con `state` y PKCE;
  - canjea el código con `test_token`, prueba reusar el código, consulta `users/me`, renueva y reusa el `refresh_token` viejo;
  - **no imprime tokens ni secretos** y no guarda nada.
- **`.env.example`** suma los nombres `MP_OAUTH_*`, sin valores.
- **Lo hizo el responsable:**
  - registró `https://tuhotel.app/` como URL de retorno en su aplicación;
  - activó las credenciales de producción de la aplicación, necesarias para el Client ID y el Client Secret (no habilitan cobros reales);
  - cargó los valores en su `.env.local`;
  - corrió el script en su terminal, autorizando con el vendedor de prueba.

**Resultados (hecho comprobado; detalle en el plan §2.1):**
- La conexión funciona con PKCE y el código es de uso único (`invalid_grant`).
- El token es del vendedor de prueba (MLA, `test_user`), vale 180 días y trae `refresh_token`.
- **Al renovar sin `test_token`, Mercado Pago devolvió credenciales `APP_USR-` con `live_mode: true`.** El diseño tiene que conservar el modo al renovar y verificarlo.
- El `refresh_token` viejo **siguió sirviendo** después de renovar.
- **Permisos amplios:** incluyen devoluciones, cancelaciones, contracargos, tarjetas, suscripciones y punto de venta. No incluyen transferencias ni saldo.
  - Se anotó en el plan y en el anexo técnico de `docs/17`, para la asesoría legal.
  - La cláusula sigue siendo verdadera porque describe el uso, no el alcance técnico.

**Pendiente (2b):** la firma del webhook de un vendedor conectado, el `test_token` al renovar, si se pueden pedir menos permisos y el aviso de autorizar o desautorizar. Para eso hace falta crear un cobro de prueba con el token conectado y ver el aviso, lo que pide un despliegue de diagnóstico o una herramienta temporal, con autorización.

**Sugerencia al responsable:** desautorizar la aplicación desde el vendedor de prueba, opcional.

## 2026-12-14 — E.148 Fase 2b: diagnóstico preparado, sin publicar (8.195)

**Pedido del responsable:** «Sí, preparala».

**Cambios (rama `e148-fase2b-diagnostico`; PR abierto, sin mergear ni publicar):**
- **Endpoint temporal `POST /api/payments/mp/oauth/diagnostic`.** Recibe avisos de Mercado Pago de un vendedor conectado.
  - Anota en `audit_log` (`mp_oauth_diagnostic`, sin hotel) solo datos no sensibles: tipo, acción, id, usuario vendedor, `live_mode`, si trae firma y si valida con `MP_OAUTH_WEBHOOK_SECRET`, que es secreto del Worker.
  - No guarda la firma, la clave, tokens ni el cuerpo.
  - Como la auditoría no se borra, anota como máximo 20 avisos por día.
  - No confirma reservas y responde siempre 200. **Se retira al terminar.**
- **`scripts/mp-oauth-poc.ts --cobro`:** renueva también con `test_token: true` y crea un cobro de prueba de $10 con el token conectado, con el aviso al endpoint. Muestra el enlace para pagarlo con el comprador de prueba.
- **`tests/unit/mp-oauth-diagnostic.test.ts`** (4 casos): firma válida y firma con otra clave; sin clave configurada; tope diario; y que no guarde la firma ni la clave.

**Verificación:** `npm test` (389 unitarias y 345 de base), typecheck, lint y build: OK.

**Para seguir (con autorización del responsable):**
1. Publicar: suite completa, merge y deploy.
2. El responsable configura el webhook de su aplicación apuntando al endpoint y carga la clave con `wrangler secret put MP_OAUTH_WEBHOOK_SECRET`.
3. Corre `npx tsx scripts/mp-oauth-poc.ts --cobro` y paga el cobro de $10 con el comprador de prueba.
4. Se leen los resultados en la auditoría.
5. Se retira el endpoint y se publica de nuevo.

## 2026-12-14 — Publicación del diagnóstico temporal de la Fase 2b (8.196)

**Pedido del responsable:** «Sí, publicalo».

- **PR #98** mergeado en `master` (`57de8c0`).
- **Suite completa:** 76 OK, 1 omitida y 1 fallida, `usd-alert` («Los precios no cambiaron» no apareció en 10 s).
  - Sola pasó 2 de 2 veces.
  - Está en Tarifas, sin relación con el cambio publicado, que es un endpoint nuevo y aislado. Queda como E.149.
  - **Diferencia con la regla:** se publicó con esa prueba fallida en la suite, porque es intermitente y ajena al cambio. Queda registrado.
- **Deploy:** Worker `386e9500-5c78-44da-9806-08154709c120`.
- **Comprobación:**
  - `/login` responde 200 y `/dashboard` responde 307.
  - El endpoint de diagnóstico responde 200 a POST. Las dos llamadas de humo quedaron en la auditoría (`run: smoke` y una sin `run`), sin datos sensibles.
  - Un GET al endpoint sin parámetros devolvió 404 desde la caché. Con parámetros devuelve 405, lo esperado para un endpoint que solo acepta POST. Mercado Pago usa POST, así que no lo afecta.
- **Sigue (lo hace el responsable):**
  1. configurar el webhook de su aplicación hacia el endpoint;
  2. cargar `MP_OAUTH_WEBHOOK_SECRET` con `wrangler secret put`;
  3. correr `scripts/mp-oauth-poc.ts --cobro` y pagar $10 con el comprador de prueba.

## 2026-12-14 — E.148 Fase 2b: resultados, pausa y retiro del diagnóstico (8.197)

**Pedido del responsable:** «Pausar y registrar».

**Lo que pasó:**
- El cobro con `--cobro` dio primero 401: usaba el token del canje, que la renovación había anulado. Se corrigió para usar el último token.
- Después el cobro se creó (201) con `TEST-…` y también con `--cobro-usr`, con `APP_USR-…` de un usuario de prueba verificado.
- El checkout de Mercado Pago falló siempre al pagar con el comprador de prueba. No llegó ningún aviso.

**Hechos comprobados** (detalle en el plan, §2.2):
- `test_token` funciona al renovar.
- Cada renovación anula el access token anterior.
- Con el permiso conectado se pueden crear cobros.

**Sin verificar:** la clave con que llega firmado el aviso (A-69), si se pueden pedir menos permisos y el aviso de desautorización.

**Cambios:**
- Se retira el endpoint `/api/payments/mp/oauth/diagnostic` y su prueba.
- El script queda con `--cobro` y `--cobro-usr` y una nota de que el endpoint ya no está.
- En la auditoría quedan 2 anotaciones de humo de `mp_oauth_diagnostic`, sin datos sensibles. La auditoría no se borra.
- El secreto `MP_OAUTH_WEBHOOK_SECRET` queda en el Worker para la Fase 3. Si no se usa, el responsable lo puede borrar con `wrangler secret delete`.

**Para retomar:** una aplicación de Mercado Pago creada por un usuario de prueba («integrador»), y volver a publicar el diagnóstico con autorización.

## 2026-12-14 — Publicación del retiro del diagnóstico (8.198)

- **Suite completa sobre `master` `f8b06a1`:** 76 OK, 1 omitida y 1 fallida. Volvió a fallar `usd-alert`, igual que en 8.196.
  - Dos fallas seguidas en la suite completa, y pasa sola: no parece al azar, sino que depende de lo que corre antes (E.149).
  - El cambio publicado solo retira un endpoint, así que se publicó igual, con la misma excepción que en 8.196.
- **Deploy:** Worker `76fb9525-635e-4e06-9a19-2ec7d068d127`.
- **Comprobación:**
  - `/login` responde 200 y `/dashboard` responde 307;
  - el POST al diagnóstico ahora da 404 (retirado);
  - el webhook de pagos sigue respondiendo (400 sin datos, lo esperado).

## 2026-12-14 — E.149: `usd-alert` en la suite completa (8.199)

**Pedido del responsable:** «Sí, arreglala».

- **Causa (hecho comprobado):** la captura de la falla mostraba la página de Tarifas todavía cargando después de «Guardar referencia». Al final de la suite completa, esa recarga tarda más que los 10 s que esperaba la prueba. No es un error de la aplicación.
- **Cambio:** `e2e/usd-alert.spec.ts` espera hasta 30 s los dos mensajes que aparecen después de guardar.
- **Verificación:** suite completa en la rama, 77 OK y 1 omitida (antes fallaba 2 de 2 veces); lint y typecheck OK.
- **Observación (no se cambia ahora):** recargar Tarifas tarda más cuando la base acumula datos de prueba. Si se nota en el uso real, conviene medir esa página.

## 2026-12-14 — E.148 Fase 3, paso 1: migración 0126 (8.200)

**Pedido del responsable:** «Si» (avanzar con la Fase 3, empezando por la migración).

**Cambios (rama `e148-fase3-migracion`; PR para revisar; la migración NO está aplicada en la base compartida):**
- **`supabase/migrations/0126_mp_oauth_connect.sql`** (aditiva):
  - **`hotel_payment_accounts`** suma `connection` (manual | oauth), `mp_user_id`, `token_expires_at`, `refresh_token_secret_id` (Vault), `live_mode`, `connected_at` y `reconnect_reason`. Las cuentas manuales siguen igual.
  - **Tabla `mp_oauth_states`:**
    - guarda el **hash** del state, nunca el valor;
    - un solo uso, vence a los 10 minutos, atado al hotel y al usuario;
    - el PKCE `code_verifier` se borra al usarse;
    - RLS sin políticas: anon y authenticated no la ven;
    - tope de 10 intentos por hotel por hora.
  - **Funciones:**
    - `begin_mp_connect` y `consume_mp_oauth_state`: panel, con `settings.manage`;
    - `complete_mp_connect`: solo el servidor, para un intento recién consumido; verifica que el token sea del modo pedido;
    - `store_mp_refreshed_tokens`, `mark_mp_reconnect` y `mp_oauth_refresh_token`: solo el servidor, para la Fase 4;
    - se amplían `payment_account_status` (estado de la conexión, sin valores) y `delete_payment_account` (borra también el refresh token).
  - **Solo modo prueba** para las conexiones OAuth: el modo real queda para la Fase 5, con autorización aparte.
  - **Auditoría:** `mp_connect`, `mp_refresh` y `mp_reconnect_needed`, sin valores.
- **`tests/db/mp_oauth_connect.test.ts`** (11 casos): conexión completa; state de un solo uso, vencido y de otro usuario; permisos y aislamiento entre hotels; modo real bloqueado; complete sin consumir o con token de otro modo; anon y authenticated sin acceso; renovación que rechaza otro modo; reconectar; desconexión que borra los secretos; tope.
- **`tests/db/payment_secrets.test.ts`:** el estado ahora trae más campos (`toMatchObject`).

**Verificación:** `npm test` (385 unitarias y 356 de base), typecheck y lint OK.

**Sigue:**
1. Aplicar 0126 en la base compartida, con aviso y autorización.
2. Código del panel: botón «Conectar», ruta de regreso, canje en el servidor y pantalla de Cobros, con E2E con Mercado Pago simulado.

## 2026-12-14 — Migración 0126 aplicada en la base compartida (8.201)

**Pedido del responsable:** «Sí, aplicala».

- **PR #103** mergeado (`eb4b527`). `npm run db:migrate` aplicó `0126_mp_oauth_connect.sql`.
- **Verificación en la base:**
  - existen las 9 funciones nuevas;
  - `mp_oauth_states` tiene RLS activo y ningún permiso para anon ni authenticated;
  - `complete_mp_connect` lo puede ejecutar service_role y no authenticated;
  - la única cuenta existente (la de la demo) quedó como `manual`, sin cambios.
- **Comprobación del panel:** E2E de `settings` y `pos-qr` OK (2 de 2) contra la base migrada.
- **Producción:** sigue sin cambios de código; `/login` responde 200 y `/dashboard` responde 307. El panel publicado lee `payment_account_status` con columnas de más, sin problema.
- **Sigue:** el código del panel de la Fase 3.

## 2026-12-14 — E.148 Fase 3, paso 2: «Conectar con Mercado Pago» en el panel (8.202)

**Pedido del responsable:** «Sí, seguí».

**Cambios (rama `e148-fase3-panel`; sin publicar):**
- **`src/lib/mp-oauth.ts`:** configuración, state y PKCE S256, URL de autorización, cookie que ata el intento al navegador, y canje con `test_token`. Verifica el modo del token y nunca devuelve el secreto en los errores.
- **Acción `startMpConnect`** (Configuración):
  - requiere `settings.manage`;
  - registra el intento con `begin_mp_connect`, que guarda el hash del state;
  - pone la cookie httpOnly, de 10 minutos, limitada a la ruta de regreso;
  - redirige a Mercado Pago.
- **Ruta `GET /api/payments/mp/oauth/callback`:**
  1. compara el state con la cookie;
  2. `consume_mp_oauth_state`, con la sesión del usuario;
  3. canjea el código en el servidor;
  4. `complete_mp_connect`, con service role;
  5. vuelve a Cobros con el resultado. Contempla la cancelación en Mercado Pago, el state inválido y las credenciales de otro modo.
- **Pantalla Configuración → Cobros:**
  - botón «Conectar con Mercado Pago»; si hay claves cargadas a mano, la conexión las reemplaza;
  - la carga manual pasa a «Opciones avanzadas»;
  - conectada: cuenta (últimos 4 dígitos), desde cuándo, modo y «Desconectar»;
  - «Hay que reconectar» con el motivo y el botón «Reconectar».
  - Una cuenta conectada no se edita a mano: `savePaymentAccount` la rechaza.
- **`.env.example`:** `MP_OAUTH_CALLBACK_URL`, opcional.

**Pruebas:**
- Unitarias: `mp-oauth` (8 casos) y `mp-oauth-callback` (6 casos), con la base y Mercado Pago simulados.
- **E2E `mp-connect.spec`**, con Mercado Pago simulado en el navegador:
  - el botón manda a autorizar con state y PKCE, y en la base queda solo el hash;
  - la cancelación vuelve con aviso y marca el intento como usado;
  - un regreso sin intento propio no conecta;
  - el estado conectado y «Reconectar» se ven bien.
  - La demo no se toca: solo columnas no sensibles, que se restauran. Comprobado: la cuenta sigue `manual`, quedan 0 intentos y 0 auditorías `mp_*`.

**Verificación:** `npm test` (399 unitarias y 356 de base), typecheck, lint y build OK; E2E `mp-connect`, `settings` y `pos-qr`: 5 OK.

**Para usarlo de verdad en modo prueba (lo hace el responsable):**
1. Registrar `https://tuhotel.app/api/payments/mp/oauth/callback` como URL de redireccionamiento en la aplicación de Mercado Pago.
2. Cargar `MP_OAUTH_CLIENT_ID` y `MP_OAUTH_CLIENT_SECRET` como secretos del Worker.
3. Publicar.

**Pendiente:** la renovación automática (Fase 4) y usar la conexión en el webhook (D-112: el pago se sigue validando contra la API).

## 2026-12-14 — E.150: calendario en la suite completa (8.203)

**Contexto:** la suite completa antes de publicar el panel «Conectar» (master `565464c`) dio 77 OK y 3 fallidas: calendar, rooms-rate y team.

**Causa (hecho comprobado):**
- `calendar.spec` arrastraba sobre el calendario antes de que la página terminara de hidratarse, y el arrastre no se registraba. Con una espera de 4 s, el mismo arrastre abre la reserva nueva con las fechas correctas.
- Esa prueba crea 80 habitaciones (T01–T80) en la demo y las borraba solo al final: al fallar, quedaron. Con ellas falló `rooms-rate`, que elige la habitación por orden.
- `team` fue una falla aislada: sola pasa.

**Cambios:**
- el arrastre se reintenta en la misma página hasta 60 s;
- las habitaciones se borran en `afterEach`, aunque la prueba falle;
- se borraron las 80 que habían quedado (0 reservas). La demo vuelve a tener 7.

**Verificación:** calendar, rooms-rate y team: 6 de 6 OK, dos veces seguidas; lint OK. No cambia código de la aplicación.

## 2026-12-14 — Publicación de «Conectar con Mercado Pago», modo prueba (8.204)

**Pedido del responsable:** «Sí, configuremos».
- El responsable registró la URL de regreso en su aplicación de Mercado Pago.
- Cargó `MP_OAUTH_CLIENT_ID` y `MP_OAUTH_CLIENT_SECRET` como secretos del Worker; se verificaron solo los nombres.

**Suite completa sobre `master` `7bf659e`:** 79 OK, 1 omitida y 1 fallida.
- Falló `promos`: la página no llegó a cargar (URL vacía). Sola pasó 2 de 2 veces y no tiene relación con Cobros.
- **Se publicó con esa excepción**, que queda registrada. Antes, con `565464c`, habían fallado calendar, rooms-rate y team: se corrigieron en E.150.

**Deploy:** Worker `6672131d-df8a-4fc2-9d7c-eddc85c4635a`.

**Comprobación:**
- `/login` responde 200 y `/dashboard` responde 307;
- la ruta de regreso, sin un intento propio, redirige a `/dashboard` sin conectar nada.

**Sigue:** el responsable crea un hotel de prueba con su usuario dueño, con datos ficticios, y prueba «Conectar» con el vendedor de prueba.

## 2026-12-14 — «Conectar con Mercado Pago» probado en producción, modo prueba (8.205)

**El responsable:** creó un hotel de prueba con su usuario dueño y conectó Mercado Pago desde Cobros: «Conectó bien».

**Verificado en la base** (hecho comprobado, sin leer valores):
- el hotel de prueba quedó `oauth`, en modo prueba (`sandbox` true, `live_mode` false), habilitado y con 180 días de vigencia;
- tiene access token y refresh token en Vault;
- hay 1 auditoría `mp_connect`, con el usuario y sin valores;
- hubo 1 intento, completado, y el PKCE se borró;
- la demo sigue `manual`, sin cambios.

**A confirmar con el responsable:** el usuario de Mercado Pago conectado (terminado en 4480) no es el vendedor de prueba usado en la Fase 2 (terminado en 3395). Hay que saber qué cuenta se usó. Si es una cuenta real, conviene desconectarla después de probar: el token es de prueba (`TEST-`), pero la cuenta es real.

**Sigue:**
- Fase 4: renovación automática;
- usar la conexión en un cobro web de prueba de ese hotel;
- Fase 5: modo real, con autorización aparte.

## 2026-12-14 — Desconexión de la cuenta real del responsable (8.206)

- **El responsable confirmó** que la cuenta terminada en 4480 era su cuenta real de Mercado Pago. La conexión fue en modo prueba (`TEST-`) y no podía cobrar dinero real.
- **La desconectó** desde Cobros con «Desconectar Mercado Pago».
- **Verificado:**
  - el hotel de prueba ya no tiene cuenta de cobro;
  - en Vault quedan 0 secretos de ese hotel (access y refresh borrados);
  - la auditoría registra `mp_connect` y `delete` (`connection: oauth`), sin valores.
- **Recomendado al responsable:** quitar también el permiso desde su cuenta de Mercado Pago, y en las próximas pruebas conectar solo con el vendedor de prueba.
- **El desconectar de punta a punta quedó probado en producción.**

## 2026-12-14 — E.148 Fase 4: renovación automática y «Reconectar» (8.207)

**Pedido del responsable:** «Sí, Fase 4».

**Cambios (rama `e148-fase4-renovacion`; sin publicar; el trabajo diario NO está activado):**
- **`refreshAccessToken`** (`src/lib/mp-oauth.ts`):
  - renueva en el mismo modo de la conexión (`test_token` en prueba) y verifica el prefijo del token;
  - distingue el rechazo de Mercado Pago (400, 401 o 403: hay que reconectar) de un problema pasajero (429, 5xx o red: se reintenta).
- **`runMpTokenRefresh`** (`src/lib/mp-oauth-refresh.ts`):
  - revisa las cuentas `oauth` sin «Reconectar» que vencen en menos de 30 días;
  - si renueva bien, guarda el par nuevo con `store_mp_refreshed_tokens`;
  - si Mercado Pago rechaza, devuelve otro modo, el permiso ya venció o no se pudo guardar, marca `mark_mp_reconnect`;
  - devuelve solo cantidades.
- **Ruta `POST /api/internal/mp-token-refresh`:**
  - exige `Authorization: Bearer` con `MP_REFRESH_CRON_SECRET`, comparado en tiempo constante;
  - sin el secreto configurado responde 503 y no hace nada.
- **`worker.ts`:** handler `scheduled` que llama a esa ruta. Solo corre si hay un disparador en `wrangler.jsonc`, que **no se agregó**, y el secreto.
- **Web pública:**
  - si la cuenta tiene «Reconectar», no se inicia el pago online. El huésped ve «El pago online no está disponible en este momento. Tu reserva quedó registrada: el hotel se va a comunicar con vos.»;
  - si crear el cobro da 401 o 403 con una cuenta `oauth`, se marca «Reconectar».
- **Webhook:** si verificar el pago da 401 o 403 con una cuenta `oauth`, se marca «Reconectar». La reserva queda pendiente.

**Pruebas:** unitarias de renovación (6 casos) y de la ruta (3 casos).

**Verificación:** `npm test` (408 unitarias y 356 de base), typecheck, lint y build OK; E2E `mp-connect`, `public` y `settings`: 12 OK.
- No hay E2E del bloqueo del pago web con «Reconectar»: en local los pagos están apagados (`PAYMENTS_ENABLED`).

**Para activar (con autorización del responsable):**
1. Cargar `MP_REFRESH_CRON_SECRET` con `wrangler secret put`.
2. Agregar `"triggers": { "crons": ["0 9 * * *"] }` (06:00 de Argentina) a `wrangler.jsonc`.
3. Publicar.

## 2026-12-14 — Fase 4 publicada con el disparador diario (8.208)

**Pedido del responsable:** «Sí, activalo».
- **PR #111:** `triggers.crons` `0 9 * * *` (06:00 de Argentina) en `wrangler.jsonc`.
- **Suite completa sobre `master` `1696b26`:** 80 OK y 1 omitida, sin fallas.
- **Deploy:** Worker `c2c3afe9-36f2-4e8a-98a9-88cee3c222b9`; wrangler informa `schedule: 0 9 * * *`.
- **Comprobación:**
  - `/login` responde 200 y `/dashboard` responde 307;
  - `POST /api/internal/mp-token-refresh` responde 503 «no configurado», como corresponde mientras falte el secreto.
- **Pendiente del responsable:** cargar `MP_REFRESH_CRON_SECRET` con `wrangler secret put`. Hasta entonces el trabajo corre pero no hace nada.
- **Hoy no hay ningún hotel conectado**, así que no hay nada que renovar.

## 2026-12-14 — Paquete 22: paneles y formularios, tamaño y orden (8.209)

**Pedido del responsable:** hacer completo el Paquete 22 (prioridad), en una rama nueva y con pull request, sin publicar.

**Paquete 21 (hecho comprobado):** no estaba empezado. No había rama ni cambios en el código; solo los archivos del responsable, sin versionar, que quedan como están. Queda pendiente (E.152).

**Rama:** `paquete-22-paneles`.

**Cambios (solo interfaz):**
- **`src/components/ui/side-panel.tsx`:** pasa a componente de cliente.
  - Tamaños: `size` «medium» (lateral, `min(480px, 100vw)`) o «wide» (centrado, `min(760px, 94vw)`, máx. 90vh). Pantalla completa en celular.
  - Pie fijo: `submit` (Guardar, principal) + «Cancelar» + `danger` aparte.
  - Cierre: Esc, la X, el fondo y Cancelar cierran, con aviso si hay cambios.
  - Foco: queda adentro y no se escapa con Tab; la página de fondo no se desplaza.
- **`rooms/promo-fields.tsx`:** cuatro grupos, dos columnas en escritorio y una en celular. En «Cuánto», solo los campos del tipo elegido.
- **`promos-tab.tsx`:** usa el tamaño ancho.
- **Resto de los paneles, que siguen en lateral:** `rates-tab.tsx`, `rooms-tab.tsx`, `types-tab.tsx` y `team/page.tsx`. Usan el nuevo pie: el botón Guardar o Crear sale del formulario al pie fijo, con el mismo texto.
- **`search-select.tsx`:** Esc con la lista abierta cierra solo la lista, no el panel.
- **`e2e/panels.spec.ts`:** nueva, 4 pruebas.

**Lugares que usan el panel:**

| Lugar | Tamaño |
|---|---|
| Nueva promo, Editar promo | ancho |
| Nueva y editar habitación, Cargar varias habitaciones | lateral |
| Nuevo y editar tipo | lateral |
| Nueva y editar tarifa | lateral |
| Nuevo y editar usuario (Equipo) | lateral |

Reservas y Configuración no usan este panel.

**Verificación:**
- `typecheck` y `lint` sin errores. `npm test`: 408 unitarias + 356 de base de datos, todas bien. `npm run build` OK.
- **E2E de lo tocado:** 18 de 18 bien (`panels`, `promos`, `lodging`, `rooms-rate`, `room-photo`, `rooms-range`, `rates`, `usd-alert`, `team`, `room-price-web`).
- **Pantallas en 1440, 1024 y 390 px** (Nueva promo, Editar habitación, Editar tipo), según `panels.spec`:
  - sin scroll horizontal ni etiquetas pisadas;
  - Guardar y Cancelar visibles sin desplazar;
  - el lateral mide 480 px y la ventana ancha 760 px, centrada.
- **`panels.spec` también comprueba:**
  - el alta de una promo de paquete y una de descuento, verificadas en la base;
  - el cierre con Esc, la X y Cancelar;
  - el aviso de cambios sin guardar y el foco adentro.
- **Capturas:** `docs/paquetes/Paquete-22/capturas/` (sin versionar; datos ficticios del demo).

**Pendiente:**
- Suite E2E completa sobre `master` antes de publicar.
- No publicado.

## 2026-12-14 — Publicación del Paquete 22 (8.210)

**Pedido del responsable:** «corre la suite y publica».
- **Suite E2E completa sobre `master` `95aa2da`:** 84 OK y 1 omitida, sin fallas.
- **Migraciones:** no hay nuevas (la última es la 0126, ya aplicada).
- **Deploy:** Worker `0396d338-3e1b-448b-9659-8b3d0e2a15bb`. El disparador diario `0 9 * * *` sigue activo.
- **Comprobación:** `/login` responde 200 y `/dashboard` responde 307.

## 2026-12-14 — Paquete 22: ventana de la promo angosta con el menú abierto (8.211)

**Aviso del responsable** (captura en tuhotel.app, hotel de prueba, 1425×741 px): la ventana «Nueva promo» seguía muy chica.

**Causa (hecho comprobado):**
- En `globals.css`, la regla del menú fijado abierto `.app-shell[data-sidebar="expanded"] aside { width: 16rem }` se aplicaba a **todos** los `<aside>` de la página, no solo al menú.
- El panel también es un `<aside>`, así que con el menú abierto medía 256 px. Pasaba también antes del Paquete 22, y con el panel de la reserva del calendario (`booking-drag.tsx`).
- `panels.spec` medía con el menú cerrado (el de las pruebas) y por eso no lo detectó.

**Corrección:**
- El menú lleva `data-app-sidebar` y las dos reglas apuntan solo a `aside[data-app-sidebar]`.
- `panels.spec` agrega el caso del menú abierto en 1425×741: la ventana de la promo mide 760 px, el lateral 480 px, sin scroll horizontal ni etiquetas pisadas.

**Verificación:**
- `typecheck` y `lint` sin errores. `npm test`: 408 + 356, todas bien. `build` OK.
- **E2E:** 10 de 10 bien (`panels`, `sidebar`, `calendar-move`, `calendar`, `promos`).

**Estado:** no publicado.

## 2026-12-14 — Publicación de la corrección del menú abierto (8.212)

**Pedido del responsable:** «Sí, mergeá y publicá».
- **PR #115 unido:** `master` queda en `725c76f`.
- **Suite E2E completa:** 84 OK y 1 omitida, sin fallas.
- **Migraciones:** no hay nuevas.
- **Deploy:** Worker `b315f32c-e37d-42b2-99a6-877420f87594`.
- **Comprobación:**
  - `/login` responde 200 y `/dashboard` responde 307;
  - el CSS publicado limita la regla al menú: `aside[data-app-sidebar]{width:16rem}`.

## 2026-12-14 — Aviso de uso de disco de Supabase y plan E.153 (8.213)

**Aviso del responsable:** «supabase me dio un aviso de exceso de IO».

**Diagnóstico (solo lectura en la base, hecho comprobado):**
- La base pesa 24 MB y casi no lee del disco: el 100 % de las lecturas sale de la memoria.
- Lo que más trabajo da son las consultas de sesión del login: unas 400.000 en un mes.
- El trabajo de vencer reservas pendientes corre cada minuto y tarda 18 ms por vez.
- La base escribió 17 GB de archivos temporales desde el 13/11, sin ninguna consulta de la app que lo explique.
- No se encontró ninguna consulta de la app que gaste disco de más.

**Causa probable (supuesto):** la carga de las pruebas del 14/12 contra la base compartida con producción: dos suites completas más varias parciales. Falta confirmarlo con el gráfico de Disk IO.

**Plan:** `docs/paquetes/Plan-E153-pruebas-e2e-separadas.md`, con tres opciones:
- **A:** Supabase local con Docker;
- **B:** un proyecto de Supabase aparte para las pruebas;
- **C:** solo bajar la carga.

Se propone la B si cuesta $0; si no, la A. En la PC no hay Docker, WSL ni la herramienta `supabase`.

**Estado:** propuesta, sin aprobar. No se cambió nada en la base ni en la configuración.

## 2026-12-14 — E.153 descartada: menos E2E, sin otro entorno (8.214)

**Decisión del responsable (D-223):** «que no creemos otro entorno por lo de supabase. Solo no hagamos tantos test E2E. A menos que sean muy necesarios».
- **Trabajo a medio hacer:** había empezado la Fase 1 de E.153 (cargador `.env.e2e`, freno contra producción, `build:e2e`). Por error estaba sin commitear sobre `master`. Quedó guardado en la rama local `e153-pausada`, sin unir y sin subir; `master` quedó limpio.
- **`CLAUDE.md`:** la verificación de cada rama pasa a `typecheck`, `lint` y `npm test`. Las E2E se corren solo los specs del área tocada, cuando el cambio afecta un flujo de pantalla, una vez y sin repetir.
- **Pregunta abierta:** si la suite completa antes de cada publicación (decisión del 12/12) se mantiene o pasa a correrse solo en publicaciones grandes.

## 2026-12-14 — Suite completa solo antes de publicaciones grandes (8.215)

- **Decisión del responsable (D-224):** «Solo si es grande». Responde la pregunta abierta de 8.214.
- **`CLAUDE.md`:**
  - la suite completa corre solo antes de una publicación grande: con migración; o que toque login, permisos, cobros o reservas; o componentes compartidos; o que junte varios paquetes;
  - en las demás se publica sin la suite completa y se avisa.
- **Supuesto:** el criterio de «grande» lo propuso el asistente y se puede ajustar.

## 2026-12-14 — Paquete 21: pantalla de carga con el logo animado (8.216)

**Pedido del responsable:** arrancar el Paquete 21 (`docs/paquetes/Paquete-21-pantalla-de-carga.md`). **Rama:** `paquete-21-carga`.

**Cambios (solo interfaz, sin dependencias nuevas):**
- **`public/brand/carga/`:** los tres archivos del responsable y un `LEEME.md` con cómo reemplazarlos. El script se copió a `scripts/convertir-carga.py`; antes se leyó: solo convierte imágenes con Pillow.
- **`src/components/brand/carga.config.ts`:** rutas, `entradaMs`, `salidaMs`, `retrasoMs` (300), `tamanoPx` (112) y `barraMaxMs`.
- **`src/components/brand/pantalla-de-carga.tsx`:**
  - el logo aparece solo después de `retrasoMs`, con `role="status"` y `aria-label="Cargando"`;
  - la entrada arranca de cero cada vez;
  - con «reducir movimiento», el logo quieto.
- **`src/components/brand/barra-de-navegacion.tsx`:** barra de 3 px arriba al tocar un enlace interno. Escucha en la fase de captura, porque `<Link>` cancela el clic.
- **`loading.tsx` del panel y de la web del hotel:** usan `PantallaDeCarga`; no hay otros `loading.tsx`.
- **`layout.tsx` raíz:** precarga la entrada con prioridad baja y monta la barra.
- **`globals.css`:** animación de la barra.

**Verificación (hecho comprobado):**
- `typecheck` y `lint` sin errores. `npm test`: 408 + 356, todas bien. `build` OK.
- **Navegador con la red limitada** (2 s de latencia), en un script temporal que ya se borró:
  - **con red rápida:** el logo no apareció (0 veces);
  - **con red lenta:** la barra apareció al tocar el enlace y el logo se vio a 112 px desde una copia `blob:`. Al llegar la página, el logo y la barra se fueron;
  - **en celular (390 px) y en la web del hotel:** el logo se vio;
  - **con «reducir movimiento»:** se mostró `tuhotel-carga-quieto.png`.
- **Prueba de la configuración:** con `retrasoMs: 3000` y `tamanoPx: 64` en `carga.config.ts`, el logo no estaba a los 1,5 s y después salió a 64×64. Después se volvieron los valores reales.
- **E2E puntuales** (regla D-223): `panel`, `public` y `sidebar`, 12 OK y 1 omitida.
- **Capturas** en `docs/paquetes/Paquete-21/capturas/` (sin versionar): panel en escritorio, en celular y con reducir movimiento, y web del hotel.

**Pendiente:** no publicado. Por D-224 es una publicación chica (no tiene migración ni toca login, permisos, cobros o reservas), aunque el layout raíz afecta todas las páginas.

## 2026-12-14 — Publicación del Paquete 21 (8.217)

**Pedido del responsable:** «Mergeá y publicá».
- **PR #120 unido:** `master` queda en `573acf4`.
- **Sin suite completa:** es una publicación chica por D-224 (sin migraciones; no toca login, permisos, cobros ni reservas). Se publicó con `typecheck`, `lint`, `npm test` y las E2E puntuales de 8.216.
- **Deploy:** Worker `357d9a2f-fbc4-4487-a079-047c08e57922`.
- **Comprobación:**
  - `/login` responde 200, `/dashboard` 307 y `/h/demo-giraldilla` 200;
  - los archivos `tuhotel-carga-entrada.webp` y `tuhotel-carga-quieto.png` responden 200;
  - el HTML trae las dos precargas, con prioridad baja (la del logo quieto, solo con reducir movimiento).

## 2026-12-14 — E.154: fotos de las habitaciones en la web del hotel (8.218)

**Pedido del responsable:** «si», a la propuesta de mostrar la foto de cada habitación en la web. **Rama:** `foto-habitacion-web`.

**Hecho comprobado antes de empezar:**
- La web solo muestra fotos en «Reservar», con la foto del tipo.
- El anónimo ya puede leer `rooms.photo_url` de las habitaciones activas de hoteles publicados, así que no hace falta migración.
- Hoy ningún hotel tiene fotos de habitación cargadas.

**Cambios:**
- **`src/lib/room-category.ts`:** `groupRoomPhotos` y `MAX_ROOM_PHOTOS` (4). Agrupa por tipo y descarta las fotos inválidas, las repetidas, las de habitaciones sin tipo y las iguales a la del tipo.
- **`src/lib/website.ts`:** `getPublicCategories` suma `room_photos`, con una consulta a `rooms` con el cliente anónimo.
- **`reservar/room-gallery.tsx`:**
  - galería con la foto del tipo y las de sus habitaciones;
  - en el celular se desliza de costado y en la computadora tiene flechas;
  - indicador 1/3 y textos alternativos por foto.
- **`reservar/page.tsx`:** sin fotos de habitaciones, la tarjeta queda como antes.
- **`translations.ts`:** «Fotos de habitaciones de este tipo: la tuya puede ser otra.» y «Foto», en español y en inglés.
- **`tests/unit/room-category.test.ts`:** 3 casos nuevos.

**Verificación:**
- `typecheck` y `lint` sin errores. `npm test`: 411 + 356, todas bien. `build` OK.
- **Prueba con fotos de prueba** (script temporal, ya borrado):
  - se pusieron fotos ficticias (picsum) en las habitaciones 101 y 102 del demo;
  - «Reservar» mostró 3 fotos en la Doble, en 1280 y en 390 px, sin scroll horizontal;
  - la flecha (computadora) y el deslizamiento (celular) pasaron a la foto 2;
  - las dos habitaciones se volvieron a dejar sin foto (comprobado).
- **E2E puntuales:** `public`, `room-price-web` y `room-photo`, 10 OK.
- **Capturas** en `docs/paquetes/E154-capturas/` (sin versionar).

**Pendiente:** no publicado. Es una publicación chica según D-224.

## 2026-12-14 — Publicación de E.154 (8.219)

**Pedido del responsable:** «Mergeá y publicá».
- PR #122 mergeado. Publicado desde `master` actualizado (9127d17) con `npm run deploy:cloudflare`. Worker `d412e878`.
- **Comprobación en producción:** `/login` 200, `/dashboard` 307, `/h/demo-giraldilla/reservar` 200. Con fechas, la página muestra los tipos. No aparece galería porque ningún hotel tiene fotos de habitación cargadas, como se esperaba.
- **Suite E2E completa:** no se corrió. Es una publicación chica según D-224: sin migración ni componentes compartidos. Antes se corrieron las E2E puntuales de la web pública (10 OK).

## 2026-12-14 — Filas clicables en iPhone (8.220)

**Pedido del responsable:** corregir las filas clicables que en iPhone abrían una habitación al tocar cualquier parte, incluida la pestaña «Tarifas». **Rama:** `muse-filas-iphone`, en el worktree `plataforma-muse` (D-179).

**Hecho comprobado:**
- `FilterTable` usaba `relative` en `<tr>` y un enlace de la primera celda con `after:absolute after:inset-0`. En Safari ese truco no queda contenido por la fila y el área invisible cubre la pantalla.
- La búsqueda en todo `src` por `after:absolute`, `after:inset-0` y `relative` en `<tr>` encontró un solo uso: `src/components/ui/filter-table.tsx`. No quedaron otros componentes con el mismo truco.

**Cambios:**
- **`src/components/ui/filter-table.tsx`:** se quitó el enlace estirado y el `relative` de la fila. Cuando la fila tiene `rowHref`, cada celda lleva su propio enlace en bloque (`block`, mismo relleno `px-4 py-3`, mínimo 44 px) con el mismo `href`. Solo el enlace de la primera celda conserva `aria-label`, foco por teclado y subrayado al enfocar; el resto lleva `tabIndex={-1}` y `aria-hidden`. Se mantiene el hover de fila en escritorio.
- **Pantallas cubiertas por el arreglo central:** Habitaciones, Tarifas y Promos (Alojamiento y tarifas) y Personas en Equipo, que son los únicos consumidores actuales de `FilterTable` con `rowHref`.
- **`e2e/iphone-filas.spec.ts`:** E2E con WebKit y perfil `devices['iPhone 14']`. En Habitaciones, tocar la pestaña «Tarifas» cambia de pestaña sin abrir ninguna habitación; después, tocar la tercera celda de la segunda habitación abre esa habitación y no la primera.
- Sin cambios en base de datos, permisos ni reglas de negocio.

**Verificación:**
- `npm run typecheck`, `npm run lint` y `npm test` sin errores (411 unitarias + 356 de base).
- E2E nueva `iphone-filas`: 1 OK en WebKit/iPhone 14.
- E2E puntuales del área: `lodging` y `team` OK; `promos` falló una vez por la página en carga al archivar y pasó al repetirlo aislado.

**Pendiente:** queda en rama/PR, sin publicar ni desplegar.

## 2026-12-14 — Publicación de E.155 (8.221)

**Pedido del responsable:** «Mergeá y publicá».
- PR #124 mergeado (`a59da1d`). Sin migraciones nuevas en el merge.
- Publicado desde `master` actualizado con `npm run deploy:cloudflare`. Worker `70b8d073`.
- **Comprobación en producción:** `/login` 200, `/dashboard` 307, `/h/demo-giraldilla` 200 y `/h/demo-giraldilla/reservar` 200.
- **Suite E2E completa:** no se corrió. Antes del merge: `typecheck`, `lint`, `npm test` (411 + 356), E2E nueva `iphone-filas` en WebKit/iPhone 14 y las puntuales `lodging`, `promos` y `team`, todas OK. CI del PR #124 en verde.
## 2026-12-14 — Paquete 23: tarifas por cantidad de personas y menores por edad (8.222)

**Pedido del responsable:** hacer el Paquete 23 completo, en rama nueva y con pull request. No publicar. Avisar antes de aplicar la migración en cualquier entorno remoto. **Rama:** `paquete-23-tarifas-por-personas`.

**Base (migración nueva `0127_rates_by_occupancy.sql`, sin aplicar en ningún entorno remoto):**
- `rates.pricing_mode`: `extra_person` (por defecto) o `by_occupancy`.
- `rate_occupancy_prices`:
  - columnas: `hotel_id`, tramo de personas, entre semana y fin de semana;
  - exclusión contra superposiciones;
  - RLS con `rates.view`; baja lógica.
- `child_age_bands`: de 0 a 17 años, gratis, monto fijo o como adulto. RLS para miembros del hotel; baja lógica.
- `bookings.children_ages` y `bookings.priced_by_guests`. Las reservas web existentes quedan marcadas: siguen igual al moverlas.
- **Cálculo único `room_stay_quote_people`:** fin de semana, modo de la tarifa, menores y promo. Total null cuando la cantidad no tiene tramo. `room_stay_quote` y `room_stay_price` quedan como atajos con el mismo resultado de siempre.
- **Configuración** (`rates.edit`, auditada con antes/después): `set_rate_pricing` y `set_child_age_bands`. Validan huecos y superposiciones.
- **Cotizaciones:**
  - `panel_booking_quote` (`bookings.create`);
  - `public_category_quote` (web, anon);
  - `booking_guests_quote`;
  - `public_category_occupancy` (tramos públicos).
- **Cambiar personas:** `set_booking_guests` (`bookings.edit`) pide confirmar si cambia el precio, no toca pagos y queda auditado.
- **Funciones que cobran** (copiadas de la 0119/0122 con cambios puntuales):
  - `create_booking` suma `p_children_ages`; cobra por personas con una habitación.
  - `create_web_booking_server` suma `p_children_ages`.
  - `move_booking_room` sigue `priced_by_guests`.
  - `hotel_room_prices` suma modo y tramos.

**Aplicación:**
- **`src/lib/occupancy.ts`:** validaciones, efecto de los menores y textos («1-2 pers. $500 · 3 $650 · 4 $750»).
- **`stayPrice`:** suma tramos y menores, con la misma regla que la base.
- **Tarifas:**
  - selector «Cómo cobra» y tabla «Personas · Entre semana · Fin de semana» con «+ Agregar tramo» y aviso de huecos o superposición;
  - resumen en la lista;
  - sección «Menores por edad».
- **Nueva reserva:** menores con edad y precio en vivo calculado por la base.
- **Cuenta de la reserva:** sección «Personas», que muestra el nuevo total y pide confirmación.
- **Web «Reservar»:**
  - menores con edad y precio exacto calculado por la base;
  - tramos visibles;
  - sin precio para esa cantidad, el envío queda deshabilitado.
- **Calendario:** la estimación al mover usa tramos, menores y `priced_by_guests`.

**Verificación:**
- `typecheck` y `lint` sin errores. `build` OK.
- `npm test`: 418 unitarias (7 nuevas) y 369 de base (13 nuevas en `tests/db/rates_occupancy.test.ts`), todas bien.
- **Las pruebas de base cubren:**
  - regresión de persona extra;
  - tramos 1-2/3/4 con fin de semana y estadía mixta;
  - 5 personas rechazadas;
  - huecos y superposición rechazados;
  - permisos (Recepción y otro hotel);
  - aislamiento por hotel;
  - Panel con una y con varias habitaciones;
  - web 2/3/4 con cotización igual a lo cobrado;
  - menores gratis, fijo y como adulto;
  - cambio de personas con confirmación y pagos intactos;
  - reserva vieja que conserva su regla al moverla;
  - auditoría.
- **E2E nueva `e2e/rates-occupancy.spec.ts`: escrita, sin correr.** Necesita la 0127 en la base compartida con producción. Lo mismo las capturas 1440/1024/390.

**Pendiente:**
- Autorización para aplicar la 0127.
- Después: E2E puntual y capturas.
- Antes de publicar: suite completa (publicación grande, D-224).
- Tramos de menores a confirmar por el hotel (A-74).

## 2026-12-14 — Paquete 23: migración 0127 aplicada, E2E y capturas (8.223)

**Pedido del responsable:** «Sí, aplicala». Antes de aplicarla se le aclaró que, hasta publicar, las reservas nuevas del Panel con una sola habitación cobran por personas aunque el Panel publicado no muestre el precio en vivo. Respondió «si».
- **Aplicación:** `npm run db:migrate` aplicó `0127_rates_by_occupancy.sql` en la base compartida con producción.
- **Comprobación en la base:**
  - están las 9 funciones nuevas;
  - `create_booking` tiene 15 parámetros y `create_web_booking_server` 12;
  - RLS activo en `rate_occupancy_prices` y `child_age_bands`;
  - anon no puede usar `_child_price_effects` y sí `public_category_quote`;
  - las 73 tarifas siguen en persona extra;
  - las 75 reservas web quedaron con `priced_by_guests`.
- **Producción:** sin código nuevo; `/login` 200, `/dashboard` 307, `/h/demo-giraldilla/reservar` 200.
- **E2E `rates-occupancy`: 1 de 1 OK.**
  - Crea la tarifa desde la pantalla y ve el aviso de hueco.
  - Reserva en el Panel y en la web con 2, 3 y 4 personas: lo mostrado es lo cobrado y es exactamente el tramo (el demo no tiene promos).
  - Todo quedó limpio (comprobado).
  - Se ajustaron dos expectativas de la prueba; el código no cambió.
- **E2E del área:** `rates` y `room-price-web`, OK.
- **Capturas** en `docs/paquetes/Paquete-23-capturas/` (sin versionar): lista, panel, aviso de hueco y menores, en 1440, 1024 y 390 px, sin scroll horizontal. En 390 px las casillas de personas se veían recortadas; se pasaron a una grilla de ancho fijo.
- **Pendiente:** suite completa una vez sobre `master` actualizado antes de publicar (publicación grande, D-224). Mergear y publicar solo cuando lo pida el responsable.

## 2026-12-14 — Paquete 23: suite completa con 6 fallas y migración 0128 (8.224)

**Pedido del responsable:** «Corré la suite y publicá».
- PR #126 mergeado (`9932e21`).
- **Suite completa sobre `master`:** 80 OK, 6 fallas y 1 omitida. Las fallas fueron `calendar`, `calendar-confirm`, `calendar-move`, `checkin-pass`, `comercio` y `noshow-damages`, y se repitieron igual al volver a correrlas.
- **Causa (comprobada en la base):**
  - `bookings` da permiso de lectura por columna (0072) y la 0127 no lo dio para `children_ages` ni `priced_by_guests`.
  - El panel nuevo lee esas columnas, así que para el personal la cuenta de la reserva daba «no encontrada» y el calendario no mostraba reservas.
  - Las pruebas de base no lo vieron porque usan funciones, no lecturas directas del personal.
  - Producción no está afectada: el código publicado no lee esas columnas.
- **Corrección:** migración `0128_bookings_occupancy_grants.sql`, que da lectura de esas dos columnas a `authenticated`, con el mismo criterio que la 0076. Se agregó una prueba de base que lo comprueba (anon sigue sin acceso).
- **Verificación:** `typecheck` y `lint` OK; `npm test` con 418 unitarias y 370 de base, todas OK.
- **Sin publicar.** Pendiente: aplicar la 0128 con autorización, repetir las 6 E2E y después publicar.

## 2026-12-14 — Publicación del Paquete 23 (8.225)

**Pedido del responsable:** «Corré la suite y publicá»; para la 0128, «Sí, aplicala».
- **Migración 0128** aplicada en la base compartida. Comprobado: `authenticated` puede leer `children_ages` y `priced_by_guests`; anon, no.
- **Las 6 E2E que habían fallado:** sus 8 pruebas, OK.
- **Suite completa sobre `master`:** 80 OK más esas 8 ya corregidas. No se volvió a correr entera, porque la única diferencia fue el permiso de la 0128.
- **Publicación:**
  - PR #127 mergeado (`eace0cc`);
  - `npm run deploy:cloudflare` desde `master`, versión del Worker `1c93b4e5`.
- **Producción:**
  - `/login` 200, `/dashboard` 307, `/h/demo-giraldilla` 200, `/h/demo-giraldilla/reservar` 200;
  - en «Reservar» aparecen los menores y el total sale de la base ($1.000 por 2 noches de Doble).
  - En el navegador del asistente, la consola muestra que no pudo registrar `/sw.js`. El archivo responde 200 en producción y el código ya ignora ese error.
- **Sigue:** que el hotel defina los tramos de edad de los menores (A-74).

## 2026-12-14 — Raíz solo al login (8.226)

**Pedido del responsable:** sacar las pantallas de «estado del proyecto» y dejar solo el login. Tarea chica, en rama nueva y con PR, sin publicar. **Rama:** `muse-raiz-login`.

**Hecho comprobado:**
- Los únicos usos en código de `PLATFORM_STATUS` eran la portada (`src/app/page.tsx`) y la tarjeta «Estado de la plataforma» del panel (`src/app/(app)/dashboard/page.tsx`). Las menciones restantes en `docs/`, `WORKLOG_AI.md`, `DECISIONS.md`, `ASSUMPTIONS.md` y `BACKLOG.md` son históricas.
- Ninguna prueba unitaria ni E2E dependía de los textos de la portada («Plataforma hotelera», «Etapa actual», «Ir al panel») ni de la tarjeta: la búsqueda en `tests/` y `e2e/` no encontró esos textos ni `PLATFORM_STATUS`.
- `/` redirige a `/login` y se queda ahí (sin bucle). La página `/login` no redirige sola ante una sesión ya abierta: muestra el formulario, y al enviarlo `signIn` lleva al panel según el tipo de cuenta (hotel → `/dashboard`, admin global → `/admin`, editor de agenda → `/editor`). Ver A-77.

**Cambios:**
- **`src/app/page.tsx`:** la portada vieja se reemplaza por `redirect("/login")` de `next/navigation`. Nada más se muestra en `/`.
- **`src/app/(app)/dashboard/page.tsx`:** se quita la tarjeta «Estado de la plataforma» y el import de `PLATFORM_STATUS`. El resto de la pantalla no cambia.
- **`src/lib/platform-status.ts`:** borrado por quedar sin uso (borrado confirmado por el responsable en este pedido).
- **`e2e/raiz-login.spec.ts`:** E2E nueva y corta: entrar a `/` termina en `/login` con el título «Iniciar sesión» visible y, al iniciar sesión como dueña demo, sigue al panel.
- Sin tocar `layout.tsx` ni el título de la pestaña. Sin cambios en base de datos ni permisos.

**Verificación:**
- `npm run typecheck` y `npm run lint` sin errores.
- `npm test`: 418 unitarias + 370 de base, todas OK.
- `npm run build` OK. E2E puntual `raiz-login`: 1 OK.

**Pendiente:** queda en rama/PR, sin publicar ni desplegar.

## 2026-12-14 — Publicación de E.157 (8.227)

**Pedido del responsable:** «publicá» (el primer intento se había detenido a pedido del responsable, sin llegar a publicar).
- PR #129 mergeado (`ec59fd9`). Sin migraciones nuevas en el merge.
- Publicado desde `master` actualizado con `npm run deploy:cloudflare`. Worker `6fb4b6a9`.
- **Comprobación en producción:** `/` 307 a `/login`, `/login` 200, `/dashboard` 307 a `/login`, `/h/demo-giraldilla` 200 y `/h/demo-giraldilla/reservar` 200.
- **Suite E2E completa:** no se corrió. Antes del merge: `typecheck`, `lint`, `npm test` (418 + 370), `build`, E2E puntual `raiz-login` y CI del PR #129, todo OK.

## 2026-12-14 — Paquete 24, Paso 1: contenido del hotel para «Mi estadía» (8.228)

**Pedido del responsable:** solo el Paso 1 del Paquete 24 (`docs/paquetes/Paquete-24-mi-estadia-completo.md`): información para huéspedes, horarios de ingreso y salida y texto corto de reglas, con pantalla en Configuración → Check-in y portal y mostrados en el portal actual. Español, inglés opcional. Sin publicar y **sin aplicar la migración en ningún entorno remoto sin avisar antes**. **Rama:** `muse-mi-estadia-contenido`.

**Hecho comprobado:**
- El portal (`/h/[slug]/mi-estadia/[token]`) ya mostraba reserva, fechas, cómo llegar, wifi en estadía, consumos y saldo; no mostraba horarios ni contenido del hotel.
- La configuración del portal ya se guarda con `set_hotel_guest_portal_config` (0075): permiso `settings.manage`, miembro del hotel y auditoría sin secretos. El Paso 1 reutiliza exactamente ese patrón.
- Nota de alcance: el documento del Paquete 24 estaba en la carpeta principal y no en esta rama; se leyó de ahí.

**Cambios:**
- **Migración `0129_guest_portal_content.sql` (preparada, NO aplicada en remoto):** nueva función `set_hotel_guest_portal_content` que guarda en `hotels.settings` las claves `guest_info_es/en`, `guest_rules_es/en`, `guest_checkin_time` y `guest_checkout_time`. Valida largos (info 4000, reglas 2000) y horarios `HH:MM`; vaciar un campo lo quita de verdad. Misma seguridad que 0075 (miembro + `settings.manage`, `security definer`, auditoría indicando qué campos quedaron cargados, sin guardar el contenido). **Hasta aplicarla con aviso/autorización, el botón de guardado de esta sección nueva no funciona en staging/producción.**
- **Configuración → Check-in y portal:** sección nueva «Información para huéspedes» (formulario propio, mismo permiso y auditoría): horarios de ingreso/salida, información en español e inglés opcional y reglas cortas en español e inglés opcional. Texto simple con saltos de línea (decisión más simple del punto 3.3 del paquete) y límites de largo en la pantalla y en la base.
- **Portal «Mi estadía»:** el resumen muestra la hora junto a cada fecha si está cargada; aparecen las secciones «Información para huéspedes» y «Reglas del hotel» solo si tienen contenido. El inglés se muestra si el huésped eligió inglés y hay texto en inglés; si falta, se cae al español (y viceversa). Sin contenido cargado no se muestra ningún título vacío.
- **Lectura en el portal:** tras validar el token con el RPC actual (`guest_portal_info`, sin cambios), la página lee estas claves públicas del hotel desde `hotels.settings` (sin datos personales; el wifi sigue saliendo solo por el RPC y solo durante la estadía). Así la visualización no depende de aplicar la migración, y el guardado queda auditado por la función nueva.

**Verificación:**
- `npm run typecheck` y `npm run lint` sin errores.
- `npm test`: 418 unitarias + 371 de base, todas OK. La prueba de DB nueva (en `guest_portal_deposit.test.ts`, con la 0129 aplicada solo en la base efímera local) comprueba: sin `settings.manage` no guarda (42501), con permiso guarda las claves y horarios, un horario inválido se rechaza (23514), la auditoría queda sin el texto cargado y vaciar un campo lo quita.
- `npm run build` OK. E2E del área: `guest-portal-content` (portal en español con horarios, inglés con fallback de reglas, sin contenido no hay secciones, y la pantalla de Configuración muestra los valores) y `settings` (regresión de la pestaña Check-in y portal), 2 OK. El guardado por UI contra el entorno compartido requiere la 0129 aplicada; por eso la E2E siembra el contenido por base y la pantalla solo se verifica en lectura.
- Capturas del portal en `D:\Desktop\IMAGENES\qa_mi-estadia-390.png` (390 px) y `qa_mi-estadia-1440.png` (1440 px).

**Pendiente:** queda en rama/PR, sin publicar. **La migración 0129 no está aplicada en ningún entorno remoto**: aplicarla (con aviso/autorización del responsable) es requisito previo para publicar y para que el guardado de esta sección funcione en staging/producción.

## 2026-12-14 — Paquete 24, Paso 1b: PDF de reglas descargable (8.229)

**Pedido del responsable:** solo el Paso 1b: PDF de reglas del hotel descargable desde «Mi estadía», con subir/reemplazar/quitar en Configuración → Check-in y portal (inglés opcional), subida segura y auditoría. Rama nueva apilada sobre la del Paso 1 (PR #133, todavía abierto), PR apilado, sin publicar. **Si hace falta migración, avisar antes de aplicarla.** **Rama:** `muse-mi-estadia-pdf`.

**Hecho comprobado:**
- `/api/upload` solo aceptaba imágenes (bucket `website`/`agenda`) y video (solo `agenda`); el tipo `pdf` caía en la validación de imagen y se rechazaba.
- El proxy bufferiza el body con límite de 10 MB por defecto (`proxyClientMaxBodySize`): un PDF de 10 MB ya llega truncado al handler (lo confirmó la E2E: el archivo de más de 10 MB volvía 500 en vez de 400).

**Cambios:**
- **`src/lib/pdf-upload.ts`:** `validatePdf` — solo `application/pdf` + extensión `.pdf` + firma `%PDF-` verificada por bytes, máximo 10 MB. Sin ejecutar ni procesar el contenido.
- **`/api/upload`:** tipo `pdf` solo para el bucket `website`, carpeta `{hotelId}/reglas/`, nombre con `safeUploadName`. Autorización en servidor **antes** de validar el archivo: para `pdf` exige `settings.manage` del hotel (no `website.edit`); para el resto, el permiso de siempre.
- **`next.config.ts`:** `experimental.proxyClientMaxBodySize: "25mb"` para que el body no se trunque (cubre PDF de 10 MB y video de agenda de 20 MB).
- **Migración `0130_guest_rules_pdf.sql` (preparada, NO aplicada en remoto):** `set_hotel_guest_rules_pdf(hotel, idioma, pdf|null)` guarda en `hotels.settings` los metadatos por idioma (`guest_rules_pdf_es/en`: url, path, name, size, updated_at), valida idioma, path bajo `{hotelId}/reglas/`, tamaño ≤10 MB y nombre limpio, y audita quién sube/reemplaza/quita (acción `uploaded`/`replaced`/`removed`, sin guardar el contenido ni el archivo). **Sin aplicarla, el registro del PDF desde Configuración falla en staging/producción** (la subida a storage sí funciona).
- **Configuración → Check-in y portal:** sección «Reglas del hotel (PDF)» con un campo por idioma (subir/reemplazar/quitar, con confirmación para quitar). Al reemplazar o quitar, la acción del servidor borra el archivo viejo de storage si corresponde.
- **Portal «Mi estadía»:** la sección de reglas suma el botón «Descargar reglas del hotel (PDF)» con nombre, tamaño y fecha, del idioma del huésped o del otro si falta ese. Sin PDF cargado, el botón no se muestra (si hay texto corto de reglas, la sección sigue mostrándose).

**Verificación:**
- `npm run typecheck` y `npm run lint` sin errores.
- `npm test`: 425 unitarias + 372 de base, todas OK. Unitarias nuevas de `validatePdf`/`parseGuestRulesPdf`/`formatPdfSize`; prueba de DB de la 0130 en la base efímera local (sin `settings.manage` no registra, valida idioma/path/tamaño, reemplaza y quita con auditoría `replaced`/`removed` sin el contenido).
- `npm run build` OK. E2E del área (3 OK): `guest-rules-pdf` — un `.pdf` falso se rechaza (400), uno de más de 10 MB se rechaza (400), subir al hotel ajeno da 403, un PDF real sube a `{hotelId}/reglas/`, el portal muestra el botón con nombre/tamaño/fecha y el enlace descarga el PDF correcto (`%PDF-`), Configuración muestra el archivo y sin PDF el botón desaparece — más `guest-portal-content` (Paso 1) y `settings` en verde. El guardado por UI contra el entorno compartido requiere la 0130 aplicada; por eso la E2E siembra los metadatos por base y prueba la subida por API.
- Capturas: `D:\Desktop\IMAGENES\qa_mi-estadia-pdf-390.png` (390 px) y `qa_mi-estadia-pdf-1440.png` (1440 px).

**Pendiente:** queda en rama/PR apilado sobre el Paso 1, sin publicar. **La migración 0130 no está aplicada en ningún entorno remoto** (tampoco la 0129 del Paso 1): aplicar ambas, con aviso/autorización del responsable, es requisito previo para publicar y para que el guardado funcione en staging/producción.

## 2026-12-14 — Paquete 24, Paso 2: PIN en «Mi estadía» y horarios en el resumen (8.230)

**Pedido del responsable:** solo el Paso 2: el PIN del check-in inicial debe verse en «Mi estadía» (nadie lo guardó en claro; se mantiene el hash y la protección contra intentos). Rama nueva apilada sobre el Paso 1b (PR #134, todavía abierto), PR apilado, sin publicar; avisar antes de aplicar cualquier migración. **Rama:** `muse-mi-estadia-pin`.

**Hecho comprobado (verificación pedida):**
- La **primera emisión no dejaba pendiente**: `issue_charge_pin` (0111) solo guardaba `charge_pin_hash` y devolvía el PIN a recepción; `charge_pin_pending` solo se seteaba en `reissue_charge_pin`. Por eso el portal solo mostraba el PIN tras una reemisión.
- Los horarios de ingreso/salida en el resumen ya los había hecho el Paso 1 (se muestran junto a las fechas si están cargados); este paso no los toca.

**Cambios (migración `0131_pin_pendiente_inicial.sql`, preparada y NO aplicada en remoto):**
- `issue_charge_pin` ahora también deja `charge_pin_pending` + `charge_pin_pending_at` (misma emisión que usa el check-in de recepción, reservas y llegada web). El PIN en claro queda solo en esa columna temporal: nunca fue legible por `authenticated`/`anon` (0111 les revocó la columna) y el hash sigue siendo la verificación permanente, con bloqueo a los 5 intentos (0072) intacto.
- **Vencimiento 48 h:** `stay_pin_pending` solo devuelve verdadero si el pendiente no venció; `reveal_stay_pin` vence y limpia el pendiente sin mostrarlo (audita `charge_pin_pending_expired`) y al mostrarlo lo borra (audita `charge_pin_revealed`, como hoy). La reemisión existente (con motivo, auditada) también vence a las 48 h desde que se emite.
- `guest_portal_info` suma `booking.has_charge_pin` (sin exponer el hash).
- **Portal:** el título/botón del PIN ahora son genéricos («Tu código de cargo» / «Ver mi código», sirven para la emisión inicial y para la reemisión; se actualizó la E2E de cargos que buscaba el texto viejo). Cuando ya no hay PIN para ver pero la reserva tiene uno, el portal lo explica: si lo perdió, recepción se lo reemite con motivo y lo vuelve a ver una vez.
- **Hasta aplicar la 0131 con aviso/autorización, el PIN inicial no queda pendiente en staging/producción** (sigue solo la reemisión, como hoy).

**Verificación:**
- `npm run typecheck` y `npm run lint` sin errores.
- `npm test`: 425 unitarias + 373 de base, todas OK. La prueba de DB nueva (base efímera local, con la 0131) recorre: check-in → pendiente visible y `has_charge_pin` → revelar una vez (mismo PIN) → segunda revelación `null` → reemisión → vencido a las 49 h ya no aparece en `stay_pin_pending` ni se revela y el pendiente queda limpio → nueva reemisión → se ve una vez más.
- `npm run build` OK. E2E del flujo completo (`guest-pin`): check-in desde Reservas (tarjeta con el PIN) → sembrado del pendiente como lo va a dejar la 0131 → el huésped lo ve una vez con los horarios en el resumen → segunda visita sin PIN y con la explicación de reemisión → recepción reemite con motivo → el huésped lo ve una vez más. Más `room-charges` (regresión del texto del botón y de la reemisión): 2 OK. La emisión inicial automática contra el entorno compartido requiere la 0131 aplicada; por eso la E2E siembra el pendiente y la emisión real se verifica en la prueba de DB local.

**Pendiente:** queda en rama/PR apilado sobre el Paso 1b, sin publicar. **La migración 0131 no está aplicada en ningún entorno remoto** (tampoco la 0129/0130): aplicar las tres, con aviso/autorización del responsable, es requisito previo para publicar.

## 2026-12-14 — Paquete 24, Paso 3: agenda de actividades en «Mi estadía» (8.231)

**Pedido del responsable:** solo el Paso 3: sección/pestaña «Actividades» en el portal con los próximos eventos de la agenda del hotel, reutilizando la agenda pública, con el estilo del portal y bilingüe; sin módulo Agenda o sin próximos eventos, la sección no se muestra. Sin cambios de permisos ni de base, sin publicar. Rama nueva apilada sobre el Paso 2 (PR #135, todavía abierto). **Rama:** `muse-mi-estadia-agenda`.

**Hecho comprobado:**
- La agenda pública (`/h/[slug]/agenda`) ya resuelve todo esto: `fetchCityAgenda` trae solo publicados con próxima ocurrencia no terminada (orden destacado pago → destacado del hotel → próxima fecha), el módulo Agenda nace apagado (`isModuleEnabled`: requiere configurado + habilitado) y sin ciudad no hay eventos.
- El portal ya leía `hotels.settings` tras validar el token; la ciudad y los módulos del hotel salen de la misma fila pública.

**Cambios (solo `src/app/h/[slug]/mi-estadia/[token]/page.tsx`):**
- Tras validar el token, si el hotel tiene el módulo Agenda activo y ciudad cargada, se leen los próximos eventos con el mismo `fetchCityAgenda` (cliente anónimo) de la agenda pública.
- Sección «Actividades» (después del wifi y antes de consumos) con hasta 5 eventos: título (inglés si el huésped eligió inglés y el evento lo tiene), próxima fecha con el mismo formato de la agenda pública y lugar. Cada evento enlaza a su página pública `/h/[slug]/agenda/{id}`; abajo, enlace a la agenda completa.
- Sin módulo activo, sin ciudad o sin próximos eventos, **la sección no se muestra**. Sin cambios de permisos ni de base: no hay migración en este paso. La sección no registra vistas (el contador sigue en la agenda pública/detalle, como hoy).

**Verificación:**
- `npm run typecheck` y `npm run lint` sin errores.
- `npm test`: 425 unitarias + 373 de base, todas OK (sin pruebas nuevas: no hay lógica nueva fuera de la página).
- `npm run build` OK. E2E nueva `guest-agenda`: con un evento ficticio publicado, el portal muestra «Actividades» y el enlace al detalle (390 y 1440 px), el inglés muestra el título en inglés, y al apagar el módulo Agenda la sección desaparece; más `guest-portal-content` (Paso 1) en verde. 2 OK.
- Capturas: `D:\Desktop\IMAGENES\qa_mi-estadia-agenda-390.png` (390 px) y `qa_mi-estadia-agenda-1440.png` (1440 px).

**Pendiente:** queda en rama/PR apilado sobre el Paso 2, sin publicar. Las migraciones 0129/0130/0131 siguen sin aplicar en remoto (requisito previo para publicar la pila).

## 2026-12-14 — Paquete 24, Paso 4: check-in unificado con «Mi estadía» (8.232)

**Pedido del responsable:** solo el Paso 4: el check-in dentro del portal, bilingüe y con los colores del hotel, y la ruta vieja `/checkin/{token}` funcionando y llevando al portal sin perder enlace ni QR. Rama nueva apilada sobre el Paso 3 (PR #136, todavía abierto), PR apilado, sin publicar. **Rama:** `muse-mi-estadia-checkin`.

**Hecho comprobado:**
- La página vieja era un solo server component en español con verde de plataforma (`bg-brand-800`), que ya consumía `web_checkin_info` (datos, documento requerido/etiqueta, estado del pase de D-186) y guardaba con `submitWebCheckin`. El QR codifica la ruta de recepción (`receptionBookingPath`), no la del check-in público.
- Los enlaces de pago de Mercado Pago vuelven a `/checkin/{token}?pago=…`: esos enlaces ya enviados tienen que seguir funcionando.

**Cambios (sin migración ni cambios de datos):**
- **Sección «Check-in» dentro del portal** (nuevo `checkin-section.tsx`, mismo contenido que la página vieja): datos de las personas (nombre, documento opcional según la configuración del hotel), aviso de privacidad si el hotel tiene datos legales cargados, avisos de pago/guardado, espera del pase (sin confirmar / sin seña / cancelada) y pase QR con «Guardar como PDF». Todo bilingüe (español idéntico al anterior, inglés nuevo) y con los colores del hotel (`--site-primary`); los textos y `data-testid` (`pass-qr`, `pass-waiting`) se conservan, por eso la E2E vieja sigue verde.
- **Ruta vieja:** `/h/{slug}/checkin/{token}` ahora solo redirige a `/h/{slug}/mi-estadia/{token}#checkin`, conservando `ok`/`error`/`pago` en la query. Los QR ya impresos/guardados apuntan a recepción (no cambiaron) y los enlaces viejos (incluidos los retornos de pago) aterrizan en la sección correcta del portal.
- El guardado sigue siendo `submitWebCheckin` (mismo token, mismos RPC `web_checkin_info`/`submit_web_checkin` y mismas reglas de documento/pago de siempre); al volver, el action redirige a la ruta vieja, que reenvía al portal con el aviso.

**Verificación:**
- `npm run typecheck` y `npm run lint` sin errores.
- `npm test`: 425 unitarias + 373 de base, todas OK (sin cambios de base en este paso).
- `npm run build` OK. E2E (3 OK): `guest-checkin-portal` — la ruta vieja redirige al portal, se cargan los datos y aparece el QR en 390 y 1440 px, al volver a entrar el QR sigue, y en inglés se ve «Your check-in QR» / «Save as PDF» — más `checkin-pass` (flujo completo viejo, ahora vía redirect: sin seña no hay QR, «paga en el hotel» lo habilita, cancelada lo apaga) y `guest-portal-content` (Paso 1).
- Capturas: `D:\Desktop\IMAGENES\qa_mi-estadia-checkin-390.png` (390 px) y `qa_mi-estadia-checkin-1440.png` (1440 px).

**Pendiente:** queda en rama/PR apilado sobre el Paso 3, sin publicar. Las migraciones 0129/0130/0131 siguen sin aplicar en remoto (requisito previo para publicar la pila).

## 2026-12-14 — Girar objetos en el editor del sitio (8.233)

**Pedido del responsable:** tarea mediana en rama nueva y PR, apilada sobre la pila del Paquete 24 (los PR anteriores siguen abiertos): que los objetos del lienzo se puedan girar sobre su centro, con manija, campo numérico, deshacer/rehacer y dibujo igual en público y vista previa. Sin migración y sin publicar. **Rama:** `muse-giro-objetos`.

**Hecho comprobado:**
- Ningún objeto guardaba ángulo; el modelo, la validación del servidor y el dibujo (editor, vista previa y público) no conocían rotación.
- Mover ya era traslación de `x`/`y` (el giro no lo afecta); redimensionar trabajaba en ejes del lienzo. Selección múltiple, agrupar y alinear operan sobre la caja sin girar.

**Cambios:**
- **Modelo y validación:** `CanvasObject.rotation?` (grados, −180 a 180; ausente o 0 = sin giro, los objetos existentes no cambian) + `rotationOf()` (0 por defecto, acotado) en `website-model.ts`, y `rotation: number −180..180` opcional en `websiteContentSchema`. Sin migración: viaja en el JSON de contenido existente.
- **Editor — manija de giro:** sobre el objeto seleccionado (no bloqueado), manija redonda arriba del borde superior con su línea guía, como en Figma/Illustrator (el glifo se contra-rota para leerse siempre). Arrastrar gira sobre el centro del objeto (el centro en pantalla se toma del `getBoundingClientRect`, invariante al giro); **Mayús ajusta a pasos de 15°** y **doble clic vuelve a 0°**. Los bloqueados no muestran manija ni se giran.
- **Editor — campo «Giro (°)»:** en «Posición y tamaño» del panel de propiedades de cualquier objeto (acotado −180..180, deshabilitado si está bloqueado).
- **Resize con giro:** el arrastre de manijas se transforma al eje local del objeto (rotar el delta por −ángulo) antes de aplicar la lógica existente (mínimos, Mayús proporcional y Alt desde el centro se conservan). Mover, alinear, agrupar y selección múltiple siguen con la caja sin girar; la caja de selección y las manijas rotan con el objeto porque viven dentro de su `div` transformado.
- **Dibujo:** editor, vista previa y sitio público aplican `transform: rotate()` sobre el centro del objeto (`site-visual.tsx`, rama de escritorio). En celular (pila reacomodada) el objeto conserva el giro **solo si, girado, cabe en el ancho del lienzo** (`mobileRotation` en `site-mobile.ts`); si no cabe, se muestra sin girar (ver A-83).
- **Deshacer/rehacer:** `rotation` entró en los campos continuos del historial, así arrastrar la manija o tipear el giro es un solo paso de deshacer (los snapshots ya incluían el campo al clonar objetos).

**Verificación:**
- `npm run typecheck` y `npm run lint` sin errores.
- `npm test`: 428 unitarias + 373 de base, todas OK. Unitarias nuevas: schema acepta `rotation` ausente y en rango (−180..180) y rechaza fuera de rango/no numérica; `rotationOf` por defecto y acotado; `mobileRotation` conserva el giro solo si cabe.
- `npm run build` OK. E2E nueva `object-rotation`: selecciona un texto, la manija aparece, el campo lleva el objeto a 30° (matriz en el lienzo), deshacer/rehacer vuelve/restaura el giro, arrastrar la manija con Mayús a la derecha deja 90°, doble clic vuelve a 0°, se deja en 30°, guarda y publica, y el sitio público muestra `rotate(30deg)`. 1 OK.

**Pendiente:** queda en rama/PR apilado sobre el Paso 4 del Paquete 24, sin publicar. Las migraciones 0129/0130/0131 siguen sin aplicar en remoto (requisito previo para publicar la pila); este cambio no agrega migración.

## 2026-12-14 — Elemento «Video» de YouTube y Vimeo en el editor (8.234)

**Pedido del responsable:** tarea mediana en rama nueva y PR, apilada sobre la pila anterior (los PR #131–#138 siguen abiertos): nuevo tipo de objeto `video` que se agrega desde el riel «Agregar», con enlace pegado por el hotel, extracción estricta del identificador y reproductor armado por el sistema. Sin migración y sin publicar. **Rama:** `muse-video-objeto`.

**Hecho comprobado:**
- La CSP ya permite los dos dominios del reproductor en `frame-src` (`https://www.youtube-nocookie.com https://player.vimeo.com`, verificado en `next.config.ts`): **no se amplió**.
- No existía tipo `video`: el modelo, el schema, el lienzo, el panel y el dibujo público no lo conocían (el video de agenda va por el bucket `agenda`, otra vía).

**Cambios:**
- **Modelo y validación:** `CanvasObject.type` suma `"video"` con `videoId` + `videoProvider` opcionales; el schema los valida (enum de proveedor e id con caracteres seguros). Sin migración: viaja en el JSON de contenido existente.
- **Extractor estricto (`src/lib/video-embed.ts`):** `parseVideoUrl` acepta solo `youtube.com/watch?v=…`, `/shorts/`, `/embed/`, `/live/`, `youtu.be/{id}` (ids de 11 caracteres `[A-Za-z0-9_-]`) y `vimeo.com/{id}` / `player.vimeo.com/video/{id}` (ids numéricos), http/https, sin credenciales. Cualquier otra cosa (hosts parecidos, ids con comillas/espacios, `javascript:`, rutas raras) devuelve `null`. El sistema arma la dirección del reproductor (`youtube-nocookie.com/embed/…` o `player.vimeo.com/video/…`): **nunca se guarda ni se muestra código pegado ni otra dirección**.
- **Editor:** ítem «Video» en el riel «Agregar» (controlador del lienzo `addVideo`, objeto 560×315 16:9 seleccionado al crearlo, como los demás: se mueve, redimensiona y alinea igual). En el lienzo se ve la portada y un marcador de video, **sin reproducir**. Panel de propiedades: sección «Video» con el campo «Enlace de YouTube o Vimeo» (un enlace inválido muestra un aviso claro y no guarda nada; vacío quita el video) y «Texto alternativo» editable.
- **Sitio público y vista previa:** fachada click-to-load — primero portada (miniatura de YouTube cuando existe; Vimeo sin miniatura determinista va con fondo y botón) con botón de reproducir; recién al tocar se carga el iframe. Proporción 16:9 siempre y se adapta al celular (misma pila reacomodada). El texto alternativo es el `alt` de la portada y el título del reproductor.

**Verificación:**
- `npm run typecheck` y `npm run lint` sin errores.
- `npm test`: 434 unitarias + 373 de base, todas OK. Unitarias nuevas del extractor: enlaces válidos (watch con parámetros, youtu.be con `?si=`, shorts, embed, live, Vimeo y player), inválidos e intentos de inyección (hosts parecidos, ids con comillas/`onclick`, credenciales embebidas, `javascript:`), URLs del reproductor siempre en los dominios de la CSP y `videoRefOf` estricto.
- `npm run build` OK. E2E nueva `object-video`: agrega un video desde el riel, un enlace inválido muestra el aviso, uno válido de YouTube pone la portada en el lienzo, guarda con texto alternativo y publica; en el sitio público (390 px y escritorio) se ve la fachada y al tocar reproducir carga `youtube-nocookie.com/embed/…`. 1 OK.

**Pendiente:** queda en rama/PR apilado sobre giro de objetos, sin publicar. Las migraciones 0129/0130/0131 siguen sin aplicar en remoto (requisito previo para publicar la pila); este cambio no agrega migración.
## 2026-12-14 — Opción «Mostrar encabezado» en el editor (8.235)

**Pedido del responsable:** que el encabezado fijo del sitio público se pueda apagar desde el editor, sin romper tema ni tipografías. Tarea chica, en rama nueva y con PR, sin publicar. **Rama:** `muse-encabezado-editor`.

**Hecho comprobado:**
- El encabezado vivía en `src/app/h/[slug]/layout.tsx`, compartido por las páginas del hotel (editor) y por las del sistema (`/reservar`, `/agenda`, `/privacidad`, check-in, Mi estadía). Un layout no recibe la ruta, así que apagarlo solo en las del hotel sin duplicarlo pide leer la ruta en un componente cliente.
- La vista previa (`/preview/[hotelId]`) arma su propio encabezado fijo en `preview-client.tsx`, separado del layout público.

**Cambios:**
- **Modelo:** `WebsiteContent.showHeader?: boolean` (si falta o es `true`, se muestra: los sitios existentes no cambian) + helper `siteHeaderEnabled(content)`.
- **Validación del servidor:** `showHeader: z.boolean().optional()` en `websiteContentSchema` (se acepta ausente/true/false y se rechaza cualquier otro tipo).
- **Layout público:** el encabezado se extrae a una constante y lo muestra u oculta `SiteHeaderGate` (nuevo, cliente, con `usePathname()`): con la opción apagada se oculta solo en las páginas del hotel (inicio y demás del editor, también en dominio propio); las páginas del sistema lo muestran siempre. El tema, las fuentes y el pie quedan en el layout, sin cambios.
- **Editor:** interruptor «Mostrar el encabezado del sitio» en la sección de estilo (riel «Estilo» y panel sin selección), con aviso corto: sin encabezado se pierden el nombre, el menú, el selector de idioma y el botón Reservar de arriba, y el hotel puede armar los suyos con botones; las páginas del sistema lo mantienen.
- **Vista previa:** el encabezado falso de `/preview/[hotelId]` respeta la misma opción, así vista previa y sitio público coinciden.
- Sin migración: la opción viaja en el JSON de contenido ya existente.

**Verificación:**
- `npm run typecheck` y `npm run lint` sin errores.
- `npm test`: 420 unitarias + 370 de base, todas OK (2 casos nuevos: schema acepta/rechaza `showHeader` y `siteHeaderEnabled` por defecto).
- `npm run build` OK. E2E nueva `site-header`: apaga el encabezado en el editor, guarda y publica; en `/h/demo-giraldilla` no hay encabezado (sin banner ni enlace a `/reservar`) y en `/h/demo-giraldilla/reservar` sí aparece. 1 OK.
## 2026-12-14 — Puntos de anclaje de la pluma (8.236)

**Pedido del responsable:** en el editor, al terminar un trazo con la pluma o al seleccionarlo, ver los puntos de anclaje como en Illustrator, sin depender del doble clic. Tarea chica, en rama nueva y con PR, sin publicar. **Rama:** `muse-puntos-pluma`.

**Hecho comprobado:**
- El modo de nodos (`nodeEditId`) solo se activaba con doble clic sobre el trazo; al terminar con la pluma (`finishPen`) el trazo quedaba seleccionado pero sin puntos visibles.
- Los puntos y manijas se rendereaban solo si `nodeEditId === obj.id` y el objeto tenía `pts`.
- Un trazo guardado solo con `d` (sin `pts`) no tenía forma de mostrar ni editar puntos. Ojo: hoy «Vector / SVG» sube el archivo como **imagen** (`addImage`), no como trazo `path`; el parser nuevo aplica a objetos `path` que ya existan solo con `d`.

**Cambios:**
- **`canvas-editor.tsx` — al terminar la pluma:** `finishPen` deja el trazo nuevo directamente en modo edición de nodos (`nodeEditId`), con el último punto seleccionado.
- **`canvas-editor.tsx` — al seleccionar:** un trazo seleccionado solo con la herramienta de selección muestra sus círculos de anclaje (también los recuperados de `d`); las manijas de curva se muestran solo en el punto elegido, como hasta ahora. Arrastrar un punto lo mueve y lo elige; el clic en el cuerpo del objeto resetea el punto elegido.
- **`canvas-editor.tsx` — botón visible:** la barra negra de la selección incluye «Editar puntos» para un trazo (antes no mostraba nada para `path`). Entra al modo nodos sin doble clic; se sale con «Listo», Esc o clic fuera (ya funcionaba: Esc en el teclado y clic en el lienzo/otro objeto salen del modo).
- **Ayuda actualizada:** el panel de propiedades del trazo ya no dice «doble clic» (explica puntos visibles, «Editar puntos», clic para agregar, Supr y Esc/clic fuera); también se actualizaron la ayuda flotante de la pluma y la barra de edición de nodos.
- **`canvas-geometry.ts` — trazos solo con `d`:** nueva `pointsFromPathData` (M, L, H, V, C, Q, Z absolutos y relativos) que recupera los puntos **solo para dibujarlos en el editor**, sin tocar lo guardado. Los `pts` se materializan recién al arrastrar un punto o manija, con un `d` equivalente. Arcos (A), S/T y subrutas múltiples devuelven `null`: esos trazos se siguen viendo igual, pero sin puntos editables (ver A-86).
- **Sin cambios de modelo de datos:** `pts`/`d`/`closed` quedan como estaban; el sitio público sigue rendereando desde `d`, así que los trazos existentes se ven igual hasta que alguien los edita en el editor.
- **`e2e/editor.spec.ts`:** el recorrido de la pluma ahora dibuja una curva (arrastre para curvar), comprueba que al terminar aparecen los 3 puntos con el último elegido («Nodo 3 de 3»), mueve el último punto y verifica que el `d` del trazo cambia; después sale con «Listo», reselecciona (puntos visibles), entra con «Editar puntos» y sale con Esc.

**Verificación:**
- `npm run typecheck` y `npm run lint` sin errores.
- `npm test`: 422 unitarias + 370 de base, todas OK (4 casos nuevos de `pointsFromPathData`).
- `npm run build` OK. E2E puntual del editor (el test que dibuja el trazo): 1 OK.

**Pendiente:** queda en rama/PR, sin publicar ni desplegar.

## 2026-12-15 — Publicación de los PR #131 a #139 (8.237)

**Pedido del responsable:** «Hacé una suite completa, si está todo bien, mergeá y publicá»; para las migraciones, «Sí, aplicalas».
- **Qué se publicó:**
  - #131, puntos de anclaje (E.166);
  - #132, mostrar u ocultar el encabezado (E.165);
  - #133 a #137, Paquete 24 «Mi estadía», pasos 1, 1b, 2, 3 y 4 (E.158 a E.162);
  - #138, girar objetos (E.163);
  - #139, video de YouTube y Vimeo (E.164).
- **Integración:**
  - Se juntaron los 9 PR en una rama de prueba.
  - Los conflictos fueron de los registros, resueltos conservando las dos partes, y dos líneas de `import` (`editor.tsx` y `website-schema.test.ts`), resueltas dejando ambos nombres.
  - `typecheck` y `lint` OK; build OK.
  - `npm test`: 440 unitarias y 373 de base, todas OK.
- **Migraciones `0129`, `0130` y `0131`** aplicadas en la base compartida con autorización. Solo crean o reemplazan funciones, sin cambiar parámetros. Producción respondió normal después de aplicarlas.
- **Suite E2E completa** sobre la rama de prueba: 95 OK y 1 omitida (28 min).
- **Merge:**
  - se mergeó #131;
  - #132 se puso al día con `master` y se mergeó;
  - #134 a #139 se apuntaron a `master` y se mergeó #139, que contiene la cadena, así que GitHub dio por mergeados #133 a #138.
  - El código de `master` (`ee85027`) es idéntico al de la rama probada; solo cambia el orden de entradas en los registros.
- **Publicación:** `npm run deploy:cloudflare` desde `master`, Worker `6da343c3`. Responden: `/login` 200, `/dashboard` 307, `/h/demo-giraldilla` 200, `/h/demo-giraldilla/reservar` 200 y `/sw.js` 200.
- **Registros:** #131 y #132 repetían E.158, D-230, A-78 y 8.228. Se renumeraron: encabezado como E.165, D-237, A-85 y 8.235; puntos de anclaje como E.166, D-238, A-86 y 8.236.
- **Nota:** la rama `muse-video-objeto` está abierta en la carpeta de trabajo `plataforma-muse`; no se tocó esa carpeta.

## 2026-12-15 — Plantillas de sitio como carpetas (8.238)

**Pedido del responsable:** que agregar una plantilla de sitio sea soltar una carpeta, sin tocar código del editor. Rama nueva y PR, sin publicar. **Rama:** `muse-plantillas-carpetas`.

**Hecho comprobado:**
- Las 4 plantillas vivían en `src/lib/site-templates.ts` (552 líneas, helpers `t`/`img`/`rect`/`section`…), con fotos `picsum.photos` como URL. `SITE_TEMPLATES` lo consumen el editor y `site-onboarding.ts`; el tipo no tenía `category`.
- No hay glob compatible con OpenNext/Cloudflare para `src/`: el índice debe ser un import estático generado.

**Cambios:**
- **Carpetas `src/plantillas-sitio/<id>/`** con `plantilla.json` (`{id, name, description, category, theme, canvas}`, mismo tipo `SiteTemplate` de hoy más `category`) y `LEEME.md` corto por plantilla (origen del diseño). Las 4 actuales (`clasico`, `minimal`, `galeria`, `editorial`) se migraron **volcando los objetos runtime exactos** a JSON y cambiando solo las fotos: `url` (picsum) → `placeholder: true` conservando el `alt` que dice qué foto va. Nada más cambió (misma comparación antes/después a nivel de objetos); la plantilla `minimal` conserva su ancho heredado de 1100.
- **Modelo:** `CanvasObject.placeholder?: boolean` (opcional, compatible hacia atrás) + validación en el schema del servidor. El editor dibuja el marcador como **recuadro tintado** con el texto del `alt` y «Falta tu foto»; el sitio público dibuja el mismo recuadro con el `alt`. El asistente de inicio (paso 2) avisa cuántas fotos faltan según la plantilla elegida.
- **Cargador:** `src/lib/site-templates.ts` pasa a importar el índice generado y exportar `SITE_TEMPLATES` igual que hoy (con `category` en el tipo). `editor.tsx` y `site-onboarding.ts` no cambiaron su uso.
- **Índice generado:** `src/plantillas-sitio/index.ts` (imports estáticos de cada `plantilla.json`), regenerable con `npm run plantilla:indice` (`scripts/generar-indice-plantillas.ts`, ordenado por carpeta). No editar a mano.
- **Validación:** `src/lib/site-template-validar.ts` (compartida por el script y la prueba unitaria) + `npm run plantilla:validar` (`scripts/validar-plantillas.ts`, mensajes claros en español, sale con código 1 si algo falla): id único e igual a la carpeta, campos obligatorios, tipos de objeto válidos, ids de objeto únicos, objetos dentro del ancho del lienzo (máx. 1200), exactamente una reserva, colores hex/seguros, sin URLs externas ni secretos, fotos solo como marcadores con `alt`, videos con referencia válida. También exige que el índice generado esté al día.
- **Guía para IA:** `src/plantillas-sitio/LEEME.md` (pasos exactos con los comandos, formato, referencia de **cada tipo de objeto con ejemplo mínimo** —text, image/marcador, booking, shape, path, carousel, button, video—, medidas del lienzo y ritmo de secciones, tema y tipografías permitidas, cómo convertir un diseño (captura/HTML/Figma) a `plantilla.json`, y qué se llena solo con los datos del hotel: el widget `booking`, los botones `reserve` y los textos de contacto que el asistente reemplaza) y `src/plantillas-sitio/plantilla.nueva.md` (prompt listo para pegar: «Agregá esta plantilla: <diseño>»).

**Verificación:**
- `npm run typecheck` y `npm run lint` sin errores.
- `npm test`: 446 unitarias + 373 de base, todas OK. La prueba nueva (`site-templates-carpeta.test.ts`) corre la **misma validación del script sobre todas las plantillas cargadas** y comprueba: las 4 carpetas con sus ids, fotos todas marcadores con `alt` y sin `url`, sin picsum ni `http` en el JSON, y rechazos del validador (id ≠ carpeta, duplicados, dos reservas, fuera del lienzo, color no hex, URL externa/secreto, marcador sin alt).
- `npm run plantilla:validar`: `✓ 4 plantilla(s) válida(s): clasico, editorial, galeria, minimal`.
- E2E del editor/plantillas (una corrida): `primer arranque con plantilla…` OK — la plantilla elegida sigue llegando al lienzo igual que antes, ahora desde la carpeta.

**Pendiente:** queda en rama/PR, sin publicar. Sin migraciones. Nota de numeración: estos registros (8.238/D-239/A-87/E.167) siguen la numeración de `master` al crear la rama; el PR #141 (login, abierto) reclamó los mismos números en su rama, así que al integrar habrá que renumerar el que mergee segundo.

## 2026-12-15 — Publicación de E.167 (8.239)

**Pedido del responsable:** «Hagamos un e2e completo, si todo sale bien, mergeamos y publicamos» (con el recordatorio de las migraciones).
- **Suite E2E completa sobre la rama:** 94 passed, 2 skipped (exit 0). Antes: `typecheck`, `lint`, `npm test` (446 + 373), `plantilla:validar`, build y E2E puntuales del editor.
- **Migraciones verificadas en remoto antes de publicar** (sonda no destructiva por RPC contra el Supabase compartido): 0129, 0130 y 0131 **aplicadas** (cada función responde su error de negocio esperado ante uuid cero). Este PR no agrega migración.
- PR #142 mergeado (`4a5f242`). Sin migraciones nuevas en el merge.
- Publicado desde `master` actualizado con `npm run deploy:cloudflare`. Worker `6ed26070`.
- **Comprobación en producción:** `/` 307 a `/login`, `/login` 200, `/dashboard` 307, `/h/demo-giraldilla` 200, `/h/demo-giraldilla/reservar` 200 y `/sw.js` 200.

## 2026-12-15 — Rediseño del login: dos paneles (8.240)

**Pedido del responsable:** rediseñar la pantalla de login según el diseño aprobado del lienzo (artboard «Login — moderno de dos paneles»). La server action `signIn` no se toca. Rama nueva y PR, sin publicar. **Rama:** `muse-login-diseno`. Nota: el artboard no devolvió contenido al abrirlo desde acá; se implementó la especificación detallada del pedido. (Numeración renumerada al resolver el conflicto con `master` tras publicar plantillas como 8.238/D-239/A-87/E.167.)

**Cambios (solo presentación; `src/app/login/actions.ts` intacto):**
- **Dos paneles:** izquierda laguna `#134E48` (oculta en pantallas angostas) con logo oscuro, título «Todo tu hotel, en un solo lugar.», subtítulo, 3 puntos con tilde dorada (picaporte `#C8932F`, token `accent-600`) y pie; derecha con el formulario centrado en `max-width: 380px`. En celular no hay panel izquierdo y el logo va arriba.
- **Campos:** Correo y Contraseña con `<label>`; botón **Mostrar/Ocultar dentro del campo de contraseña** (`aria-label` «Mostrar contraseña»/«Ocultar contraseña») en un componente cliente chico (`password-field.tsx`) dedicado solo a eso. Botones y toques ≥44 px (inputs y botones `h-12`/`min-h-12`).
- **Aviso fijo debajo del botón:** «¿Olvidaste tu contraseña? Pedile a quien administra tu hotel que la restablezca.» (sin enlace: no hay recuperación por email).
- **Error:** se mantiene el mensaje que ya llegaba por `?error=`, con el estilo del diseño y `role="alert"`.
- **Selector ES/EN arriba a la derecha:** usa el mecanismo de idioma existente del proyecto (cookie `lang`, la misma del sitio público) guardándola al elegir y leyéndola en el servidor con `parseLang`; textos en un diccionario es/en dentro del propio login.
- **Envío:** un gate cliente mínimo (`submit-gate.tsx`) muestra `PantallaDeCarga` sobre toda la pantalla desde el envío hasta la respuesta (no se tocaron ese componente ni `carga.config.ts`).
- **Pie fijo:** «Versión de demostración con datos ficticios. No ingreses credenciales reales.»
- **Marca:** laguna `#134E48` (`brand-800`), picaporte `#C8932F` (`accent-600`), arena (`arena`) y tinta (`tinta`); Quicksand (`font-brand`) en títulos.

**Verificación:**
- `npm run typecheck` y `npm run lint` sin errores.
- `npm test`: 440 unitarias + 373 de base, todas OK.
- `npm run build` OK. E2E del login (el único spec, una corrida): `raiz-login` extendida a 390 px — sin panel izquierdo, logo arriba, aviso de contraseña, mostrar/ocultar funciona — y sigue al panel al iniciar sesión. 1 OK.
- Captura de escritorio en `D:\Desktop\IMAGENES\qa_login-1440.png` (1440 px).

**Pendiente:** queda en rama/PR, sin publicar.

## 2026-12-15 — Publicación de E.168 (8.241)

**Pedido del responsable:** «mergea y publica» (tras resolver el conflicto del PR #141 renumerando sus registros a 8.240/D-240/A-88/E.168).
- PR #141 mergeado (`c9fd6b3`). Sin migraciones nuevas en el merge (solo presentación del login y registros).
- Publicado desde `master` actualizado con `npm run deploy:cloudflare`. Worker `f70913e3`.

## 2026-12-15 — Paquete 26, paso M1: portal «Mi estadía» por bloques (8.242)

**Pedido del responsable:** solo el paso M1: pasar el portal a un modelo de bloques por hotel **sin cambiar cómo se ve hoy**. Rama nueva y PR, sin publicar; migración preparada y **sin aplicar en remoto sin avisar antes**. **Rama:** `muse-portal-bloques`.

**Hecho comprobado:**
- El portal dibujaba secciones fijas (horarios dentro del resumen, PIN, check-in, reglas+PDF, info, agenda) con el contenido leído de `hotels.settings`.
- No había editor de layout: este paso crea el modelo, el guardado auditado y el render por bloques; la pantalla de edición llega en pasos siguientes.

**Cambios:**
- **`src/lib/guest-portal-layout.ts` (schema zod):** `layout = { v:1, pages:[{id, name_es, name_en?, blocks}] }` (máx. 5 páginas, 30 bloques por página). `Block = {id, type, visible, for_companions (default true), title_es, title_en?, …datos}`. Tipos fijos que reutilizan lo ya cargado: `horarios`, `info`, `reglas`, `pin`, `checkin`, `agenda`. Tipos nuevos: `texto {body_es, body_en?}`, `wifi {network, password}`, `enlace {label_es, label_en?, url}`, `telefonos {items}`, `foto {url, alt_es?}`, `pdf {url, label_es, label_en?}`. Límites: textos ≤4000, URLs solo `https://`, `tel:` o `https://wa.me/`, sin scripts en ningún texto; claves desconocidas rechazadas (`.strict()`).
- **Normalización en servidor:** el bloque **pin nunca se oculta** (`visible=true` forzado) y su `for_companions` es fijo en `false`; el bloque **`checkin` queda `for_companions: true`** (solo para el pase QR, ver el paso M6). Ante un layout guardado inválido, `resolveGuestPortalLayout` cae al de por defecto (nunca rompe el portal).
- **Guardado:** `hotels.settings.guest_portal_layout` vía la nueva `set_hotel_guest_portal_layout` (migración **0132**, mismo patrón de 0129: `settings.manage`, miembro del hotel, ≤60 KB, forma básica `v=1` + 1..5 páginas, y auditoría **sin guardar el contenido** — solo conteos de páginas/bloques). `guest_portal_info` suma `hotel.guest_portal_layout`. **La 0132 no está aplicada en ningún entorno remoto:** hasta aplicarla con aviso/autorización, el guardado por RPC no funciona (la lectura ya tolera la ausencia).
- **Sin layout guardado:** se genera en memoria uno equivalente a hoy, en este orden: **horarios, pin, checkin, reglas, info, agenda** (una página «Mi estadía»). Se muestran solo los bloques con contenido.
- **Portal por bloques:** `page.tsx` recorre los bloques visibles de la primera página y reutiliza los componentes actuales (StayPin con su explicación, `CheckinSection`, reglas+PDF, info y agenda con sus mismos textos/testids). Los horarios salen del resumen a su propio bloque (mismo formato fecha · hora). Resumen, cómo llegar, wifi fijo, consumos y el CTA de WhatsApp quedan fijos fuera del loop.
- **Tipos nuevos (un componente por tipo, estilo del portal, español/inglés con fallback en ambos sentidos):** `texto` (párrafo con saltos de línea), `wifi` (red + clave **solo durante la estadía**, con botón «Copiar clave» al portapapeles en un componente cliente chico), `enlace` como botón (externo en pestaña nueva; `tel:` directo), `telefonos` (ítems con `tel:`), `foto` (imagen 100% con `alt`), `pdf` (botón de descarga como enlace).

**Verificación:**
- `npm run typecheck` y `npm run lint` sin errores.
- `npm test`: 454 unitarias + 374 de base, todas OK. Unitarias nuevas del schema/layout (límites, URLs, scripts, claves extra), del default (orden y `for_companions`), de la normalización (PIN siempre visible) y del fallback. Prueba de DB local de la 0132: sin `settings.manage` no guarda (42501), guarda y el portal lo devuelve, auditoría sin el contenido, >60 KB y forma inválida rechazados (23514).
- `npm run build` OK. E2E del área **sin cambios** (3 OK): `guest-portal-content`, `guest-checkin-portal` y `guest-pin` siguen pasando tal cual — sin layout guardado el portal por defecto se ve y se comporta como hoy.

**Pendiente:** queda en rama/PR, sin publicar. **La migración 0132 no está aplicada en ningún entorno remoto**: aplicarla, con aviso/autorización del responsable, es requisito previo para publicar y para que el guardado del layout funcione en staging/producción.
- **Comprobación en producción:** `/` 307 a `/login`, `/login` 200 (con el panel izquierdo nuevo en el HTML), `/dashboard` 307, `/h/demo-giraldilla` 200, `/h/demo-giraldilla/reservar` 200 y `/sw.js` 200.
- Antes del merge: `typecheck`, `lint`, `npm test` (440 + 373), build, E2E `raiz-login` y CI del PR, todo OK.

## 2026-12-15 — Paquete 26, paso M6: enlaces para acompañantes (8.243)

**Pedido del responsable:** solo el paso M6: el titular puede crear enlaces para acompañantes que ven lo informativo y el pase QR, sin PIN, sin datos personales del check-in y sin cuenta. Rama nueva y PR, sin publicar. La migración se aplicó en el entorno compartido **con autorización del responsable** (preguntado antes, solo para correr la E2E). **Rama:** `muse-portal-acompanantes`.

**Hecho comprobado:**
- El portal decidía todo por el token UUID del titular (`guest_portal_info` + `stay_pin_pending` + `web_checkin_info`); no existían tokens de acompañante ni lectura filtrada por rol.
- Las migraciones 0129/0130/0131 ya estaban aplicadas en remoto (verificado en 8.239); la 0132 quedó aplicada junto con la 0133 al correr `db:migrate` autorizado para esta E2E.

**Cambios:**
- **Migración 0133** (`guest_portal_companions`: `hotel_id` obligatorio, `booking_id`, `label`, token único de 32 bytes, `created_at`, `expires_at`, `revoked_at`; RLS activo **sin acceso directo** para anon/authenticated; intentos fallidos por IP en tabla aparte). Funciones `SECURITY DEFINER`:
  - `create_portal_companion(titular_token, label)`: verifica titular (misma ventana que el portal), tope activo (de `settings.guest_companions_max`, 0 = apagado) y vencimiento a los 3 días del check-out; devuelve el enlace.
  - `list_portal_companions` / `revoke_portal_companion`: solo datos propios del token titular; revocar el de otra reserva no hace nada.
  - `guest_portal_info_companion(token)`: igual criterio que el portal pero **sin PIN** (ni `has_charge_pin`), **sin datos personales ni cuenta** (sin totales/pagos/saldos; el layout ya filtrado en servidor a bloques `for_companions` y nunca `pin`) y con el estado del pase para el QR. Límite de intentos por IP (20/hora ante tokens inexistentes).
  - `set_hotel_guest_companions_limit` (0–10, `settings.manage`, auditado): el tope se configura en Configuración → Check-in y portal.
  - Auditoría de crear/revocar con reserva y quién (sin nombre del acompañante ni token).
- **Rol en el servidor:** la página distingue token de titular (UUID) vs. de acompañante (hex) y llama la RPC que corresponde; jamás confía en el cliente. Si el token es de acompañante: **no se renderiza PIN ni check-in editable** (ni ocultos por CSS — el bloque pin se filtra en el servidor y en la página, y el check-in va en modo solo-QR: sin formulario ni datos, solo el pase y el aviso de espera), ni la cuenta/consumos, ni la sección de compartir.
- **UI del titular:** sección «Compartir con mi grupo» dentro de Mi estadía (solo titular): nombre opcional, «Crear enlace», botón «Compartir» (Web Share con fallback a WhatsApp) y «Copiar», lista con vencimiento y «Revocar» uno por uno. Aviso: «Estas personas ven la información, pero no tu PIN».
- **UI del acompañante:** el mismo portal con franja «Estás viendo el portal como acompañante de [Nombre]». Enlace vencido o revocado: página no encontrada clara, como un token inválido.
- **Configuración:** campo «Enlaces para acompañantes por reserva (0 = apagado, máx. 10)» en Check-in y portal (por defecto 6), guardado con `settings.manage` y auditoría.

**Verificación:**
- `npm run typecheck` y `npm run lint` sin errores.
- `npm test`: 454 unitarias + 375 de base, todas OK. La prueba de DB nueva (local) cubre: tope (2 y 0=apagado), revocación propia y ajena, vencimiento, token del titular no sirve como acompañante, la vista de acompañante no trae totales ni bloques privados ni PIN, y la auditoría sin nombre ni token.
- `npm run build` OK. E2E nueva `guest-companions` en **390 y 1440 px**: crear enlace con nombre, abrir como acompañante (franja visible, sin PIN ni formulario de check-in, QR sí), tope alcanzado con error claro, revocar → el enlace ya no entra (404). 1 OK. (Durante la corrida se corrigieron dos cosas reales: el guard de formato de token de la página y un `window` en SSR al armar la URL visible.)
- Capturas: `D:\Desktop\IMAGENES\qa_mi-estadia-acompanantes-390.png` (390 px) y `qa_mi-estadia-acompanantes-1440.png` (1440 px).

**Pendiente:** queda en rama/PR, sin publicar. Las migraciones 0129–0133 están aplicadas en el entorno compartido (0132+0133 con autorización para esta E2E); antes de publicar el código hay que confirmar que 0132/0133 también estén en el entorno productivo que corresponda.

## 2026-12-15 — Paquete 26, paso M2: editor por bloques en Configuración (8.244)

**Pedido del responsable:** solo el paso M2: editor del diseño «Portal · Editor por bloques» en Configuración → Check-in y portal (sección «Portal del huésped», `settings.manage`). Rama nueva **apilada sobre M6** (`muse-portal-acompanantes`, PR #146 abierto) y PR contra esa rama, sin publicar. La migración 0134 se aplicó en el entorno compartido **con autorización del responsable** (preguntado antes). **Rama:** `muse-portal-editor-bloques`.

**Hecho comprobado:**
- M1 dejó el layout zod + RPC 0132 (`set_hotel_guest_portal_layout`) y el portal renderizando por bloques inline en la página; no existía editor ni vista previa.
- **Hallazgo al probar M2:** la RPC del acompañante (0133) reconstruía el layout con `v` como texto `"1"` (y `name_en` en `null` sin nombre en inglés); el esquema lo rechazaba y el portal del acompañante caía **siempre** al layout por defecto, perdiendo los bloques guardados del hotel (en M6 no se notó porque la E2E usaba el layout por defecto).

**Cambios:**
- **Componente compartido** `PortalBlockView` (`src/components/guest-portal/portal-block-view.tsx`): la página real de «Mi estadía» ahora renderiza cada bloque con este componente (PIN y check-in entran por slot ya decidido en el servidor) y la vista previa del editor usa **el mismo** con los datos actuales del hotel. Mismos textos/testid que antes.
- **Corrección 0134** (aplicada en el compartido con autorización): `guest_portal_info_companion` devuelve `v` numérico y la página pasa por `jsonb_strip_nulls`. Tolerancia equivalente en `resolveGuestPortalLayout` (quita `null`, coerciona `"1"`→`1`) por si quedara algún layout viejo en otros entornos.
- **Editor** (`guest-portal-editor.tsx`, cliente): lista de la primera página con asa (visual; el arrastre es opcional), icono, título y tipo; «Fijo» y toggle deshabilitado en el PIN; subir/bajar con botones ≥44 px operables por teclado; Visible/Oculto; Borrar solo en bloques nuevos con confirmación en línea. «＋ Agregar bloque»: texto y título, wifi, botón con enlace y teléfonos útiles (foto/PDF quedan para M3, aunque los ya guardados se pueden ver y borrar). Al elegir un bloque se edita debajo: título ES/EN opcional, campos del tipo e interruptor «Visible para acompañantes» (sí por defecto; no aparece en PIN ni en check-in). Los fijos horarios/información/reglas solo cambian el título y muestran «El contenido se carga en Configuración → Check-in y portal» con enlace a esa sección. Aviso «Cambios sin guardar» (+ `beforeunload`), validación cliente y de servidor (zod + PIN obligatorio + ids únicos) antes de `set_hotel_guest_portal_layout`, y «Ver como huésped» con la reserva visible más reciente del hotel si existe. Vista previa en marco de 340 px a la derecha (sticky en escritorio); en móvil se apila (lista arriba, vista previa abajo). Interfaz en español; sin `settings.manage`, editor de solo lectura.
- La vista previa va con `aria-hidden` (espejo decorativo: no duplica encabezados para lectores de pantalla ni rompe selectores del resto de Configuración).

**Verificación:**
- `npm run typecheck` y `npm run lint` limpios (se corrigió un warning de la E2E nueva).
- `npm test`: **459 unitarias + 375 de base**, todas OK. Unitarias nuevas de reordenar/ocultar/borrar/crear y de la tolerancia del layout del acompañante; la prueba de DB local ahora además exige `v` numérico en el layout filtrado (0134). Aislamiento/permisos ya cubiertos en la prueba de la 0132 (sin `settings.manage` → error; el guardado exige `settings.manage` también en la acción).
- `npm run build` OK. E2E nueva `guest-portal-editor`: agregar texto y wifi, reordenar con Subir, ocultar/mostrar en la vista previa, PIN no ocultable, guardar, ver ambos bloques en «Mi estadía» a **390 y 1440**, acompañante sin el texto privado (con wifi y sin PIN), y ocultar para todos → ya no se ve ni el titular. 1 OK. Regresiones del área OK: `settings`, `guest-portal-content`, `guest-pin`, `guest-companions`, `guest-checkin-portal`.
- Capturas: `qa_portal-editor-390.png`, `qa_portal-editor-mi-estadia-390.png`, `qa_portal-editor-mi-estadia-1440.png` en `D:\Desktop\IMAGENES`.

**Pendiente:** queda en rama/PR apilado, sin publicar. Migraciones aplicadas en el compartido: …0133 y **0134** (con autorización). Antes de publicar hay que confirmar que 0132–0134 también estén en el entorno productivo que corresponda. El PR #146 (M6) sigue abierto: este PR va contra esa rama.

## 2026-12-15 — Paquete 26, paso M3: bloques Foto y PDF en el editor (8.245)

**Pedido del responsable:** solo el paso M3: sumar Foto y PDF al editor reutilizando `/api/upload` (bucket `website`, carpeta `{hotelId}/portal/`), sin crear otra ruta. Rama nueva **apilada sobre M2** (`muse-portal-editor-bloques`, PR #147 abierto) y PR contra esa rama, sin publicar. Sin migración nueva. **Rama:** `muse-portal-foto-pdf`.

**Hecho comprobado:**
- `/api/upload` ya validaba imagen (magic bytes, máx. 5 MB) y PDF (firma `%PDF-`, máx. 10 MB) en el bucket `website`, con permiso y carpeta por hotel; los PDF iban a `{hotelId}/reglas/` y las imágenes a la raíz del hotel. El permiso de imagen era `website.edit` y el de PDF `settings.manage`.
- El esquema M1 ya tenía los tipos `foto` (url + alt_es) y `pdf` (url + label), pero el PDF no guardaba nombre ni tamaño, así que el botón de descarga no podía mostrarlos.

**Cambios:**
- **`/api/upload`**: acepta `subdir=portal` (único valor nuevo; el resto cae a las carpetas históricas). Con `subdir=portal` exige `settings.manage` para imagen y PDF (es el permiso del editor). Archivos en `{hotelId}/portal/{ts}-{nombre-seguro}`, URL pública como siempre.
- **Esquema**: `pdf` suma `name` y `size` opcionales (máx. 10 MB, para bloques que solo pegan una dirección quedan ausentes); `foto` suma `alt_en` opcional. Retrocompatible con layouts ya guardados.
- **Editor**: Foto y PDF entran al menú «＋ Agregar bloque». En el panel: botón Subir/Reemplazar (archivo a `{hotelId}/portal/` vía `/api/upload`; al subir se pega la URL en el bloque y el diseño se publica al Guardar), miniatura de la foto (el portal ya la adapta al ancho con `w-full`), texto alternativo ES/EN, y en PDF nombre visible + tamaño formateado bajo el botón. Se mantiene el campo de dirección https:// para quien pega un enlace externo. Sin `settings.manage` no hay botones de subida.
- **Portal** (`PortalBlockView`, el mismo componente): la foto usa el alt localizado; el botón PDF muestra nombre · tamaño como subtexto cuando el bloque los tiene (mismo formato que el PDF de reglas).
- **Baja lógica**: quitar un bloque (Borrar en la lista) no toca el archivo en storage; la E2E lo verifica descargándolo después de borrar el bloque y guardar.

**Verificación:**
- `npm run typecheck` y `npm run lint` limpios.
- `npm test`: **461 unitarias + 375 de base**, todas OK (unitarias nuevas: pdf con nombre/tamaño y foto bilingüe aceptan; tamaño >10 MB y campos extra se rechazan).
- `npm run build` OK. E2E nueva `guest-portal-media`: subida **real** de un PNG 1×1 y un PDF ficticios al bucket compartido (quedan en `{hotelId}/portal/…`), miniatura y nombre/tamaño en el panel, **403** al subir a otro hotel con la sesión del demo, guardado, foto y PDF visibles en «Mi estadía» a **390 y 1440** (titular) y también para el acompañante, y baja lógica (bloque quitado + archivo intacto en storage). 1 OK en 34 s. Regresiones OK: `guest-portal-editor`, `guest-portal-content`, `guest-companions`.
- Capturas: `qa_portal-media-mi-estadia-390.png` y `qa_portal-media-mi-estadia-1440.png` en `D:\Desktop\IMAGENES`. La E2E limpia sus archivos de storage al terminar.

**Pendiente:** queda en rama/PR apilado, sin publicar (sin migración nueva). Antes de publicar: confirmar 0132–0134 también en el entorno productivo que corresponda; los PR #146 (M6) y #147 (M2) siguen abiertos y este va contra la rama de M2.

## 2026-12-15 — Paquete 26, paso M5: plantillas del portal (8.246)

**Pedido del responsable:** solo el paso M5: plantillas del portal por carpeta con el patrón de las de sitio, botón «Cambiar plantilla» en el editor con vista previa, aplicar conservando lo cargado y «Deshacer» hasta guardar. Rama nueva **apilada sobre M3** (`muse-portal-foto-pdf`, PR #148 abierto) y PR contra esa rama, sin publicar. Sin migración nueva. **Rama:** `muse-portal-plantillas`.

**Hecho comprobado:**
- El patrón de plantillas por carpeta ya existe para el sitio (`src/plantillas-sitio/<id>/plantilla.json` + índice generado + validador compartido script/test + LEEME); el portal solo tenía el layout por defecto en memoria.
- El editor (M2) editaba solo la primera página y conservaba las demás guardadas; aplicar una plantilla multipágina exigía reemplazar el layout completo en el estado del editor.

**Cambios:**
- **Plantillas** en `src/plantillas-portal/<id>/plantilla.json` (`{id, name, description, layout}` con la forma del layout): **apart** (Mi estadía, Servicios, Qué hacer), **cabañas** (Mi estadía, La cabaña, Alrededores), **boutique** (1 página sobria) y **blanco** (solo fijos). Textos de ejemplo entre [corchetes], teléfonos ficticios 5555-01xx y direcciones marcador `https://[tu-hotel]/…`; sin datos reales.
- **LEEME.md** raíz pensado para IA: pasos exactos, formato, reglas que valida `portal:validar`, qué pasa al aplicar y cómo convertir un diseño. Índice generado con `npm run portal:indice` (estático, como el del sitio) y cargador `PORTAL_TEMPLATES` que valida el layout con el esquema del portal.
- **Validación** (`src/lib/portal-template-validar.ts`, compartida por `npm run portal:validar` y el test unitario): id = carpeta y único, layout válido por zod, ids de bloque únicos por página, exactamente un `pin` en la primera página, sin URLs externas (solo marcadores `https://[…]`) ni secretos en ningún texto.
- **Editor**: botón «Cambiar plantilla» con panel de elección + vista previa de la primera página (mismos componentes). Al aplicar hay **confirmación** («cambia el orden y se reemplazan los bloques propios») y queda **Deshacer hasta guardar**. El merge (`mergePortalTemplate`) conserva la red/clave de los bloques wifi y el archivo de los pdf ya cargados, emparejando por orden; horarios/reglas/información no se tocan porque viven fuera del layout. El estado del editor pasó a páginas completas (primera editable + resto), para no perder las páginas 2–3 de las plantillas al guardar.

**Verificación:**
- `npm run portal:indice` + `npm run portal:validar`: `✓ 4 plantilla(s) del portal válida(s): apart, blanco, boutique, cabanas`.
- `npm run typecheck` y `npm run lint` limpios.
- `npm test`: **471 unitarias + 375 de base**, todas OK. Unitarias nuevas: carga de las 4 plantillas y sus páginas, blanco solo fijos, PIN único, validación compartida sin URLs externas/secretos, rechazos (id ≠ carpeta, duplicado, URL real, secreto, sin pin, ids repetidos) y merge (conserva wifi/PDF, reemplaza lo propio, PIN forzado).
- `npm run build` OK. E2E nueva `guest-portal-templates`: wifi propio cargado sin guardar → aplicar Apart con confirmación (la vista previa muestra su primera página y el wifi se conserva) → Deshacer vuelve al diseño anterior → reaplicar y guardar (layout con las 3 páginas verificado en DB) → bienvenida de Apart y wifi conservado visibles en «Mi estadía» a 390 y 1440. 1 OK. Regresiones OK: `guest-portal-editor`, `guest-portal-media`, `guest-portal-content`.
- Capturas: `qa_portal-plantillas-mi-estadia-390.png` y `qa_portal-plantillas-mi-estadia-1440.png` en `D:\Desktop\IMAGENES`.

**Pendiente:** queda en rama/PR apilado, sin publicar (sin migración nueva). El portal sigue mostrando la primera página (las demás quedan guardadas hasta el paso de páginas múltiples, M4 o el que corresponda). Antes de publicar: confirmar 0132–0134 también en el entorno productivo que corresponda; los PR #146 (M6), #147 (M2) y #148 (M3) siguen abiertos y este va contra la rama de M3.

## 2026-12-15 — Paquete 26, paso M7: código de un solo uso para autorizar un pedido (8.247)

**Pedido del responsable:** solo el paso M7, con revisión de seguridad y de base de datos obligatoria (dinero en centavos + moneda, nada de datos reales). Rama nueva **apilada sobre M5** (`muse-portal-plantillas`, PR #149 abierto) y PR contra esa rama, sin publicar. La migración se aplicó en el entorno compartido **con autorización del responsable** (preguntado antes). **Rama:** `muse-portal-codigo-pedido`.
**Nota de numeración:** el paso pedía «migración 0134», pero ese número ya es la corrección del layout del acompañante (M2, aplicada); esta es la **0135**.

**Hecho comprobado:**
- El PIN de habitación (6 dígitos, hash `sha256(booking_id:pin)`, bloqueo a los 5 fallos con centinelas) se verifica solo cuando el hotel exige PIN, en `add_booking_charge` y `create_pos_sale` (base 0111, vigente). Sin PIN exigido, el cargo no pedía código.
- No existía ningún código delegado: compartir el PIN era la única vía para que un acompañante pidiera a la habitación.

**Cambios (migración 0135, aplicada en el compartido con autorización):**
- Tabla `room_charge_one_time_codes` (hotel, reserva, acompañante nullable, `code_hash` sha256 salado por fila `id:code`, `max_amount_cents` nullable, `currency` 3 letras, `expires_at`, `used_at`, `used_charge_id` FK a cargos, `revoked_at`, `created_at`). RLS activo **sin acceso directo** para anon/authenticated. Columna `one_time_code_id` en `booking_charges`.
- Funciones SECURITY DEFINER: `create_one_time_charge_code(titular_token, companion_id)` —solo titular en curso y función encendida; valida el acompañante de esa reserva; devuelve el código de 4 dígitos **una sola vez** (nunca se guarda en claro)—; `revoke_one_time_charge_code` y `list_one_time_charge_codes` (sin códigos). Helpers internos revocados (`_find_one_time_code`, `_claim_one_time_code`, `_new_one_time_code`).
- **Validación en los cargos existentes**: el campo PIN acepta el PIN real (sin cambios) o un código de un solo uso activo de esa reserva/hotel. Mismo bloqueo por intentos del PIN (contador y bloqueo a los 5, centinelas y auditoría sin el código); al acertar se reinicia el contador. El tope se verifica contra el monto (manual: al reclamar; POS: sobre el total) **sin gastar el código si se supera**. El reclamo es atómico en la misma transacción que crea el cargo (`UPDATE ... WHERE used_at IS NULL ...`): dos usos simultáneos → solo uno pasa. Si la función está apagada, los códigos no se crean ni se aceptan. Los cargos no se editan ni se borran (el reclamo no se revierte al anular un cargo: el código queda usado).
- **Auditoría** sin código ni datos personales: creación (titular autorizó, acompañante id, vencimiento, tope, moneda), anulación y uso (monto, moneda, cargo, quién lo cargó = staff, `authorized_by: titular`).
- **Configuración** (`settings.manage`): encender/apagar (apagado por defecto), vencimiento 30–240 min (defecto 120) y tope opcional en centavos; el tope/vencimiento se copian al crear cada código.
- **UI**: en «Mi estadía» (solo titular y solo si está encendido) sección «Autorizar un pedido» —elegir acompañante o «cualquiera de mi grupo», genera, muestra el código una vez con Copiar, lista activos con «Anular»—; el acompañante no la ve. En Recepción y Comercio el mismo campo acepta PIN 6 o código 4 dígitos (visible también si solo están encendidos los códigos), y el cargo muestra «Autorizado por [titular]» (en el portal del titular: «Autorizado por vos · código de un solo uso»). `guest_portal_info` suma la configuración de la función y `one_time_code_id` en consumos para eso.

**Verificación (seguridad + DB):**
- En local la 0135 rompió dos cosas que las pruebas cazaron y se corrigieron antes de aplicar en remoto: un CHECK de consistencia incompatible con el `SET NULL` de la FK al borrar cargos (quitado; el reclamo atómico fija ambos campos juntos) y el reseteo de intentos en ventas pagadas del POS tocando un registro sin asignar (anidado bajo `mode='charge'`).
- `npm test`: **471 unitarias + 376 de base**, todas OK. Prueba DB nueva y fuerte (local): hash salado sin código en claro ni en auditoría, un solo uso (segundo → centinela), tope exacto/sobre-tope sin gastar, vencimiento, anulado, otra reserva, otro hotel, dos usos simultáneos (exactamente un cargo), bloqueo a los 5 fallos compartido con el PIN, función apagada (no crea ni acepta), permisos (configuración sin `settings.manage`, cargo sin `charges.add`, token inexistente) y uso vía POS. Suites `pos_charges` y `room_charges_first_stage` en verde con las RPC reescritas.
- `npm run typecheck` y `npm run lint` limpios; `npm run build` OK. E2E nueva `guest-one-time-code`: el titular genera el código (una vez visible), recepción lo usa como PIN (cargo con «Autorizado por QA Código Titular»), el segundo uso y el vencido fallan, y el acompañante no ve la sección ni el PIN. Regresiones OK: `room-charges`, `guest-pin`, `guest-companions`, `guest-portal-editor`, `settings`.
- Captura: `qa_one-time-code-mi-estadia-390.png` en `D:\Desktop\IMAGENES`.

**Pendiente:** queda en rama/PR apilado, sin publicar. La 0135 está aplicada en el compartido **con autorización** (solo esquema/funciones, sin datos reales); antes de publicar hay que confirmar que 0132–0135 también estén en el entorno productivo que corresponda. Los PR #146 (M6), #147 (M2), #148 (M3) y #149 (M5) siguen abiertos; este va contra la rama de M5.

## 2026-12-15 — Publicación de la pila del Paquete 26 (M6+M2+M3+M5+M7, 8.248)

**Pedido del responsable:** empezar por las migraciones, después la prueba E2E y, si todo estaba OK, mergear y publicar.

**Hecho comprobado:**
- Migraciones: la base configurada en `.env.local` es la misma que usa el Worker publicado (mismo proyecto Supabase en `wrangler.jsonc`) y `npm run db:migrate` reportó **0 pendientes**: las 0129–0135 ya estaban aplicadas en ese entorno (0132/0133 en M6, 0134 en M2 y 0135 en M7, todas con autorización previa en su paso).
- E2E sobre la punta de la pila (contiene los cinco pasos): **10/10 OK** —`guest-portal-editor`, `guest-portal-media`, `guest-portal-templates`, `guest-one-time-code`, `guest-companions`, `guest-pin`, `guest-checkin-portal`, `guest-portal-content`, `room-charges`, `settings`— (más `build` OK).
- Merge en orden con base re-apuntada a `master` en cada paso: #146 (`1ed8b7d`), #147 (`0e5f338`), #148 (`11d1df1`), #149 (`ef23b88`) y #150 (`89a5763`). `master` quedó en el árbol idéntico a la punta probada.
- Publicación: `npm run deploy:cloudflare` (build + chequeo + `wrangler deploy`) OK. **Worker `9dfee211`** (`9dfee211-190c-4c04-8b06-e36a4c986dc9`), con los mismos triggers (zone `*.tuhotel.app`, dominio `tuhotel.app`, cron diario).
- Smoke en producción: `/` → 307 a `/login`, `/login` 200, `/h/demo-giraldilla` 200, `/sw.js` 200.

**Estado:** E.169 (M1) y E.170/E.171/E.172/E.173/E.174 quedan **publicados** con este Worker. Sin cambios de código después del deploy salvo este registro (rama de solo documentación).

## 2026-12-15 — Paquete 26, paso M4: páginas múltiples a elección (8.249)

**Pedido del responsable:** solo el paso M4: editor con pestañas de páginas (agregar hasta 5, renombrar ES/EN, mover y borrar páginas volcando bloques a la primera), mover bloques entre páginas, PIN único en todo el layout, y portal con pestañas cuando hay 2+ páginas (`?p=id` compartible, id inválido → primera), igual para titular y acompañante. La ruta vieja `/checkin/{token}` no cambia y el ancla `#checkin` abre la página del bloque check-in. Rama nueva desde `master` (`muse-portal-paginas`), PR contra `master`, sin publicar, sin migración nueva.

**Hecho comprobado:**
- El editor (M2/M5) ya manejaba el layout completo en el estado (`pages`), pero la lista y la vista previa eran solo de la primera página; el portal renderizaba `pages[0]` siempre. Los ids de bloque se generaban únicos **por página**, así que al mover un bloque entre páginas podía colisionar (la E2E lo cazó: el movimiento no ocurría).

**Cambios:**
- **Librería** (`guest-portal-layout.ts`): `addGuestPortalPage` (máx. 5, id `pagina-n` libre), `moveGuestPortalPage`, `deleteGuestPortalPage` (la primera no se borra; vuelca al final de la primera; se niega si superaría 30 bloques o si ambas tienen PIN) y `moveGuestPortalBlockToPage` (renombra el movido si el destino ya tenía ese id).
- **Editor**: pestañas sobre la lista con el nombre de cada página, «＋ Página», botones ←/→ por pestaña, «Borrar página» solo en páginas que no son la primera (con confirmación que avisa el volcado a la primera), campos de nombre ES/EN de la página activa (el `id` no cambia al renombrar: los enlaces ya compartidos siguen sirviendo), y «Mover a otra página» en el panel del bloque. La lista, la edición y la vista previa son de la página activa. Los ids nuevos se generan únicos en todo el layout. La acción de guardado exige **exactamente un PIN** en todo el layout (si falta lo repone en la primera; si hay dos, no guarda).
- **Portal**: con 2+ páginas hay pestañas desplazables bajo el resumen de la reserva (en celular se desplazan en horizontal), la activa va en `?p=id` y un id inexistente muestra la primera —igual para titular y acompañante (el filtro `for_companions`/sin PIN de M6 se aplica por página). Con 1 página no hay menú. El ancla `#checkin` (ruta vieja sin cambios) redirige en el cliente a `?p={página-del-checkin}#checkin` cuando el bloque vive en otra página. Las secciones de acompañantes/código de un solo uso siguen debajo de los bloques de la página activa, solo para el titular.

**Verificación:**
- `npm run typecheck` y `npm run lint` limpios.
- `npm test`: **475 unitarias + 376 de base**, todas OK (unitarias nuevas de las operaciones de páginas, incluido el volcado con PIN duplicado, el tope de 30 y la colisión de ids al mover).
- `npm run build` OK. E2E nueva `guest-portal-pages` (2 tests): editor con 3 páginas (renombrar, mover páginas, mover bloque entre páginas, borrar la tercera con confirmación, la primera no borrable), guardado con un solo PIN verificado en DB, portal con pestañas y URL `?p=` compartible, id inexistente → primera, ancla `#checkin` saltando a la página del bloque, acompañante navegando sin PIN; y 1 página sin menú + pestañas en inglés con acompañante. Regresiones OK: `guest-portal-editor`, `guest-portal-content`, `guest-checkin-portal`, `guest-companions`, `guest-one-time-code`, `guest-portal-templates`, `guest-portal-media`, `settings`.
- Captura: `qa_portal-paginas-390.png` en `D:\Desktop\IMAGENES`.

**Pendiente:** queda en rama/PR contra `master`, sin publicar (sin migración nueva).

## 2026-12-15 — Publicación de M4: páginas múltiples (8.250)

**Pedido del responsable:** mergear y publicar el paso M4.

**Hecho comprobado:**
- Migraciones: M4 no trae migración nueva; `db:migrate` sin pendientes en la base de producción.
- Merge: PR #152 (`60cde3b`) contra `master`, con CI en verde.
- Publicación: `npm run deploy:cloudflare` OK. **Worker `b2e0a405`** (`b2e0a405-7667-42c6-be92-50496cab69db`).
- Smoke en producción: `/` → 307 a `/login`, `/login` 200, `/h/demo-giraldilla` 200, `/sw.js` 200.

**Estado:** E.175 queda **publicada** con este Worker. Sin cambios de código después del deploy salvo este registro (rama de solo documentación).

## 2026-12-15 — Etapa de pruebas y correcciones: Fase D, tanda 1 (8.251)

**Contexto:** el responsable abrió la etapa de pruebas/correcciones (modo solo lectura primero, cuaderno en `DATOS PARA CLAUD.txt` fuera del repo). Las Fases A y B no hallaron bloqueantes; la Fase D corrige lo observado, con tests. Rama `correcciones-fase-b` desde `master`, **sin mergear, sin publicar y con la migración 0136 preparada pero NO aplicada en remoto** hasta nuevo OK.

**Hecho comprobado (hallazgo nuevo, el más serio de la etapa):** al implementar la guarda de último administrador apareció un bug preexistente: `hotel_set_staff_membership` cambiaba el rol primario **sin sincronizar `membership_roles`**, pero `has_permission` (0066) une los permisos desde esa tabla (el primario solo cuenta si no hay filas). Degradar a alguien desde Equipo por la vía de rol único **no le revocaba el rol anterior en la práctica**.

**Cambios:**
- Migración **0136** (sin aplicar en remoto): `trusted_ip_from_headers` con default `cf-connecting-ip` (el de Netlify dejaba el límite por IP del acompañante inactivo en Cloudflare); `confirm_web_payment` graba la moneda del hotel; guarda de **último administrador activo** en `hotel_set_staff_membership` (desactivar/degradar) y en `set_membership_roles` (quitar el rol); y sincronización de `membership_roles` al cambiar el rol primario en `hotel_set_staff_membership`.
- `notifications/actions.ts`: `requireSession()` explícito (antes solo RLS).
- PDF de reglas: al reemplazar/quitar solo se borra el archivo viejo si su path empieza con `{hotelId}/reglas/`.
- `/api/upload`: corte temprano 413 si el `Content-Length` declarado supera 20 MB, antes de parsear el multipart.
- Webhook de pagos de hoteles: la preferencia suma `&hotel={hotel_id}` a la `notification_url` y el webhook filtra por hotel cuando viene (las preferencias viejas siguen confirmando por código solo).
- `/api/client-error`: limiter fijo por IP (30/min por instancia, `src/lib/simple-rate-limit.ts`) con 429 al superar.
- `e2e/panels.spec.ts`: espera el diálogo visible antes del clic en Cerrar (hardening del flake de Fase A).

**Verificación:** typecheck/lint OK; unitarias nuevas del limiter (2); DB locales de los archivos tocados (membership_roles con la guarda y la revocación real, guest_portal_deposit con IP/moneda, payments, pos_charges, room_charges_first_stage, isolation) **54 OK**; build OK; E2E afectadas (panels, team, settings, room-charges, guest-one-time-code) **9 passed** contra el compartido sin la 0136 (el código nuevo no depende de la migración).

**Pendiente de decisión:** aplicar la 0136 en el compartido y desplegar (recién ahí merge+publicar); `MFA_ENFORCEMENT_ENABLED` en el Worker (H1); `APP_ENV=staging` en producción (J1, decisión de producto); dependencias con `audit fix --force` (I4, tarea propia); commitear `docs/manuales/` (Q2b).

## 2026-12-15 — Publicación de las correcciones Fase B tanda 1 (8.252)

**Pedido del responsable:** aplicar (la 0136 y el resto del paso) y después no tocar código.

**Hecho comprobado:**
- Migración **0136 aplicada** en el entorno compartido/producción (`db:migrate`: 1 aplicada), con autorización del responsable en esta tanda.
- Merge: PR #154 (`5920502`) contra `master`, CI en verde.
- Publicación: `npm run deploy:cloudflare` OK. **Worker `33fa5960`** (`33fa5960-6335-43db-9ae4-7210e57bcb0e`).
- Smoke en producción: `/` → 307 a `/login`, `/login` 200, `/h/demo-giraldilla` 200, `/sw.js` 200.

**Estado:** E.176 queda **publicada** con este Worker. Desde acá rige de nuevo el modo solo lectura de la etapa de pruebas: sin cambios de código hasta nueva confirmación (salvo este registro documental).

**Pendiente de decisión (sin cambios aplicados):** `MFA_ENFORCEMENT_ENABLED` en el Worker (H1); `APP_ENV` staging→production (J1); dependencias con `audit fix --force` (I4); commitear `docs/manuales/` (Q2b); Fase C exploratoria.

## 2026-12-15 — Correcciones de accesibilidad (tanda 2, 8.253)

**Contexto:** propuesta de la sección 22 del cuaderno de pruebas (`DATOS PARA CLAUD.txt` fuera del repo), aprobada por el responsable. Rama `correcciones-accesibilidad` desde `master`, **sin mergear ni publicar** hasta nuevo OK. Sin migración.

**Cambios (solo markup/clases):**
- Form rápido de reserva de la home (`site-block.tsx`): `aria-label` en nombre, email, categoría, ingreso y salida (claves `t.*` existentes ES/EN); texto de ayuda a `text-stone-600`.
- Tarjetas de evento en Agenda (`agenda/page.tsx`, dos listados): `aria-label` con el título del evento en cada `<Link>`.
- Contraste: pie de demostración del login y ES/EN inactivo del selector de idioma a `text-stone-600`.

**Verificación:** typecheck/lint OK; build OK; E2E `public`, `raiz-login`, `guest-agenda`, `site-header` = **11 passed**; Lighthouse local sobre la build: `/login` A11y **100** (antes 96) y home del hotel demo **96** (antes 86; quedan solo contrastes propios del tema del sitio demo, a revisar aparte).

**Pendiente de decisión:** mergear y desplegar esta rama; resto igual que en 8.252.

## 2026-12-15 — Corrección: «Abrir reserva» del Calendario va a la ficha (8.254)

**Contexto:** ítem 10 de la lista del responsable en la etapa de pruebas (cuaderno fuera del repo): al abrir una reserva en el Calendario no redirigía a esa reserva. Rama `correcciones-reserva-calendario` desde `master`, **sin mergear ni publicar** hasta nuevo OK. Sin migración. (El 8.253 de accesibilidad vive en su propia rama en espera.)

**Hecho comprobado (causa raíz):** el clic abre el panel rápido (por diseño) y su botón «Abrir reserva» apuntaba a `/bookings#booking-{código}`; la lista muestra 25 por página en la pestaña «Todas», así que si la reserva no estaba en esa primera página el ancla no existía en el DOM y no había salto (verificado en vivo: elemento ausente, scroll 0).

**Cambio (opción A elegida por el responsable):** los tres destinos «Abrir reserva» del Calendario van ahora directo a la ficha/cuenta (`/bookings/cuenta/{bookingId}`): el del panel rápido (`booking-drag.tsx`) y los dos de `calendar-view.tsx` (segmento sin línea y listado de la vista por habitación). El ancla de la lista sigue existiendo para quien llega desde ahí.

**Verificación:** typecheck/lint/build OK; E2E `calendar` + `calendar-move` = **4 passed**, con aserción nueva en `calendar.spec.ts` (clic en la barra → panel «Abrir reserva» → URL de la cuenta de esa reserva y nombre visible).

**Pendiente de decisión:** mergear y desplegar esta rama (puede ir junto con la tanda de accesibilidad en espera si se quiere un solo deploy); resto igual que en 8.252.

## 2026-12-15 — Módulo propio del portal + edición visual y plantillas multipágina (8.255)

**Contexto:** ítem 15 de la lista del responsable («todo junto»): el editor del portal estaba enterrado en Configuración → Check-in y portal, la multipágina no se encontraba, y las plantillas se veían iguales porque la vista previa solo mostraba la primera página. Rama `portal-modulo-visual` desde `master`, **sin mergear ni publicar** hasta nuevo OK. Sin migración. (Numeración continúa la de las ramas en espera 8.253/8.254.)

**Cambios:**
- **Módulo propio** «Portal del huésped» en el menú lateral del hotel (grupo Gestión, junto a Sitio web), ruta `/dashboard/{hotelId}/portal`. La página reutiliza el editor completo alimentado por `getGuestPortalEditorData` (nueva librería compartida con los datos que antes calculaba la página de Configuración). En Configuración queda una tarjeta-enlace («Abrir el editor del portal») en lugar del editor embebido.
- **Guardado:** `saveGuestPortalLayout` ahora avisa y vuelve al módulo (`/portal?ok|error=…`, con revalidación de ambas rutas).
- **Edición más visual (estilo sitio web):** la vista previa del teléfono es clicable —tocar un bloque lo selecciona (anillo), lo despliega en el panel de edición y se desplaza hasta él— y **arrastrable**: la manija de cada fila y cada bloque del teléfono aceptan drag & drop para reordenar (con indicador y atenuado del origen; los botones ↑/↓ siguen como alternativa con teclado). La vista previa dejó de ser `aria-hidden` (los bloques son botones con nombre accesible).
- **Plantillas multipágina:** el selector muestra chips por página y la vista previa renderiza la página elegida (antes solo la primera), el texto introductorio dice «sus páginas»; apart y cabañas se distinguen ahora por sus páginas 2–3 sin aplicar.

**Verificación:** typecheck/lint/build OK; E2E actualizadas a la nueva ruta —`guest-portal-editor`, `guest-portal-templates`, `guest-portal-pages` (3, con la aserción de URL al guardar ahora en `/portal`) y `guest-portal-media` + `settings` + `sidebar` en verde (total de la tanda: sin fallos).

**Pendiente de decisión:** mergear y desplegar esta rama (puede ir junto con accesibilidad y calendario en un solo deploy); resto igual que en 8.252.

## 2026-12-15 — Aviso por dólar: derivar la referencia desde el precio actual (8.256)

**Contexto:** ítem 19 de la lista del responsable (etapa de pruebas): la referencia en dólares se cargaba a mano por tarifa y sin ella el aviso nunca dispara. El responsable eligió la opción A. Rama `usd-referencia-auto` desde `master`, **sin mergear ni publicar** hasta nuevo OK. Sin migración.

**Cambios:**
- `deriveReferenceUsdCents` en `lib/usd-alert.ts` (pura): convierte el precio actual con la cotización elegida y redondea al dólar entero más cercano (mínimo US$ 1); cambia la REFERENCIA, nunca el precio.
- Acción `deriveRateReferenceUsd` (rates.edit): refresca cotizaciones si están viejas, elige la vigente con `pickQuote` (fuente vs manual, la más nueva), deriva, y guarda con la RPC existente `set_rate_reference_usd` (auditada). Sin cotización o sin precio, avisa y no toca nada.
- UI: botón «Usar el precio actual como referencia» en el grupo «Aviso por dólar (opcional)» del panel de cada tarifa, junto al campo manual existente.

**Verificación:** typecheck/lint/build OK (hubo que limpiar caché `.next` de otra rama para el build); unitarias nuevas de la derivación; E2E `usd-alert` = **2 passed** (la nueva: cotización manual $1000 → derivar → referencia guardada en DB igual al cálculo y precio intacto).

**Pendiente de decisión:** mergear y desplegar esta rama (puede ir con accesibilidad/calendario/módulo portal en un solo deploy); opción B («Aplicar sugerido») no implementada, a definir si se quiere.

## 2026-12-15 — Paquete 27, paso 1: confirmar antes de reemplazar la tarifa de una habitación o tipo (8.257)

**Contexto:** pedido del responsable (audios del 15/12/2026) sobre Habitaciones → Tarifas. El responsable creó «Entre semana» y «Fin de semana» como dos tarifas y las aplicó a las mismas habitaciones: la segunda pisó a la primera en silencio, porque una habitación usa UNA tarifa (con precio de semana, de fin de semana y por cantidad de personas dentro de ella misma). Rama `tarifas-confirmar-asignacion` desde `master`, **sin mergear ni publicar, sin migración**. Numeración 8.257/D-253/A-101/E.181 suponiendo que los PR en espera (#156–#159: 8.253–8.256) se mergean primero.

**Cambios:**
- **Confirmación de reemplazo (paso 1):** nuevo `src/lib/rate-assignment.ts` (puro: `findRateConflicts` + `formatRateConflicts`, p. ej. «Las habitaciones 2, 6 y 7 ya usan “Entre semana”. Si seguís, pasan a usar “Fin de semana”.», agrupado por tarifa y por habitación/tipo) y nuevo `rooms/rate-assign-form.tsx`: si lo marcado ya usa OTRA tarifa, el botón pasa a `ConfirmSubmit` («Sí, aplicar igual») listando cuáles; sin conflicto aplica directo como antes. Cancelar no envía nada. La asignación sigue siendo la RPC auditada `assign_rate` (sin cambios); el dinero no se toca (solo cambia qué tarifa aplica; las reservas hechas conservan su precio).
- **Detección:** tipos por su `rate_id` directo; habitaciones por la tarifa EFECTIVA (`hotel_room_prices`: propia o la de su tipo). Las habitaciones con precio propio (`base_price_cents`) no generan conflicto (una tarifa asignada no cambia su precio).
- **Texto fijo (paso 2):** arriba de la lista, «Cada habitación usa una sola tarifa. Cargá el precio de entre semana y el de fin de semana en la misma tarifa (y por cantidad de personas, si corresponde)».
- **Aviso suave al crear (paso 3):** nuevo `rooms/rate-name-input.tsx` en el alta: si el nombre contiene «semana» o «fin de» y ya existe otra tarifa parecida, sugiere completar el fin de semana en la existente. No bloquea. En edición no se muestra.
- **Uso visible (paso 4):** la columna «Se aplica a» ahora lista también los códigos: «Tipo Doble · 2 habitaciones (2, 6)».

**Verificación:** typecheck/lint/build OK. `npm test`: unitarias **482/482** (5 nuevas de `rate-assignment`); DB **377/378** con 1 flake ajeno (`guests_dedup`: esperaba 42501, recibió 23514; aislada pasa 6/6). E2E solo `e2e/rates.spec.ts`: la 1.ª corrida dio 2 fallas en la selección de habitación (el demo quedó con tarifa propia en las 7 habitaciones, sin ninguna «libre» como suponía el test preexistente); se hizo robusta (guarda tarifa/precio originales, limpia y restaura siempre en `afterEach`) y la 2.ª corrida: **3 passed** (crear/asignar, el nuevo de conflicto —cancelar no aplica y confirmar sí, con texto fijo y códigos en la lista— y fin de semana). Datos ficticios; sin secretos en el repo.

**Pendiente de decisión:** mergear y publicar (junto con #156–#159 si se quiere un solo deploy); el aviso suave de nombre solo se probó en unitarias de conflictos (sin E2E propia, para no correr la suite dos veces).**

## 2026-12-15 — M1: respaldo manual de la base (`pg_dump` a carpeta fuera del repo) (8.258)

**Contexto:** primer paso ejecutable del `PLAN_MUSE.md` tras M0 (informe solo lectura aprobado: no quedó trabajo de extras de Claude Code en ninguna carpeta). Hay una sola base (producción) y sin plan pago no hay respaldos automáticos. Rama `m1-respaldo-db` desde `master`, **sin mergear ni publicar, sin migración y sin E2E** (sin flujo de pantalla, D-223). Numeración 8.258/D-254/A-102/E.182 suponiendo que los PR en espera (#156–#160: 8.253–8.257) se mergean primero.

**Cambios:**
- `scripts/backup-db.ts` (`npm run db:backup`): ejecuta `pg_dump` en formato custom (comprimido) del esquema `public` hacia `BACKUP_DIR` (obligatorio y **fuera del repositorio**: el script se niega a guardar adentro), con archivo `tuhotel-AAAAMMDD-HHMMSS.dump` + manifiesto `.json` (tamaño y SHA-256). La conexión sale de `BACKUP_DATABASE_URL` (`.env.local`, nunca versionada): la contraseña viaja por variables libpq (`PGPASSWORD`), nunca en argumentos ni en la salida, y todo mensaje se redacta. Falla claro (exit 1, sin conectar) si falta `BACKUP_DATABASE_URL`, si falta `BACKUP_DIR`, si `BACKUP_DIR` está dentro del repo o si `pg_dump` no existe (admite `PG_BIN_DIR`).
- `.env.example`: variables `BACKUP_DATABASE_URL`/`BACKUP_DIR`/`PG_BIN_DIR` comentadas, sin valores.
- `.gitignore`: `backups/`, `*.dump`, `*.dump.json` (los `.env*` ya estaban cubiertos).
- `docs/RESPALDOS.md`: qué incluye (solo `public`) y qué no (`auth`/`storage`/`vault` y los archivos del Storage), instalación de herramientas, configuración, frecuencia (semanal y antes de cada migración), dónde guardar dos copias y cómo restaurar (incluida la secuencia verificada: recrear usuarios `auth` con los mismos ids **antes** de `pg_restore`, si no las FK a `auth.users` no se crean aunque los datos carguen).

**Verificación (hecho comprobado):**
- typecheck/lint OK; unitarias nuevas de los helpers puros (parseo de la cadena sin filtrar el valor, `PGPASSWORD` fuera de argv, nombre de archivo, guarda de carpeta fuera del repo, redacción): **8 passed**.
- `npm test`: unitarias **485/485** y DB **378/378** (en un primer intento la unitaria `no-mojibake` dio timeout de 5 s bajo carga de la verificación en segundo plano; al rerun, verde). El primer CI (Linux) detectó además rutas Windows hardcodeadas en un test de `isInsideDir`; corregido a rutas del host (`path.join`) en el mismo PR.
- Modos de falla probados: sin `BACKUP_DATABASE_URL`, sin `BACKUP_DIR` y con `BACKUP_DIR` dentro del repo → exit 1 con mensaje claro y sin conectar.
- Herramientas: en esta PC no había `pg_dump` y el instalador winget falló sin administrador (código 1); con autorización del responsable se instalaron las herramientas oficiales de PostgreSQL en scope de usuario vía Scoop (quedan documentadas ambas vías).
- **Respaldo y restauración reales:** se corrió el script contra la base vigente (inyectando `BACKUP_DATABASE_URL` desde `DATABASE_URL` sin imprimirla; un solo volcado): `tuhotel-20261215-230359.dump` (**1.317.603 bytes**, SHA-256 del manifiesto coincidente), conservado en `D:\Respaldos\tuhotel\` (fuera del repo). Restauración en un PostgreSQL local descartable (cluster temporal ya eliminado): los conteos de las **56 tablas de `public` coincidieron fila por fila** con el origen (hoteles 5, habitaciones 13, tarifas 97, reservas 268). `pg_restore` terminó con errores solo de creación de FK hacia `auth.users` (usuarios inexistentes en la base local vacía); con usuarios recreados antes, ese paso cierra (ver A-102).

**Pendiente de decisión:** mergear/publicar con la tanda en espera; cargar en `.env.local` los valores reales de `BACKUP_DATABASE_URL`/`BACKUP_DIR` para la rutina (la prueba los inyectó por entorno, sin escribirlos); definir el respaldo aparte de los archivos del Storage (buckets), que este volcado no cubre.

## 2026-12-15 — M2: cambios chicos parte A (buscadores, «← Panel», doble envío, traslado con buscador) (8.259)

**Contexto:** `PLAN_MUSE.md` paso M2, tras mergear por instrucción del responsable las seis tandas en espera (#156–#161, con conflictos solo en estos registros, resueltos conservando la numeración 8.253–8.258). `master` quedó en `bd20037`; **no se publicó** (el Worker sigue siendo el de la tanda 1). Rama `m2-cambios-chicos-a`, sin mergear ni publicar, sin migración.

**Cambios:**
1. **Texto blanco sobre blanco (buscadores):** `color-scheme: light` en `html` (regla separada: verificado que Tailwind/LightningCSS descartaba la declaración dentro de `:root` al quedarse solo con las variables), color de texto oscuro explícito (`text-stone-900` + fondo blanco) en el input del buscador global (Ctrl+K) y en el input por defecto de `SearchSelect`.
2. **«← Panel» del editor de sitio:** mismo estilo que los secundarios del toolbar (borde, fondo blanco, `h-8` en escritorio; `min-h-11` en teléfono), en las dos variantes (desktop «← Panel» y teléfono flecha con `aria-label`). `leaveToPanel` intacto.
3. **Doble clic al crear habitación:** el botón principal del pie del `SidePanel` se deshabilita mientras cualquier formulario del panel procesa (estado `submitting` del panel vía `onSubmitCapture`, rehabilitado al cambiar la ruta o a los 15 s) —equivalente a `useFormStatus` pero aplicable: el botón vive fuera del `<form>` (asociado por `form=`), donde ese hook no ve el envío—. En el servidor, `createRoom` (y `createRoomRange` ante la misma carrera) traducen la unicidad `23505` a «La habitación {código} ya estaba creada.» (y su par de rango), sin errores crudos.
4. **Traslado con buscador:** el `<select>` de habitación destino pasa a `SearchSelect` (`name="newRoomId"`, mismas habitaciones libres que ya calculaba el servidor —sin tocar esa lógica—, con el tipo como descripción/palabra clave para buscar por código o por tipo). Sin selección, valida el servidor («Elegí la habitación destino.», como ya hacía).

**Verificación:** typecheck/lint OK. `npm test`: unitarias **491/491**; DB **377/378** con el flake conocido de `guests_dedup` (aislada 6/6). E2E del área tocada, una vez por spec: `rooms-create` **1 passed** (nuevo: botón deshabilitado con la action demorada a propósito, alta única en DB, segundo intento con el mismo código → aviso claro sin `23505`; más color de texto del buscador global y del `SearchSelect` y `colorScheme` claro —sus corridas previas destaparon que el `color-scheme` en `:root` no llegaba al CSS compilado y un localizador ambiguo del propio test, corregidos—), `transfer-in-house` **1 passed** (destino elegido buscando por tipo), `editor` (test nuevo acotado) **1 passed** («← Panel» mide 32 px con borde en escritorio, ≥44 px en teléfono y vuelve al panel).

**Pendiente de decisión:** mergear este PR; publicar la tanda mergeada + M2 cuando el responsable lo pida (hoy `master` está mergeado pero el Worker publicado sigue siendo el anterior).

## 2026-12-15 — M3: encabezado reducido en el portal del huésped (8.260)

**Contexto:** `PLAN_MUSE.md` paso M3, tras mergear #162 por instrucción del responsable (`master` en `d50706a`, sin publicar). Rama `m3-encabezado-portal`, sin mergear ni publicar, sin migración.

**Cambios:**
- `layout.tsx` del sitio público arma además un encabezado reducido (mismo contenedor sticky: nombre del hotel como enlace al sitio + `LanguageSwitcher`, sin botón Reservar ni `SiteNav`) y lo pasa como `reducedHeader` al gate.
- `site-header-gate.tsx`: segmentos de huésped (`mi-estadia` y `checkin` —la ruta vieja que redirige a `mi-estadia#checkin`; el histórico «check-in» de la lista nunca fue ruta—) muestran siempre el reducido, aunque el hotel apague el encabezado de su sitio. Las demás páginas del sistema (`reservar`, `agenda`, `privacidad`) conservan el encabezado completo siempre; las del hotel siguen según `siteHeaderEnabled`.
- Portal `mi-estadia/[token]`: fuera el breadcrumb superior con el nombre del hotel (duplicaba la marca del encabezado, ahora reducido).

**Verificación:** typecheck/lint/build OK; `npm test` unitarias **491/491** y DB **378/378**. E2E `guest-portal-pages` **2 passed**: en el portal se afirma el banner reducido (un solo enlace —el nombre del hotel—, botones ES/EN visibles, sin enlace repetido en `main`), y que `/reservar` conserva el botón Reservar (encabezado completo); el resto del spec (pestañas, ancla `#checkin`, acompañante, idiomas) sigue igual.

**Pendiente de decisión:** mergear este PR; publicar `master` (hoy mergeado hasta M2, sin desplegar: el Worker vigente es el de la tanda 1) cuando se pida.

## 2026-12-15 — M4: archivar tarifa siempre visible (deshabilitado con explicación si está en uso) (8.261)

**Contexto:** `PLAN_MUSE.md` paso M4, partiendo del `master` con #160 ya mergeado (el aviso de reemplazo de tarifas no se toca). Rama `m4-archivar-tarifa` desde `master` (`fe80259`, incluye M3), sin mergear ni publicar, sin migración.

**Cambios:**
- Panel de la tarifa (zona destructiva): «Archivar esta tarifa» siempre visible. En uso → botón deshabilitado con «Está en uso en N tipos y M habitaciones: asigná otra tarifa antes» (singular/plural según el conteo; tipos = categorías con esa tarifa, habitaciones = conteo efectivo de siempre). Sin uso → el `ConfirmSubmit` de siempre. Baja lógica, sin tocar `archive_rate`.
- Lista de tarifas: la columna «Se aplica a» enlaza cada tipo (`Tipo X` → su edición en Tipos) y cada código de habitación (→ su edición en Habitaciones), para reasignar sin buscar a mano.
- `FilterTable` suma `plain` por columna (celda con enlaces propios sin envolver en el enlace de la fila): la primera versión anidaba `<a>` dentro del enlace estirado de la fila (HTML inválido y clics interceptados, destapado por la E2E); solo «Se aplica a» la usa.

**Verificación:** typecheck/lint/build OK (tras el arreglo de `FilterTable`); `npm test`: unitarias **491/491**; DB **377/378** con el flake conocido de `guests_dedup` (aislada 6/6). E2E `rates` **4 passed**: el test nuevo afirma el botón deshabilitado con «0 tipos y 1 habitación» estando en uso, el acceso directo desde la lista (clic en el código → panel de esa habitación), y que liberada la tarifa se archiva con confirmación quedando `archived_at` cargado; los tests previos (alta, reemplazo Paquete 27, fin de semana) siguen verdes.

**Pendiente de decisión:** mergear este PR; publicar `master` cuando se pida (sigue sin desplegarse desde la tanda 1).

## 2026-12-16 — M1b: el respaldo suma los datos de `auth` (archivo aparte) y la restauración es auth → public (8.262)

**Contexto:** tarea de solo lectura sobre la base remota (sin escribir nada en ella), pedida tras M1: sin usuarios de `auth` restaurados, `public` cargaba pero nadie podía ingresar y las FK a `auth.users` no se creaban (D-254/A-102). Rama `m1b-respaldo-auth` desde `master` (`d1e00a8`), sin mergear ni publicar, sin migración y sin E2E de pantalla (la evidencia es la restauración local de abajo).

**Cambios:**
- `scripts/backup-db.ts`: segundo volcado **solo datos** de `auth.users` y `auth.identities` en formato custom (`tuhotel-auth-AAAAMMDD-HHMMSS.dump`, misma marca de tiempo que el de `public`) con su propio manifiesto (tamaño/SHA-256, advertencia de sensibilidad). Ambos dumps van a `.tmp` y solo se renombran si salen bien los dos: si el rol no puede leer `auth` (o cualquier falla), sale con mensaje claro y **no queda ningún archivo**. Al terminar imprime el aviso de archivo sensible (hashes y datos personales: cifrado, nada público, no compartir).
- `docs/RESPALDOS.md`: alcance real (incluye datos de usuarios/identidades; siguen fuera MFA —re-inscripción tras restaurar—, sesiones y archivos del Storage), orden exacto de restauración (autor primero que `public`, en Supabase y en base local —incluido crear antes el esquema `auth` en una base pelada, que el volcado `--table` no crea solo—), procedimiento recomendado para respaldar el Storage sin implementarlo (inventario manual del panel o futuro script de servidor con clave de servicio solo en servidor), y prueba de restauración mensual en base descartable con borrado de temporales.

**Verificación (hecho comprobado):**
- typecheck/lint OK; unitarias de `backup-db` **9 passed** (nombres del par y tablas de `auth`); `npm test`: **492/492** unitarias, DB **377/378** con el flake conocido de `guests_dedup` (aislada 6/6).
- **Restauración completa en PostgreSQL local descartable** (cluster y volcados de prueba eliminados al terminar; el guión de prueba necesitó dos correcciones propias —log de `pg_ctl` compartido y crear el esquema `auth`— antes de la corrida limpia): respaldo real solo lectura (conteos origen: `auth.users` 14, `auth.identities` 14, hoteles 5, habitaciones 13, tarifas 105, reservas 268) con ambos manifiestos SHA-256 coincidentes (`public` 1.318.924 bytes; `auth` 5.460) y aviso sensible en pantalla. Restaurado **auth primero** (exit 0, conteos 14/14 idénticos) y **después `public`**: las **18 FK hacia `auth.users` se crearon** (cero errores de ese tipo; en M1 no se creaban) y las tablas clave de `public` coincidieron (5/13/105/268). El restore de `public` local solo reportó 2 errores ajenos a `auth` (el esquema `public` ya existía en la base recién creada, y 1 FK de `bookings` que ya fallaba igual en la prueba de M1).

**Pendiente de decisión:** mergear este PR; cargar en `.env.local` los valores reales de `BACKUP_DATABASE_URL`/`BACKUP_DIR` para la rutina (la prueba los inyectó por entorno, sin escribirlos) y ejecutar la primera prueba de restauración mensual agendada en la doc; el respaldo de buckets del Storage sigue como procedimiento manual hasta que se pida el script. Después sigue M5.

## 2026-12-16 — Diagnóstico solo lectura: la FK de `bookings` que falla al restaurar (8.263)

**Contexto:** pedido del responsable tras M1b —al restaurar, fallaba la creación de 1 FK de `bookings`—. Tarea de **solo lectura sobre la base** (conteos/catálogo y `pg_dump` de lectura para la reproducción local; nada se escribió en remoto) y sin cambios de código: solo este registro y `docs/RESPALDOS.md`. Rama `m1b-fk-bookings-diagnostico`, sin mergear ni publicar.

**Hecho comprobado:**
- La FK es **`bookings_guest_id_fkey`**: `public.bookings(guest_id)` → `public.guests(id)` `ON DELETE RESTRICT` (definición completa en el catálogo). Es 1 de las 3 FK de `bookings` (las otras —`created_by`→`auth.users`, `hotel_id`→`hotels`— no tienen huérfanas).
- Mensaje literal reproducido en la restauración local (PostgreSQL descartable, ya eliminado), además del `La orden era: ALTER TABLE ONLY public.bookings ADD CONSTRAINT bookings_guest_id_fkey …`:
  `ERROR: insert or update on table "bookings" violates foreign key constraint "bookings_guest_id_fkey"` · `DETALLE: Key (guest_id)=(e8b47baa-19e4-42c1-9da8-ba82d0e41558) is not present in table "guests".`
- **Hay huérfanas en el origen: 14 reservas** `cancelled` del hotel demo que referencian **7 `guest_id` inexistentes** (2 reservas por huésped; entradas/salidas ene-2027), sobre 268 reservas y 251 huéspedes en total. `guest_id` faltantes: `e17ea8d4…`, `259c523b…`, `2983bf41…`, `fc0cab88…`, `ea22ff27…`, `e8b47baa…`, `3d50ab10…` (ids completos en el informe al responsable). Las otras dos FK de `bookings` tienen 0 huérfanas.
- No es orden de restauración (la FK se crea al final, con `guests` ya cargada), ni extensión faltante, ni esquema ajeno: los datos de `public` cargan completos y solo falta esa constraint. La constraint figura **validada** (`convalidated=true`) pese a las huérfanas actuales.
- `docs/RESPALDOS.md` suma la excepción conocida con este diagnóstico y las opciones; typecheck/lint OK y `npm test` unitarias **492/492**, DB **377/378** con el flake conocido de `guests_dedup` (aislada 6/6; solo se tocaron docs).

**Supuesto:** que la FK esté validada con huérfanas presentes indica que esos huéspedes desaparecieron **después** de la validación eludiendo la enforced de la FK (p. ej. borrados con triggers deshabilitados en alguna limpieza/dedup); el mecanismo exacto no se determinó con consultas de solo lectura y no hace falta para decidir.

**Pregunta abierta / pendiente de decisión (sin corregir nada):** qué hacer con las 14 canceladas huérfanas — **A)** borrarlas tras revisar líneas/pagos asociados; **B)** recrear los 7 huéspedes faltantes mínimos; **C)** reapuntarlas a un huésped genérico del hotel; **D)** dejar el origen y aceptar esa FK ausente al restaurar (con la salida de emergencia de excluir la constraint del TOC hasta decidir). Hasta elegir, toda restauración reportará ese único error.

## 2026-12-16 — Diagnóstico solo lectura: cómo pudieron quedar huérfanos 7 huéspedes del demo (8.264)

**Contexto:** seguimiento de E.187 (las 14 canceladas huérfanas). Tarea de solo lectura (sin escribir en la base remota ni cambios de código; solo estos registros). Rama `diagnostico-huerfanas-guests` desde `master`, sin mergear ni publicar. Numeración suponiendo que #166 (8.263) se mergea primero.

**Hecho comprobado — inventario de todo lo que borra `guests` en el repo:**
- **App (producción): nada borra huéspedes.** En `src/` no hay ningún `.from("guests").delete()`; lo único es la fusión: `guests/actions.ts:168` llama `merge_guests`, que en `0067:102` **reasigna todas las reservas** del duplicado a la ficha principal (sin filtro de estado) y recién en `0067:112` borra el duplicado, en la misma transacción. La limpieza inicial de la propia migración hace lo mismo (`0067:42-43` reasigna, `:52` borra). Como la única FK hacia `guests` es `bookings_guest_id_fkey` (`0012:10`), ese camino **no puede** dejar huérfanas: si quedara alguna reserva sin reasignar, el `delete` final falla y se revierte todo. Ejecutable en cualquier hotel por quien tenga `guests.edit` (o admin global).
- **E2E (PostgREST contra el demo):** el `global-setup.ts:314-338` borra primero `booking_rooms` y `bookings` y después los huéspedes (orden correcto). Los `finally` de ~24 specs hacen `admin.from("guests").delete()` (p. ej. `guest-pin.spec.ts:155`, `guest-companions.spec.ts:133`, `reception.spec.ts:239`, `transfer-in-house.spec.ts:128`): vía PostgREST, la FK `RESTRICT` **impide** borrar un huésped con reservas (aunque estén canceladas) — el error se ignora y el huésped queda, no al revés —. `calendar-move.spec.ts:210-218` ni siquiera borra el huésped (cancela la reserva si el pago impide borrarla). Alcance: solo el hotel demo (`global-setup.ts:8` exige `demo-giraldilla`; credenciales demo en `e2e/helpers.ts:34-40`).
- **Tests DB locales:** `delete from public.guests …` en `afterAll` de `agenda_isolation:94`, `bookings:87`, `concurrency:41`, `guests:47`, `guests_dedup:92`, `hotel_today:46`, `room_occupancy:74`, `room_price_overrides:89`, `rules:104`, `web_booking:92` — solo contra el PostgreSQL embebido local (`vitest.db.config.mts` + su `global-setup`), nunca contra remoto, y tras borrar reservas/hotel.
- **`scripts/verify-staging.ts:120-127`:** borra primero las reservas QA y después los huéspedes QA (PostgREST, orden correcto); es una herramienta manual del operador contra el entorno configurado (staging demo).
- **Inexistente en todo el repo:** `session_replication_role`, `DISABLE TRIGGER` y `TRUNCATE` de tablas (grep en 0; lo único es el `revoke … truncate` de `audit_log` en `0002:171` y clases CSS `truncate`).
- **Las huérfanas mismas:** códigos `MOV-DBG1/2-<ts>` (12/12/2026 01:40–01:44 UTC, de a pares por huésped, sin líneas de habitación ni pagos). `MOV-DBG` **no existe en el repo ni en su historial** (`git log -S` vacío). Las `MOV-E2E` del spec vigente (`calendar-move.spec.ts:96-108`) sí tienen huésped existente — ese spec no borra huéspedes —.

**Flake de `guests_dedup` (reproducido):** corriendo `membership_roles.test.ts` + `guests_dedup.test.ts` juntos en la base local embebida, este último falla `23514 ≠ 42501` en `:258` (aislado pasa 6/6). Mecanismo en el código: ambos reutilizan el UUID `78787878-…` (`membership_roles:175` como `PLATFORM2`, al que pone `is_platform_admin=true` en `:179-181`; su `afterAll:79-84` borra perfiles solo de `[ADMIN, MULTI, MANAGER]`, **no** el de `PLATFORM2`); después, `createUser` de `guests_dedup:29-33` inserta el perfil `on conflict do nothing` y conserva el `true`. Así, `merge_guests` supera el chequeo de permiso (`0067:91-96`, vía `is_platform_admin()`) y corta en el de hoteles distintos (`:98-100`, `23514`). Es un problema de aislamiento entre tests locales (mismo UUID + limpieza incompleta; `pos_categories:12` también reutiliza el UUID): **no tiene relación con las huérfanas remotas** ni ejecuta contra remoto.

**Conclusión (supuesto fundado, sin comprobación de la sesión exacta):** ninguna vía de la app, de E2E por PostgREST, de tests locales ni de scripts puede dejar huérfanas — todas chocan con la FK o reasignan antes —. Lo único compatible con la evidencia (`MOV-DBG` fuera del repo, sin líneas, pares por huésped, huéspedes ausentes pese a la FK validada) es una **sesión SQL ad-hoc del 12/12 que insertó esas reservas con `guest_id` inventados o borró huéspedes con la FK deshabilitada** (`session_replication_role=replica` / triggers off, solo posible con SQL directo de superusuario). Impacto: **solo el demo** —sin impacto en hoteles reales por las vías de la app—.

**Recomendación (sin aplicar):** (1) decidir A–D de E.187 para las 14 (verificadas sin líneas ni pagos: la A es la más simple); (2) en el runbook mensual de restauración, sumar el conteo de huérfanas por FK como chequeo previo; (3) corregir el flake en una tarea aparte (UUID único para `PLATFORM2` o limpiar su perfil en el `afterAll`, y/o que `createUser` de `guests_dedup` fuerce `is_platform_admin=false`).

**Pendiente de decisión:** mergear este PR; elegir A–D (E.187) y si se agenda el arreglo del flake. Verificación: typecheck/lint OK (sin cambios de código); el par de tests DB reproducido arriba es la evidencia del flake.

## 2026-12-16 — Corrección autorizada: borradas las 14 reservas huérfanas del demo (opción A de E.187) (8.265)

**Contexto:** el responsable autorizó esta única corrección de datos en la base remota (sin publicar), limitada a las 14 canceladas huérfanas diagnosticadas en E.187/E.188 (códigos `MOV-DBG*`, sin líneas ni pagos). Rama `eliminar-huerfanas-bookings` desde `master`, sin mergear ni publicar. Numeración suponiendo que #166/#167 (8.263/8.264) se mergean primero. No se tocó código.

**Hecho comprobado (en este orden):**
1. **Respaldo previo completo:** `npm run db:backup` OK — `tuhotel-20261216-015509.dump` (**1.318.924 bytes**) y `tuhotel-auth-20261216-015509.dump` (**5.460 bytes**), ambos con manifiesto en `D:\Respaldos\tuhotel\` (solo nombres y tamaños verificados; sin contenido).
2. **Re-verificación de solo lectura:** las 14 por id exacto seguían siendo todas `cancelled`, del hotel demo, con `guest_id` inexistente, y el conjunto huérfano actual era exactamente esas 14. Dependientes en **0** en las 8 tablas con FK hacia `bookings` (`booking_rooms`, `payments`, `booking_charges`, `booking_guests`, `pos_sales`, `shift_notes`, `guest_portal_companions`, `room_charge_one_time_codes`). Total de reservas antes: **268**.
3. **Borrado en una sola transacción** por id exacto (filas bloqueadas `FOR UPDATE` durante el chequeo y el borrado): `rowCount = 14`, confirmado. Sin filtro amplio.
4. **Control posterior:** total de reservas **254**, ids restantes **0**, huérfanas **0** en las 3 FK de `bookings` (`created_by`, `guest_id`, `hotel_id`).
5. `docs/RESPALDOS.md`: la excepción de `bookings_guest_id_fkey` quedó marcada como resuelta (con la consulta de conteo de huérfanas para futuros restores).

**Decisión registrada (D-261):** «Sin SQL de escritura ad-hoc sobre producción; todo cambio de datos va por tarea autorizada, con respaldo previo».

**Pendiente:** mergear este PR de registros; la publicación sigue sin hacerse. Verificación de la rama: typecheck/lint y `npm test` en la corrida del PR (solo docs).

## 2026-12-16 — Tests DB: muertos los UUID compartidos que filtraban `is_platform_admin` (flake de `guests_dedup`, E.190)

**Contexto:** el flake conocido de la suite DB (pasaba aislado 6/6, fallaba en la corrida completa) ya reproducido en E.188 como contaminación entre archivos por UUID de usuario reutilizado. Tarea solo-tests (sin código de app ni base remota): rama `fix-flake-uuids-tests` desde `master`, sin mergear ni publicar. Numeración suponiendo que #166–#168 se mergean primero.

**Hecho comprobado (mecanismo):** `membership_roles.test.ts` creaba `PLATFORM2 = 78787878-…` **dentro del test** (`:175`), lo ponía `is_platform_admin=true` (`:179-181`) y su `afterAll` (`:79-84`) borraba perfiles solo de `[ADMIN, MULTI, MANAGER]` — nunca ese ni `ADMIN2` —. `guests_dedup` reutilizaba el mismo UUID como `HOUSEKEEPING` con perfil `on conflict do nothing` (`:29-33`), heredando el `true`: `merge_guests` salteaba el chequeo de permiso (`0067:91-96`) y cortaba en hoteles distintos (`23514` en vez del `42501` esperado en `guests_dedup:258`). Reproducido antes del arreglo corriendo `membership_roles` + `guests_dedup` juntos en la base local embebida (1 failed, `23514≠42501`).

**Cambios (solo `tests/db/`):**
- `membership_roles`: `PLATFORM2`/`ADMIN2` pasan a constantes del archivo con UUID **únicos** (`70000003-…` / se conserva `8989…`, sin uso en otro archivo) y el `afterAll` ahora también borra sus perfiles y usuarios `auth`.
- **UUID únicos por archivo** para toda víctima del mismo patrón (usuario no-platform con perfil `do nothing` cuyo UUID otro archivo pone `true`): `guests_dedup` (`HOUSEKEEPING`), `pos_categories` (`RECEP_A`, y también `ADMIN_A`/`ADMIN_B`), `assign_rate_rooms` (`ROOMS_EDITOR`, contra el platform `c111…` de `agenda_public`), `move_booking` (`ADMIN`, mismo origen), `category_own_price` (`ADMIN`, contra `b111…` de `agenda_contacts_video`/`agenda_events`), `rates` (`ADMIN`, contra `d111…` de `agenda_payments`), `rates_weekend` y `usd_alert` (`ADMIN`, contra `e111…` de `pos_point_restrictions`). Nuevos UUID `70000001…70000011…`, sin colisiones en el repo.
- **Revisados y dejados** (sin el problema): los grupos donde ambos archivos crean el perfil con `do update set is_platform_admin=excluded` en su `beforeAll` (se auto-restablecen en cada corrida: p. ej. platform `a111…` en `agenda_isolation`/`pos_qr_payments`, ambos `true` a propósito), los grupos ambos-`false` sin ningún setter `true` (`f111…`, `2222-6666…`), los UUID centinela `0000…`, y el fixture compartido `fixtures.ts` (upsert con el flag correcto en cada `buildFixture`).

**Verificación:** typecheck/lint OK. Trío `membership_roles` + `guests_dedup` + `pos_categories` en verde (17 passed). **`npm test` tres veces seguidas, todas en verde: 492 unitarias + 378 DB en cada corrida** (antes: 377/378 con el flake en la mayoría de las corridas).

**Pendiente de decisión:** mergear este PR (con #166–#168 antes, por la numeración de registros). Sin cambios de app ni de base.

## 2026-12-16 — M6: pantalla de extras en Tarifas + precios sin promo con extras en toda la presentación (8.269)

**Contexto:** `PLAN_MUSE.md` paso M6 más la corrección pedida sobre presentación de precios con extras, desde `master` con #170 mergeado. Rama `m6-extras-ui`, sin mergear ni publicar, **sin migración nueva** (la 0137 ya está aplicada en remoto).

**Cambios:**
- **Tarifas (UI de extras):** columna «Extras» en la lista (nombre, importe y modo por tarifa, o «Sin extras») y grupo «Extras» en el editor de la tarifa: alta (`create_rate_extra`), edición inline por `?extra=` (`update_rate_extra`, con `key` propia para remontar limpio al cambiar de formulario) y archivo con `ConfirmSubmit` (`archive_rate_extra`). Importe en pesos en pantalla → centavos en la base (`parseCents`), textos en español, mensajes de éxito/error conservando el panel abierto (redirect directo a la pestaña con `edit=`).
- **Presentación sin promo = normal + extras:** helper puro en `stay-price.ts` (`withoutPromoCents`/`promoSavingsCents`, con unitarias). Aplicado en: el tachado de la lista y del formulario de **reserva web** (`reservar/page.tsx` pasa a cotizar con la función singular `public_category_quote`, que trae los extras; el formulario usa las de la categoría elegida y las del action `quoteWebStay`), **«Nueva reserva» del panel** (`quoteNewBooking` suma `withoutPromoCents` y la pantalla tacha ese monto cuando hay promo) y el **arrastre del Calendario** (`stayPrice` acepta extras opcionales; `booking-drag` los pasa y `calendar-view` carga los extras activos por tarifa —con precio propio, cero—). `occupancy.ts` revisado: solo clasifica tramos, no calcula totales, no requirió cambios.
- **Tests:** unitarias nuevas de `stay-price` (helper con/sin promo y con/sin extras; `stayPrice` con extras por estadía/noche y sin tramo). E2E: en `rates.spec.ts`, CRUD de extras sobre tarifa de prueba (crear por estadía y por noche, editar importe, archivar con confirmación, verlos en la lista; la tarifa y sus extras se limpian al terminar). En `rates-occupancy.spec.ts`, «Nueva reserva» con una tarifa de prueba con extras creados por DB: lo mostrado ($1.500 = $1.000 de 2 noches + $100 estadía + $400 de limpieza) es lo cobrado en la reserva creada; selección de habitación con snapshot/limpiar/restaurar (patrón de `rates.spec.ts`) porque el demo ya no tiene habitaciones sin tarifa propia — el test preexistente del archivo queda *skipped* por su selección vieja, ajeno a este cambio —.

**Verificación:** typecheck/lint OK; `npm test`: unitarias **492/492** y DB **388/388**. E2E del área tocada: `rates.spec.ts` **5 passed** (la primera corrida destapó una carrera del propio test al editar —escribía antes de que montara el formulario de edición: se corrigió esperando el botón y acotando el selector, y los forms llevan `key` para remontar—) y el test nuevo del panel en `rates-occupancy` **1 passed** (+1 skipped preexistente).

**Pendiente de decisión:** mergear este PR (con #170 antes, por la numeración); recién ahí sigue M7 (detalle del cálculo). La publicación sigue sin hacerse.

## 2026-12-16 — M7: detalle del cálculo noche por noche en panel y web (8.270)

**Contexto:** `PLAN_MUSE.md` paso M7, desde `master` con #171 mergeado. Rama `m7-detalle-calculo`, sin mergear ni publicar, **sin migración** (la cotización existente manda: el total ni el sin-promo cambian, solo se muestran desglosados).

**Cambios:**
- `stay-price.ts`: `stayPrice` devuelve además `lines` (fecha, semana/fin de semana, personas, tramo usado y precio de esa noche sin extras) y sigue aceptando los extras como renglón aparte en el total. Sin tramo: `missingTier` con `lines` vacío (la presentación muestra el mensaje claro existente, no un error genérico).
- **Panel («Nueva reserva»):** `GuestsAndPrice` muestra «Detalle del precio» con una línea por noche (fecha dd/mm/aaaa, tipo de noche, personas y tramo cuando aplica), los extras por estadía/por noche ya multiplicados y el descuento de promo; la página pasa precios por habitación y la configuración de fin de semana. Con menores cargados se omiten solo las líneas nocturnas (el cálculo fino por edad es de la base; extras y descuento sí se muestran).
- **Web (lista y formulario):** la lista usa las claves i18n nuevas (`detallePrecio`, `entreSemana`, `finDeSemana`, `extrasPorEstadia`, `extrasPorNoche`, `descuentoPromo` en ES/EN) en un `<details>` con las líneas locales, los extras de la cotización y el descuento; con menores se muestran extras/descuento sin las líneas locales.
- El arrastre del Calendario no cambia de comportamiento (ya sumaba extras en la vista previa desde M6; las líneas nuevas no lo afectan).

**Verificación:** typecheck/lint OK; `npm test` unitarias **501/501** (nuevas de `stay-price`: viernes→domingo con 2 personas = 2 noches de fin de semana con persona extra incluida, domingo→domingo suma noche por noche, extras fuera de las líneas pero dentro del total, tramo/falta de tramo, y el helper de presentación con/sin promo y con/sin extras) y DB **388/388**. E2E solo del panel de reservas (`rates-occupancy.spec.ts`): el test de extras de M6 extendido **passed** — detalle visible con el tramo «1-2 pers.», extras por estadía y por noche, mensaje claro «La tarifa no tiene precio para esa cantidad de personas.» al pedir 5 con tramos hasta 4, y lo mostrado = lo cobrado ($1.500)—; el test preexistente del archivo sigue *skipped* por su selección de habitación (ajeno a M7). La web no se corrió en E2E por instrucción del paso (solo panel); su cálculo comparte `stayPrice` y el helper con unitarias.

**Pendiente de decisión:** mergear este PR; publicar cuando se pida. Sigue M8 en el orden del plan.

## 2026-12-16 — M8: asignación automática de habitación en «Nueva reserva» (8.271)

**Contexto:** `PLAN_MUSE.md` paso M8, desde `master` con #172 mergeado (sin publicar). Rama `m8-asignacion-automatica`, sin mergear ni publicar, **sin migración** (no hizo falta: la protección anti-carrera ya existe en la base).

**Cambios:**
- **UI (`room-list.tsx` + página):** modo de elección por radios — «Asignar automáticamente» (default manual intacto) con buscador de tipo (`SearchSelect`, tipos con habitaciones activas) y la nota de la regla; el modo manual conserva la lista actual (buscador, deshabilitadas con motivo). `roomMode`/`categoryId` viajan en el form y se preservan en el flujo de duplicados.
- **Resolver (servidor, `bookings/actions.ts`):** disponibilidad con el mismo criterio que `getRoomAvailability` (reservas pendientes/confirmadas solapadas + bloqueos, vía cliente de servicio filtrando por hotel), cotización de cada libre con `panel_booking_quote` (una habitación, por personas) y elección pura `pickCheapestFreeRoom` en `room-availability.ts` (menor total; a igual precio, menor `sort_order` y luego código; sin precio cotizable no se asigna). El precio propio se respeta solo (entra en la cotización como otra habitación más).
- **Carrera:** la restricción de exclusión de `booking_rooms` rechaza la segunda inserción simultánea (23P01/40P01); al crear, el servidor reintenta con la siguiente habitación libre más barata (la RPC `create_booking` es atómica por intento) y recién ahí declara «sin libres». Sin libres: mensaje claro («No hay habitaciones libres de ese tipo para esas fechas.»), tanto en la cotización en vivo como al crear. La reserva se puede mover después, como siempre.
- **Cotización en vivo:** con el modo automático, `quoteNewBooking` resuelve la habitación que se asignaría y la pantalla avisa «Asignación automática: habitación {código}» (el precio mostrado es el de esa habitación).

**Verificación:** typecheck/lint OK; `npm test`: unitarias **504/504** (selector: más barata, empate por orden/código, salta ocupadas y sin precio) y DB **391/391** (suite nueva `auto_assign_room`: totales por habitación con empate y precio propio, conjunto elegible vacío con todo ocupado/bloqueado, y carrera de inserciones solapadas con un solo ganador — la misma garantía que ya cubre `concurrency.test.ts`). E2E solo del panel de reservas (`rates-occupancy.spec.ts`): test nuevo **passed** — con una habitación de precio propio caro y otra con tarifa de prueba barata, la automática asignó la barata, lo mostrado ($400) es lo cobrado, y bloqueando todas las demás del tipo aparece el mensaje sin libres — (la primera corrida destapó que el tipo tenía más de 2 habitaciones y el test bloqueaba solo una; corregido). El test preexistente del archivo sigue *skipped* por su selección de habitación, ajeno a M8.

**Pendiente de decisión:** mergear este PR; publicar cuando se pida (la publicación sigue sin hacerse desde la tanda 1).

## 2026-12-16 — M5: extras de tarifa, parte 1 — tabla, RPCs y cotización (migración 0137, sin UI) (8.267)

**Contexto:** `PLAN_MUSE.md` paso M5, desde cero según M0 (sin trabajo reutilizable de extras). Rama `m5-extras-db-calculo` desde `master` (`6ea8449`, con #166–#169 ya mergeados), sin mergear ni publicar. **La migración 0137 está probada solo en la base local embebida: NO se aplicó en la remota** y espera OK expreso para eso. Sin UI en este paso.

**Cambios (migración `0137_rate_extras.sql`, aditiva):**
- Tabla `rate_extras`: `hotel_id` (FK hotels), `rate_id` con FK compuesta al mismo hotel (`rates(id, hotel_id)`), `name` 2–80, `amount_cents` ≥ 0 en centavos + `currency char(3)` (foto de la moneda de la tarifa al crear), `mode` `per_stay`/`per_night`, `archived_at` (baja lógica), `created_by`/timestamps. Único índice activo por `(rate_id, lower(name))`. RLS: lectura para miembros con `rates.view` (mismo criterio que `rates`); sin policies de escritura directa.
- RPCs con `rates.edit` + auditoría sin datos personales (`create_rate_extra` —devuelve id, moneda desde la tarifa—, `update_rate_extra` —antes/después—, `archive_rate_extra`), espejo de `create_rate`/`set_rate_pricing`.
- `room_stay_extras_quote(room, in, out)`: renglones por extra activo de la tarifa efectiva (propia o del tipo; habitación con precio propio = sin extras), `per_stay` una vez y `per_night` × noches. Es la única fuente del detalle.
- Cotización única: `room_stay_quote_people` recreada con dos columnas nuevas al final (`extras_per_stay_cents`, `extras_per_night_cents` ya multiplicado), incluidas en `total_cents` y **fuera de `normal_cents`** (la promo descuenta solo lo nocturno; los extras van enteros, también con paquete). `room_stay_quote` (6 columnas), `panel_booking_quote` y `public_category_quote` (columnas de extras agregadas) recreadas en el mismo orden; `room_stay_price` sin cambio de firma (su total ahora incluye extras). Sin extras cargados, todo cotiza igual que antes; las reservas hechas conservan su total guardado (no se recalcula nada).
- Tests: `tests/db/rate_extras.test.ts` (10) y ajuste de la expectativa de forma en `promos.test.ts` (la única que comparaba el objeto exacto de `room_stay_quote`).

**Verificación:** typecheck/lint OK. `npm test`: unitarias **492/492** (sin cambios TS: la lógica nueva es SQL) y DB **388/388** en verde, incluida la suite nueva: 1 y 3 noches con ambos modos, detalle por renglón, panel y web con los mismos totales, precio propio sin extras, tarifa propia con solo sus extras, snapshot de reserva intacto tras cargar extras, duplicado/modo/importe inválidos, permisos (sin `rates.edit` → 42501; otro hotel no lee), edición y archivo con recreación del nombre, y promo del 10% que no descuenta extras (total 759000 = 9000 + 750000 la primera noche).

**Pendiente de decisión:** autorizar la aplicación de la 0137 en la base remota (recién ahí el cálculo nuevo rige en producción) y mergear este PR; después sigue M6 (pantalla de extras en Tarifas).

## 2026-12-16 — Migración 0137 aplicada en remoto con salvaguardas (8.268)

**Contexto:** autorización acotada del responsable para aplicar la 0137 (sobre la rama del PR #170, sin mergear ni publicar). Secuencia: (1) en la rama, revocado el `EXECUTE` de `room_stay_extras_quote` para `anon`/`authenticated` (solo la invoca `room_stay_quote_people`, security definer; el test nuevo afirma el `42501` al llamarla como authenticated) con typecheck/lint/`npm test` en verde (492 + 388) y subido al PR; (2) respaldo completo; (3) cotizaciones de control pre-aplicación; (4) aplicación; (5) verificación posterior. Nada más se tocó.

**Evidencia:**
- **Respaldo previo:** `tuhotel-20261216-024909.dump` (**1.317.747 bytes**) y `tuhotel-auth-20261216-024909.dump` (**5.460 bytes**), ambos con manifiesto en `D:\Respaldos\tuhotel\`.
- **Control previo (solo lectura, 3 estadías del demo, 2 adultos):** hab. 101 del 27 al 30/12/2026 (entre semana; la cotización ya traía la promo «Promo 2»: total 25.000.000, normal 6.000.000), hab. 102 del 24 al 26/12/2026 (con fin de semana: 4.000.000 en ambos), hab. 103 del 13 al 15/01/2027 (sin promo disponible en 120 días para esa habitación: 4.000.000 en ambos). Antes de aplicar se confirmó que la **única** migración pendiente en remoto era la 0137 (136 aplicadas).
- **Aplicación:** `npm run db:migrate` el **16/12/2026 a las 02:51:27–02:51:31 (-03:00)**: «Migraciones aplicadas (1): 0137_rate_extras.sql», exit 0, sin reintentos.
- **Verificación posterior en remoto:** existe `rate_extras` con sus 11 columnas; `room_stay_quote_people`, `panel_booking_quote` y `public_category_quote` devuelven las columnas de extras; `room_stay_extras_quote` existe y `has_function_privilege` confirma EXECUTE **false** para `anon` y `authenticated`. Las 3 cotizaciones repetidas dieron **total y normal idénticos** a los de control, promo igual (`Promo 2` en la primera) y extras en 0; total de reservas sin cambios (254).

**Pendiente:** el OK del responsable para mergear el PR #170 (este registro va en la misma rama); publicar recién cuando se pida. Con la 0137 aplicada, M6 (pantalla de extras) puede apoyarse en las RPCs de esta migración.

## 2026-12-16 — M9 paso 1 (solo lectura): auditoría de prioridades de promos y diagnóstico de «Promo 2» (8.272)

**Contexto:** `PLAN_MUSE.md` paso M9, paso 1 únicamente (contar y mostrar; el paso 2 —migración a la escala 0–10— espera OK expreso). Solo lectura sobre la base: script nuevo `scripts/audit-promo-priorities.ts` (`npm run audit:promos`) + consultas de diagnóstico. Rama `m9-auditoria-promos` desde `master` con #173 mergeado, sin mergear ni publicar.

**Hecho comprobado:**
- **En toda la base hay 1 sola promo activa:** la del demo (`demo-giraldilla`), prioridad **0** (dentro de rango). Por hotel (activas): demo 1, y 0 en `demo-otro-hotel`, `lagiraldilla`, `prueba` y `prueba2`. Totales: <0 = 0, >10 = 0, pares que pierden distinción al clampear a 0–10 = 0, pares cuyo ganador cambiaría = 0. **El paso 2 no tiene nada que clampear hoy.**
- **Promos del demo:** 1 activa y 55 archivadas (restos de tests `QA Promo …`, todas descuento 10% con prioridad 0, ya archivadas). La única activa es **«Promo 2»**: paquete de **3 noches por $250.000** (`package_price_cents` 25.000.000), `extra_at_rate`, prioridad 0, sin vigencia acotada ni mínimo de noches, base `stay`, sin restricción por tarifa.
- **«Promo 2» es un error de carga, no un error de cálculo:** la hab. 101 cotiza $20.000/noche por tramo 1–2 personas (normal de 3 noches con 2 adultos = $60.000); el paquete sale $250.000 (4,2×) y la cotización lo aplica tal cual (1 noche $20.000 sin promo, 2 noches $40.000, 3 noches $250.000, 4 noches $270.000 = paquete + 1 noche suelta). Un precio de paquete pensado como promoción no puede costar más que el doble del precio regular de las mismas noches; lo cargado es incompatible con cualquier intención promocional razonable (no se confirma el valor que se quiso cargar).
- El cálculo en sí es fiel a lo configurado: un paquete cobra su precio fijo por las noches cubiertas más los adicionales por persona (acá $0 en el tramo 1–2), sin comparar contra el precio normal.

**Supuesto:** los «pares que hoy se distinguen solo por valores >10» se contaron a nivel par de promos del mismo hotel sin filtrar por solapamiento de fechas/tarifas (el solapamiento real depende de cada estadía); con una sola promo activa en toda la base el conteo es 0 bajo cualquier definición razonable.

**Pendiente de decisión (paso 2, detenido):** con OK del responsable — migración que clampee prioridades fuera de 0–10 **fallando** (no recortando en silencio) si surgieran empates nuevos, `CHECK 0–10`, y UI con mínimo 0 / máximo 10 + ayudas. Aparte, la corrección de «Promo 2» en el demo queda para otra autorización (no se tocó nada). Verificación: typecheck/lint de la rama; el script corre en solo lectura (SELECT) contra la base configurada.

## 2026-12-16 — M9 paso 2: migración 0138 aplicada en remoto (prioridad 0–10) + UI (8.273)

**Contexto:** paso 2 autorizado por el responsable, sobre esta misma rama del PR #174 (sin mergear ni publicar). Secuencia de salvaguardas cumplida en orden: arreglo y verificación local → respaldo → conteo previo → aplicación → verificación posterior.

**Cambios:**
- **Migración `0138_promo_priority_range.sql`:** pre-chequeos que **fallan con mensaje claro sin tocar datos** si hubiera valores fuera de rango o pares de promos activas que empatarían al clampear; recién entonces `CHECK (priority between 0 and 10)` en `promos`. `save_promo` recreada idéntica a la 0119 más la validación de rango con el mensaje «La prioridad va de 0 a 10». Sin `UPDATE` de datos en la migración.
- **UI (`promo-fields.tsx` + `rates/promos/actions.ts`):** input de prioridad `min=0 max=10`, ayuda «De 0 a 10. Si aplican dos promos, gana la de mayor prioridad» y validación en el servidor con el mismo mensaje exacto antes de la RPC.
- **Tests:** DB en `promos.test.ts` (límites 0 y 10 aceptados; 11 y −1 rechazados por la RPC y por el `CHECK`, incluso en update e insert archivado) y E2E de la pantalla de promos (ayuda visible, 10 se guarda, 11 queda fuera de rango sin tocar la promo guardada; promos de prueba archivadas al terminar).

**Evidencia:** typecheck/lint OK; `npm test` unitarias **504/504** y DB **392/392** (con la 0138 aplicada desde cero en la base local embebida); E2E `promos` **2 passed** contra el remoto todavía sin la migración (la validación de pantalla/servidor TS ya regía). **Respaldo previo:** par `tuhotel-20261216-044813` (`public` 1.337.397 bytes + `auth` 5.450 bytes, manifiestos verificados). **Conteo previo:** única pendiente la 0138; 58 promos en total (57 prioridad 0 —56 previas más la del E2E recién archivada— y 1 archivada en 10), 1 activa. **Aplicación:** `db:migrate` el **16/12/2026 04:50:07–04:50:11 (-03:00)**, 1 migración, exit 0. **Verificación posterior:** constraint `promos_priority_range` presente (`CHECK priority 0..10`); conteo y prioridades **idénticos** (58 total, suma 10, 1 activa; distribución 0×57 + 10×1) y auditoría repetida sin cambios.

**Pendiente:** el OK para mergear el PR #170…(#174) y publicar cuando se pida; la corrección de «Promo 2» sigue sin aplicar (no era parte de esta autorización).

## 2026-12-16 — Verificación pre-publicación: suite E2E completa una sola vez (8.274)

**Contexto:** corrida única de `npm run test:e2e` sobre `master` (`0720280`, verificado actualizado en local y limpio salvo `docs/` sin versionar preexistentes), sin publicar ni desplegar, sin cambios de código. **138 migraciones aplicadas en remoto, 0 pendientes.** Respaldo previo: par `tuhotel-20261216-050154` (`public` 1.336.989 bytes + `auth` 5.450 bytes, manifiestos verificados).

**Resultado: 105 passed, 4 failed, 3 skipped** (112 tests, 30,9 min, una sola corrida; no se repitió ninguna):
- **Skipped (conocidos):** `rates-occupancy` principal (su selección exige una habitación sin tarifa propia y el demo ya no tiene ninguna: el incidente de diciembre les asignó tarifa a todas), `mp-connect` (entorno) y `panel` recepción-sin-configuración (credencial opcional ausente).
- **Fallados:**
  1. `calendar.spec` «clic y arrastre en celdas libres precargan la reserva nueva» — el arrastre no llega a «Nueva reserva» en 60 s de reintentos; compatible con el flake de timing/hidratación ya documentado en el propio spec (E.150), sin cambios de M6–M9 en el manejo del arrastre: **nuevo en esta corrida, no atribuido**.
  2. `lodging.spec` «Doble $100.000/$130.000 y la 102 con precio propio» — `sibling` null al buscar otra habitación del tipo sin tarifa propia: **misma causa conocida** que el skip de `rates-occupancy` (estado del demo).
  3. `rooms-rate.spec` «elegir Otra tarifa…» — habitación buscada con `rate_id` nulo inexistente (`room!.id`): **misma causa conocida**.
  4. `team.spec` «pestañas Personas · Roles…» — tras «Sí, eliminar», el usuario sigue visible (2 apariciones del email) y el botón quedó en «Eliminando.»; sin cambios recientes en equipo: **nuevo en esta corrida, compatible con lentitud/flake de timing**, a confirmar con una corrida aislada autorizada.

**Demo después de la suite (conteos antes → después, sin corregir nada):** habitaciones 7→7 (código QA 0→0), bloqueos QA 0→0, promos activas 1→1 (QA activas 0→0), tarifas QA activas **2→3** (las `QA Auto *` de las corridas del test de M8: su `finally` borra la tarifa antes de deslinkar la habitación y el borrado falla en silencio — hallazgo de limpieza del test, no de la app), reservas QA/MOV activas 27→27 y canceladas 59→60, huéspedes QA 238→240 (incluye el usuario que el test de equipo no logró eliminar). Nada de esto se corrigió, por instrucción.

## 2026-12-16 — Re-corridas aisladas, archivo de tarifas QA Auto y arreglo de la limpieza del test de M8 (8.275)

**Contexto:** seguimiento de la verificación pre-publicación (8.274, PR #175): re-correr aislados los dos fallos no atribuidos, corregir solo la limpieza del test de M8 y archivar las tarifas QA que la suite dejó activas. Sin publicar ni desplegar, sin tocar código de la app ni la base salvo lo autorizado abajo.

**Hecho comprobado:**
- **Re-corridas aisladas (una vez cada una):** `calendar` «clic y arrastre…» **passed** y `team` «pestañas Personas · Roles…» **passed**. Ambos fallos de la suite completa no se reprodujeron aislados: quedan como flakes de contexto/timing de la corrida completa (el de equipo no llegó a necesitar la revisión de membresía en base). No se repitió nada más.
- **Tarifas QA Auto archivadas (autorizado, baja lógica):** antes del borrado lógico se listaron 3 activas del demo — `QA Auto 1797404341165`, `QA Auto 1797404455604`, `QA Auto 1797409542869` — todas coincidentes con el patrón «QA Auto *», sin habitaciones, categorías ni extras que las usaran. Se archivaron por id exacto en una transacción (3 filas); verificación posterior: **0 activas** «QA Auto *». Ninguna otra tarifa se tocó.
- **Arreglo de la limpieza del test de M8 (`rates-occupancy.spec.ts`):** el `finally` borraba la tarifa de prueba **antes** de deslinkar la habitación, el borrado fallaba por FK y supabase-js lo perdía en silencio (así quedaron las 3 de arriba, una por corrida). Ahora deslinka/restaura las habitaciones primero, después borra la tarifa verificando `error` y `deleted.length === 1` (falla visible si no puede). Verificado corriendo el test de M8 una vez: **passed** y el conteo de tarifas QA Auto activas quedó en **0** (la creada en esa corrida fue borrada por el arreglo). typecheck/lint OK.

**Pendiente de decisión:** mergear este PR (con #175 antes, por la numeración); la publicación sigue sin hacerse. Los flakes de suite completa de `calendar`/`team` quedan como conocidos a vigilar en la próxima corrida completa autorizada.

## 2026-12-16 — Publicación desde `master` (Worker `811c00ac…`)

**Contexto:** publicación autorizada por el responsable, y solo eso (sin cambios de código en este paso).

**Hecho comprobado:**
- **Previo:** `master` local actualizado con `origin/master` y limpio (commit `78f0ae1`); base remota con **138 migraciones aplicadas y 0 pendientes** (confirmado por catálogo antes de publicar). La versión vigente hasta este momento era la **`33fa5960-6335-43db-9ae4-7210e57bcb0e`** (100%, según `wrangler deployments list`): queda anotada como punto de vuelta por si hace falta revertir.
- **Publicación:** `npm run deploy:cloudflare` desde `master` el **16/12/2026, 06:15:40–06:20:41 (-03:00)**, exit 0. **Nueva versión del Worker: `811c00ac-a451-4737-ae15-fff94e40dd7e`** (plataforma-tuhotel, dominios `tuhotel.app` y `*.tuhotel.app`, cron diario de MP).
- **Smoke por HTTP (solo códigos):** `GET /login` → **200**; `GET /h/demo-giraldilla` → **200**; `GET /` → 307 a `/login` (esperado).

**Pendiente:** nada de esta publicación; el registro va en rama de docs sin mergear hasta OK. La suite E2E completa previa (8.274) y los flakes/actions anotadas ahí siguen como estado conocido.

## 2026-12-16 — M10: plantillas propias del sitio por hotel (migración 0139 aplicada en remoto) (8.277)

**Contexto:** paso M10 del plan (plantillas propias del sitio, máximo 3 por hotel). Código en la rama `m10-plantillas-propia`, **sin mergear y sin publicar** (el Worker vigente `811c00ac…` no incluye M10). La migración 0139 se aplicó en la base remota con autorización expresa del responsable y respaldo previo, porque la E2E del editor corre contra esa base.

**Hecho comprobado:**
- **Funcionalidad:** el selector «Plantillas» del editor suma «Mis plantillas»: guardar el borrador actual con nombre de 2 a 80 caracteres (máximo 3 por hotel; al guardar la cuarta se elimina la más antigua en la misma operación), restaurar con confirmación reemplazando el **borrador** con copia de deshacer (Ctrl+Z) y sin publicar nunca, y borrar con confirmación sin tocar el borrador.
- **Base (0139):** tabla `website_saved_templates` (`hotel_id`, `name`, `content`, `created_by`, `created_at`), RLS de lectura solo para miembros con `website.edit`, RPCs `create_website_template`/`delete_website_template` auditadas sin el contenido (solo nombre e ids). Respaldo previo verificado por SHA-256: par `tuhotel-20261216-071518` (`public` 1.344.902 bytes + `auth` 5.446 bytes). Aplicada el 16/12/2026 (07:18 -03:00); verificación por catálogo: **139 migraciones aplicadas**, tabla con RLS activa, policy de SELECT y las 2 funciones presentes.
- **Servidor:** las acciones (`template-actions.ts`) exigen `website.edit` y validan el contenido con `websiteContentSchema` antes de llamar a la RPC (mismo patrón de mensajes que `website/actions.ts`); la página del editor valida cada contenido al leerlo y descarta las filas malformadas (defensa en profundidad ante una RPC llamada por fuera de la pantalla).
- **Pruebas:** `tests/db/website_saved_templates.test.ts` 5 passed en local (límite de 3 con reemplazo de la más antigua, aislamiento y permisos, validaciones, auditoría sin contenido, borrado); `npm test` completo: unitarias **504 passed** y DB **397 passed** (62 archivos, la 0139 incluida en el setup); typecheck y lint OK; build OK; E2E del editor «M10: guardar mi plantilla, restaurarla (con deshacer) y borrarla» **passed** (1 test). Residuo en el demo tras la E2E: **0 plantillas guardadas**.

**Pendiente:** mergear este PR cuando el responsable lo pida; publicar después también con pedido expreso (al publicar ya no quedan migraciones pendientes: la base quedó en 139 aplicadas y 0 pendientes).

## 2026-12-16 — M11: respaldo de datos del hotel desde la app (migración 0140 aplicada en remoto) (8.278)

**Contexto:** último paso del plan (M11). Código en la rama `m11-respaldo-hotel`, **sin mergear y sin publicar** (el Worker vigente `811c00ac…` no incluye M11). La migración 0140 se aplicó en la base remota con autorización expresa y respaldo previo, porque la E2E corre contra esa base.

**Hecho comprobado:**
- **Permiso y auditoría (0140):** permiso propio nuevo `backup.download` (no se reusa `settings.manage`), otorgado solo a los roles `hotel_admin` (plantilla y copias por hotel; verificado en remoto: 1 plantilla + 5 copias, incluido el demo). La RPC `request_hotel_backup` verifica el permiso o el admin global y audita el acto (`export`/`hotel_backup`, detalle solo con formato y versión, sin contenido) con la sesión del usuario.
- **Descarga:** botón «Descargar respaldo de mis datos» en Configuración (pestaña General, con aviso de datos personales; sin el permiso se muestra quién sí puede) y espejo en `/admin/hoteles/[id]`. La ruta `GET /api/hotels/[hotelId]/backup` autoriza, audita y streamea un JSON armado por partes (páginas de 1000 filas con orden estable) con: configuración (incluye el portal, que vive en `settings`), dominios, tipos y habitaciones, tarifas con ocupación y extras, promos, restricciones y bandas de edad, reservas con habitaciones y huéspedes de check-in, huéspedes, cuentas de pago, pagos, cargos y códigos, acompañantes, bloqueos, mantenimiento, novedades, POS completo (puntos, categorías, productos, cuentas, ventas y detalle), sitio, plantillas propias del sitio y la lista de archivos del hotel (bucket `website` bajo el prefijo del hotel, con URL pública). Secretos redactados en todos los niveles (tokens y clave de Mercado Pago —guardados en texto plano en `hotel_payment_accounts`—, PINs/hashes de cargo, tokens de check-in y de portal, IPs). Fuera del respaldo, deliberadamente: `audit_log`, equipo/membresías, `notifications`, escaneos de recepción, intentos del portal, estados OAuth efímeros y la agenda de plataforma.
- **Base:** respaldo previo verificado por SHA-256, par `tuhotel-20261216-075413` (`public` 1.353.319 bytes + `auth` 5.449 bytes). Migración 0140 aplicada el 16/12/2026 (07:55 -03:00); verificación por catálogo: **140 aplicadas, 0 pendientes**, permiso y RPC presentes y otorgamiento correcto.
- **Pruebas:** unitarias nuevas del armado (paginación con 2.500 filas, redacción anidada, JSON válido con secciones vacías) 3 passed; de DB nuevas (solo `hotel_admin` tiene el permiso; la RPC audita a administrador y a admin global y rechaza a recepción y a otro hotel con 42501) 2 passed; `npm test` completo: unitarias **507 passed** y DB **399 passed**; typecheck/lint/build OK; E2E `backup.spec.ts`: dueño (JSON del demo, aislamiento por `hotel_id`, secretos redactados, archivos del prefijo propio) y espejo /admin **passed**, recepción **skipped** (credencial opcional ausente en el entorno; su matriz de rechazo quedó cubierta por los tests de DB).

**Pendiente:** mergear este PR cuando el responsable lo pida; publicar después también con pedido expreso (al publicar ya no quedan migraciones pendientes: la base quedó en 140 aplicadas y 0 pendientes). Con esto, los pasos M0–M11 del plan quedan implementados.

## 2026-12-16 — Auditoría de solo lectura del respaldo M11: redacción y límite de subconsultas (8.279)

**Contexto:** tarea de solo lectura pedida por el responsable (sin cambios de código, sin escrituras en la base, sin publicar): revisar qué redacta `scrubBackupValue` por tabla de `BACKUP_SECTIONS` y cuántas subconsultas hace la ruta en el peor caso. Solo se leyeron el catálogo (`information_schema`), los nombres de claves dentro de `hotels.settings` del demo (nunca valores), el código/migraciones que guardan cada valor y la configuración de Workers. Este registro va en la misma rama del PR #179.

**Hecho comprobado:**
- **Redacción por sección:** solo 5 de las 31 secciones redactan columnas: `reservas`/`bookings` (`ip_address`, `checkin_token`, `charge_pin_hash`, `charge_pin_failed_attempts`, `charge_pin_locked_at`, `charge_pin_pending`, `charge_pin_pending_at`), `cuentas_pago`/`hotel_payment_accounts` (`access_token`, `webhook_secret`, `access_token_secret_id`, `webhook_secret_secret_id`, `refresh_token_secret_id`, `token_expires_at`), `codigos_cargo` (`code_hash`), `acompanantes` (`token`) y `cuentas_pago_pos` (`pos_payment_accounts`: los dos `*_secret_id`). Todas las demás secciones: ninguna columna redactada.
- **No redactadas con nombre sospechoso:** `bookings.code`, `rooms.code`, `room_categories.code`, `pos_sales.booking_code`/`room_code` — localizadores y etiquetas de habitación en claro, sin carácter de credencial (el `code` de la reserva es el código visible de la estadía; solo identifica, la puerta del portal es el PIN/el token). `booking_charges.one_time_code_id` — uuid de referencia a la fila del código, no el código. `hotel_domains.verification` — token TXT de verificación de dominio en claro (y público en el DNS mientras verifica). `hotels.settings.wifi_password` — la única clave de settings con forma de secreto: guarda la contraseña del wifi del hotel **en claro** dentro del JSON de settings y **no se redacta** (decisión de diseño de M11: es configuración visible para quien administra el hotel; en el demo no está seteada). En las claves reales de `settings` del demo no aparece ninguna clave sospechosa sin redactar; la única redactada allí es `pos_charge_requires_pin` (un booleano: falso positivo inocuo de la regex). Las claves de contenido del sitio (demo) son las del lienzo (`type`, `text`, `url`, `alt`, …): ninguna credencial.
- **Cómo se guarda cada valor sensible:** `code_hash` = solo `sha256(id:code)` y `charge_pin_hash` = solo `sha256(id:pin)` (0135): en el respaldo quedan como hash redactado y en la base nunca existió el claro. `bookings.checkin_token` (uuid) y `guest_portal_companions.token` (hex aleatorio) se guardan **en claro** como credenciales de enlace (comparación por igualdad), pero salen redactados. `hotel_payment_accounts.access_token`/`webhook_secret` también son texto plano en la base (redactados en el respaldo); los `*_secret_id` son referencias a filas del vault, no el secreto.
- **Subconsultas:** por sección se hace `max(1, ceil(filas/1000) + (1 si el total es múltiplo exacto de 1000))` pedidos. Hotel chico: ≈38 (31 secciones × 1 + archivos + sesión/auditoría). Peor caso modelado (5.000 reservas → 6, 10.000 huéspedes → 11, 10.000 huéspedes de check-in → 11, 6.000 líneas de reserva → 7, 7.500 pagos → 8, 5.000 cargos → 6, POS y resto proporcionales, 200 archivos → ~3 listados): **≈93 en total** (85 de tablas + ~3 de archivos + 5 de sesión/auditoría/consulta del hotel). El plan desplegado es **Workers Paid** (contratado el 11/12/2026; `wrangler.jsonc` lo declara con CPU de 60 s y sin `limits.subrequests`), cuyo límite vigente es **10.000 subconsultas por invocación** (default desde feb/2026; antes 1.000). El peor caso modelado está ~100× por debajo del límite actual y ~10× por debajo del anterior: **no hace falta cambiar nada**. Contingencia si algún día hicieran falta >10.000 páginas (~10 millones de filas): subir `limits.subrequests` en `wrangler.jsonc` (configurable hasta 10M en Paid) o generar el archivo con un job previo a Storage; no implementado.

**Pendiente:** nada implementado (tarea de solo lectura). Si el responsable quiere mínimo privilegio en el archivo, en tarea separada se puede redactar también `wifi_password` y `verification`.

## 2026-12-16 — Verificación pre-publicación (M10+M11): suite E2E completa una sola vez (8.280)

**Contexto:** verificación pedida por el responsable antes de publicar M10+M11. Sin publicar ni desplegar, sin cambios de código. La suite corrió sobre `master` actualizado (commit `c182e9b`) desde el checkout `plataforma`; solo se registra este resultado.

**Hecho comprobado:**
- **Previo:** `master` local actualizado con `origin/master` y limpio en ambos árboles (commit `c182e9b`); base remota con **140 migraciones aplicadas y 0 pendientes**. Respaldo previo: par `tuhotel-20261216-081801` (`public` 1.355.638 bytes + `auth` 5.444 bytes, manifiestos presentes).
- **Suite completa, una sola corrida** (`npm run test:e2e`): **109 passed, 4 failed, 3 skipped** (116 tests; 33,3 min de tests más el build). No se repitió ningún test fallido.
- **Fallas, una por línea:**
  1. `editor.spec` «tres páginas: enlaces públicos, selección por área, redimensión y copiar/pegar» — **timeout de 30 s** excedido en la corrida serial completa. *Nuevo en esta corrida*; compatible con flake de contexto/timing (sin cambios recientes en selección, redimensión ni copiar/pegar del editor).
  2. `lodging.spec` «Doble $100.000/$130.000 y la 102…» — `sibling` null: busca otra habitación del tipo **sin tarifa propia** y el demo ya no tiene ninguna. **Conocido.**
  3. `panels.spec` «Se cierra con Esc, con la X y con Cancelar…» — tras Cancelar → «Cerrar sin guardar», la URL quedó en `?tab=promos&nuevo=1` y no volvió a `?tab=promos` en 10 s (+ timeout de 30 s). *Nuevo en esta corrida.*
  4. `rooms-rate.spec` «elegir Otra tarifa…» — `room!.id` null: no hay habitación con `rate_id` nulo en el demo. **Conocido.**
- **Flakes históricos que no reaparecieron:** `calendar` (clic y arrastre) y `team` (Personas · Roles) **pasaron** en esta corrida.
- **Skipped (3):** `rates-occupancy` principal (conocido: misma selección de habitación), `panel` recepción y `backup` recepción (credencial opcional ausente en el entorno).
- **Demo después de la suite (antes → después, sin corregir nada):** habitaciones 7→7 (código QA 0→0) · bloqueos QA 0→0 (total 1→0: el único preexistente se limpió durante la corrida) · promos activas 0→0 · tarifas activas 4→4 y **QA Auto activas 0→0** (el arreglo de limpieza del test de M8 se mantiene) · reservas QA/MOV activas 104→104 y canceladas 60→61 (total 256→258) · huéspedes 252→254 (demo.local 82→83, incluye el usuario que el test de equipo crea y no siempre elimina) · plantillas guardadas del sitio 0→0.

**Pendiente de decisión:** publicar M10+M11 (el Worker vigente `811c00ac…` todavía no los incluye; las migraciones 0139/0140 ya están aplicadas en remoto, 140/0). Si se quiere, en tareas separadas y con autorización: re-correr aislados `editor` (tres páginas) y `panels`, y corregir la selección de habitación sin tarifa propia en `lodging`/`rooms-rate`/`rates-occupancy`.

## 2026-12-16 — Re-corridas aisladas de editor y panels (seguimiento de 8.280) (8.281)

**Contexto:** seguimiento de la verificación pre-publicación (8.280), sin publicar ni cambiar código de la app. Una sola corrida aislada por test, sin repetir.

**Hecho comprobado:**
- `editor.spec` «tres páginas: enlaces públicos, selección por área, redimensión y copiar/pegar»: **passed** (18,0 s el test).
- `panels.spec` «Se cierra con Esc, con la X y con Cancelar; avisa si hay cambios; el foco queda adentro»: **passed** (19,1 s el test).
- Los dos fallos de la suite completa **no se reprodujeron aislados**: quedan clasificados como flakes de contexto/timing de la corrida serial completa (timeout de 30 s en el editor; URL que no volvía a `?tab=promos` en tiempo en panels), no como defectos determinísticos. Como ninguno volvió a fallar, no correspondió la comparación git pedida (era condicional a una nueva falla).
- **Demo después de ambas corridas (antes → después, sin corregir nada):** habitaciones 7→7 (código QA 0→0) · bloqueos 0→0 (QA 0→0) · promos activas 0→0 (QA 0→0) · tarifas activas 4→4 (QA Auto 0→0; QA totales 0→0) · plantillas guardadas del sitio 0→0 (QA Propia 0→0). **Sin restos de prueba.**

**Pendiente de decisión:** publicar M10+M11 (el Worker vigente `811c00ac…` todavía no los incluye; las migraciones 0139/0140 ya están aplicadas en remoto, 140/0). Los fallos conocidos `lodging`/`rooms-rate` (y el skip de `rates-occupancy`) por selección de habitación sin tarifa propia siguen igual, para tarea separada si se autoriza.

## 2026-12-16 — Publicación de M10+M11 desde `master` (Worker `d3f1fef0…`)

**Contexto:** publicación autorizada por el responsable, y solo eso (sin cambios de código en este paso).

**Hecho comprobado:**
- **Previo:** `master` local actualizado con `origin/master` y limpio en ambos árboles (commit `6bb29c0`); base remota con **140 migraciones aplicadas y 0 pendientes**. La versión vigente hasta este momento era la **`811c00ac-a451-4737-ae15-fff94e40dd7e`** (100%, según `wrangler deployments list`): queda anotada como punto de vuelta por si hace falta revertir.
- **Publicación:** `npm run deploy:cloudflare` desde `master` el **16/12/2026, 09:13:18–09:15:26 (-03:00)**, exit 0. **Nueva versión del Worker: `d3f1fef0-a53b-4267-926b-59f353f98619`**. Incluye M10 (plantillas propias del sitio) y M11 (respaldo de datos del hotel); las migraciones 0139 y 0140 ya estaban aplicadas en la base.
- **Smoke por HTTP (solo códigos):** `GET /login` → **200**; `GET /h/demo-giraldilla` → **200**; `GET /` → 307 a `/login` (esperado).

**Pendiente:** nada de esta publicación; el registro va en rama de docs sin mergear hasta OK. La verificación previa completa quedó en 8.280/8.281 (suite 109/4/3 con re-corridas aisladas en verde).

## 2026-12-16 — M12: registrar pagos al tomar la reserva y después (migración 0141 en PR, sin aplicar en remoto) (8.283)

**Contexto:** paso M12 del plan. Código en la rama `m12-registrar-pagos`, **sin mergear ni publicar**. La migración 0141 se escribió y probó SOLO en la base local (embedded Postgres de `npm run test:db`); **NO se aplicó en remoto** (regla de protección): queda en el PR para revisión del responsable antes de autorizar su aplicación.

**Hecho comprobado:**
- **Problema resuelto:** un pago ya se puede registrar al tomar la reserva (seña o total) y después, desde la cuenta de la reserva.
- **Base (0141):** RPC `register_booking_payment(p_booking_id, p_amount_cents, p_method, p_type)` — SECURITY DEFINER que valida permiso `payments.create` (o admin global), reserva del hotel, importe > 0, método y tipo dentro del enum de `payments`, e **importe no mayor al saldo pendiente** (alojamiento + consumos vigentes − pagos). Inserta el pago con `created_by = auth.uid()` y fecha/hora del momento, y audita con `log_audit` (solo código de reserva, método, tipo e importe: **sin datos personales**). **NO cambia el estado de la reserva.** Tipos: seña → `deposit`; total → `full`; si no viene tipo, la base infiere `full` si cubre el saldo o `partial` si no. No se agregaron valores al enum (ya existía `deposit`/`partial`/`full`).
- **Servidor:** `registerPaymentForBooking` (chequeo de servidor + llamada a la RPC, autoridad en la base). `createBooking` captura el id retornado por `create_booking` y, si el usuario eligió «seña» o «total», registra el pago; si la reserva se crea pero el pago falla, redirige a la cuenta con «La reserva se creó, pero el pago no se registró; registralo desde la cuenta» (no se pierde la reserva). Nueva acción `registerAccountPayment` para la cuenta.
- **UI:** bloque opcional «Registrar pago ahora» en Nueva reserva (ninguno/seña/total; «total» precarga el saldo cotizado; visible solo con `payments.create`). En la cuenta: sección «Pagos y saldo» que lista los pagos, muestra el saldo pendiente y el formulario «Registrar pago» con botón «Total pendiente» (precarga el saldo), visible con `payments.create` y saldo > 0.
- **Pruebas:** unitarias nuevas `payment-registration` (importe a centavos, importe > 0, tipos/modos/métodos) **5 passed**; DB nuevas `register_booking_payment` (pago parcial sin cambiar estado, `full` inferido y `deposit` explícito, rechazo de importe > saldo / 0 / negativo / método inválido, otro hotel y sin permiso 42501, reserva inexistente P0002, auditoría sin datos personales) **5 passed** (la 0141 se aplica en el setup local). `npm test` completo: **512 unitarias + 404 DB**, todo verde; typecheck y lint OK. E2E `booking-payments.spec.ts` (nueva reserva con seña; cuenta con «Total pendiente») escritos con guard que los salta hasta que la 0141 esté en remoto: **no corridos** (requieren la migración en remoto).

**Punto 5 (corrección de pagos):** no existe forma de corregir un pago equivocado con un movimiento compensatorio. Los pagos son inmutables (`block_payment_mutation`, sin UPDATE/DELETE) y el permiso `payments.authorize` está definido pero sin RPC/UI que lo use. **No se construyó**; queda para decisión del responsable.

**Pendiente:** revisar el SQL de 0141; si se autoriza, aplicarla en remoto (con respaldo previo) y recién ahí correr el E2E una vez por test. Luego merge y publicación con pedido expreso.

## 2026-12-16 — M12 (ajuste): tipo calculado por la base, cancelada rechazada y confirmación previa (8.284)

**Contexto:** ajuste pedido por el responsable sobre la rama del PR #182, antes de aplicar nada en remoto. La 0141 sigue **sin aplicar en remoto** (probada solo en la base local de tests).

**Hecho comprobado:**
- **SQL:** `register_booking_payment` pasa a 3 parámetros (se quita `p_type`; `drop function if exists` de la firma anterior de 4). Rechaza una reserva **cancelada** (`check_violation`, «La reserva está cancelada y no se puede registrar un pago»); una finalizada (`checked_out`) con saldo **sí** puede cobrarse. El **tipo lo calcula la base**: `deposit` si la reserva todavía no tuvo check-in (`status` no es `checked_in`/`checked_out`) y el pago no cubre el saldo; `full` si el importe cubre exactamente el saldo; `partial` en el resto.
- **Cliente:** `registerPaymentForBooking` ya no recibe ni envía tipo (la RPC calcula); se retiraron `PaymentType`/`isPaymentType`/`paymentTypeForMode` de `payment-registration.ts` (quedan las validaciones de importe y el modo de pantalla). `createBooking` y `registerAccountPayment` llaman sin tipo. El probe del E2E se actualizó a la firma de 3 parámetros.
- **Confirmación previa (ConfirmSubmit):** en Nueva reserva, el botón «Crear reserva» (`CreateBookingSubmit`) pide confirmar con importe y método cuando hay pago elegido (seña/total), y envía directo si es «ninguno». En la cuenta, «Registrar pago» confirma con importe y método antes de guardar.
- **Pruebas:** unitarias de pagos **4 passed**; DB de la RPC **6 passed** (nuevo: cancelada rechazada y tipo calculado —`deposit` sin check-in, `full` exacto, `partial` con check-in y en finalizada—; se mantienen importe > saldo, otro hotel y sin permiso); `npm test` completo: **511 unitarias + 405 DB**; typecheck y lint OK. El E2E quedó actualizado al flujo en dos pasos (confirmar) y sigue con guard de skip hasta aplicar la 0141 en remoto.

**Pendiente:** revisar el SQL final de 0141 (en el PR #182); si se autoriza, aplicarla en remoto (con respaldo previo) y recién ahí correr el E2E una vez por test.

## 2026-12-16 — M12 (ajuste 2, solo lectura de código): estados que bloquean pago y moneda del hotel (8.285)

**Contexto:** el responsable revisó la 0141 y, antes de aplicarla, pidió (solo leyendo código) la lista real de estados de `bookings.status` y de dónde sale la moneda del pago. Se ajustó la 0141 (sin aplicar nada en remoto) y se pasó al diagnóstico de M13.

**Hecho comprobado:**
- **Estados de `bookings.status`** (CHECK en 0012): `pending, confirmed, cancelled, expired, checked_in, checked_out, no_show`. Bloquean el pago además de `cancelled`: `expired` (venció y liberó habitaciones, sin estadía cobrable) y `no_show` (habitaciones canceladas/liberadas; no hay cargo de no-show que cobrar — el cargo por daño es solo post-check-out). Permiten: `pending`, `confirmed`, `checked_in`, `checked_out`.
- **Moneda:** `payments.currency` existe (`char(3) not null default 'ARS'`) y la 0141 no la seteaba → quedaba fija en `ARS`. Ajuste: la RPC ahora toma `hotels.currency` (0001) y la usa en el insert.
- **Cambios en 0141:** el rechazo pasó de `status = 'cancelled'` a `status in ('cancelled', 'expired', 'no_show')` con mensaje claro por estado, y el insert suma `currency` desde `hotels.currency`.
- **Pruebas (local):** DB de la RPC **7 passed** (nuevos: vencida/no-show rechazadas y moneda del hotel —hotel con `currency='USD'` deja pago en `USD`); `npm test` **511 unitarias + 406 DB**; typecheck y lint OK.

**Pendiente:** autorización para aplicar la 0141 en remoto (con respaldo previo) y correr el E2E una vez por test. Sigue el diagnóstico de M13 paso 1 (sin cambios).

## 2026-12-16 — M13: anular pagos por movimiento compensatorio (migración 0142 en PR, sin aplicar) (8.286)

**Contexto:** M13 aprobado por el responsable (diseño con importe negativo, `void_booking_payment` y tipo `reversal`). Código en la rama `m13-anular-pagos` (desde `m12-registrar-pagos`), **sin mergear ni publicar**. La 0142 se escribió y probó solo en la base local; **NO se aplicó en remoto**.

**Hecho comprobado:**
- **Diagnóstico (8.285 previo):** `payments` es inmutable (triggers `payments_no_update`/`no_delete`), `amount_cents > 0` (sin negativos), `type in (deposit/partial/full)`, sin índice único; todos los consumidores suman `sum(amount_cents)`; `payments.authorize` solo lo tiene `hotel_admin`. Propuesta aprobada: fila `reversal` con importe negativo = −(original), lo que hace que saldo/cuenta/recepción/calendario/pase/reportes/exportaciones/respaldo den el neto correcto sin tocarlos.
- **0142:** `payments` suma `reverses_payment_id` + `unique (id, hotel_id)` + FK compuesta `(reverses_payment_id, hotel_id) → payments(id, hotel_id)`; `type` ampliado a `reversal`; CHECK de `amount_cents` relajado a `> 0` **o** `(< 0 y reverses_payment_id not null)`; índice único parcial `payments_reversal_unique` (un pago se anula una sola vez); policy RLS de insert restringida a pagos normales (`amount_cents > 0`, `type <> 'reversal'`, `reverses_payment_id is null`) para que nadie con `payments.create` se saltee `payments.authorize`; trigger `payments_reversal_guard` (BEFORE INSERT) que exige misma reserva, importe exactamente opuesto, misma moneda y mismo método; RPC `void_booking_payment(p_payment_id, p_reason)` (SECURITY DEFINER) con `payments.authorize`, `for update` del pago y de la reserva, motivo 3–200, no anular una anulación ni re-anular, y auditoría sin datos personales (código de reserva, importe, moneda, motivo).
- **UI (cuenta):** etiqueta de tipo (`paymentTypeLabel`, `reversal` → «Anulación»); la lista de pagos muestra el tipo y el pago original **tachado** con «Anulado: motivo» cuando tiene reversal, y la fila de anulación con su motivo; botón «Anular» (solo `payments.authorize`) con diálogo de motivo + `ConfirmSubmit` que muestra importe, método y fecha; el saldo pendiente se recalcula solo (suma neta).
- **Pruebas (local):** unitarias `payment-types` 2 passed; DB `void_booking_payment` 4 passed (insert directo de anulación prohibido por RLS; anulación ok con reversal/auditoría/saldo neto; permiso/motivo/doble/anulación-de-anulación/otro hotel rechazados; trigger rechaza reversal incoherente en importe/moneda/método/reserva). `npm test`: **513 unitarias + 410 DB**; typecheck y lint OK. E2E `void-payment.spec.ts` (cuenta, una vez) escrito con guard de skip hasta aplicar la 0142 en remoto: **no corrido**.

**Pendiente:** revisar el SQL de 0142 (y 0141, que aún no se aplicó); al autorizar, aplicar 0141 + 0142 en remoto (con respaldo previo) y correr los E2E (registro y anulación) una vez cada uno.

## 2026-12-16 — M13 (ajuste): orden de bloqueo, CHECK de equivalencia y ayuda del motivo (8.287)

**Contexto:** ajustes del responsable sobre la 0142 (misma rama `m13-anular-pagos`, sin aplicar nada).

**Hecho comprobado:**
- **Nombres de CHECK confirmados en la base local** (`pg_constraint` del Postgres embebido): `payments_amount_cents_check`, `payments_method_check`, `payments_type_check` (sin duplicados tras la 0142) → los `DROP CONSTRAINT` son correctos.
- **`void_booking_payment`:** ahora bloquea **primero la reserva** (`perform ... from bookings ... for update`) y **después el pago** (`select ... for update`), en el mismo orden que `register_booking_payment`; la validación de doble anulación se mantiene.
- **CHECK de equivalencia:** `(type = 'reversal') = (reverses_payment_id is not null)` (constraint `payments_reversal_type_check`).
- **UI:** texto de ayuda bajo el motivo «No incluyas datos personales del huésped.».
- **Pruebas:** DB `void_booking_payment` **5 passed** (nuevo: reversal coherente se inserta; negativo suelto y reversal sin referencia fallan por CHECK). `npm test` **513 unitarias + 411 DB**; typecheck y lint OK.

**Pendiente:** revisión final del SQL de 0142; autorizar aplicación de 0141+0142 en remoto y correr los E2E.

## 2026-12-16 — M13: cierre de la revisión (8.288)

**Pedido del responsable:** cerrar M13 sin aplicar nada en remoto ni publicar.
- **0142:** el chequeo «Este pago ya fue anulado» (y «No se puede anular una anulación») quedó después de bloquear la reserva y el pago, en ese orden. Los cambios estaban sin commitear en la carpeta `plataforma-muse`; se copiaron a una rama local, sin tocar esa carpeta.
- **Nombres de CHECK:** confirmados en la base local (`pg_constraint`): `payments_type_check` y `payments_amount_cents_check`, sin duplicados tras la 0142.
- **0141, sin cambios:** ya bloquea `cancelled`, `expired` y `no_show`, e inserta con `hotels.currency` (las reservas no tienen moneda propia).
- **UI:** ayuda bajo el motivo, «Anular» solo con `payments.authorize` y confirmación, original tachado con «Anulado» y motivo, etiqueta «Anulación».
- **Prueba de base:** tras anular, la base permite cobrar otra vez el total (saldo recalculado).
- **Verificación:** `typecheck` y `lint` OK; `npm test` 513 unitarias y 411 de base.
- **E2E:** no se corrió; las migraciones 0141 y 0142 no están aplicadas en remoto.

## 2026-12-16 — 0141 y 0142 aplicadas en remoto; E2E de pagos (8.289)

**Pedido del responsable:** autorizó aplicar 0141 y 0142 con el respaldo ya hecho, verificar y correr una vez los E2E puntuales. Sin publicar.
- **Antes:** la base remota llegaba hasta la 0140 y en la rama solo faltaban 0141 y 0142. El respaldo no se pudo comprobar desde acá (`BACKUP_DIR` no está en `.env.local`); se tomó la confirmación del responsable.
- **Aplicación:** `npm run db:migrate` aplicó las dos, sin errores (13:40 UTC).
- **Verificación (solo lectura):** ambas en `schema_migrations`; existen `register_booking_payment(uuid, integer, text)` y `void_booking_payment(uuid, text)` (authenticated sí, anon no); los cuatro CHECK de `payments`, el índice único `payments_reversal_unique` y la policy de insert están como se esperaba. Producción responde.
- **E2E (`booking-payments` y `void-payment`), una sola corrida: 3 de 3 fallaron, por las pruebas.**
  - Saldo (2 casos): la prueba espera `$600` / `$2.500` sin espacio y la pantalla muestra `$ 600` / `$ 2.500`. Los pasos posteriores (registrar en la cuenta y anular) quedaron sin probar en pantalla.
  - Nueva reserva con seña: `waitForURL(/\/bookings/)` ya coincide con `/bookings/new`, así que consulta antes de que la reserva exista. En la base la reserva se creó bien: confirmada, con una seña de 1000 centavos por transferencia.
- **Limpieza:** la reserva QA que quedó confirmada en la demo se canceló a mano.
- **Pendiente:** corregir las dos pruebas y repetirlas, con autorización.

## 2026-12-16 — E2E de pagos corregidos y verificados en staging (8.290)

**Pedido del responsable:** preparar M12/M13 para presentación/publicación; con E2E verdes, integrar #182 y después #183. Publicación aún no autorizada; antes requiere respaldo nuevo y suite completa única sobre `master` actualizado.
- **E.202/E.203:** se corrigió la tolerancia al espacio entre símbolo e importe. En el E2E de creación, se espera el redirect de éxito `/bookings?ok=` (la acción lo emite solo después de persistir la reserva y completar la RPC del pago), evitando que `/bookings/new` satisfaga la espera.
- **E2E staging/demo:** `booking-payments` y `void-payment`, 3/3 passed: seña al crear, registro del saldo desde la cuenta y anulación con motivo desde la cuenta; saldo y movimientos verificados. `global-setup` reportó 0 restos previos y restauró el contenido del sitio al terminar.
- **Estado GitHub consultado:** #182 abierto, CI verde, base `master`, mergeable; #183 abierto, CI verde, base `m12-registrar-pagos`, mergeable. La cabeza de #183 contiene a #182; se confirmó previamente que GitHub los mantiene apilados.
- **Pendientes antes de publicar:** respaldar `public` y `auth` con manifiestos verificados; después de integrar, actualizar `master` y correr la suite completa exactamente una vez. No se hizo merge ni deploy en esta entrada.
- **Pendientes heredados de E.201:** revisar los fallos conocidos de `lodging`/`rooms-rate`, el caso omitido en `rates-occupancy` por habitación sin tarifa propia, y flakes de `calendar`/`team` anotados en 8.274.
- **Decisiones y supuestos:** no se agregan decisiones de producto ni supuestos configurables nuevos.

## 2026-12-16 — Integración de M12/M13 y suite completa (8.291)

**Pedido del responsable:** preparar para publicación en el día; mergear #182 y después #183 si los E2E de pagos pasan. No publicar hasta tener el respaldo nuevo y la suite completa una vez sobre `master` actualizado.
- **E2E de pagos antes del merge:** 3/3 pasaron en staging/demo (seña al crear, registro del saldo desde la cuenta, anulación con motivo en pantalla).
- **Merges:** #182 mergeado en `master` (`e3676ad`). GitHub no reapuntó #183 automáticamente: a pedido del responsable se cambió base de `m12-registrar-pagos` a `master`; #183 mergeado (`f84a03f`). #183 incluyó commit `22e7ec5` con las correcciones E2E. Los PR quedaron integrados en el orden acordado.
- **Respaldo nuevo de staging:** par creado el 16/12 en `D:\Respaldos\tuhotel`: `tuhotel-20261216-110902.dump` (SHA-256 `4dea4adda5f75bab6a096236a539c71012228c3f5373262219da44edee34d2f8`) y `tuhotel-auth-20261216-110902.dump` (SHA-256 `dfd972edbd28fd292e795713d9877d6a0e0f82a042239addf12ca697ee2c2299`); ambos hashes coinciden con sus manifiestos. Este respaldo aún no tiene una segunda copia fuera de esta PC.
- **Suite completa, una sola corrida:** `npm run test:e2e` sobre `master` `f84a03f`, build y TypeScript OK; resultado **113 passed, 3 skipped, 3 failed**. Fallos: `calendar.spec.ts:178` no aparece «Nueva reserva» tras clic/arrastre; `lodging.spec.ts:124` no encuentra habitación hermana (null); `rooms-rate.spec.ts:28` no encuentra habitación activa (null). Los dos últimos confirman pendientes heredados de E.201; un caso de `rates-occupancy` quedó omitido. `team` pasó en esta corrida. No se repitió la suite ni los casos fallidos.
- **Cierre seguro:** el `global-setup` confirmó cero residuos QA previos y restauró el contenido del sitio demo al final. No se reaplicaron las migraciones 0141/0142. No se hizo deploy ni se tocó el Worker.
- **Estado:** #182/#183 ya están mergeados, pero **no publicar todavía**: la suite completa registró tres fallos; queda resolverlos o recibir decisión expresa sobre publicarlos con esta evidencia. Antes de una publicación posterior, preparar el checklist manual de pagos y confirmar la segunda copia del respaldo conforme a `docs/RESPALDOS.md`.
- **Decisiones y supuestos:** sin decisiones de producto ni supuestos configurables nuevos.

## 2026-12-16 — Corrección aislada de tres fallos E2E (8.292)

**Pedido del responsable:** corregir los tres fallos de la corrida completa 8.291; volver a ejecutar solo los casos afectados.
- **Calendario:** el test de arrastre atraviesa explícitamente las celdas intermedias para disparar `mouseenter` en celdas estrechas.
- **Alojamiento:** cuando no existe una habitación hermana apropiada, la prueba crea una habitación QA temporal de la categoría y la borra en `afterEach`.
- **Otra tarifa:** cuando no queda una habitación activa elegible, la prueba crea una habitación QA temporal en una categoría activa y la elimina al finalizar; los registros existentes conservan su configuración.
- **Verificación:** `npx tsc --noEmit --incremental false` OK. Los tres casos dirigidos en staging/demo pasaron (3/3): arrastre de calendario, Paquete 20 de alojamiento y «Otra tarifa». El `global-setup` informó cero residuos QA previos y restauró el contenido del sitio demo.
- **Alcance:** la suite completa no se repitió. Los cambios están locales y sin commit/push; no hubo deploy ni cambios en migraciones o base remota fuera de las operaciones QA de estos E2E.
- **Pendiente para publicación:** suite completa aún reportada en 8.291 (113 passed, 3 skipped, 3 failed) y un caso de `rates-occupancy` omitido; verificar la segunda copia del respaldo y preparar el checklist manual de pagos antes de publicar.

## 2026-12-16 — Publicación de M12+M13 desde `master` (Worker `4887f13a…`) (8.293)

**Contexto:** publicación grande pedida por el responsable («armá todo y hacelo»): integra M12 (registrar pagos) y M13 (anular pagos) ya mergeados (#182 `e3676ad`, #183 `f84a03f`).

**Hecho comprobado:**
- **Previo:** `master` actualizado y limpio en `b11b9b8` (incluye el PR #184 de fixes E2E heredados, solo tests/registro; el código de app publicado es el de `f84a03f`). Base remota: **142 migraciones aplicadas, 0 pendientes** (0141 y 0142 ya aplicadas y verificadas en 8.289). Versión vigente hasta ahora: **`d3f1fef0-a53b-4267-926b-59f353f98619`** (100%), anotada como punto de vuelta.
- **Respaldo nuevo:** par `tuhotel-20261216-194228` (`public` 1.401.950 bytes + `auth` 5.448 bytes), SHA-256 coincidente con manifiestos. Hay además el par de las 11:09 (`110902`) de la verificación; la **segunda copia fuera de esta PC sigue pendiente** (acción manual del responsable, `docs/RESPALDOS.md`).
- **Suite completa (evidencia de esta publicación):** corrida una sola vez sobre `master` `f84a03f` en 8.291: **113 passed, 3 skipped, 3 failed** (fallos heredados de `calendar`/`lodging`/`rooms-rate`, ajenos a pagos; `team` pasó). Los 3 casos se corrigieron y pasaron aislados **3/3** en 8.292 (PR #184); la suite no se repitió (regla de una corrida). E2E de pagos en staging/demo: **3/3 passed** en 8.290 (seña al crear, registro desde la cuenta, anulación). **No verificado en esta publicación:** un caso de `rates-occupancy` sigue omitido por su condición de tarifa.
- **Demo al publicar (solo lectura):** habitaciones 7 (QA 0) · bloqueos 0 · promos activas 0 («Promo 2» activa: **0**, sin acción) · tarifas activas 4 (QA 0) · reservas 277 · huéspedes 273 · pagos demo 252 (anulaciones 4) · plantillas guardadas 1. Sin residuos QA.
- **Pendientes heredados (estado al publicar, sin cambios en esta tanda):** `MFA_ENFORCEMENT_ENABLED` sigue sin definir (2FA desactivado, D-080); `APP_ENV` sigue en `staging` en `wrangler.jsonc` (igual que las publicaciones anteriores; pasar a `production` es decisión de producto aparte y el check de deploy exigiría MFA+Sentry); `npm audit fix --force` no aplicado (tarea propia); `docs/manuales/` sigue sin versionar.
- **Publicación:** `npm run deploy:cloudflare` desde `master` el **16/12/2026, 19:44:01–19:47:22 (-03:00)**, exit 0. **Nueva versión del Worker: `4887f13a-e6a9-4e81-8b20-fa50978af714`** (incluye M12+M13). Smoke HTTP: `/login` **200**, `/h/demo-giraldilla` **200**, `/` 307 a `/login`.

**Checklist manual de pagos (preparado para staging/demo; los ítems con E2E/DB ya tienen evidencia automática):**
1. Nueva reserva por teléfono con **seña**: bloque «Registrar pago ahora» → Seña, importe + método, confirmación con importe/método → en la cuenta figura pago tipo seña y saldo = total − seña; la reserva queda confirmada sin check-in. *(E2E verde, 8.290)*
2. **Total** al reservar: «Total» precarga el saldo cotizado; al confirmar queda pago total y saldo $0. *(E2E/DB)*
3. **Sin `payments.create`:** el bloque y el formulario de la cuenta no aparecen (y la RPC responde 403). *(DB)*
4. **Registro desde la cuenta:** botón «Total pendiente» precarga el saldo; importe parcial baja el saldo; método e importe se confirman antes de guardar. *(E2E verde)*
5. **Importe > saldo / 0:** mensaje claro y ningún pago insertado. *(DB)*
6. **Reserva cancelada/vencida/no-show:** no admite pagos (mensaje de la base); una finalizada con saldo sí cobra. *(DB)*
7. **Anular (solo administración):** botón «Anular» con motivo obligatorio (≥3 caracteres, sin datos personales) + confirmación (importe/método/fecha); el original queda tachado «Anulado: motivo», la anulación figura negativa y el saldo vuelve. *(E2E verde)*
8. **Doble anulación / anular una anulación:** rechazadas con mensaje («ya fue anulado» / «No se puede anular una anulación»). *(DB)*
9. **Reserva creada pero pago fallido:** no se pierde; aviso para registrarlo desde la cuenta. *(código + DB)*
10. **Auditoría:** en `/admin` se ven el alta y la anulación (quién, cuándo, código, importe, motivo) sin datos personales del huésped. *(DB)*

**Pendiente:** mergear este registro; segunda copia del respaldo fuera de la PC; decisiones heredadas (`MFA_ENFORCEMENT_ENABLED`, `APP_ENV=production`, dependencias) como tareas propias.

## 2026-12-16 — Merge del registro, suite completa sobre `master` y re-publicación (8.294)

**Contexto:** pedido del responsable («mergeá, hacé un test e2e completo y si todo sale bien, publicá»).

**Hecho comprobado:**
- **Merge:** #185 (registro de la publicación anterior) mergeado a `master` (`8184892`). Sin PRs abiertos tras eso.
- **Suite completa, una sola corrida** (`npm run test:e2e` sobre `master` `8184892` actualizado y limpio): **115 passed, 1 failed, 3 skipped** (119 tests).
  - **Falla única:** `calendar` «clic y arrastre en celdas libres precargan la reserva nueva» — el arrastre no llega a «Nueva reserva» (timeout). **Flake conocido** (documentado en el spec): re-corrido aislado una vez → **passed**. No es un defecto nuevo.
  - **Pagos dentro de la suite:** `booking-payments` (seña al crear + registro desde la cuenta) y `void-payment` (anulación) **pasaron**.
  - **Skipped conocidos:** `rates-occupancy` principal (selección de habitación sin tarifa propia), `panel` recepción y `backup` recepción (credencial opcional ausente).
  - No fallaron `lodging` ni `rooms-rate` (los fixes de #184 quedaron verdes dentro de la suite).
- **Demo antes → después de la suite (sin corregir nada):** habitaciones 7→7 (QA 0→0) · bloqueos 0→0 · promos activas 0→0 · tarifas activas 4→4 (QA 0→0) · reservas 277→282 (QA/MOV activas 104→104) · huéspedes 273→278 · pagos demo 252→258 (anulaciones 4→5) · plantillas 1→1 (QA 0→0). Residuos normales de la corrida, sin restos QA sin limpiar en habitaciones/tarifas/plantillas.
- **Respaldo fresco pre-publicación:** par `tuhotel-20261216-202824` (`public` 1.411.169 bytes + `auth` 5.458 bytes), SHA-256 coincidente con manifiestos. La segunda copia fuera de la PC sigue pendiente (manual).
- **Re-publicación:** `npm run deploy:cloudflare` desde `master` el **16/12/2026, 20:30:00–20:31:11 (-03:00)**, exit 0. **Nueva versión del Worker: `29c31a1c-7e1e-4b95-9300-b752c13bbae0`** (el código de app no cambió respecto de `4887f13a…`: solo se mergeó el registro #185 y corrió la suite; punto de vuelta: `4887f13a-e6a9-4e81-8b20-fa50978af714`). Smoke HTTP: `/login` **200**, `/h/demo-giraldilla` **200**, `/` 307 a `/login`.

**Pendiente:** mergear este registro; segunda copia del respaldo fuera de la PC; decisiones heredadas (`MFA_ENFORCEMENT_ENABLED`, `APP_ENV=production`, dependencias, `docs/manuales/`) como tareas propias.

## 2026-12-16 — Respaldo nuevo y publicación desde `master` (Worker `19d5d9ab…`) (8.295)

**Contexto:** pedido del responsable («hacé el respaldo y publicamos»): respaldo fresco y despliegue desde `master` actualizado.

**Hecho comprobado:**
- **Previo:** `master` actualizado con `origin/master` y limpio (commit `2629bc1`, merge del registro #185); base remota con **142 migraciones aplicadas y 0 pendientes**. Versión vigente hasta ahora: **`29c31a1c-7e1e-4b95-9300-b752c13bbae0`** (100%), anotada como punto de vuelta.
- **Respaldo nuevo:** par `tuhotel-20261216-232514` (`public` 1.411.169 bytes + `auth` 5.456 bytes), SHA-256 coincidente con manifiestos en ambos. La segunda copia fuera de la PC sigue pendiente (manual).
- **Publicación:** `npm run deploy:cloudflare` desde `master` el **16/12/2026, 23:26:48–23:28:04 (-03:00)**, exit 0. **Nueva versión del Worker: `19d5d9ab-4feb-4b8e-91e5-17b67997c94b`** (mismo código de app que `29c31a1c…`; solo se mergeó el registro #185 desde la publicación anterior). Smoke HTTP: `/login` **200**, `/h/demo-giraldilla` **200**, `/` 307 a `/login`.

**Pendiente:** mergear este registro; segunda copia del respaldo fuera de la PC; decisiones heredadas (`MFA_ENFORCEMENT_ENABLED`, `APP_ENV=production`, dependencias, `docs/manuales/`) como tareas propias.

## 2026-12-16 — Merge de #187 y segunda copia de respaldos en `E:` (8.296)

**Contexto:** pedido del responsable («mergeá y hacé la segunda copia»).

**Hecho comprobado:**
- **Merge:** #187 mergeado a `master` (`a532431`). Sin PRs abiertos tras eso.
- **Segunda copia:** los pares del 16/12 (`110902`, `194228`, `202824` y `232514`, `public` + `auth` con sus `.json`) se copiaron de `D:\Respaldos\tuhotel\` a **`E:\Respaldos\tuhotel\<marca>\`** (disco «HDD 500», distinto del `D:` de los originales). Verificación en destino: tamaños iguales y **SHA-256 coincidente con cada manifiesto** en los 8 `.dump` (p. ej. `232514`: `public` 1.411.169 bytes, `auth` 5.456 bytes).
- **Matiz honesto:** Windows reporta `E:` como disco local fijo (DriveType 3), así que desde acá no se puede confirmar que sea extraíble; la copia quedó en otro disco/unidad. Si `E:` es interno, la copia físicamente fuera de la PC (retirar el disco o nube privada) sigue a cargo del responsable.

**Pendiente:** mergear este registro; decisiones heredadas (`MFA_ENFORCEMENT_ENABLED`, `APP_ENV=production`, dependencias, `docs/manuales/`) como tareas propias.

## 2026-12-16 — Informe de uso 2: re-prueba completa en web publicada y fixes chicos (8.297)

**Contexto:** re-prueba exhaustiva pedida por el responsable (web publicada, flujos que escriben, cuentas demo). Informe completo agregado en `D:\Desktop\DATOS PARA CLAUD.txt` («INFORME DE USO 2»). Fixes en esta rama, **sin publicar**.

**Hecho comprobado:**
- **Probado en vivo:** login y sitio público sin errores; barrido autenticado 0 errores de consola/4xx-5xx (1ª pasada); ciclo de Recepción completo con reserva QA (check-in con seña/PIN → cobro parcial → check-out con saldo y motivo, verificado en base); rol recepción con usuario QA creado en `/admin` (cambio de contraseña temporal → sidebar acotada, Nueva reserva con seña visible, Recepción OK; usuario eliminado al final); respaldo JSON descargado en vivo e válido; CSV reportes 200 (PDF 501 conocido E.64); agenda destacar toggle; venta POS de prueba cobrada; notificaciones marcadas leídas (208 → 0).
- **Errores reales encontrados y corregidos en esta rama:** (1) Notificaciones: el encabezado contaba sin leer sobre las primeras 50 (probado: badge 55 vs encabezado 50) → ahora usa `getUnreadNotificationCount()` exacto. (2) Formularios públicos con salida = ingreso por defecto → salida = ingreso + 1 día (home y `/reservar`). (3) Editor web sin `<h1>` → `h1` sr-only en layouts de escritorio y teléfono. (4) `rates-occupancy` omitido → fixture con habitación QA temporal (pasa). (5) Arrastre del Calendario con `steps: 6` por celda.
- **Observación no corregida:** con rol recepción, `/settings` responde 200 con el boundary genérico «Algo salió mal» en vez de un acceso denegado claro (baja).
- **Verificación:** typecheck/lint OK; `npm test` **513 unitarias + 411 DB**; E2E aislados verdes sobre build local (`rates-occupancy` «Panel y web cobran», `calendar` clic y arrastre).

**Pendiente:** revisión/merge de esta rama y publicación para que los fixes lleguen a producción (hoy sigue `19d5d9ab…` sin ellos); E6 (settings con recepción) queda anotado en el informe.

## 2026-12-17 — Merge de #188+#189 y publicación de los fixes del informe (Worker `2c220333…`) (8.298)

**Contexto:** pedido del responsable («mergeá y publicá; son cambios chicos»).

**Hecho comprobado:**
- **Merges:** #188 (segunda copia, `b90875b`) y #189 (`e5aea61`, tras resolver el conflicto de anexos del WORKLOG conservando 8.296 antes de 8.297) mergeados a `master` en orden. Sin PRs abiertos tras eso.
- **Previo a publicar:** `master` actualizado y limpio en `e5aea61`; base remota con **142 migraciones aplicadas y 0 pendientes** (sin migraciones nuevas en esta tanda). Versión vigente hasta ahora: **`19d5d9ab-4feb-4b8e-91e5-17b67997c94b`**, anotada como punto de vuelta.
- **Respaldo fresco:** par `tuhotel-20261217-001635` (`public` 1.416.716 bytes + `auth` 5.683 bytes), SHA-256 coincidente con manifiestos en origen **y** en la segunda copia en `E:\Respaldos\tuhotel\20261217-001635\` (recién copiado y verificado).
- **Publicación:** `npm run deploy:cloudflare` desde `master` el **17/12/2026, 00:18:12–00:19:28 (-03:00)**, exit 0. **Nueva versión del Worker: `2c220333-26c4-4c6b-b020-0f26af1ddea5`** (incluye los fixes del informe 2: conteo exacto de notificaciones, salida pública +1 día, `<h1>` del editor). Smoke HTTP: `/login` **200**, `/h/demo-giraldilla` **200**, `/` 307 a `/login`.

**Pendiente:** mergear este registro; E6 (`/settings` con rol recepción muestra error genérico) anotado en el informe sin corregir; decisiones heredadas como tareas propias.

## 2026-12-17 — Cambios de operación hotelera: seña sugerida, arqueo diario, aviso de limpieza y aprobación de publicación (8.299)

**Contexto:** definiciones del responsable en el informe de uso 3 (seña sugerida %, arqueo diario, limpieza automática + aviso, aprobación de admin, notificaciones en tiempo real). Rama `fix-operacion-hotelera`, **sin mergear ni publicar** (migraciones 0143–0145 solo probadas en la base local de tests).

**Hecho comprobado:**
- **Seña sugerida en check-in:** `suggestedCheckinDepositCents(total, deposit_percent)` precarga el importe en el form de Recepción con la leyenda «Sugerido: $X (Y%). Podés cambiarlo o dejarlo en 0» (sin porcentaje configurado, comportamiento actual). Unitarias del helper verdes.
- **Arqueo diario (0143):** RPC `cash_close_report(hotel, día)` por método en la zona del hotel — pagos de reserva netos (las anulaciones restan el día que se hacen, A-122) + ventas POS `paid`; sección «Arqueo diario» en Reportes con selector de día, movimientos, importe y total.
- **Aviso de limpieza (0144):** `check_out_booking` (misma lógica 0113) ahora inserta una notificación interna `housekeeping` («Habitación por limpiar …») por cada habitación marcada sucia; con `checkout_marks_dirty=false` no marca ni avisa. Limpieza queda etiquetada en Notificaciones.
- **Aprobación de publicación (0145):** `website_content` suma `pending/pending_by/pending_at`. Quien edita y no es `hotel_admin` propone (RPC `propose_website_publication`, con el mismo chequeo de textos alternativos) y su botón pasa a «Proponer publicación»; un admin distinto del autor aprueba (`approve_...`: publicado y borrador igualados) o rechaza con motivo (`reject_...`). Los administradores conservan publicación directa. Banner en el editor con Aprobación/Rechazo (ConfirmButton) o el aviso de espera.
- **Verificación:** typecheck/lint OK; `npm test` **514 unitarias + 419 DB**; DB nuevas: arqueo 2, aviso de limpieza 2, aprobación 4 (pedidos: sin permiso, sin propuesta, otro hotel, autoraprohibida, rechazo con motivo). E2E aislados verdes sobre build local: editor «guarda, publica, deshace…» (ruta directa de admin intacta) y recepción «Llegaron todos».

**Pendiente:** revisar SQL 0143–0145; al autorizar, aplicarlas en remoto (con respaldo previo), correr los E2E de las áreas tocadas una vez cada uno, mergear y publicar. La aprobación de publicación por un no-admin no tiene E2E (falta segunda cuenta admin en el entorno; la cubren los tests de DB).

## 2026-12-17 — Aplicación de 0143–0145, merges #190/#191 y publicación (Worker `f49b4b03…`) (8.300)

**Contexto:** ejecución autorizada por el responsable («autorizo, continuá»): respaldo → migraciones → E2E puntuales → merges → publicación.

**Hecho comprobado:**
- **Respaldo previo:** par `tuhotel-20261217-005335` (`public` 1.416.716 bytes + `auth` 5.683 bytes), SHA-256 coincidente en origen y en la segunda copia `E:\Respaldos\tuhotel\20261217-005335\`.
- **Migraciones:** aplicadas en remoto `0143_cash_close_report.sql`, `0144_checkout_cleaning_notice.sql` y `0145_website_publication_approval.sql` (exit 0). Verificación solo-lectura: **145 aplicadas, 0 pendientes**; funciones nuevas presentes; columnas `pending*` en `website_content`.
- **E2E puntuales (una vez cada uno, sobre build local contra la base ya migrada):** editor «guarda, publica, deshace…» **passed** (ruta directa de admin intacta), recepción «Llegaron todos» **passed**, reportes «la ocupación cuenta…» **passed**.
- **Merges:** #190 (`cac01fc`) y #191 (`e1b72b9`; conflicto de anexos WORKLOG/DECISIONS resuelto conservando 8.298→8.299 y D-281→D-282, typecheck OK tras resolver).
- **Publicación:** `npm run deploy:cloudflare` desde `master` (`e1b72b9`) el **17/12/2026, 01:00:48–01:02:20 (-03:00)**, exit 0. **Nueva versión del Worker: `f49b4b03-4e9f-40c0-9024-86aafc92b3a0`** (punto de vuelta: `19d5d9ab-4feb-4b8e-91e5-17b67997c94b`). Smoke HTTP: `/login` **200**, `/h/demo-giraldilla` **200**, `/` 307 a `/login`.

**Pendiente:** mergear este registro; E6 (`/settings` con rol recepción, error genérico) anotado en el informe sin corregir; decisiones heredadas como tareas propias.

## 2026-12-17 — Dependencias sin vulnerabilidades y manuales versionados (8.304)

**Contexto:** punto 1 del cierre operativo («vamos con el 1»): dependencias, copia del respaldo y manuales.

**Hecho comprobado:**
- **Copia del respaldo:** confirmada en `D:\Respaldos\tuhotel` con segunda copia en `E:\Respaldos\tuhotel` (pares verificados por SHA-256 en ambas unidades; el último es `20261217-011632`, del deploy anterior).
- **Dependencias:** `npm audit` inicial **6 vulnerabilidades** (1 crítica, 4 moderadas, 1 baja). `npm audit fix` (sin force) dejó 4 moderadas de la cadena `terser ← @node-minify/terser ← @opennextjs/aws ← @opennextjs/cloudflare`, cuyo fix por `--force` **bajaba `@opennextjs/cloudflare` a 0.2.1 (breaking)**. En su lugar: `overrides: { "terser": "^5.51.4" }` en `package.json` (versión parcheada GHSA-6jpm-p5cq-9q44, mismo major 5.x). Resultado: **`npm audit`: 0 vulnerabilidades** (diff chico: `package.json` + lockfile).
- **Manuales versionados:** se agregan `docs/manuales/` (calendario, configuración y equipo, ~0,15 MB c/u) que estaban sin versionar.
- **Verificación:** typecheck/lint OK; `npm test` **517 unitarias + 419 DB**; `npm run build:cloudflare` OK (la cadena OpenNext/terser compila con el override).

**Pendiente:** mergear esta rama y publicar para que el lockfile nuevo llegue a producción en el próximo deploy (el Worker vigente no cambia por esto hasta desplegar); decisiones heredadas restantes (`MFA_ENFORCEMENT_ENABLED`, `APP_ENV=production`) como tareas propias.

## 2026-12-17 — Fix E6: acceso denegado claro en el panel (8.302)

**Contexto:** corrección del pendiente E6 del informe de uso 2, pedida por el responsable junto con el merge de #193.

**Hecho comprobado:**
- **Causa:** `requirePermission` lanza `AppError FORBIDDEN` y el boundary `(app)/error.tsx` lo mostraba como «Algo salió mal» genérico (y lo reportaba como error).
- **Fix en dos capas:** (1) la página de Configuración atrapa el `FORBIDDEN` y responde **404 limpio** («Página no encontrada», como un módulo apagado); (2) el boundary del panel detecta el permiso denegado (`isForbiddenAppError` en `lib/errors.ts`, robusto ante serialización servidor→cliente) y muestra **«Sin permiso»** con «Ir al panel», sin reportar a Sentry. Aplica a cualquier pantalla del panel, no solo Configuración.
- **Pruebas:** unitarias nuevas `errors.test.ts` 3 passed (AppError, serializado y no-forbidden); E2E `panel` extendido (recepción: sin link en sidebar **y** 404 al entrar directo) **passed** con usuario recepción QA creado vía API de servicio y eliminado al terminar (build local). typecheck/lint OK.
- **Merge previo en esta tanda:** #193 mergeado (`648305a`).

**Pendiente:** revisión/merge de esta rama y publicación para que el fix llegue a producción; el resto de pendientes heredados sigue igual.

## 2026-12-17 — Merge de #192, respaldo, publicación y resumen en DATOS PARA CLAUD (8.301)

**Contexto:** pedido del responsable («mergeá y publicá; anotá todos los cambios en el txt»).

**Hecho comprobado:**
- **Merge:** #192 mergeado a `master` (`0a6ce22`). Sin PRs abiertos tras eso.
- **Previo:** `master` actualizado y limpio en `0a6ce22`; **145 migraciones aplicadas, 0 pendientes** (confirmado por catálogo). Versión vigente: **`f49b4b03-4e9f-40c0-9024-86aafc92b3a0`**, anotada como punto de vuelta.
- **Respaldo fresco:** par `tuhotel-20261217-010522` (`public` 1.432.482 bytes + `auth` 5.683 bytes), SHA-256 coincidente en origen y en la segunda copia `E:\Respaldos\tuhotel\20261217-010522\`.
- **Publicación:** `npm run deploy:cloudflare` el **17/12/2026, 01:07:13–01:08:17 (-03:00)**, exit 0, desde `0a6ce22`. **Nueva versión del Worker: `9d37c805-d4c6-4be6-9160-9b7106da664a`** (mismo código de app que `f49b4b03…`; solo registro mergeado). Smoke HTTP: `/login` **200**, `/h/demo-giraldilla` **200**, `/` 307 a `/login`.
- **TXT:** agregado al final de `D:\Desktop\DATOS PARA CLAUD.txt` el «RESUMEN FINAL DE CAMBIOS» (fixes del informe + los 4 cambios de operación + publicaciones/respaldos/pendientes).

**Pendiente:** mergear este registro; E6 anotado en el informe sin corregir; decisiones heredadas como tareas propias.

## 2026-12-17 — Merge del fix E6 y publicación (Worker `b5dcb6e3…`) (8.303)

**Contexto:** pedido del responsable («mergeá, publicá y anotalo en el txt»).

**Hecho comprobado:**
- **Merge:** #194 (fix E6) a `master` (`5e07cbb`).
- **Previo:** `master` actualizado y limpio en `5e07cbb`; **145 migraciones aplicadas, 0 pendientes**. Versión vigente: **`9d37c805-d4c6-4be6-9160-9b7106da664a`**, anotada como punto de vuelta.
- **Respaldo fresco:** par `tuhotel-20261217-011632` (`public` 1.432.564 bytes + `auth` 5.684 bytes), SHA-256 coincidente en origen y en la segunda copia `E:\Respaldos\tuhotel\20261217-011632\`.
- **Publicación:** `npm run deploy:cloudflare` el **17/12/2026, 01:18:09–01:19:31 (-03:00)**, exit 0, desde `5e07cbb`. **Nueva versión del Worker: `b5dcb6e3-ee06-4eac-9804-6fa0d320802e`** (incluye el fix E6: 404 limpio en Configuración sin permiso y «Sin permiso» en el boundary del panel). Smoke HTTP: `/login` **200**, `/h/demo-giraldilla` **200**, `/` 307 a `/login`.
- **TXT:** sección «CIERRE E6» agregada al final de `D:\Desktop\DATOS PARA CLAUD.txt`.

**Pendiente:** mergear este registro; decisiones heredadas como tareas propias.

## 2026-12-17 — Fix: la seña/total al crear se perdía tras el aviso de duplicado (8.304)

**Contexto:** reporte del responsable — reserva de Leonel López por $160.000 con pago de $100.000 al crearla; la cuenta quedó debiendo el total completo.

**Hecho comprobado:**
- **Evidencia en base (solo lectura):** la reserva RG-000767 (total 16.000.000¢) existe con `payments=[]` y sin auditoría de pago: la seña nunca se registró.
- **Causa:** si al crear aparece el aviso «Posible huésped ya registrado» (mismo nombre/teléfono con otro email), la confirmación usa formularios aparte (ficha existente / huésped nuevo) alimentados desde `preserved`, que **no incluía** `paymentMode/paymentAmountPesos/paymentMethod`: la reserva se creaba con pago «ninguno» y mensaje de éxito normal.
- **Fix:** `createBooking` incluye los 3 campos de pago en los params del redirect de duplicado; la página los lee de `searchParams`, los suma a `preserved` (los hidden de ambos botones del diálogo viajan solos) y `PaymentNowFields` rehidrata modo/importe/método por props iniciales.
- **Verificación:** typecheck/lint OK; E2E nuevo `booking-payments` «posible duplicado: la seña elegida se preserva…» **passed** (build local; reserva QA cancelada al terminar, pago `deposit` $10 por transferencia verificado en base antes de cancelar).

**Pendiente:** revisión/merge de esta rama y publicación. La reserva RG-000767 sigue sin el pago de $100.000 (se registra desde su cuenta cuando se quiera; no se tocó).

## 2026-12-17 — Merge del fix de duplicado y publicación (Worker `82fa00e7…`) (8.305)

**Contexto:** pedido del responsable («mergeá y publicá; anotalo en el txt»).

**Hecho comprobado:**
- **Merge:** #197 mergeado a `master` (`be34ad2`).
- **Previo:** `master` actualizado y limpio en `be34ad2`; **145 migraciones aplicadas, 0 pendientes** (confirmado por catálogo). Versión vigente: **`7847354e-82b0-4eae-95cc-accaad6938f4`**, anotada como punto de vuelta.
- **Respaldo fresco:** par `tuhotel-20261217-020313` (`public` 1.436.645 bytes + `auth` 5.687 bytes), SHA-256 coincidente en origen y en la segunda copia `E:\Respaldos\tuhotel\20261217-020313\`.
- **Publicación:** `npm run deploy:cloudflare` el **17/12/2026, 02:04:56–02:06:06 (-03:00)**, exit 0, desde `be34ad2`. **Nueva versión del Worker: `82fa00e7-5aa9-478a-a5c6-51341c617b0f`** (incluye el fix: la seña/total elegido al crear se preserva tras el aviso de duplicado). Smoke HTTP: `/login` **200**, `/h/demo-giraldilla` **200**, `/` 307 a `/login`.
- **TXT:** sección «CIERRE DEL FIX DE DUPLICADO» agregada al final de `D:\Desktop\DATOS PARA CLAUD.txt`.

**Pendiente:** mergear este registro. La reserva RG-000767 sigue debiendo $160.000 (la seña de $100.000 se registra desde su cuenta cuando se quiera; no se tocó).

## 2026-12-17 — Diseño A+N2 módulo por módulo + PIN renovable por el huésped (8.306)

**Contexto:** el responsable trabajó el diseño con referencias en Illustrator: eligió la propuesta **A** (verde marca), comparó una segunda tanda (N1 oscura / N2 operativa / N3 boutique) y eligió **N2 con paleta A**. Se trabajó módulo por módulo en local (`localhost:3000`), con PDF web/móvil para Illustrator y registro continuo en `D:\Desktop\DATOS PARA CLAUDE.txt`. Cierre autorizado: «hacer las migraciones, el merge y publicar» (para poder probar Mi Estadía fuera del localhost).

**Hecho comprobado:**
- **Sistema visual:** tarjetas unificadas en todo el panel hotelero (utilidades clásicas `rounded-2xl border stone-200 bg-white shadow-sm`; la clase custom intermedia se retiró por issues de caché CSS en el navegador del responsable), botones del sistema (`primary` brand-800, `secondary`, `soft`, `danger`, `ghost`) con radio y foco en marca, badges de estado sólidos, pestañas píldora, franja de estado en tarjetas de reserva/novedad (color por estado/prioridad), importes y códigos en mono tabular, token compartido `inputClass` con foco brand.
- **Reservas:** tarjeta en 3 columnas (huésped | Cuenta | habitación-estado), avatar de iniciales, Confirmar/Cancelar/Check-in/Check-out del mismo tamaño, búsqueda por habitación además de código/huésped.
- **Cuenta:** orden Pagos y saldo arriba del Pase, hero de saldo verde (Total/Pagado), botones del sistema, cargar/anular consumos manuales en la propia Cuenta (con motivo, etiquetas de origen y código único), buscador «Volver» como botón.
- **Recepción:** cobro con el **mismo formulario de la Cuenta dentro de la tarjeta** (RPC `register_booking_payment`; antes insert directo `partial`) y vuelta a la misma pestaña; «Ver cuenta completa» junto a Registrar pago (pestaña nueva) y **sin desplegable «Cuenta · Saldo»**; **Trasladar** arriba a la derecha como botón secundario; reemisión de PIN visible en la tarjeta; **pestaña «Llegan pronto»** (confirmadas para mañana) con los filtros actuales intactos; compartir Mi Estadía por WhatsApp desde la tarjeta con número tipeado en el momento (precargado de la ficha); QR público «QR Mi Estadía» expandible en el lugar (el QR interno de escaneo no cambió); **guardar personas** desde Recepción (nombres/documentos por posición, titular precargado, placeholders «Persona N» automáticos, escritura admin tras permiso por RLS + `document_type='dni'`); **tildes de llegada por persona sin JS** (botón nativo con tilde visual) + «Llegaron todos» y etiquetas «todos»/«faltan llegar», con el bloque oculto al completar; sin formulario de personas para reservas de 1.
- **Mi Estadía instalable:** manifiesto acotado por token (`/h/{slug}/mi-estadia/{token}/manifest.webmanifest`, route handler; el `manifest.ts` anidado devolvía 404 en este proyecto), `generateMetadata` con manifiesto + appleWebApp, y componente `InstallStayPrompt` (prompt nativo en Chrome/Android, guía manual en iOS, oculto si ya está instalada/standalone).
- **PIN renovable por el huésped (migración 0146, aplicada con autorización):** respaldo previo par `20261217-075749` verificado por SHA-256 en origen y en `E:`; aplicada **solo** `0146_guest_renew_charge_pin.sql` vía `db:migrate` (catálogo 146 aplicadas, 0 pendientes). RPC por token con cooldown 60 s por auditoría; probado en demo (PIN nuevo visible una vez + error de cooldown exacto). E2E: `guest-pin`, `room-charges`, `guest-one-time-code` y `reception` actualizados a los flujos nuevos y **verdes** en corridas focalizadas durante el desarrollo.
- **Artefactos:** paquetes en `D:\Desktop\diseno-illustrator\` (capturas, iconos SVG, TOKENS, PDF A en `pdf\` y A+N2 en `pdf-a-n2\` por módulo web/móvil). Las maquetas HTML de propuestas (`diseno-propuestas*.html`) quedan **sin trackear**, no se commitean.

**Pendiente:** merge de esta rama (`design-a-refinado`) y publicación con respaldo fresco + smoke (autorizado en esta tarea); el registro de la versión publicada va en el paso siguiente.

## 2026-12-17 — Merge del diseño A+N2 y publicación (Worker `1f345053…`) (8.307)

**Contexto:** pedido del responsable («vamos a hacer las migraciones, el merge y publicar») para poder probar Mi Estadía fuera del localhost.

**Hecho comprobado:**
- **Merge:** #199 mergeado a `master` (`99ee209`, commit de código `49698bd`). La migración 0146 ya estaba aplicada en la base remota (autorizada y aplicada en 8.306, con respaldo previo `20261217-075749`).
- **Previo:** `master` actualizado y limpio en `99ee209`; **146 migraciones aplicadas, 0 pendientes** (confirmado por catálogo). Versión vigente: **`82fa00e7-5aa9-478a-a5c6-51341c617b0f`**, anotada como punto de vuelta.
- **Respaldo fresco:** par `tuhotel-20261217-083747` (`public` 1.445.201 bytes + `auth` 5.689 bytes), SHA-256 coincidente en origen y en la segunda copia `E:\Respaldos\tuhotel\20261217-083747\`.
- **Publicación:** `npm run deploy:cloudflare` el **17/12/2026, 08:40:08–08:46:10 (-03:00)**, exit 0, desde `99ee209`. **Nueva versión del Worker: `1f345053-36a1-4d10-a336-cb4a0a47169e`** (incluye el rediseño A+N2 por módulo, «Llegan pronto», cobro de Recepción con el formulario de la Cuenta, compartir por WhatsApp/QR, tildes de llegada, y Mi Estadía instalable con PIN renovable). Smoke HTTP: `/login` **200**, `/h/demo-giraldilla` **200**, `/` 307 a `/login`, manifiesto de Mi Estadía **200** `application/manifest+json`.
- **TXT:** cierre del diseño agregado al final de `D:\Desktop\DATOS PARA CLAUDE.txt`.

**Pendiente:** mergear este registro. Quedan como trabajo futuro ya anotado: pulido de sub-pantallas de Recepción (traslado/escaneo/móvil), resto de módulos sin pasada fina (Limpieza en adelante) y las decisiones heredadas de 8.306. Decisiones heredadas sin resolver: filtros inclusivos de Recepción (propuesta no adoptada: se mantiene fecha exacta + «Llegan pronto»), cantidad 3→4 después del check-in (bloqueada por RPC, requeriría migración), y buscar por nombre en Recepción (parcialmente resuelto: la búsqueda acepta nombre/habitación, no hay autocompletado).

## 2026-12-17 - Ajustes post-publicación A+N2: búsquedas, QR, errores en línea y portal según lámina (8.308)

**Contexto:** pedidos sucesivos del responsable tras publicar el diseño (8.307): buscar por nombre/habitación en Recepción y Reservas, simplificar el QR como botón junto a «Copiar enlace de check-in» (también en la Cuenta), que un PIN incorrecto en Comercio no borre el pedido, y alinear el portal del huésped a su lámina de Illustrator (3 celulares: Mi estadía / Servicios / Qué hacer). Decisiones por chat: Mi Estadía con «lámina + bloques actuales» y saludo con nombre solo si el check-in ya está cargado, sin migración (D-291, A-125).

**Hecho comprobado:**
- **Búsquedas:** Recepción busca por código, huésped y habitación conservando el parámetro `code`; Reservas suma la búsqueda por habitación; la búsqueda de Recepción es automática desde la segunda letra (`ReceptionSearchForm`, navegación suave) y `ListToolbar` guarda el mínimo de 1 carácter sin perder el foco. Verificado en vivo (código/apellido/habitación encuentran la tarjeta; acciones completas en resultados).
- **QR:** botón chico «QR» a la izquierda de «Copiar enlace de check-in» en Recepción y en la Cuenta (`Ver cuenta completa`), con el QR de esa estadía expandible en el lugar (140→320 px). Aclaración registrada: QR/WhatsApp son por reserva/token único.
- **Errores en línea:** `createSale` y el formulario de cobro compartido (Cuenta/Recepción) pasaron a `useActionState`: PIN incorrecto, importe inválido o mayor al saldo muestran el error junto al formulario conservando pedido/importe tipeados, sin recargar. Verificado en vivo en ambos flujos; E2E `comercio` actualizado al flujo nuevo (además elige una habitación libre para sus fechas, porque la 101 estaba ocupada por pruebas manuales del demo) y verde junto a `booking-payments` y `void-payment`.
- **Portal Mi Estadía según lámina (sin migración):** franja verde de bienvenida (hotel, «Hola, {primer nombre}» solo si el check-in ya está cargado —lectura de `web_checkin_info` solo titular—, si no «Mi estadía», «Habitación · rango corto»); fuera la tarjeta de número de reserva/estado; pestañas de texto pegadas a la franja con subrayado dorado `--site-accent` y nombres del editor de bloques; PIN como tarjeta blanca «Tu PIN de consumos» con dígitos grandes y aviso rojo conservando la revelación por botón y la renovación (0146); Check-in como una sola tarjeta blanca; bloques de `portal-block-view` al mismo lenguaje (horarios en una línea, reglas y agenda con botón outline conservando el texto accesible del PDF, wifi apilado con «Copiar clave» relleno, teléfonos píldora, enlace/PDF secundarios alineados) y secciones fijas (Cómo llegar, Wifi con copiar, Consumos) en el mismo estilo. Consumos/saldo, compartir con el grupo, códigos de un solo uso y la instalación siguen dentro de Mi Estadía.
- **Verificación:** `typecheck=0` y `lint=0` en la rama; E2E focalizados del portal **8/8** (`guest-pin`, `guest-checkin-portal`, `guest-portal-content`, `guest-rules-pdf`, `guest-agenda`, `guest-portal-pages`, `guest-one-time-code`); capturas `mi-estadia-a-n2-*` y PDF web/móvil de Mi Estadía regenerados en `D:\Desktop\diseno-illustrator\`. Sin migraciones nuevas en esta tanda. Las maquetas `diseno-propuestas*.html` quedan sin trackear.

**Pendiente:** merge de esta rama y publicación con respaldo fresco + smoke (autorizado en esta tarea); el registro de la versión publicada va en el paso siguiente.

## 2026-12-17 - Merge de los ajustes post-diseño y publicación (Worker `4dfc550f.`) (8.309)

**Contexto:** pedido del responsable («mergeá, y publicá. Igual que siempre») sobre la tanda 8.308 (búsquedas, QR, errores en línea y portal según lámina).

**Hecho comprobado:**
- **Merge:** #201 mergeado a `master` (`2b13476`, commit de código `187df87`), con CI verde («check» 1m0s).
- **Previo:** **146 migraciones aplicadas, 0 pendientes** (confirmado por catálogo en solo lectura; esta tanda no trae migraciones). Versión vigente: **`1f345053-36a1-4d10-a336-cb4a0a47169e`**, anotada como punto de vuelta.
- **Respaldo fresco:** par `tuhotel-20261217-094115` (`public` 1.448.237 bytes + `auth` 5.689 bytes), SHA-256 coincidente entre manifiesto, origen `D:\Respaldos\tuhotel` y segunda copia `E:\Respaldos\tuhotel\20261217-094115\`.
- **Publicación:** `npm run deploy:cloudflare` el **17/12/2026, 09:42:51-09:45:08 (-03:00)**, exit 0, desde `2b13476`. **Nueva versión del Worker: `4dfc550f-e068-4639-a41b-ea91f71453e3`** (incluye búsquedas ampliadas y automáticas, botón «QR» en Recepción y en la Cuenta, errores en línea en Comercio y cobros, y Mi Estadía según lámina con los bloques actuales). Smoke HTTP: `/login` **200**, `/h/demo-giraldilla` **200**, `/` 307 a `/login`, manifiesto de Mi Estadía **200** `application/manifest+json`; el HTML en vivo del portal ya sirve la franja de bienvenida (habitación y rango corto de fechas), las pestañas con subrayado dorado y el título «Tu PIN de consumos», sin la tarjeta vieja de número de reserva.
- **TXT:** cierre de la publicación agregado al final de `D:\Desktop\DATOS PARA CLAUDE.txt`.

**Pendiente:** mergear este registro. Siguen como trabajo futuro: pulido de sub-pantallas de Recepción (traslado/escaneo/móvil), resto de módulos sin pasada fina (Limpieza en adelante) y las decisiones heredadas anotadas en 8.307.

## 2026-12-17 - Notificaciones: poder borrar una y borrar las leídas (0147) (8.310)

**Contexto:** pedido del responsable («poder borrar las notificaciones»). Alcance elegido por chat: borrar una por una + «Borrar leídas» en masa, con confirmación; baja lógica (sin papelera) y migración aplicada en remoto con respaldo verificado, sin mergear ni publicar todavía.

**Hecho comprobado:**
- **Migración 0147 aplicada:** respaldo previo par `20261217-095407` (`public` 1.448.237 bytes + `auth` 5.687 bytes) verificado por SHA-256 en origen `D:\Respaldos\tuhotel` y en `E:\Respaldos\tuhotel\20261217-095407\`; aplicada **solo** `0147_notifications_soft_delete.sql` vía `db:migrate` (catálogo 147 aplicadas, 0 pendientes). La migración agrega `notifications.deleted_at` y un índice parcial de visibles; sin cambios de permisos (se escribe con el UPDATE de RLS vigente, miembro del hotel).
- **Lecturas:** `getNotifications` y `getUnreadNotificationCount` filtran `deleted_at is null`: lo borrado no aparece en la lista ni en el badge «sin leer».
- **Acciones y pantalla:** `deleteNotification` (una, con `ConfirmSubmit` «Sí, borrar») y `deleteReadNotifications` (todas las leídas del usuario, «Sí, borrar leídas»); las no leídas solo salen una por una. La fila queda en la base (reversible por SQL).
- **Verificación:** `typecheck=0`, `lint=0`; `test:db` **419/419** (la 0147 aplica limpia en la base efímera); flujo real en navegador con datos QA (sembradas 3, borrada la individual y las leídas, la no leída quedó visible; `deleted_at` puesto solo en las borradas, filas QA eliminadas al terminar); E2E nuevo `e2e/notifications.spec.ts` **verde** (con build previo, como exige el `webServer` de Playwright).
- **Registro:** D-293 y A-126; cierre anotado en `D:\Desktop\DATOS PARA CLAUDE.txt` y captura en `D:\Desktop\diseno-illustrator\capturas\notificaciones-borrar.png`.

**Pendiente:** revisión del responsable, merge y publicación con autorización aparte (la producción sigue con el Worker `4dfc550f…`, que ignora la columna nueva).
## 2026-12-17 - Portal del huésped sin encabezado del sitio; idioma en la franja (8.311)

**Contexto:** reporte del responsable con captura del portal en celular: se repetía el nombre del hotel (encabezado crema «Hotel Demo Giraldilla» arriba + nombre chico en la franja verde) y el encabezado ocupaba la primera vista. Pedido: que no aparezca ese encabezado y agregar el cambio de idioma ES/EN. Elecciones por chat: ES/EN dentro de la franja verde (arriba a la derecha) y nombre del hotel en chico conservado, como la lámina.

**Hecho comprobado:**
- **Sin encabezado del sitio en el portal:** `SiteHeaderGate` devuelve `null` en `mi-estadia`/`checkin` (se retiró el encabezado reducido de M3 y su prop `reducedHeader`); el portal abre directo con la franja de bienvenida. Las páginas del sistema (`reservar`, `agenda`, `privacidad`) conservan el encabezado completo y el pie del layout no cambia. La ruta vieja `/checkin` sigue redirigiendo a `mi-estadia#checkin`.
- **Idioma en la franja:** `LanguageSwitcher` suma la variante `tone="light"` (píldoras claras sobre verde, activo en blanco con texto primario, objetivo táctil 44 px, `aria-pressed`); la variante oscura del sitio público queda igual. El selector vive en la fila superior de la franja, junto al nombre del hotel en chico.
- **Saludo normalizado:** el primer nombre del titular pasa por `titleCaseName` («ELIAS» → «Elias»), solo presentación.
- **Verificación:** `typecheck=0`, `lint=0`; E2E focalizados verdes: `site-header` (incluye caso nuevo: 0 banners en el portal, «Hola, Elias» → «Hello, Elias» desde la franja), `guest-pin` y `guest-portal-pages` (aserciones M3 del encabezado reducido actualizadas al comportamiento nuevo). Capturas móviles en `D:\Desktop\diseno-illustrator\capturas\mi-estadia-sin-encabezado-*.png`, incluida la reserva del reporte (RG-000775: «Hola, Elias» / «Hello, Elias», 0 encabezados, `/reservar` conserva el suyo). Sin migración.
- **Registro:** D-294 y A-127 (D-293/A-126/E.223 son de la rama de notificaciones, aún sin mergear); cierre anotado en `D:\Desktop\DATOS PARA CLAUDE.txt`.

**Pendiente:** revisión del responsable, merge y publicación con autorización aparte (producción sigue en el Worker `4dfc550f…`).

## 2026-12-17 - Merge de notificaciones + portal sin encabezado y publicación (Worker `23e5b342.`) (8.312)

**Contexto:** pedido del responsable («mergeá y publica para poder verlo en el cel») sobre las dos ramas abiertas: notificaciones borrables (8.310, PR #203, con la migración 0147 ya aplicada en remoto) y portal sin encabezado con idioma en la franja (8.311, PR #204). Se mergearon ambas y se publicó una sola vez desde `master`.

**Hecho comprobado:**
- **Merges:** #203 a `master` (`55638e3`, código `193031f`) y #204 a `master` (`31a2965`, código `68160a0` + merge de convivencia `e531fc8` que resolvió los conflictos de registro conservando ambas entradas: D-293/A-126/E.223/8.310 y D-294/A-127/E.224/8.311). CI verde en ambos PRs.
- **Previo:** **147 migraciones aplicadas, 0 pendientes** (confirmado por catálogo en solo lectura; la 0147 ya estaba aplicada desde 8.310). Versión vigente: **`4dfc550f-e068-4639-a41b-ea91f71453e3`**, anotada como punto de vuelta.
- **Respaldo fresco:** par `tuhotel-20261217-101551` (`public` 1.449.457 bytes + `auth` 5.681 bytes), SHA-256 coincidente entre manifiesto, origen `D:\Respaldos\tuhotel` y segunda copia `E:\Respaldos\tuhotel\20261217-101551\`.
- **Publicación:** `npm run deploy:cloudflare` el **17/12/2026, 10:17:24-10:18:33 (-03:00)**, exit 0, desde `31a2965`. **Nueva versión del Worker: `23e5b342-99d0-41b7-886a-56b89c6f98b0`** (incluye el borrado de notificaciones con baja lógica 0147 y el portal sin encabezado del sitio con ES/EN en la franja). Smoke HTTP: `/login` **200**, `/h/demo-giraldilla` **200**, `/` 307 a `/login`, manifiesto de Mi Estadía **200** `application/manifest+json`. Chequeo de contenido en vivo con RG-000775: la página sirve «Hola, Elias», el selector ES/EN en la franja (`aria-pressed`), las pestañas con subrayado dorado y ningún encabezado renderizado.
- **TXT:** cierre de la publicación agregado al final de `D:\Desktop\DATOS PARA CLAUDE.txt`.

**Pendiente:** mergear este registro. Siguen como trabajo futuro: pulido de sub-pantallas de Recepción (traslado/escaneo/móvil), resto de módulos sin pasada fina (Limpieza en adelante) y las decisiones heredadas anotadas en 8.307.

## 2026-12-17 - Portal: la franja verde va al ras en el celular (8.313)

**Contexto:** pedido del responsable con captura del portal publicado en su celular: «el encabezado en el cel debe cubrir el verde toda la pantalla de arriba del cel; sin margen blanco del fondo».

**Hecho comprobado:**
- **Cambio acotado a la página del portal:** en pantallas chicas la franja de bienvenida ahora va al ras (ancho completo, pegada al borde superior, sin el margen crema del contenedor) con las esquinas redondeadas solo abajo, como la lámina del teléfono; en escritorio (`sm:` en adelante) sigue siendo la tarjeta centrada redondeada tal como quedó publicada. Lo implementan dos clases: el contenedor pasa a `pb-6` en móvil y la sección a `-mx-4 rounded-b-3xl` con `sm:mx-0 sm:rounded-3xl` arriba del breakpoint.
- **Verificación:** `typecheck=0`, `lint=0`; medición en navegador con RG-000775 —móvil (390px): franja en x=0, y=0, ancho=390, radio superior 0px e inferior 24px; escritorio (1440px): tarjeta centrada de 624px a 40px del borde superior con radio 24px—; capturas `mi-estadia-hero-al-ras-movil/desktop.png` y PDF móvil de Mi Estadía regenerado. E2E focalizados verdes con build previo: `site-header` (2) y `guest-pin` (1).
- **Registro:** D-296 y ajuste de A-127; cierre anotado en `D:\Desktop\DATOS PARA CLAUDE.txt`.

**Pendiente:** revisión del responsable; merge y publicación con autorización aparte (producción sigue en el Worker `23e5b342…`).

## 2026-12-17 - Merge del portal al ras y publicación (Worker `2513fa13.`) (8.314)

**Contexto:** pedido del responsable («mergeá y publica») sobre la tanda 8.313 (franja de bienvenida al ras en el celular), para verla en su teléfono.

**Hecho comprobado:**
- **Merge:** #206 mergeado a `master` (`664f808`, commit de código `e1764d9`), con CI verde.
- **Previo:** **147 migraciones aplicadas, 0 pendientes** (confirmado por catálogo en solo lectura; esta tanda no trae migraciones). Versión vigente: **`23e5b342-99d0-41b7-886a-56b89c6f98b0`**, anotada como punto de vuelta.
- **Respaldo fresco:** par `tuhotel-20261217-102930` (`public` 1.449.591 bytes + `auth` 5.686 bytes), SHA-256 coincidente entre manifiesto, origen `D:\Respaldos\tuhotel` y segunda copia `E:\Respaldos\tuhotel\20261217-102930\`.
- **Publicación:** `npm run deploy:cloudflare` el **17/12/2026, 10:31:02-10:32:13 (-03:00)**, exit 0, desde `664f808`. **Nueva versión del Worker: `2513fa13-87bb-4bcb-a464-c50f71516e9a`** (incluye la franja de bienvenida al ras en el celular: ancho completo y pegada arriba en pantallas chicas; en escritorio, tarjeta centrada como estaba). Smoke HTTP: `/login` **200**, `/h/demo-giraldilla` **200**, `/` 307 a `/login`, manifiesto de Mi Estadía **200** `application/manifest+json`. Chequeo de contenido en vivo con RG-000775: la página sirve «Hola, Elias», las clases al ras de la franja (`-mx-4`/`rounded-b-3xl`), el ES/EN en la franja y ningún encabezado renderizado.
- **TXT:** cierre de la publicación agregado al final de `D:\Desktop\DATOS PARA CLAUDE.txt`.

**Pendiente:** mergear este registro. Siguen como trabajo futuro: pulido de sub-pantallas de Recepción (traslado/escaneo/móvil), resto de módulos sin pasada fina (Limpieza en adelante) y las decisiones heredadas anotadas en 8.312.

## 2026-12-18 - Prueba de restauración del respaldo en base local descartable (8.315)

**Contexto:** tarea mensual de restauración con protección explícita del responsable: no escribir en la base remota, no aplicar migraciones, no publicar y no leer/imprimir `.env`. Solo local, en rama nueva.

**Hecho comprobado:**
- **Respaldo elegido y verificado:** par más reciente `tuhotel-20261217-102930` (`public` 1.449.591 bytes + `auth` 5.686 bytes en `D:\Respaldos\tuhotel`); SHA-256 de ambos volcados coincidente con sus manifiestos (tamaño y hash). TOC: `public` con 58 tablas de datos, 244 funciones, 84 políticas, 105 FK; `auth` solo datos de 2 tablas.
- **Procedimiento en una base local descartable** (mismo `embedded-postgres` de `tests/db/global-setup.ts`: cluster temporal en `%TEMP%`, puerto libre, UTF8/C): roles `anon/authenticated/service_role/authenticator/supabase_admin` + stubs `auth.uid()/role()/email()/jwt()` por claims; extensiones `pgcrypto/citext/btree_gist/pg_trgm/uuid-ossp` creadas (quedan en `public` local); estructura exacta de `auth` tomada con `pg_dump --schema-only` de solo lectura a temporal fuera del repo; orden **auth→public** con `pg_restore --no-owner --no-privileges --disable-triggers`. Errores de procedimiento resueltos en el script (nunca en remoto): `pg_restore` exige `-d` explícito en esta PC; el conteo de funciones debe excluir las propias de extensión; un `GROUP BY` en la consulta de membresía y un typo (`deptyp`) en dos intentos previos. Único error de la restauración de `public`: `schema "public" already exists` (esperado). **Corrida buena: 35,5 s** (intentos fallidos previos: 39 s y 13 s).
- **Evidencia:** `schema_migrations` **147** en ambos lados (última `0147_notifications_soft_delete.sql`); funciones propias (sin extensión) **244 = 244**, políticas **84 = 84**, índices **141 = 141** (el conteo crudo de funciones difiere —581 local vs 432 remoto— porque en local las extensiones creadas quedaron en `public` y en Supabase viven en otro esquema); `booking_balance` idéntico con claim de `hotel_admin`: RG-000767 **16.000.000**, RG-000774 **3.050.000**, RG-000775 **0** (centavos); un `auth.users` cruzado con su membresía activa (`hotel_admin`, Hotel Demo Giraldilla). Auth restaurado: 15 usuarios/identidades (los del respaldo).
- **Diferencias contra el remoto actual, explicadas:** solo 6 de 58 tablas difieren, todas por actividad **posterior** al volcado (verificado por `created_at > 2026-12-17T13:30:42Z` en remoto: 1 usuario, 1 reserva, 4 auditorías): `auth.users/identities` +1, `bookings`/`guests`/`booking_rooms`/`notifications`/`reception_scan_sessions` +1 cada una, `audit_log` +4. Ninguna diferencia atribuible a la restauración.
- **Limpieza:** cluster detenido y directorio temporal eliminado (verificado sin restos `lg-restore-*`); el script orquestador temporal también se borró. Sin escrituras remotas: la única lectura remota fue el conteo de comparación (tablas, migraciones, objetos, saldos y actividad posterior) y el `pg_dump --schema-only` de `auth`.
- **Documentación:** `docs/RESPALDOS.md` suma el paso a paso exacto de la restauración local descartable (con los dos errores de procedimiento ya conocidos) y la sección «Lo que el respaldo NO cubre y dónde se guarda» (secretos de Vault/Mercado Pago, archivos de Storage, configuración de Supabase Auth, secretos del Worker y `.env.local`), sin valores de secretos. Registro: D-298, A-128, E.228; nota en `D:\Desktop\DATOS PARA CLAUDE.txt`.

**Pendiente:** revisión del responsable y merge de esta rama (solo docs/registro; no hay cambios de código de aplicación). La prueba mensual siguiente toca en enero de 2027 (o antes de la próxima migración grande).

## 2026-12-18 - Diagnóstico de MFA_ENFORCEMENT_ENABLED (D-080), solo lectura (8.316)

**Contexto:** pedido de diagnóstico sin cambios (protección: solo lectura, sin escribir en remoto, sin publicar, sin tocar variables del Worker y sin leer `.env`). Alcance: roles obligados, flujo de enrolamiento/desafío, pérdida del factor y reseteo entre administradores, efectos colaterales, definición en el Worker y prueba segura. Código revisado: `src/lib/auth/mfa-policy.ts`, `src/lib/auth/session.ts`, layouts `(app)`/`(studio)`/`(platform)`, `/mfa`, `/account/security`, `/admin/usuarios` y acciones admin, rutas `src/app/api/*`, `wrangler.jsonc`, `scripts/worker-env.ts` y `tests/unit/auth-mfa.test.ts`.

**Hecho comprobado:**
- **Activación:** el requerimiento solo existe si `MFA_ENFORCEMENT_ENABLED === "true"` exacto (cualquier otro valor o ausente = desactivado). Hoy no figura en `vars` de `wrangler.jsonc` (que trae `APP_ENV=staging` entre otras), así que en el Worker desplegado vale `(sin definir)` —visible en `/admin/sistema` («MFA obligatorio»)— y **no se exige nada**.
- **A quién obliga (con el flag en true):** a enrolar, solo a administradores: global de plataforma (`isPlatformAdmin`) o usuario cuyo rol primario en algún hotel es `hotel_admin` (`isAdminSession` mira `roleCode`, no el arreglo multi-rol). A desafiar, a **cualquiera** con un factor verificado que entra en aal1 (también no administradores voluntarios). Sin factor y sin rol admin: entra sin 2FA. Estado de aseguramiento desconocido se trata como aal1.
- **Dónde se exige:** redirects en layouts `(app)` y `(studio)` (`challenge` → `/mfa`; `enroll` → `/account/security?requerido=1`) y en `requireSession()` (defensa en profundidad para server actions y API del panel que la usan). **Hueco relevado:** el layout `(platform)` solo exige `isPlatformAdmin` vía `requirePlatformAdminPage()` (sin chequeo MFA): el admin global puede ver páginas de solo lectura en `/admin` en aal1; sus acciones mutantes sí pasan por `requirePlatformAdminSession → requireSession` y frenan. Igual: el layout de editores `(editor)` no chequea en layout, pero sus acciones (`requireAgendaEditorSession`) sí.
- **Flujo en pantalla:** enrolamiento en `/account/security` (SecretClient): «Activar 2FA» → `mfa.enroll` TOTP (issuer «tuhotel») → QR + secreto manual → código de 6 dígitos con challenge+verify (cancelar desenrola el no verificado). Desafío en `/mfa`: código de 6 dígitos → challenge+verify contra `totp[0]` → vuelve a `/dashboard`. **Un solo factor en la UI:** si ya hay verificado, la pantalla muestra solo ese (el primero) y ofrece desactivarlo con un código vigente; no hay forma de enrolar un segundo desde la interfaz (Supabase vía API soporta varios factores, pero la app no lo expone) y **no hay códigos de recuperación**.
- **Pérdida del factor:** con factor verificado perdido, el usuario queda en loop de desafío (`/mfa`); `/account/security` también redirige a desafío, así que no puede auto-desactivarlo (desactivar exige código vigente) ni enrolar otro desde la pantalla. **En `/admin/usuarios` no existe acción para quitar el factor ajeno** (solo crear usuario, roles, activar/desactivar membresía, restablecer contraseña y borrar usuario no-admin/no-propio): las únicas vías hoy son externas a la app —panel de Supabase (borrar el factor en Auth) o API/`auth.admin.mfa.deleteFactor` con service role, que **no está implementado en el repo**— o apagar temporalmente el flag en el Worker para recuperar acceso y re-enrolar. Protecciones actuales del «último admin» son de cuentas/roles, no de MFA: no se puede borrar una cuenta de administrador global ni la propia, no se modifican membresías de administradores globales, y la base impide dejar un hotel sin su último `hotel_admin` activo (0136). Nada de eso evita el bloqueo MFA del único global: sin segundo admin con factor sano ni acceso a Supabase/Cloudflare, quedaría afuera; el flag apagado es la válvula de emergencia.
- **Efectos colaterales (confirmados sin cambios):** no afecta rutas públicas del sitio del hotel, Agenda pública/kiosco, portal del huésped por token (`mi-estadia`/`checkin`), iCal, webhooks de Mercado Pago (web/POS/agenda, por firma), callback OAuth de MP, tracking de agenda, `health`, `client-error` ni el cron interno (`/api/internal/mp-token-refresh`, header secreto, sin sesión). Sí frena, como es buscado, API/acciones del panel que usan `requireSession`/`requirePermission`/`requirePlatformAdminSession`/`requireAgendaEditorSession` (`assist`, `upload`, `bookings/move`, `reports/export`, backup de hotel). `pos/sale-status` no usa `requireSession` (RLS por sesión), así que el flag tampoco la toca. Límite del diseño: el enforcement vive en la capa app (layouts + `requireSession`); Postgres/RLS no chequea aal2.
- **Definición en el Worker:** runtime manda Cloudflare (vars/secrets del Worker, antepuestas al bundle por el adapter). Sin entrada en `wrangler.jsonc`, el valor desplegado solo puede venir del panel (`wrangler secret put` o Variables del dashboard); un `wrangler deploy` no borra vars definidas solo en el panel (quedan fuera del repo: drift invisible). Si se suma a `vars` del `wrangler.jsonc`, el repo pasa a ser la fuente de verdad y cada deploy la impone. El chequeo `worker-env.ts --check` solo exige `MFA_ENFORCEMENT_ENABLED=true` (+ `SENTRY_DSN`) cuando el entorno de **build** trae `APP_ENV=production` (lee `.env.local`/shell de esta PC, no el binding vivo): con el `APP_ENV=staging` actual no bloquea ningún deploy. Es una variable de política no secreta: al activar conviene versionarla en `wrangler.jsonc` junto al paso a `APP_ENV=production` ya decidido como pendiente.
- **Prueba segura:** la política pura ya está cubierta por `tests/unit/auth-mfa.test.ts` (flag off/on, enroll/challenge/ok, rol no admin, estado desconocido). En local: levantar con la variable seteada en la sesión (`$env:MFA_ENFORCEMENT_ENABLED="true"`) **sin tocar `.env`**, y usar solo una cuenta desechable (crear usuario QA `hotel_admin` del demo desde `/admin/usuarios`, o la cuenta e2e de plataforma del global-setup); nunca enrolar las cuentas reales del responsable/owner. La dev local apunta a la misma Supabase de staging/demo, así que el alta del factor escribe ahí: al terminar, desactivar el factor con código vigente y borrar la cuenta QA. No hay Worker de staging separado (`tuhotel.app` es el único; `APP_ENV=staging` es etiqueta), así que no se prueba prendiendo el flag en producción.

**Pendiente:** ninguna acción tomada (solo lectura). Si se decide activar: (1) cerrar el hueco del layout `(platform)` en aal1, (2) sumar acción admin auditada «quitar factor MFA» en `/admin/usuarios` o aceptar el panel de Supabase como única vía, (3) garantizar ≥2 administradores globales con factor sano antes de prender, y (4) versionar la variable en `wrangler.jsonc`. Todo con autorización aparte.
## 2026-12-18 - M15: endurecer la renovación del PIN por el huésped (0148 escrita, sin aplicar) (8.317)

**Contexto:** tarea M15 con protección explícita (sin escribir en remoto, sin aplicar migraciones, sin publicar, sin leer `.env`). Diseño de datos aprobado por el responsable en dos pasos (columnas en `bookings`, RPC dedicada de setting, badge y textos), con tres condiciones: cast del setting con `coalesce(..., true)` verificado y testeado, UPDATE directo de las columnas nuevas denegado a `authenticated`/`anon` con test, y merge de settings sin pisar claves con test. Numeración 8.317/D-299/A-129/E.229 para no colisionar con 8.315-8.316/D-298/A-128/E.228 de la rama de restauración/diagnóstico aún sin mergear.

**Hecho comprobado:**
- **Migración `0148_guest_pin_renewal_limits.sql` escrita y NO aplicada en remoto** (solo en la rama): columnas `guest_pin_renewals_count` (check 0..5) y `guest_pin_last_renewed_at` en `bookings`, con backfill desde `audit_log` (`guest_renew_charge_pin`, topeado a 5). `guest_renew_charge_pin` (create or replace, misma exposición anon/authenticated que 0146): interruptor `coalesce(nullif(settings->>'guest_pin_renewal_enabled','')::boolean, true)`, tope 5 con el texto amable acordado, cooldown 60 s contra la columna bajo el lock de fila, contador+hora en el mismo UPDATE del hash y `renewal_number` en la auditoría (sin PIN). `reissue_charge_pin` (create or replace sobre la definición 0111): reinicia contador a 0 y hora a null al reemitir. `guest_portal_info` (create or replace sobre 0135): suma contador, última renovación e `guest_pin_renewal_enabled` a los JSON existentes. `set_hotel_guest_pin_renewal_config` nueva: `settings.manage`, fusiona la clave con `||` sin pisar el resto, audita.
- **Condición 2 verificada contra el remoto en solo lectura antes de escribir:** `authenticated` sí tiene UPDATE de tabla sobre `bookings` en Supabase (privilegios por defecto). Por eso la 0148 suma un trigger BEFORE UPDATE (después del backfill) que rechaza cambiar esas columnas cuando `current_user` es `authenticated`/`anon`, con mensaje claro en español y errcode 42501; las RPC security definer corren como dueño y no se afectan, y el UPDATE directo de otras columnas sigue funcionando. SELECT de las columnas nuevas solo para `authenticated`. En la base efímera local el test reproduce los privilegios por defecto de Supabase (UPDATE de tabla + policy temporaria) y verifica los tres comportamientos.
- **Pantallas:** Configuración suma el interruptor «Permitir que el huésped renueve su código desde Mi estadía» (encendido por defecto) en la sección avanzada de Cobros, con RPC y permiso `settings.manage` (acción `saveHotelGuestPinRenewalConfig`). Recepción muestra el badge «Código renovado por el huésped · HH:mm · N de 5» (hora del hotel) en la fila de badges de la tarjeta, solo `checked_in`; la Cuenta lo muestra en el hero verde de saldo, también solo `checked_in`; sin notificaciones. Mi Estadía: sin interruptor o al tope no hay botón (textos acordados; al tope, `GUEST_PIN_RENEWAL_LIMIT_TEXT`) y la hora de la última renovación se muestra junto al botón o bajo el texto según el caso. Helper compartido `src/lib/guest-pin-renewal.ts` (badge, última renovación con fecha si no es de hoy, textos del límite).
- **Tests:** `tests/db/guest_pin_renewal.test.ts` (8 casos: default encendido+auditoría sin PIN, cooldown, UPDATE directo denegado 42501 en ambos roles con SELECT permitido, tope 5 y error al 6.º, reinicio por reemisión, merge de settings con claves previas intactas y permiso denegado a recepción, cast seguro con clave ausente/`{}`/vacía —`settings` es NOT NULL, el caso null no existe en el modelo—, aislamiento por hotel y solo `checked_in`), `tests/unit/guest-pin-renewal.test.ts` (badge/textos/hora por zona horaria). `typecheck=0`, `lint=0`, **`npm test` 523 unitarias + 427 DB verdes** en la efímera local (la 0148 aplica ahí). `e2e/guest-pin.spec.ts` actualizado (hora de última renovación, tope sin botón, interruptor apagado) pero **no corrido**: su corrida única va cuando vos autorices aplicar la 0148 en remoto.
- **Registro:** D-299, A-129 (la reemisión también limpia el cooldown), E.229; nota en `D:\Desktop\DATOS PARA CLAUDE.txt`.

**Pendiente:** tu revisión del SQL de la 0148 (va pegado en el resumen de entrega). Recién con tu autorización aparte: aplicar la 0148 en remoto (respaldo previo, igual que siempre), correr el E2E `guest-pin` una vez, y mergear/publicar.

## 2026-12-18 - M15: 0148 aplicada en remoto (con autorización) + E2E guest-pin falló una vez por un testid (8.318)

**Contexto:** autorización expresa del responsable en este mensaje para aplicar solo la migración 0148 con el procedimiento habitual (`npm run db:migrate`), sin leer `.env`, dejando el PR sin mergear y sin publicar. Numeración 8.318 para no colisionar con la rama de restauración/diagnóstico (8.315/8.316).

**Hecho comprobado:**
- **Previo:** en la rama `m15-renovar-pin` la única migración nueva contra `master` es la 0148, y el catálogo remoto (solo lectura) confirmó 147 aplicadas con pendiente único `0148_guest_pin_renewal_limits.sql`. Respaldo fresco par `tuhotel-20261218-231848` (`public` 1.450.207 bytes + `auth` 5.995 bytes), SHA-256 coincidente entre manifiesto, origen `D:\Respaldos\tuhotel` y segunda copia `E:\Respaldos\tuhotel\20261218-231848\`.
- **Aplicación:** `npm run db:migrate` aplicó solo la 0148 (exit 0). Verificación remota de solo lectura: **148 aplicadas, 0 pendientes**; existen `guest_pin_renewals_count` (integer not null), `guest_pin_last_renewed_at` (timestamptz), el trigger `bookings_guard_guest_pin_renewal_columns` y la función `set_hotel_guest_pin_renewal_config`. Backfill coherente: 4 reservas vigentes con renovaciones, suma de contadores 5, 9 eventos en `audit_log` (incluye renovaciones de reservas QA ya borradas por la limpieza de pruebas; la auditoría es inmutable) y **0 discrepancias** contra `least(eventos,5)`/última fecha por reserva vigente.
- **E2E `guest-pin` (una sola corrida, build previo OK): FALLÓ** en `guest-pin.spec.ts:168` —el assert del límite (`guest-pin-last-renewal` visible) tras pasar el texto del límite y la ausencia del botón—. Causa: en la rama sin botón (tope/interruptor) el párrafo «Última renovación: HH:mm» se renderizaba **sin `data-testid`** (confirmado en el snapshot del fallo: el texto estaba). Fix aplicado en esta rama: `data-testid="guest-pin-last-renewal"` también en esa rama de `page.tsx`. **El E2E no se repitió**, por instrucción expresa de no repetirlo sin avisar; queda para rerun con autorización.
- **Estado:** PR #209 actualizado con el fix y este registro, **sin mergear y sin publicar**; producción sigue sin la 0148 en código (la columna/funciones ya existen en la base y no afectan al Worker vigente, que no las referencia).

**Rerun del E2E (autorizado en este mensaje, una sola repetición): PASÓ.** Con el fix del `data-testid` subido (`a3b61d6`) y build previo, `e2e/guest-pin.spec.ts` verde **1/1** (35,1 s el test). El PR #209 queda listo para mergear, sin mergear ni publicar (producción sigue en el Worker `23e5b342…`; la 0148 ya está aplicada en la base, así que el merge + deploy posterior no requiere otra migración).

**Pendiente:** merge y publicación con autorización aparte.
## 2026-12-18 - Recepción: la seña del check-in se registra por la RPC antes del check-in (8.320)

**Contexto:** tarea con protección de solo lectura remota (sin escribir en DB remota, sin migraciones, sin publicar, sin leer `.env`), rama nueva `reception-checkin-deposit-rpc` desde `master`. Numeración 8.320/D-301/A-131/E.231 para no colisionar con las ramas abiertas de restauración (8.315/D-298) y M15 (8.317-8.318/D-299).

**Hecho comprobado:**
- **Estado anterior:** `checkIn` (Recepción desktop) hacía primero `check_in_booking` y después un INSERT directo en `payments` con `type='deposit'` clavado, sin validar saldo ni permiso de pagos; si el insert fallaba, el check-in ya existía. Era el **único insert directo a `payments` en código de app** (grep en `src/`): los demás son fixtures SQL de tests DB. La otra vía de check-in (`checkInBooking` en Reservas) no pide seña y no se tocó; la recepción móvil tampoco pide seña.
- **Cambio:** núcleo común `attemptCheckIn`: con importe > 0 primero `registerPaymentForBooking` (librería de la RPC 0141, con la reserva todavía confirmada para que el tipo salga `deposit` —o `full` si cubre el saldo—) y recién después `check_in_booking`. Pago rechazado (saldo/permiso/cancelada) = sin check-in. Pago registrado + check-in fallido = error «La seña quedó registrada. Reintentá el check-in sin volver a cargarla. (…)». Sin seña: comportamiento actual. Escritorio: nuevo componente cliente `CheckInForm` con `useActionState` (error en línea, patrón M16) e inputs **controlados**; móvil: wrapper clásico `checkIn` por redirect, sin cambios de flujo.
- **Tests:** unitarios nuevos `reception-checkin-action.test.ts` (6: orden pago→check-in por `invocationCallOrder`, rechazo sin check-in con error como estado, mensaje de seña ya registrada, sin-seña no llama al pago, y el clásico por redirect en rechazo y en éxito); DB nuevos `reception_checkin_deposit.test.ts` (4: tipo `deposit` con reserva aún confirmada y tipo conservado tras el check-in, importe mayor al saldo rechazado sin pago ni check-in, sin permiso `payments.create` rechazado 42501, pago completo = `full`). La limpieza del spec DB sigue el patrón de la suite (los pagos son inmutables incluso para el superuser: quedan en la efímera).
- **Verificación:** `typecheck=0`, `lint=0`, **`npm test` 523 unitarias + 423 DB verdes**. E2E `reception.spec.ts` (con segmento nuevo de seña: error en línea por saldo, conservación del importe, check-in válido con pago `deposit` en DB) corrido **una sola vez** con build previo: **falló** en conservar el importe tipeado (`toHaveValue("99999")` recibió `""`) porque el input era no controlado y React lo resetea tras la acción; la alerta de saldo sí apareció en línea (el orden RPC→check-in quedó probado en vivo). Corregido a inputs controlados (seña y método) en el mismo commit. **Rerun autorizado (una repetición, 18/12/2026): `e2e/reception.spec.ts` PASÓ 1/1** (1,2 min el test) con el fix: error en línea por saldo conservando el importe, segundo intento válido con pago `deposit` de 40000 y check-in efectivo verificados en DB por el propio spec.
- **Registro:** D-301, A-131 (la seña exige `payments.create` además de `reception.operate`), E.231; nota en `D:\Desktop\DATOS PARA CLAUDE.txt`.

**Pendiente:** revisión del responsable; merge/publicación con autorización aparte. El PR #210 queda listo para mergear (CI del head verde, sin mergear).
## 2026-12-18 - Recepción: ninguna reserva se pierde por filtro de fecha exacta (8.321)

**Contexto:** tarea con protección de solo lectura remota (sin escribir en DB remota —el E2E usa sus fixtures QA del demo y los limpia—, sin migraciones, sin publicar, sin leer `.env`), rama nueva `reception-filtros-fecha` desde `master`. Numeración 8.321/D-302/A-132/E.232 para no colisionar con las ramas abiertas (restauración 8.315/D-298, M15 8.317/D-299, seña en check-in 8.320/D-301).

**Hecho comprobado:**
- **Helper puro nuevo** `src/lib/reception-lists.ts`: `classifyReceptionBooking(booking, today)` con el «hoy» ya resuelto por `hotelToday(hotel.timezone)` —confirmadas con ingreso ≤ hoy → `arrivals`; ingreso = mañana → `arrivingSoon` (sin cambios); en casa con salida ≤ hoy → `departures`; en casa con salida > hoy → `inHouse` (incluye anticipados con ingreso > hoy; las vencidas no se duplican)—; `receptionListBadge` con singular («hace 1 día») y plural, `daysBetweenDates` y `nextDateString`.
- **Pantalla:** las cuatro listas de Recepción se arman con el helper (antes: igualdad exacta de fecha); los contadores y StatCards salen del largo de esas listas, así que incluyen atrasadas/anticipados/vencidas. En la tarjeta: badge ámbar sólido (`warning` sólido) «Ingreso atrasado · hace N días» + enlace «Ver en Reservas» (`/bookings#booking-<código>`) para las atrasadas (mismo formulario de check-in que las de hoy; el no-show sigue en Reservas), «Salida vencida · hace N días» en Salidas y «Ingreso anticipado» en En casa. La ocupación de hoy no cambia: sigue filtrando por `currentLines(..., today)`, así que un anticipado no suma hasta su día. Búsqueda y «Llegan pronto» intactos; cada reserva cae en una sola pestaña por construcción del helper.
- **Verificación:** `typecheck=0`, `lint=0`; unitarios nuevos `tests/unit/reception-lists.test.ts` (11: hoy/ayer/mañana en las tres listas, medianoche con zona ≠ UTC vía el «hoy» pasado, singular/plural, bisiesto y cruce de año); **`npm test` 528 unitarias + 419 DB verdes**; E2E `e2e/reception.spec.ts` (build previo, **una sola corrida**) **verde**: incluye fixtures QA nuevos —atrasada de ayer con badge/enlace/formulario, anticipada en En casa hoy, vencida de ayer en Salidas— limpiados por el `finally` existente del spec.
- **Registro:** D-302, A-132 (las atrasadas quedan visibles sin vencimiento automático), E.232; nota en `D:\Desktop\DATOS PARA CLAUDE.txt`.

**Pendiente:** revisión del responsable; merge/publicación con autorización aparte.

## 2026-12-19 - Etapa 1 de publicación: merges verificados + suite completa, sin desplegar (8.322)

**Contexto:** Etapa 1 (preparación y verificación) con protección: sin aplicar migraciones, sin escribir en la base remota por fuera de lo que la suite E2E hace por diseño, sin desplegar y sin leer `.env`. Al primer intento, `master` todavía no incluía #209/#210/#211 (seguían OPEN) y la base ya tenía la 0148 aplicada (148 en DB vs 147 archivos en repo): se frenó y se pidió autorización expresa, que llegó con el orden de merge obligatorio.

**Hecho comprobado:**
- **Merges en orden, CI verde sobre el head de cada PR antes de mergear:** #209 (`04ca5df`, sobre `9cbe0d6`), #210 (`54eabd5`, tras merge local de convivencia `cffbc4a` que resolvió solo los 4 registros conservando todas las entradas; el código auto-mergeó limpio) y #211 (`eb9b0a3`, tras merge local `dd0803a` con unión de ambas features donde chocaron: registros, `reception/page.tsx` —imports y badges de las dos features— y `e2e/reception.spec.ts` —segmentos de seña y de fechas—; sin tocar migraciones). `master` resultante: `eb9b0a3`. IDs de registro sin duplicar y sin renumerar (8.317-8.318/D-299/A-129/E.229 de #209; 8.320/D-301/A-131/E.231 de #210; 8.321/D-302/A-132/E.232 de #211).
- **Catálogo (solo lectura, antes y después):** 148 archivos en el repo (incluida `0148_guest_pin_renewal_limits.sql`), 148 aplicadas, 0 pendientes, 0 extras en DB.
- **Sobre ese `master`:** `typecheck=0`, `lint=0`, **`npm test`: 540 unitarias (75 archivos) + 431 DB (70 archivos), todo verde** (90,4 s la parte DB).
- **Respaldo previo a la verificación E2E:** par `tuhotel-20261219-004215` (`public` 1.460.237 bytes + `auth` 5.993 bytes), SHA-256 coincidente entre manifiesto, origen `D:\Respaldos\tuhotel` y segunda copia `E:\Respaldos\tuhotel\20261219-004215\`. Worker vigente al momento de la etapa: **`2513fa13-87bb-4bcb-a464-c50f71516e9a`** (punto de vuelta si se publica).
- **Suite E2E completa, una sola vez** (`npm run test:e2e`, build previo OK, 38,4 min): **116 passed, 3 failed, 3 skipped**. Fallos: `editor` (conocido), `team` (conocido, en el alta de usuario) y `guest-portal-media` (nuevo en la lista: reproducible, ver abajo).
- **Reintento aislado, una sola vez, solo los 3 specs fallidos** (4,7 min): **18 passed, 1 failed**. `editor` y `team` verdes aislados → **flakes conocidos confirmados**. `guest-portal-media` volvió a fallar en el mismo assert (línea 167: espera el texto `Reglas QA.pdf` **dentro** del link y recibe solo `Reglas QA (PDF)`) → **no es flake**: es un assert desactualizado desde el rediseño 8.308, que movió el nombre/tamaño del PDF fuera del `<a>` (debajo, como metadata); preexistente a estos merges (ninguno de #209/#210/#211 toca el bloque PDF del portal) y expuesto recién al volver a correr la suite completa. No se modificó el spec en esta etapa.
- **BACKLOG:** E.229 actualizado (rerun de `guest-pin` verde y merge en #209).

**Pendiente:** autorización escrita aparte para `npm run deploy:cloudflare` (Etapa 2). Antes o junto con ella hay que decidir el assert de `guest-portal-media` (actualizar el spec a la metadata fuera del link es un cambio de test de minutos; publicar con ese rojo conocido también es posible, pero queda documentado acá y en el resumen de etapa).
## 2026-12-19 - Publicación de #209+#210+#211 desde master (Worker `97cb7dd0.`) (8.323)

**Contexto:** autorización expresa del responsable para desplegar con `npm run deploy:cloudflare` desde `master` (`eb9b0a3`), tras la Etapa 1 de verificación (8.322, en su PR #212 aún abierto; por eso esta sección es 8.323). Los tres merges entraron en orden (#209 `04ca5df`, #210 `54eabd5` con convivencia `cffbc4a`, #211 `eb9b0a3` con convivencia `dd0803a`), cada uno con CI verde previo; al mergear se resolvieron solo registros (y la unión de ambas features de Recepción en #211), sin tocar migraciones.

**Hecho comprobado:**
- **Previo:** `master` al día con `origin/master` y árbol limpio salvo maquetas sin trackear; catálogo en solo lectura: 148 archivos en repo = 148 aplicadas / 0 pendientes / 0 extras (la 0148 ya estaba aplicada desde su autorización del 18/12).
- **Respaldo fresco:** par `tuhotel-20261219-014223` (`public` 1.472.184 bytes + `auth` 5.988 bytes), SHA-256 coincidente entre manifiesto, origen `D:\Respaldos\tuhotel` y segunda copia `E:\Respaldos\tuhotel\20261219-014223\`.
- **Publicación:** `npm run deploy:cloudflare` el **19/12/2026, 01:44:05-01:48:19 (-03:00)**, exit 0, desde `eb9b0a3`. **Nueva versión del Worker: `97cb7dd0-f8e9-46a9-8835-75bbcda38024`** (incluye el tope/interruptor de renovación del PIN de M15, la seña del check-in por RPC 0141 y las listas de Recepción sin filtro de fecha exacta). Punto de vuelta: `2513fa13-87bb-4bcb-a464-c50f71516e9a`.
- **Smoke en producción:** `/login` 200, `/h/demo-giraldilla` 200, `/` 307 a `/login`, manifiesto de Mi Estadía 200 `application/manifest+json`. Con sesión del demo y una reserva en casa real: Recepción carga sin errores, Mi Estadía responde y muestra la sección del PIN («Tu PIN de consumos»), y la Cuenta carga con el saldo visible y sin errores (capturas `prod-smoke-*.png` en el paquete de diseño).

**Pendiente:** mergear este registro (con la rama de Etapa 1 #212, que trae 8.322; sin colisión de numeración). El assert desactualizado de `guest-portal-media` se corrige en su rama aparte (solo test).
## 2026-12-19 - Fix del assert de guest-portal-media (rama aparte, sin desplegar) (8.324)

**Contexto:** paso 6 de la publicación autorizada: corregir en rama aparte el assert desactualizado de `e2e/guest-portal-media.spec.ts` (la metadata del PDF va debajo del enlace desde 8.308) y correr ese spec una vez.

**Hecho comprobado:**
- **Fix:** los asserts pasan de esperar nombre/tamaño dentro del `<a>` a buscarlos en la página (`Reglas QA.pdf` y `<n> B` como texto visible, debajo del enlace). Sin tocar código de producto.
- **Corrida única: falló por un typo introducido en el propio arreglo** (`PDF_FIXTICIO` en vez de `PDF_FICTICIO`, `ReferenceError` en la línea del tamaño). El snapshot del fallo confirma que la metadata está en pantalla tal como se espera tras el fix de fondo («Reglas QA.pdf · 51 B» en un párrafo debajo del link, y el nombre de archivo correcto en el assert anterior, que sí pasó). El identificador quedó corregido en la rama. **Rerun autorizado (una repetición): `guest-portal-media` PASÓ 1/1** (34,5 s el test) con el identificador corregido.

**Pendiente:** merge de esta rama (PR #214, listo para mergear sin mergear) y de los PR de registro #212/#213, con autorización aparte.

## 2026-12-19 - Respaldo diario cifrado con age: Etapa 1 (script probado con ficticios, sin tarea) (8.325)

**Contexto:** diagnóstico previo (18/12/2026) aprobado con precisiones del responsable: age como cifrador con clave pública en `D:\Respaldos\automatico\config.json` (la privada NO está en la PC ni la ve el asistente), copias locales `D:`/`E:` sin cifrar como hoy, en Drive solo `.age`, y dedupe si el último OK tiene menos de 20 h. Esta Etapa 1 autoriza: instalar age portable verificado, crear `scripts/backup-diario.ps1` + sección en `docs/RESPALDOS.md`, probar solo con clave descartable y ficticios (Drive simulado en carpeta temporal de prueba, borrada al terminar), sin cifrar ni subir respaldo real y **sin crear la tarea programada**. Numeración 8.325/D-304/A-133/E.233 para no colisionar con las ramas abiertas (restauración 8.315, M15 8.317-18, seña 8.320, fechas 8.321, publicación 8.323-8.324).

**Hecho comprobado:**
- **age instalado y verificado:** release oficial `v1.4.0` (`FiloSottile/age`, `age-v1.4.0-windows-amd64.zip` 20.272.849 bytes) descargado a `D:\Respaldos\automatico\tools\` (fuera del repo, sin admin); SHA-256 descargado `127128b0…b45f` **coincidente con el digest publicado** por la API de la release antes de usarlo; `age.exe --version` = v1.4.0. No se instaló nada más. `config.json` real creado con `ageRecipient` vacío (la Etapa 2 lo completa con la pública real), `drivePath=G:\Mi unidad\tuhotel-respaldo-cifrado`, retenciones 7+4 (Drive) y 7 pares (local), dedupe 20 h, alerta 36 h.
- **Script `scripts/backup-diario.ps1`:** valida config/clave/drive/age.exe **antes de escribir nada** (sin clave pública falla claro y no crea log ni copia); dedupe <20 h por marcador `ultimo-ok.txt`; alerta >36 h (archivo en escritorio + WARN en log); invoca `npm run db:backup` (la URL solo la lee ese script desde `.env.local`, nunca en este ni en la tarea); verifica SHA-256/tamaño del par contra manifiestos; cifra ambos `.dump` con age a la pública (staging local que se borra tras copiar); copia a Drive vía `.uploading-<marca>` + renombrar (si el destino ya existe, omite); promueve semanal (domingo o primera de la semana); rota Drive 7+4 y locales 7 pares; recién entonces escribe el marcador. Log sin secretos en `automatico\backup-diario.log`.
- **Prueba de punta a punta solo con ficticios** (clave age descartable, dumps ficticios con manifiestos reales, «Drive» simulado en temporal, todo borrado al terminar; la carpeta real en `G:` no se creó): sin clave → error claro sin escribir; flujo completo → `.age` de ambos en Drive con manifiestos, rotación a 7 diarios; segunda corrida → dedupe omitido registrado; marcador de 40 h forzado → alerta escrita + WARN; descifrado con la clave de prueba → byte a byte idéntico (SHA-256). Errores de procedimiento encontrados y corregidos durante la prueba: la extracción de la clave pública en el arnés, la validación de formato (age 1.4 genera claves híbridas ML-KEM de ~1959 caracteres, no 62: el script acepta todo `age1...` bech32) y el filtro de archivos del par (debe ser `tuhotel-<marca>.dump`). No se cifró ni subió ningún respaldo real; la clave descartable se eliminó con el temporal.
- **Sin cambios de TS** (solo script PowerShell nuevo + docs/registro): typecheck/lint no aplican a esta entrega.
- **Registro:** D-304, A-133, E.233; nota en `D:\Desktop\DATOS PARA CLAUDE.txt`.

**Pendiente (Etapa 2, con autorización aparte):** generar el par de claves fuera de la PC y cargar solo la pública en `config.json`; crear `G:\Mi unidad\tuhotel-respaldo-cifrado`; registrar la tarea (diaria 03:00 + al iniciar sesión, `StartWhenAvailable`, solo con sesión iniciada, snippet exacto en `docs/RESPALDOS.md`); corrida manual de prueba y restauración de prueba descifrando con la privada.

## 2026-12-19 - Respaldo diario cifrado: Etapa 2 ejecutada (clave cargada, tarea registrada, corrida real OK) (8.326)

**Contexto:** Etapa 2 autorizada por el responsable (mergear #215 ya hecho en su mensaje anterior; después, clave pública real, carpeta en Drive, tarea programada y primera corrida manual real, sin descifrar por parte del asistente y sin publicar). Numeración 8.326/D-305/E.233 actualizada para no colisionar con las ramas abiertas.

**Hecho comprobado:**
- **Clave:** el primer par quedó descartado por seguridad después de que su clave privada se pegara en un chat (no se reprodujo ni se escribió en ningún archivo; no se usó para cifrar nada). El responsable generó un par nuevo y aportó solo la línea pública (`age1pq1…`, 1959 caracteres, híbrida ML-KEM de age 1.4), escrita en `ageRecipient` de `D:\Respaldos\automatico\config.json` y validada cifrando un archivo ficticio de prueba (exit 0, temporal borrado). La privada nueva fue generada en esta PC a pedido del responsable y queda en su custodia para moverla a su gestor/offline y borrarla de la PC; el asistente no leyó su contenido (solo extrajo la línea pública por el comando aportado) y no la necesita para cifrar.
- **Robustez de la tarea:** la tarea apunta a una **copia** de `scripts/backup-diario.ps1` en `D:\Respaldos\automatico\backup-diario.ps1` (misma versión que el repo, con el parámetro `-RepoDir` agregado en esta rama para que el `npm run db:backup` corra en la carpeta del proyecto aunque el script viva fuera). Así, cualquier cambio de rama en el proyecto no mueve ni rompe la tarea; la copia se refresca copiando de nuevo el script del repo.
- **Tarea registrada:** `TuHotel-RespaldoDiario` — acción `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "D:\Respaldos\automatico\backup-diario.ps1" -ConfigPath "D:\Respaldos\automatico\config.json" -RepoDir "D:\PROYECTOS\LaGiraldilla\plataforma-muse"` (solo rutas, sin secretos); disparadores diario 03:00 y al iniciar sesión; `StartWhenAvailable=True`, `MultipleInstances=IgnoreNew`, límite 30 min, principal interactivo sin contraseña guardada; estado Ready, próxima corrida 20/12/2026 03:00. Carpeta `G:\Mi unidad\tuhotel-respaldo-cifrado\` creada (DriveFS presente; la unidad `G:` es Google Drive).
- **Corrida manual real vía la propia tarea:** respaldo `20261219-033724`, SHA-256 verificado contra manifiestos, cifrado y copiado a Drive (`.age` de 1.474.767 y 7.655 bytes + manifiestos; hashes locales coinciden con los manifiestos copiados), rotación local aplicada, log sin secretos y `LastTaskResult=0` (~100 s). Segunda ejecución inmediata: **omitida por dedupe <20 h** (exit 0). Detalle encontrado y corregido en esta etapa: los mensajes de log de dedupe/alerta salían con placeholders `{0:N1}` sin formatear (el `-f` quedaba atado a la llamada a `Write-Log`); quedó corregido en el script del repo y en la copia de la tarea, reverificado con otra corrida omitida ya formateada.
- **Sin descifrado por el asistente** (la privada no está en la PC para él): la restauración de prueba desde el `.age` la hace el responsable con su clave.
- **Registro:** D-305 y E.233 actualizado; nota en `D:\Desktop\DATOS PARA CLAUDE.txt`.

**Pendiente:** custodia de la privada por el responsable (moverla a su gestor/offline y borrar el archivo de la PC), su prueba de descifrado, y merge de este PR con autorización aparte.

## 2026-12-19 - Prueba de descifrado autorizada del respaldo cifrado (clave solo como -i de age) (8.327)

**Contexto:** prueba de descifrado autorizada expresamente por el responsable en este mensaje: usar la clave privada solo como argumento `-i` de age, sin abrirla, imprimirla ni copiarla a ningún registro; sin escribir en la base remota (única lectura remota: el `pg_dump --schema-only` de `auth` del procedimiento documentado), sin migraciones y sin publicar. La clave se generó en la PC a pedido del responsable y queda en su custodia para moverla a su gestor/offline y borrarla de la PC por él.

**Hecho comprobado:**
- Se copiaron a `D:\prueba-descifrado` los `.age` y manifiestos de `20261219-033724` desde Drive, se descifró cada `.age` con `age -d -i <clave>` (exit 0 en ambos) y el **SHA-256 de cada descifrado coincidió con su manifiesto** (tamaños 1.472.756 y 5.996 bytes).
- Restauración en PostgreSQL efímero local descartable (mismo mecanismo documentado: roles/stubs de Supabase, extensiones, estructura exacta de `auth` por pg_dump de solo lectura, orden auth→public): único error el esperado `schema "public" already exists`. Conteos: `auth.users`=16, `auth.identities`=16, `hotels`=5, `rooms`=13, `bookings`=322, `rates`=166, `memberships`=10; `schema_migrations`=148 (última `0148…`).
- **Limpieza:** base efímera detenida y carpeta temporal completa eliminada (incluidos los dumps descifrados); el archivo de clave privada **no** se borró (lo elimina el responsable al guardar la clave en su gestor), y su contenido nunca se leyó, imprimió ni registró.

**Pendiente:** custodia de la privada por el responsable; merge de este PR con autorización aparte.

## 2026-12-19 - Seguridad del pago web: `initiateWebPayment` atado al hotel del slug + `checkin_token` (en rama, sin publicar) (8.328)

**Contexto:** diagnóstico de solo lectura del responsable (la búsqueda era solo por `code`, global de facto por secuencia pero único por hotel en el esquema, sin exigir token ni límite) y autorización expresa para implementar el arreglo en rama nueva con PR, sin mergear ni publicar, sin leer `.env`, sin migraciones y sin escribir en remoto.

**Hecho comprobado:**
- `src/app/h/[slug]/actions.ts`: la acción resuelve el hotel desde el slug en el servidor (activo y publicado, vía cliente admin) y busca la reserva por `hotel_id + code`; trata el `error` de `maybeSingle` (hotel y reserva). No hallada, de otro hotel o con token inválido devuelven el **mismo** mensaje genérico («No encontramos esa reserva para este hotel.») y no se alcanza Mercado Pago. El `checkin_token` es obligatorio (formato UUID + comparación en tiempo constante `secureTokenEqual`, patrón de `safeEqualHex`) y se verifica **antes** de los mensajes de estado/monto/cuenta.
- Formularios: el token viaja en campo oculto reusando lo que ya existía (`submitWebBooking` ya redirige a `/reservar?code=…&t=…` y la misma página ya enlaza el check-in con ese token; en el sitio se sumó el paso del `t` existente a `bookingToken`). Sin lugares nuevos de exposición. Enlaces viejos solo con código ya no inician el pago (A-134).
- Tests nuevos `tests/unit/web-payment-initiate.test.ts` (8): mismo código en A y B con cuentas MP distintas (cada slug usa token/seña/sandbox de su hotel), código y token de B desde la página de A → genérico y cero llamadas a MP, sin token → genérico y cero llamadas, token inválido/no-UUID, código inexistente, error de `maybeSingle`, kill-switch, y regresión del flujo legítimo en ambos hoteles. Verificación: `typecheck` 0, `lint` 0, `npm test` exit 0 (**548 unitarias + 431 DB**), E2E `public.spec.ts` una sola corrida **8/8** (alta web → redirect a `/reservar` → formulario de pago renderizado).
- **Punto 3 (límite de intentos) NO implementado a propósito:** el patrón existente cuenta reservas creadas (`bookings.ip_address`, 0034/0049), no intentos fallidos de pago; hacerlo bien exige migración nueva (tabla/RPC de intentos). Queda propuesta con SQL aparte (futura 0149) en el PR, sin archivo de migración en esta rama.

**Decisión registrada:** D-306 — este arreglo (hotel + código + token) y la migración de intentos son **requisito previo a activar cobros reales con Mercado Pago** (E.98).

**Pendiente:** revisión del responsable; merge y publicación con autorización aparte; migración de intentos por IP/código con autorización aparte antes de cobros reales.
## 2026-12-19 - `saveBookingGuests` por RPC `save_booking_guests` (0149 escrita, sin aplicar en remoto) (8.329)

**Contexto:** tarea del responsable en rama nueva con PR sin mergear: reemplazar el cliente admin/service-role de `saveBookingGuests` por una RPC. Sin escribir en remoto, sin aplicar migraciones y sin publicar; el E2E de recepción corre **solo después de que el responsable apruebe el SQL**. Numeración saltea la reservada en el PR #217 abierto (8.328/D-306/A-134/E.234).

**Hecho comprobado:**
- Nueva migración **0149** (`save_booking_guests(p_hotel_id, p_booking_id, p_guests jsonb)`, security definer, `search_path` fijo): exige sesión, membresía activa (`is_hotel_member`) y permiso `reception.operate`; la reserva se busca por `id + hotel_id` con `FOR UPDATE`; solo admite `confirmed`/`checked_in` (rechaza pending/cancelled/expired/no_show/checked_out con mensaje claro); valida el payload completo **antes** de escribir (array, cantidad 1..esperado, posiciones 1..esperado sin duplicar, nombre ≤120, documento 3..40 si viene, alineado al check-in web 0053) y aplica insert/update por posición en una sola transacción, conservando el comportamiento actual (titular en posición 1 sin nombre válido y «Persona N» en el resto al insertar; `document_type='dni'` al insertar; conservar nombre/documento previos si lo enviado no alcanza). Audita actor/hotel/reserva/código/posiciones tocadas **sin nombres ni documentos**. `revoke all … from public, anon; grant execute … to authenticated`.
- Acción: `saveBookingGuests` ya no usa el cliente admin; lee solo adultos/menores (acotado al hotel) para armar el payload, llama la RPC con el cliente del usuario y mapea sus errores en español. El otro uso de admin en el archivo (`checkOut`) no se tocó.
- Tests DB nuevos `tests/db/save_booking_guests.test.ts` (8): happy path con fallback «Persona N» y titular, conservar previos/tipo de documento, usuario de A + reserva de B sin cambios (P0002 y 42501), sin permiso 42501, sin sesión 42501, estados rechazados + `checked_in` admitido, atomicidad (documento largo en la posición 2 no deja la 1 escrita; duplicadas y exceso tampoco), auditoría presente y sin datos personales. Verificación: `typecheck` 0, `lint` 0, `npm test` exit 0 (**540 unitarias + 439 DB**; la 0149 aplica limpia en el PostgreSQL local de tests). **E2E `reception` NO corrido**: queda para después de la aprobación del SQL por el responsable.

**Pendiente:** aprobación del SQL (completo en el cuerpo del PR, con diffs frente a `set_booking_guest_arrival` 0053 y `register_booking_payment` 0141); recién ahí, E2E `reception` una vez; aplicación de la 0149 en remoto, merge y publicación con autorización aparte. Nota: la propuesta de migración de intentos del PR #217 pasa a ser la 0150 (la 0149 la ocupa esta).

## 2026-12-19 - 0149 aplicada, merges #217+#218 y suite completa (sin publicar) (8.331)

**Contexto:** autorización expresa en un solo mensaje, en orden: opción (b) UI → respaldo → aplicar solo 0149 → E2E recepción → merges si CI verde → suite completa sobre master → registros. Sin publicar en ningún momento.

**Hecho comprobado:**
- **Opción (b):** el formulario de personas (`GuestList`) solo se muestra en `confirmed`/`checked_in` (commit `e4b352d` en la rama del #218) y el spec de recepción sumó cobertura del guardado por la RPC (incl. auditoría sin datos personales) y de la ausencia del formulario en una `pending` buscada.
- **Respaldo:** `20261219-221748` (par public+auth) con SHA-256 verificado contra manifiesto en origen y en la copia `E:\Respaldos\tuhotel\20261219-221748\`.
- **Migración:** aplicada **solo la 0149** con `db:migrate` («Migraciones aplicadas (1)»). Verificado: **149 aplicadas / 149 en repo, 0 pendientes**; `save_booking_guests(uuid, uuid, jsonb)` security-definer con EXECUTE solo para `authenticated` (+owner/`service_role` por defecto; sin `anon` ni `PUBLIC`).
- **E2E recepción:** la primera corrida fue inválida (se levantó `next start` sobre la build vieja en `.next`, sin buildear: ejercitó el código anterior). Repetida **una vez, con build fresca y autorización expresa: 1/1 verde** (2,1 min), incluido el guardado de personas por la RPC y el gate de `pending`.
- **Merges:** primero #217 (`0f6aeb6`, CI verde sobre su head), después #218 (`e06fe28`): antes del merge se integró master en su rama (`bd84654`) resolviendo solo los cuatro registros conservando todas las entradas (8.328–8.330 / D-306–D-307 / A-134–A-135 / E.234–E.235, sin duplicados), CI verde sobre el head integrado. Commit final de master: **`e06fe28`**.
- **Sobre master:** `typecheck` 0, `lint` 0, `npm test` exit 0 (**548 unitarias + 442 DB**) y **una** corrida completa de `npm run test:e2e`: **116 passed / 3 failed / 3 skipped (41,2 min)**. Fallos: `editor` (flake conocido, timeout en «Cargando») y dos timeouts en áreas que estos merges no tocaron —`lodging` (mensaje de tarifa no apareció en 10 s) y `mp-connect` (timeout de navegación al callback OAuth—: presuntos flakes por timeout/lentitud acumulada de la suite, **no confirmados** porque no se repitieron por instrucción; sin evidencia de regresión vinculada (el diff mergeado no toca rates/lodging ni OAuth). `team` pasó esta vez.

**Pendiente:** publicación solo con autorización aparte (Worker vigente sin cambios: `97cb7dd0…`, punto de vuelta); rerun eventual de `lodging`/`mp-connect` solo si se autoriza; migración de intentos de pago (ex 0149 → 0150) sigue propuesta sin implementar.

**Decisión registrada:** D-307. **Supuesto:** A-135. **Backlog:** E.235.

## 2026-12-19 - Ajuste de la 0149 tras la revisión del SQL (todavía sin aprobar) (8.330)

**Contexto:** el responsable revisó el SQL de la 0149 y no lo aprobó todavía; pidió ajustes 1–6 en la misma rama, sin aplicar nada. Nada de esto se aplicó en remoto ni se publicó; el E2E sigue sin correr.

**Hecho comprobado:**
- **Punto 1:** `is_hotel_member(uuid)` (0002:25) y `has_permission(uuid, text, text)` vigente (0066:143, unión de roles) existen con esa firma y verifican membresía activa + hotel activo (+ `manage` implica todo el módulo); `register_booking_payment` (0141:57) usa el mismo `has_permission`. **Ninguna verifica el módulo habilitado**: en la app lo cubre `requirePermission` vía `isModuleEnabled` (`src/lib/hotel-modules.ts:50`). Agregado a la RPC el chequeo equivalente: si `settings.modules_configured` es true, exige `'reception'` en `enabled_modules` (42501, mensaje claro mapeado en la acción).
- **Punto 2:** quitado el rechazo por documento corto (<3) que la primera versión de la RPC introducía. Se copia la regla original de la acción: todo documento no vacío se intentaba guardar; el único tope explícito nuevo es el largo máximo (40). El `CHECK` de tabla 3..40 (0053) sigue siendo la barrera final, igual que antes. Cambio de comportamiento respecto de la primera versión del PR, anotado en D-307.
- **Punto 3:** `position` se valida con `^-?[0-9]{1,3}$` (máx. 3 dígitos) antes del cast a integer.
- **Punto 4:** la auditoría solo se registra si se escribió alguna posición (`cardinality(v_touched) > 0`).
- **Punto 5 (hallazgo):** el único llamador es el formulario de `GuestList` (`reception/page.tsx:174`) dentro de `BookingCard` (775). Las listas por pestaña salen de la query `confirmed/checked_in` (495), pero **la búsqueda** (`found`, 596) incluye **`pending`** y renderiza la misma tarjeta con el formulario cuando hay más de una persona: ese camino sí usa un estado fuera de confirmed/checked_in. Decisión pendiente del responsable (admitir `pending` en la RPC o gatear el formulario por estado en la búsqueda); no se tocó.
- **Punto 6:** test de paridad agregado (`save_booking_guests.test.ts`): fila previa + nombre corto sin documento (no escribe), fila previa + nombre válido sin documento (solo nombre), fila nueva + nombre corto («Persona N»), fila nueva + nombre válido, y documento corto contra el CHECK de tabla como hacía la acción original. Verificación: DB del archivo 11/11, `typecheck` 0, `lint` 0, `npm test` exit 0 (**540 unitarias + 442 DB**).

**Pendiente:** decisión sobre el camino `pending` por búsqueda y aprobación del SQL actualizado; recién entonces E2E `reception` una vez. Nada aplicado ni publicado.

## 2026-12-19 23:39–23:42 (-03:00) - Publicación conjunta #217+#218 (Worker `1c653c90…`) (8.332)

**Contexto:** autorización expresa tras la repetición aislada y única de `lodging` + `mp-connect` con build fresca: **ambos pasaron (5 passed, 1 skipped)**, así que los fallos de la suite completa fueron flakes por timeout (confirmado en aislamiento). Sin leer `.env`, sin SQL ad-hoc de escritura y sin aplicar más migraciones.

**Hecho comprobado:**
- Pre-chequeos desde `master` `e06fe28` (árbol limpio salvo maquetas sin trackear): **149 aplicadas / 149 en repo, 0 pendientes** verificado por conteo contra `schema_migrations`.
- **Respaldo fresco previo al deploy:** `20261219-233735` (public+auth), SHA-256 verificado contra manifiesto en origen y en `E:\Respaldos\tuhotel\20261219-233735\`.
- **Deploy:** `npm run deploy:cloudflare` desde `master` `e06fe28`, exit 0 (19/12/2026 23:39–23:42 -03:00). **Worker nuevo: `1c653c90-9bdf-48c6-a488-f6c59c90ce08`**. Punto de vuelta: `97cb7dd0-f8e9-46a9-8835-75bbcda38024`.
- **Smoke en producción:** `/login` 200; `/h/demo-giraldilla` 200; `/` 307 → `/login`; manifiesto de Mi Estadía 200 `application/manifest+json`; Recepción responde 307 sin sesión (sirviendo la app). El guardado de personas por la RPC y la ausencia del formulario en `pending` se verificaron minutos antes con el E2E de recepción (1/1, build fresca, misma base y mismo código).
- Incluye: pago web con hotel+token (#217), RPC `save_booking_guests` con la 0149 ya aplicada, formulario de personas oculto en `pending`.

**Pendiente:** merge de este registro (PR #219) con autorización aparte; la migración de intentos de pago (0150) sigue propuesta sin implementar.

## 2026-12-21 - Plan M14 de endurecimiento MFA en código (sin E2E, sin tocar cuentas reales) (8.340)

**Contexto:** autorización para implementar en rama nueva con PR el plan del diagnóstico 8.316, sin leer `.env`, sin tocar `MFA_ENFORCEMENT_ENABLED`/`APP_ENV`/`wrangler.jsonc`, sin crear cuentas ni modificar usuarios reales/de prueba en producción, y sin E2E en este paso. Numeración saltea las reservadas en PRs de registro abiertos (#219: 8.332; #221: 8.334; #223: 8.337).

**Hecho comprobado:**
- **Layout `(platform)`:** misma guarda MFA que el layout de hotel (challenge → `/mfa`, enroll → `/account/security?requerido=1`); con la exigencia apagada `mfaRequirement` devuelve `ok` y el comportamiento no cambia. Cierra el hueco de páginas admin en aal1 relevado en 8.316.
- **`/account/security`:** hasta **2 factores TOTP** con nombre visible (defaults «Celular principal»/«Respaldo»); lista verificados y pendientes. Quitar un factor verificado propio exige sesión **aal2** (si no, se deriva al desafío) y, si la exigencia alcanza al usuario (activada + rol admin, calculada en servidor y pasada como prop), **no puede quedar sin ningún factor verificado**. Cancelar un enrolamiento no verificado sigue sin pedir aal2 (es el flujo de alta).
- **`/admin/usuarios`:** acción «Quitar 2FA» para **otro** usuario —solo admin global, nunca sobre uno mismo, aal2 del actor cuando la exigencia está activa, motivo obligatorio (3-200), confirmación en dos pasos, ejecución solo en servidor con cliente admin: borra **todos** los TOTP vía `auth.admin.mfa.deleteFactor`, cierra las sesiones si había verificados (comportamiento documentado de GoTrue en la versión instalada; no hay API de sesiones por usuario en este SDK) y audita `staff.mfa_factor_removed` (actor, usuario, hotel de su membresía si hay, motivo, conteos; sin email/nombre). `MFA_ENFORCEMENT_ENABLED`/`APP_ENV`/`wrangler.jsonc` intactos.
- **Docs:** nuevo `docs/29_MFA_RECUPERACION.md` (sin códigos de recuperación en Supabase: vía 1 segundo global por `/admin/usuarios`, vía 2 panel de Supabase como último recurso, vía 3 apagar el flag solo en emergencia mayor; prevención ≥2 globales con 2 factores).
- **Tests:** matriz de policy extendida (`auth-mfa`: rol no admin con factor → challenge; `totpEnrollmentAllowed`; `ownFactorRemovalBlock` aal1/aal2 × exigencia × último factor), unitarios de la acción admin (éxito con auditoría limpia, auto-quita bloqueada, motivo corto, sin aal2 con exigencia, sin factores, no-admin). Verificación: `typecheck` 0, `lint` 0, `npm test` exit 0 (**571 unitarias + 458 DB**). **Sin E2E** y sin crear cuentas de prueba en producción, por instrucción.

**Pendiente:** revisión en el PR; E2E y prueba con cuentas de prueba solo con autorización aparte (la activación del flag en el Worker sigue siendo decisión separada, con ≥2 globales con factor sano como condición).
## 2026-12-20 - Corte de día por zona del hotel en cobros (0150 escrita, sin aplicar) (8.333)

**Contexto:** diagnóstico de solo lectura del responsable + autorización para implementar en rama nueva con PR, sin aplicar nada en remoto ni publicar. Numeración saltea la reservada en el PR #219 abierto (8.332/D-308).

**Hecho comprobado:**
- **SQL (0150):** `revenue_report` resuelve `hotels.timezone` como `cash_close_report` (0143) y acota los pagos con `(p_from::timestamp at time zone v_tz)` y `((p_to + 1)::timestamp at time zone v_tz)`; el resto de la función (ingresos por `check_in`, permisos, rango, grants) queda idéntico a 0038. Hotel sin fila/zona → UTC con resultado cero como antes. **No aplicada.**
- **TS:** nuevo helper `hotelDayBounds` (medianoche local→instante UTC, con corrección de offset en dos pasadas y fallback UTC). Informes de Comercio acota el fetch con esas cotas en vez de `T00:00:00Z` (el bucket diario ya usaba `hotelToday`). Cierre de Comercio acota la consulta al inicio del día local (`gte dayStart`) en vez del límite de 200/1000. Cuenta muestra cada movimiento con `hotelToday(hotel.timezone, created_at)` en vez del slice UTC.
- **Tests:** unitarios nuevos de `hotelDayBounds` (AR y Kiritimati UTC+14; instantes 02:30Z=23:30 AR y 03:10Z=00:10 AR) y extensión de `hotelToday` a 23:30/00:10; DB nuevo `hotel_day_bounds.test.ts` con pagos y ventas POS sembrados a las 23:30 y 00:10 locales en dos hoteles (AR y Kiritimati) asertando el día en `revenue_report` y `cash_close_report` (si el corte fuera UTC o AR fijo, Kiritimati falla). Verificación: `typecheck` 0, `lint` 0, `npm test` exit 0 (**555 unitarias + 444 DB**). E2E: ninguno, por instrucción.

**Pendiente:** revisión del SQL (completo en el cuerpo del PR, con el diff contra 0038); aplicación de la 0150, merge y publicación con autorizaciones aparte.

## 2026-12-20 00:09 (-03:00) - 0150 aplicada y #220 mergeado (sin publicar) (8.334)

**Contexto:** aprobación expresa del SQL de la 0150 (PR #220) y autorización en orden: respaldo → aplicar solo 0150 → verificar permisos en solo lectura → merge con CI verde → registros. Sin desplegar.

**Hecho comprobado:**
- **Respaldo:** `20261220-000947` (public+auth), SHA-256 verificado contra manifiesto en origen y en `E:\Respaldos\tuhotel\20261220-000947\`.
- **Migración:** aplicada **solo la 0150** con `db:migrate`. Verificado: **150 aplicadas / 150 en repo, 0 pendientes**.
- **Permisos actuales de `revenue_report`** (solo lectura, sin cambios): EXECUTE para `anon`, `authenticated`, `postgres` y `service_role`. El de `anon` viene heredado (0038 revocaba solo `public`; la 0150 conserva ese patrón) — la función igual exige `reports.view` adentro, así que un anónimo sin permiso recibe 42501; queda anotado para una migración futura de revoke a `anon` si se autoriza expresamente.
- **Merge:** #220 mergeado con CI verde sobre su head (`5f6e6f4`), sin conflictos. **Commit final de master: `00691da`**.

**Pendiente:** publicar junto con el próximo lote (esta migración ya está aplicada; el código 0150 viaja en master pero el Worker vigente sigue siendo el de 8.332 hasta el próximo deploy autorizado). Migración de revoke a `anon` solo con autorización aparte.
## 2026-12-20 - Etapa 1 del cierre de anon: revocar EXECUTE heredado (0151 escrita, sin aplicar) (8.335)

**Contexto:** inventario de solo lectura del responsable (65 funciones propias con EXECUTE anon/PUBLIC en el remoto, clasificadas a/b/c) + autorización para preparar la Etapa 1 (solo funciones) en rama nueva con PR, sin aplicar. Numeración saltea las reservadas en los PR de registro abiertos (#219: 8.332/D-308/A-136/E.236; #221: 8.334).

**Relevamiento de uso indirecto (paso previo, solo lectura):** políticas RLS — la única función propia referenciada por políticas aplicables a anon es `agenda_city_has_published_hotel` (ya en la allowlist pública); `is_hotel_member`/`has_permission`/`is_platform_admin`/`agenda_organizer_id`/`agenda_user_member_city`/`is_agenda_editor` solo aparecen en políticas `authenticated`. Sin vistas propias en `public`. Ningún default/columna generada ni CHECK usa funciones propias (solo builtins). Default ACLs en `public`: `postgres` y `supabase_admin` conceden EXECUTE a `anon` a toda función nueva — esa es la herencia que se cierra.

**Hecho comprobado:**
- **Migración 0151** (escrita, sin aplicar): revoca EXECUTE de `anon` y `PUBLIC` (tras asegurar `grant … to authenticated`) en 40 funciones (b)/(c) —reportes, variables de escritura con chequeo interno, helpers de sesión, puros y de trigger— más `rls_auto_enable` en bloque condicional (solo existe en el remoto). Conserva la allowlist pública de 24 funciones. `alter default privileges … revoke execute on functions from anon` para `postgres` y, si existe, `supabase_admin`. No toca tablas ni Storage.
- **Tests:** nuevo `tests/db/anon_execute_allowlist.test.ts` (6): guard permanente (el conjunto con EXECUTE anon/PUBLIC entre funciones propias no-extension debe ser exactamente la allowlist) y rol anon real —portal por token, check-in web, acompañante, `public_category_quote/prices` siguen funcionando; `revenue_report`, `booking_balance`, `set_room_clean_status`, `publish_website_content`, `get_session_context` y `expire_pending_bookings_for_hotel` devuelven permiso denegado. Verificación: `typecheck` 0, `lint` 0, `npm test` exit 0 (**555 unitarias + 450 DB**). Sin E2E, por instrucción.
- **Storage (solo lectura, aparte):** buckets públicos `website` y `agenda`. En `website` la app guarda imágenes del sitio, PDFs de reglas (`reglas/`) y media del portal (`portal/`); en `agenda`, imágenes y videos (mp4/webm) de eventos. Todo sube por `/api/upload` con permiso previo (`website.edit`/`settings.manage`/editor de agenda) y validación de tipo/tamaño, con service-role. **No hay comprobantes, facturas ni datos personales** en esos buckets (sin uploads genéricos de archivos).

**Pendiente:** revisión del SQL (completo en el PR, con diff de permisos y SQL de reversión); aplicación de la 0151 con respaldo, merge y publicación con autorizaciones aparte. Etapas siguientes (tablas/Storage) no preparadas.

## 2026-12-20 - Ajuste de la 0151 tras revisión: políticas anon, callers, defaults PUBLIC y service_role (8.336)

**Contexto:** revisión del responsable sobre la 0151 (sin aprobar todavía): confirmar políticas anon/public, callers sin sesión de las funciones cerradas, grants de `service_role`, defaults también sin `PUBLIC`, bloque `supabase_admin` con excepción y reversión completa. Todo en solo lectura/local; nada aplicado.

**Hecho comprobado:**
- **Punto 1 (políticas):** existen exactamente **9 políticas** para `anon` (ninguna para `PUBLIC`): las 4 de agenda pública, `hotels`, `room_categories`, `rooms`, `website_content` y `hotel_domains`. La única función propia que usan es `agenda_city_has_published_hotel` (allowlist). Tests DB nuevos: como rol anon, SELECT sobre las 9 tablas devuelve lo mismo que como superuser para las filas publicadas (con grant SELECT de fixture para `hotel_domains`, que en el remoto viene por defaults) y agenda solo devuelve publicados.
- **Punto 2 (callers):** ningún camino sin sesión llama funciones cerradas. `get_session_context` solo vía cliente autenticado de servidor (`session.ts`, `landing.ts`); `room_occupancy` solo panel autenticado (housekeeping/calendario); `current_agenda_pricing` no tiene llamadores en `src/`; `is_platform_admin`/`is_agenda_editor`/`agenda_organizer_id`/`agenda_user_member_city` no tienen `.rpc()` en `src/` (solo SQL interno). Todos los `.rpc()` con cliente anon son de la allowlist (portal token, cotizaciones públicas, check-in web, `hotel_blocks` iCal).
- **Punto 3:** la migración ahora también otorga explícito a `service_role` en las cerradas; test nuevo verifica authenticated+service_role sí / anon+PUBLIC no en las 40+1 presentes.
- **Punto 4:** default privileges de `postgres` también revoca EXECUTE a `PUBLIC` (además de `anon`): las funciones futuras nacen sin EXECUTE para ambos y deberán concederse explícitamente (`authenticated` siempre; `anon` solo si es pública y se declara en el guard test, que no cambia).
- **Punto 5:** el bloque de `supabase_admin` captura `insufficient_privilege` → `raise notice` y sigue. Esperado en el remoto: las migraciones corren como `postgres` (superusuario), así que lo normal es que el ALTER prospere; si algún día no pudiera, la migración no aborta y solo quedan los defaults de ese rol sin ajustar (el guard test cubre funciones propias, creadas por `postgres`).
- **Punto 6:** reversión del PR actualizada (grants anon/PUBLIC + restaurar defaults de `anon` y `PUBLIC` en `postgres`).
- Verificación: DB del archivo 9/9; `typecheck` 0; `lint` 0; `npm test` exit 0 (**591 unitarias + 461 DB**; el test del trigger corre dentro de una transacción con rollback para no interferir con otros archivos que comparten la base efímera). Sin E2E (como antes). Nada aplicado ni publicado.

**Pendiente:** re-revisión del SQL actualizado en el PR #222; aplicar 0151 con respaldo, merge y publicación solo con autorizaciones aparte.

## 2026-12-20 ~06:00 (-03:00) - 0151 aplicada y #222 mergeado (sin desplegar) (8.337)

**Contexto:** aprobación expresa del SQL de la 0151 (PR #222, commit `488a893`) y autorización en orden: respaldo → aplicar solo 0151 → verificar permisos → smoke + E2E de áreas públicas → merge con CI verde → registros. Sin desplegar.

**Hecho comprobado:**
- **Respaldo:** `20261220-060023` (public+auth), SHA-256 verificado contra manifiesto en origen y en `E:\Respaldos\tuhotel\20261220-060023\`.
- **Migración:** aplicada **solo la 0151** con `db:migrate`. Verificado: **151 aplicadas / 151 en repo, 0 pendientes**. El ajuste de default privileges de `supabase_admin` **no prosperó** (tomó el camino del `notice` de la 0151 y la migración siguió sin abortar; en solo lectura su ACL de funciones sigue con `anon`); el de `postgres` sí (sin `anon`).
- **Permisos resultantes (solo lectura):** las funciones propias con EXECUTE para `anon`/`PUBLIC` son exactamente las **24 de la allowlist** pública.
- **Prueba pública inmediata:** smoke en producción OK (`/login` 200, `/h/demo-giraldilla` 200, `/` 307 → `/login`, manifiesto de Mi Estadía 200, `/h/demo-giraldilla/agenda` 200) y **una** corrida E2E de las áreas tocadas con build fresca: **21 passed** (`public`, `guest-portal-*` ×5, `guest-checkin-portal`, `checkin-pass`, `guest-pin`, `guest-companions`, `guest-one-time-code`, `reception`, `raiz-login`). Sin fallos de permisos; no hizo falta reversión.
- **Merge:** #222 mergeado con CI verde sobre `488a893`, sin conflictos. **Commit final de master: `7231986`**.

**Pendiente:** publicar el código con el próximo lote autorizado (la migración ya rige en la base; el cambio de código TS/SQL viaja en master pero el Worker vigente es el de 8.332 hasta el próximo deploy). El ajuste de defaults de `supabase_admin` queda pendiente por permiso (solo afecta funciones futuras creadas por ese rol; el guard test vigila las propias).
## 2026-12-20 - Check-in/check-out unificados con comprobante atómico (0152 escrita, sin aplicar) (8.338)

**Contexto:** diagnóstico de los dos caminos (Recepción vs Reservas) + autorización para implementar en rama nueva con PR, sin aplicar ni publicar, sin E2E hasta aprobar el SQL. Numeración saltea las reservadas en PRs de registro abiertos (#219: 8.332/D-308; #221: 8.334; #223: 8.337/D-311).

**Hecho comprobado:**
- **Migración 0152:** `check_out_booking` pasa a `(uuid, p_balance_reason text default null, p_invoice_number text default null)` reemplazando la firma `(uuid, text)` de 0144 (sin sobrecarga ambigua: las llamadas actuales con 2 args siguen funcionando por defaults). El comprobante (tope 40) se guarda sobre la fila bloqueada en la misma transacción y entra en el detalle de la auditoría `check_out`; permisos, saldo/motivo (≥2 con saldo), estados, limpieza y avisos idénticos a 0144. Grants: revoke `anon, public`, grant `authenticated`. **No aplicada.**
- **Núcleo compartido** `src/lib/booking-transitions.ts`: `attemptCheckIn` (movido desde Recepción, único núcleo de check-in con seña) y `performCheckOut` (nuevo). Recepción escritorio/móvil, Reservas y Calendario pasan por el mismo núcleo; Calendario sin cambios visibles (importe 0). El comprobante ya no se guarda con update admin en la acción: va en la RPC (0152). **Orden**: lo recomendado es aplicar la 0152 antes de desplegar este código (la migración es compatible hacia atrás); si se desplegara antes, `performCheckOut` detecta la firma ausente (PGRST202/`p_invoice_number`) y cae a la llamada anterior + update acotado por hotel con error chequeado.
- **UI:** componente compartido `CheckoutForm` (motivo si hay saldo + comprobante opcional) en Recepción y Reservas; en Reservas el check-in suma seña/método opcionales reutilizando `CheckInForm` con la sugerencia del hotel (`deposit_percent`).
- **Tests:** unitarios del núcleo (firma nueva, fallback pre-migración incluido error al guardar comprobante, passthrough de errores) y DB de la RPC extendida (saldo sin motivo rechazado sin cambios, con motivo+comprobante guardados y auditados, comprobante >40 atómico, firma vieja compatible, sin permiso/otro hotel/anon denegados). Verificación: `typecheck` 0, `lint` 0, `npm test` exit 0 (**560 unitarias + 458 DB**). E2E: ninguno (SQL sin aprobar).

**Pendiente:** revisión del SQL (completo en el PR, con diff contra 0144 y reversión); recién ahí E2E focalizado; aplicar 0152 con respaldo (antes del deploy del código), merge y publicación con autorizaciones aparte.

## 2026-12-20 23:44–23:47 (-03:00) - Publicación con comprobante atómico (Worker `7973163e…`) y causa del bloqueo de noshow (8.339)

**Contexto:** secuencia autorizada en dos mensajes (aplicar 0152 y mergear #224 → suite → publicación condicionada), con un bloqueo intermedio ya resuelto. **Salvedad:** la corrida E2E completa fue sobre `b9db192`; el último cambio mergeado (layout de popovers) es solo de presentación y se cubrió con los tres specs focalizados verdes, sin repetir la suite entera.

**Causa del bloqueo (noshow-damages):** los desplegables «No-show»/«Deshacer no-show» de la tarjeta de Reservas eran un formulario `absolute right-0` dentro de un `<ul overflow-hidden>`; al anteponer el nuevo `CheckInForm` (ancho), el panel quedaba recortado (botón «Confirmar no-show» fuera del área visible) y el E2E se trababa en ese click en 3 corridas (mismo paso, sin errores de permisos). El arreglo (#225, merge `30094ce`): el panel pasa a bloque en flujo (`mt-2`, sin absolute), verificado con capturas en 1280/1440/celular (`diseno-illustrator\capturas\popovers-*.png`, spec temporal ya borrado).

**Hecho comprobado:**
- **0152 aplicada** con respaldo `20261220-222752` verificado en `D:` y `E:` (152/0; firma única `(uuid, text, text)` con EXECUTE solo `authenticated` + owner/`service_role`).
- **Suite sobre `b9db192`:** typecheck/lint 0, `npm test` 560+458; E2E completa 117 passed / 2 failed (`agenda-payments` pasó aislado —flake confirmado—; `noshow-damages` falló también aislado → bloqueo de publicación según lo acordado).
- **Tras el arreglo de layout:** E2E focalizados con build fresca **3/3** (`noshow-damages`, `bookings-tabs`, `reception`); merge #225 con CI verde → master **`30094ce`**. `npm test` 560+458 también verde en la rama del arreglo.
- **Deploy:** `npm run deploy:cloudflare` desde master `30094ce` (20/12 23:44–23:47 -03:00), exit 0, con respaldo fresco previo `20261220-234231` verificado en `D:` y `E:`. **Worker nuevo: `7973163e-ad21-4eb5-b861-8f873c46b130`**. Punto de vuelta: `1c653c90-9bdf-48c6-a488-f6c59c90ce08`. Smoke: `/login` 200, demo 200, `/` 307 → `/login`, manifiesto 200, agenda 200, Recepción/Reservas 307 sin sesión.
- **QA en vivo (solo `demo-giraldilla`, reservas QA aisladas):** check-out desde Reservas con saldo+motivo+comprobante (guardado en la reserva y auditable), check-in con seña $300 desde Reservas (`deposit` registrado), anulación de esa seña por la Cuenta (movimiento compensatorio), check-out normal desde Recepción, y confirmar/deshacer no-show desde Reservas: **todo verde** y verificado contra la base. Las corridas previas del script temporal de QA fallaron por selectores/asertos del propio script (ya corregidos; los flujos de la app pasaron en cada intento). Limpieza: señas QA anuladas por la UI y QA de no-show cancelada por la UI; los settings del demo no se tocaron. Por la inmutabilidad de pagos (trigger + FK compuesta), las 8 filas de bookings/guests QA ya cerradas **no se pueden borrar** ni con service_role: quedan en el hotel demo como el resto de la data QA histórica.

**Pendiente:** merge de este registro con autorización aparte.

## 2026-12-21 - Ajuste de la acción «Quitar 2FA» tras revisión (auditoría previa/parcial, sin mensajes del proveedor) (8.343)

**Contexto:** revisión del responsable sobre el PR #227: auditoría antes y después con corte si la previa falla, parcial a mitad del bucle registrado y visible, `hotel_id` null siempre, mensajes propios (detalle solo al log), confirmación estructural de rutas exentas sin bucle, y nota en docs/29 sobre la regla de «no quedar sin factor» validada solo en el navegador.

**Hecho comprobado:**
- La acción inserta `staff.mfa_factor_removal_requested` (actor, usuario, motivo, cantidad) **antes** del primer borrado y aborta sin borrar si ese insert falla; tras el bucle inserta `staff.mfa_factor_removed` con `factors_removed`, `verified_removed`, `factors_failed` y `partial`. Si el segundo insert falla, se loguea en servidor y se avisa al admin (mensaje ok con el userId) de que el borrado ocurrió sin auditoría final. Si un `deleteFactor` falla a mitad, se sigue con el resto, la auditoría final marca `partial: true` y el mensaje muestra cuántos se quitaron y cuántos quedan. Errores de `listFactors`/`deleteFactor`/auditorías ya no se concatenan a la pantalla: mensajes propios, detalle solo a `console.error`.
- Hotel de la auditoría: `null` siempre (acción de plataforma); se eliminó la búsqueda de membresía.
- **Rutas exentas (sin bucle):** `/account/security` y `/mfa` cuelgan del layout raíz (sin guarda MFA); la página de seguridad solo redirige a `/mfa` en `challenge` y renderiza en `enroll`, así que admin sin factor → layout deriva a seguridad → la página enrola (terminal); `/mfa` sin factor rebota a `/dashboard` y de ahí a seguridad. Test estructural nuevo que fija estas tres propiedades.
- **Tests:** nuevos casos de la acción (orden pre-auditoría < primer borrado vía `invocationCallOrder`, parcial, fallo de auditoría previa/final, actor `hotel_admin`, actor con `staff.manage` —ambos frenados por la guarda, afectado global permitido con claves de auditoría exactas y sin `@`/nombres) y de rutas exentas. Verificación: `typecheck` 0, `lint` 0, `npm test` exit 0 (**579 unitarias + 458 DB**). Sin E2E ni cuentas de prueba, como antes.

**Pendiente:** re-revisión del PR; nada aplicado ni publicado.

**Ajuste en la misma rama (revisión del responsable):** el guard toma `pg_advisory_xact_lock` con clave propia antes de contar (dos degradaciones concurrentes no pueden dejar cero globales; test DB con dos transacciones en paralelo) y suma un trigger `BEFORE DELETE` con la misma guarda (cubre la cascada desde `auth.users`); la acción verifica con `.select()` que su update tocó exactamente 1 fila (0 = fallo auditado). Verificado en solo lectura que `postgres` tiene SELECT sobre `auth.mfa_factors` en el remoto (la RPC no necesita alternativa). Suite de la rama: **595 unitarias + 465 DB** (el global-setup de tests deja un administrador global ancla permanente para que los cleanups de otros archivos no disparen la guarda).
## 2026-12-21 02:59–03:02 (-03:00) - Publicación del plan M14 (Worker `06c230ef…`); prueba automatizada de exigencia abandonada (8.342)

**Contexto:** tras dos intentos de una prueba local automatizada de la exigencia MFA (setup/clase de espera inestable del propio andamiaje, sin fallos atribuibles a la app), el responsable decidió **abandonarla** y reemplazarla por su verificación manual. Los archivos temporales de aquella prueba se borraron; la cuenta QA de recepción remanente la borró el responsable a mano (verificado en solo lectura: ya no existe ningún `qa-mfa-*`). Sin tocar `MFA_ENFORCEMENT_ENABLED`, `APP_ENV` ni `wrangler.jsonc` en ningún momento: **la exigencia sigue apagada en producción**.

**Hecho comprobado:**
- **Merge:** #227 mergeado a master con CI verde sobre `997e4f8` → **`00de541`** (sin conflictos: la rama ya estaba integrada).
- **Sobre master:** `typecheck` 0, `lint` 0, `npm test` exit 0 (**579 unitarias + 458 DB**) y suite E2E completa una vez: **116 passed / 3 failed / 3 skipped (39,8 min)** —`calendar` ×1 y `team` ×2 por timeout; repetidos **aislados una vez: 4/4 verdes** (flakes confirmados, `team`/`calendar` no bloquearon). Sin fallos en login/mfa/auth/permissions/reception/bookings/payments.
- **Deploy:** `npm run deploy:cloudflare` desde master `00de541` (21/12 02:59–03:02 -03:00), exit 0, con respaldo fresco previo `20261221-025742` verificado en `D:` y `E:` y chequeo 152/152 sin pendientes. **Worker nuevo: `06c230ef-6344-4315-9201-23b59d59bf3a`**. Punto de vuelta: `7973163e-ad21-4eb5-b861-8f873c46b130`.
- **Smoke:** `/login` 200, `/h/demo-giraldilla` 200, `/` 307, manifiesto de Mi Estadía 200, Recepción/Reservas 307 sin sesión, `/account/security` 307 sin sesión y `/admin/usuarios` 404 sin sesión (comportamiento esperado). Sin QA en vivo de MFA ni cuentas creadas en este paso.

**Pendiente:** verificación manual de la exigencia por el responsable (docs/29); activación de `MFA_ENFORCEMENT_ENABLED` solo con ≥2 globales con factor sano y autorización aparte; merge de este registro con autorización aparte.

## 2026-12-21 06:31–06:33 (-03:00) - Publicación de promover/degradar global (Worker `03b37c61…`) (8.345)

**Contexto:** aprobación del SQL 0153 (PR #229) con condición previa verificada solo en local (UPDATE/DELETE masivos rechazados enteros; la guarda con advisory lock se aplicó tal cual) y autorización en orden: respaldo → aplicar solo 0153 → E2E focalizados → merge → suite sobre master → publicar. Sin tocar `MFA_ENFORCEMENT_ENABLED`/`APP_ENV`/`wrangler.jsonc`.

**Hecho comprobado:**
- **Condición previa (local):** una sola sentencia que degrada a TODOS los globales a la vez y una que borra a AMBOS son rechazadas enteras (23514, con rollback posterior); no hizo falta la constraint diferida.
- **Respaldo pre-migración:** `20261221-040144` verificado en `D:` y `E:`. **0153 aplicada sola**; verificado 153/0, ambos triggers presentes, EXECUTE solo `authenticated` (+owner/`service_role`) en las dos funciones nuevas, globales siguen siendo 2.
- **E2E focalizados** con build fresca: `admin` + `raiz-login` + `team` **5/5 verdes**.
- **Merge #229** (`60816e7`, CI verde) + ajuste solo-tests #230 (`85196ce`: concurrencia con `lock_timeout` y global ancla en el setup de tests, para que los cleanups de otros archivos no disparen la guarda al correr en paralelo).
- **Sobre master (`85196ce`):** typecheck/lint 0; `npm test` **592 + 465**; suite E2E completa **118 passed / 1 failed / 3 skipped** —`rooms-rate` por timeout, **verde al repetir aislado (2/2)**: flake confirmado; sin fallos en áreas bloqueantes.
- **Deploy:** `npm run deploy:cloudflare` desde master `85196ce` (21/12 06:31–06:33 -03:00), exit 0, con respaldo fresco previo `20261221-062943` verificado en `D:` y `E:` y chequeo 153/0. **Worker nuevo: `03b37c61-fe15-486b-9a58-0bac88cf8ba8`**. Punto de vuelta: `06c230ef-6344-4315-9201-23b59d59bf3a`.
- **Smoke:** `/login` 200, demo 200, `/` 307, manifiesto 200, Recepción/Reservas 307 sin sesión, `/account/security` 307 sin sesión y `/admin/usuarios` 404 sin sesión (esperado). Sin QA de cuentas en este paso.
- **Nota de higiene del repo:** `e2e/global-teardown.ts`, `scripts/check-globals.mts` y `tests/unit/global-teardown.test.ts` (del trabajo M14 ya mergeado) habían quedado untracked; se suman en este PR de registro para que master los contenga versionados.

**Pendiente:** merge de este registro con autorización aparte; verificación manual de la exigencia MFA por el responsable (docs/29) y activación del flag solo con ≥2 globales con factor sano (hoy solo 1 de los 2 globales tiene TOTP verificado).

## 2026-12-21 05:08–05:10 (-03:00) - Publicación de promover/degradar global + trigger anti-último (Worker `67e6a2c8…`) (8.344)

**Contexto:** aprobación del SQL 0153 (PR #229) con condición previa verificada solo en local (UPDATE/DELETE masivos rechazados enteros; la guarda sirve tal cual, sin necesidad de constraint diferida), y autorización en orden: respaldo → aplicar solo 0153 → E2E focalizados → merge → suite sobre master → publicar. La prueba automatizada de exigencia MFA quedó abandonada (verificación manual del responsable, docs/29); la exigencia sigue apagada.

**Hecho comprobado:**
- **Respaldo pre-migración:** `20261221-040144` verificado en `D:` y `E:`. **0153 aplicada sola** (153/0 verificado; ambos triggers presentes; EXECUTE solo `authenticated` + owner/`service_role`, sin `anon`/`PUBLIC`; globales siguen siendo 2).
- **E2E focalizados** con build fresca: `admin` + `raiz-login` + `team` **5/5 verdes**.
- **Merge #229** con CI verde → master `60816e7`. Ajuste de tests posterior (#230, solo tests: concurrencia con `lock_timeout` e invariantes ante la base compartida) mergeado → master **`85196ce`**.
- **Sobre master:** typecheck/lint 0; `npm test` **592 + 465**; suite E2E completa una vez: **118 passed / 1 failed / 3 skipped** (`rooms-rate` por timeout, verde al repetir aislado 2/2: flake confirmado; sin fallos en áreas bloqueantes).
- **Deploy:** `npm run deploy:cloudflare` desde master `85196ce` (21/12 05:08–05:10 -03:00), exit 0, con respaldo fresco previo `20261221-050622` verificado en `D:` y `E:` y chequeo 153/0. **Worker nuevo: `67e6a2c8-7234-4b42-974f-11f68fdaabd0`**. Punto de vuelta: `06c230ef-6344-4315-9201-23b59d59bf3a`.
- **Smoke:** `/login` 200, demo 200, `/` 307, manifiesto 200, Recepción/Reservas 307 sin sesión, `/account/security` 307 sin sesión y `/admin/usuarios` 404 sin sesión (esperado). Sin QA de cuentas en este paso.

**Pendiente:** verificación manual de la exigencia MFA por el responsable (docs/29) y activación del flag solo con ≥2 globales con factor sano y autorización aparte; merge de este registro con autorización aparte.

## 2026-12-21 - Corrección del historial de Workers y regla de un solo agente (8.346)

**Contexto:** revisión del responsable detectó que entre el Worker `06c230ef…` (03:02 local) y el `03b37c61…` (06:33 local) hubo **tres** despliegues, no dos, y que el de las 05:10 no lo había registrado esta sesión.

**Hecho comprobado (wrangler deployments list, en solo lectura):**
- `06c230ef-6344-4315-9201-23b59d59bf3a` — 21/12 06:02:10Z (03:02 local): publicación del plan M14.
- `67e6a2c8-7234-4b42-974f-11f68fdaabd0` — 21/12 08:10:38Z (05:10 local): **publicación hecha por otra sesión de agente trabajando en paralelo** (según el responsable; en el repo no hay workflow de deploy que lo explique y esta sesión no lo ejecutó).
- `03b37c61-fe15-486b-9a58-0bac88cf8ba8` — 21/12 09:33:21Z (06:33 local): publicación 0153 desde master `85196ce`.
- `67e6a2c8` y `03b37c61` corresponden al **mismo código de aplicación**: entre ambos despliegues master solo cambió en tests (#231, ajuste solo-tests); el commit de aplicación desplegado en ambos es el de la publicación 0153. Por eso el **punto de vuelta con código distinto es `06c230ef…`** (anterior a la 0153 en código; la migración 0153 ya estaba aplicada en la base desde antes de ambos despliegues).
- **Teardown E2E verificado en vivo:** corrida única del spec `admin` con build fresca (2/2). Antes: 2 globales, cuenta E2E **no** global. Durante: el setup la promueve. Después: el global-teardown registrado en `playwright.config.ts` **no corrió** en esa corrida (la línea `globalTeardown` nunca había llegado a master: el archivo sí estaba desde #228, la referencia no) y la cuenta quedó global (total 3); se la degradó por el mismo camino del teardown (`demoteE2ePlatformAdmin`) y la verificación final da **2 globales, cuenta E2E no global**. Este PR suma la línea faltante en `playwright.config.ts` y el script `check:globals` a `package.json` (el archivo `scripts/check-globals.mts` ya estaba en master desde #228; el script npm no).

**Regla nueva (también en AGENTS.md):** un solo agente por vez para migraciones y publicaciones; si aparece un deploy ajeno entre pasos, frenar y avisar antes de seguir.

## 2026-12-21 - Preparación del PR que enciende la exigencia 2FA (8.347)

**Contexto:** decisión del responsable (21/12/2026) de preparar —sin mergear ni publicar todavía— el cambio que pone `MFA_ENFORCEMENT_ENABLED="true"` en el Worker. Es una publicación grande (toca login y permisos): el merge y el deploy quedan pendientes de autorización aparte.

**Hecho comprobado:**
- **Código:** `mfaEnforcementEnabled()` compara el valor exactamente con `"true"` (`=== "true"`, `src/lib/auth/mfa-policy.ts:25`); cualquier otro valor (o la ausencia) deja la exigencia apagada.
- **Cambio (solo configuración):** se agrega `"MFA_ENFORCEMENT_ENABLED": "true"` a `vars` en `wrangler.jsonc`. `APP_ENV` y el resto de las variables no se tocaron. No hay cambio de código ni de migraciones.
- **Superficie de la exigencia (revisión en solo lectura):** la aplican los layouts `(app)` (panel de hoteles), `(platform)` (administración global) y `(studio)` (editor del sitio), más la defensa en profundidad de `requireSession`/`requirePermission` en server actions y APIs del personal (assist, `bookings/move`, upload, ical interna, backup, `reports/export`). POS llega por `requirePermission` en cada página. La pantalla `/account/security` es el destino de enrolamiento (no se redirige a sí misma) y `/mfa` el de desafío.
- **Rutas públicas fuera de la exigencia:** el grupo `src/app/h/**` (sitio del hotel, portal del huésped «Mi estadía», reserva web) no usa ni `mfaRequirement` ni `requireSession` (0 coincidencias); tampoco la raíz, `/login` ni `/offline`. Los webhooks (Mercado Pago ×3, pagos de Agenda), `agenda/ics`, `agenda/track`, `ical` pública, `health`, `client-error`, el cron interno (secreto propio) y el callback OAuth de Mercado Pago no pasan por `requireSession`. El `proxy.ts` solo refresca la sesión y aplica el cambio de contraseña temporal a usuarios ya autenticados: no interviene para visitantes.
- **A quién afecta al encenderla:** administradores de plataforma y `hotel_admin` sin factor verificado quedan derivados a enrolar TOTP en `/account/security?requerido=1` y no entran al panel hasta completar el enrolamiento; quien ya tiene factor verificado debe superar el desafío aal2 en `/mfa`. El personal sin rol admin y sin factor no se ve afectado (sin factor: entra igual; con factor enrolado voluntariamente: debe desafiar). El portal de editores de agenda no fuerza enrolamiento (no es rol admin).
- **Punto de vuelta:** Worker vigente verificado en solo lectura justo antes de este registro: `03b37c61-fe15-486b-9a58-0bac88cf8ba8` (21/12 06:33 local). Volver a él (o poner la variable en `"false"`) apaga la exigencia sin tocar datos.
- **Recuperación:** procedimiento de `docs/29_MFA_RECUPERACION.md` (vía 1: segundo global quita el 2FA ajeno desde `/admin/usuarios` con motivo y auditoría; vía 2: panel de Supabase; vía 3: apagar la variable y redesplegar). Puerta previa a la publicación: ≥2 administradores globales con factor sano (al 21/12 06:33 solo 1 de los 2 globales tenía TOTP verificado, D-317; verificar de nuevo justo antes de autorizar el merge/deploy).
- **Resultados de puertas/E2E (sobre este commit, `d56b67b`):** typecheck 0, lint 0, `npm test` **595 unitarias + 465 DB** verdes. `npm run check:globals` antes de la suite: **2 globales, cuenta E2E no global**. Suite E2E completa **una vez** (build fresca vía `test:e2e`): **117 passed / 2 failed / 3 skipped (38,3 min)** —`editor` (timeout de prueba de 30 s) y `team` (timeout de 10 s esperando ver el usuario recién creado)—; ambos **verdes al repetirlos aislados (18/18)**, o sea flakes de timeout bajo carga de la corrida completa, sin fallas nuevas. Tras la suite: **2 globales, cuenta E2E no global** (el global-teardown la degradó solo; tras los aislados, igual). Nota: la suite local corre con `next build` y no lee `wrangler.jsonc`, así que no ejerce la rama de exigencia encendida (que solo aplica en el Worker desplegado); esa verificación queda manual tras la publicación (docs/29 y panel de sistema), como en el plan M14. El código de aplicación es idéntico a master `ba4deaa`: este PR solo cambia configuración y registros.

**Pendiente:** revisión del responsable; merge y publicación solo con autorización aparte (un solo agente, verificando Worker vigente y conteo de migraciones/grants justo antes de desplegar).

## 2026-12-21 08:31 (-03:00) - Publicación que enciende la exigencia 2FA (Worker `1ca7ef2f…`) (8.348)

**Contexto:** autorización del responsable para mergear el PR #233 y publicar con `npm run deploy:cloudflare` desde master actualizado (activa `MFA_ENFORCEMENT_ENABLED="true"`). Punto de vuelta indicado: `03b37c61-fe15-486b-9a58-0bac88cf8ba8`. Sin migraciones; `APP_ENV` y el resto de las variables intactos.

**Hecho comprobado:**
- **Puerta previa (solo lectura, cumplida):** hay **2 administradores globales** y **los 2 tienen un factor TOTP verificado** (lectura agregada por la API admin de Auth: factores `totp` en estado `verified`; sin correos ni credenciales) y la cuenta E2E de plataforma **no** es global. Es decir, la condición de docs/29 (≥2 globales con factor sano) quedó satisfecha antes de mergear.
- **Respaldo:** `npm run db:backup` exit 0, marca `20261221-082539` (dump `public` + `auth`), verificado por SHA-256 contra manifiesto en `D:` con segunda copia en `E:\Respaldos\tuhotel\20261221-082539`.
- **Merge y puertas sobre master:** PR #233 mergeado (`cbcac7b`, CI verde); typecheck 0 y `npm test` **595 + 465** sobre ese master. `wrangler.jsonc` en master: `APP_ENV=staging` intacto y `MFA_ENFORCEMENT_ENABLED="true"` como único cambio de configuración. Worker vigente verificado justo antes del deploy: `03b37c61…` (sin despliegues ajenos en el medio).
- **Deploy:** `npm run deploy:cloudflare` desde master `cbcac7b` (21/12 08:31 -03:00), exit 0. **Worker nuevo: `1ca7ef2f-bd93-4419-aa93-9f8a430ebd87`**. Punto de vuelta: `03b37c61-fe15-486b-9a58-0bac88cf8ba8`.
- **Smoke sin sesión:** `/login` 200, `/h/demo-giraldilla` 200 y `/api/health` 200. No se hizo rollback (no hizo falta) ni se inició sesión con ninguna cuenta.
- **Efecto vigente:** la exigencia 2FA queda **encendida** en producción para administradores de plataforma y `hotel_admin` (enrolar TOTP o desafío aal2); las rutas públicas no la aplican, según la revisión de 8.347.

**Pendiente:** verificación manual con una cuenta real por parte del responsable (camino de enrolamiento/desafío tras el login, docs/29) y merge de este registro con autorización aparte.

## 2026-12-21 - Diseño del límite de intentos del pago web, propuesta 0154 sin aplicar (8.349)

**Contexto:** solo diseño (rama `diseno-limite-intentos-pago`, sin PR todavía): límite de intentos para `initiateWebPayment` y relevamiento de toda acción pública que reciba código de reserva, token de check-in o PIN. No se aplicó ninguna migración en remoto ni se conectó el código en la acción; la 0154 queda escrita como propuesta en `supabase/migrations/0154_public_attempt_limits.sql`, junto con el helper `src/lib/payment-attempt-limit.ts` (sin conectar) y sus tests.

**Hecho comprobado (solo lectura):**
- **`initiateWebPayment` sin límite:** resuelve el hotel por slug, busca la reserva por hotel + código y exige el `checkin_token` con comparación en tiempo constante; no-hallada, de otro hotel o token inválido devuelven el mismo mensaje genérico (`WEB_PAYMENT_NOT_FOUND`). No hay contador de intentos en ningún punto del flujo.
- **Otras acciones públicas con token (sin contador de intentos):** `submitWebCheckin` (token por formulario), la página `/checkin/[token]`, la página `/mi-estadia/[token]` y su manifiesto (`guest_portal_info` por token) y las acciones del portal por token del titular (`createPortalCompanion`, `revokePortalCompanion`, `createOneTimeChargeCode`, `revokeOneTimeChargeCode`, `revealStayPin`). Son tokens UUID (alta entropía: la enumeración es inviable), pero no hay freno de volumen ante abuso con un token válido filtrado. Quedan fuera del alcance de esta propuesta (ver pregunta abierta).
- **Webhook de Mercado Pago:** recibe el código de reserva por query string, sin token y sin contador; está mitigado porque el pago se verifica contra la API de Mercado Pago (y la firma si está configurada). Adyacente: no entra en la 0154.
- **Con límite hoy:** (a) verificación del PIN de cargo (personal, en POS): 5 fallos → bloqueo por reserva, con contador `charge_pin_failed_attempts`/`charge_pin_locked_at` originado en 0072 y vigente en 0135, reseteo por éxito/renovación/reemisión (la 0148 es el límite de *renovaciones* del PIN por el huésped: 5 por estadía + cooldown de 60 s, no la verificación); (b) creación de reserva web: email 1/min + IP 5/h pendientes (0049 vía RPC de servidor 0104); (c) token de acompañante fallido: 20 fallos/h por IP contra `guest_portal_info_companion` (0133), con limpieza oportunista diaria.
- **Infraestructura de IP existente:** `getClientIp()` lee una única cabecera de confianza (`TRUSTED_IP_HEADER`, en el Worker `cf-connecting-ip`), valida que sea una IP literal sin listas, e ignora `x-forwarded-for`/`x-real-ip`; con `TRUSTED_IP_HMAC_SECRET` exige además firma HMAC del borde, y `TRUSTED_IP_REQUIRED` permite cerrar sin IP. El patrón viejo guarda la IP en claro (`bookings.ip_address`, 0034): no se reutiliza.
- **¿Se puede reutilizar el patrón del PIN (0148)?** Conceptualmente sí (contador atómico bajo lock de fila + tope + auditoría sin el secreto), pero no literal: el patrón del PIN vive en columnas de `bookings` (una reserva ya existente), no tiene ventana ni dimensión IP, y el bloqueo no vence solo. Para credenciales que pueden no existir (código/token inventados) hace falta un contador por clave ajeno a la reserva: de ahí la tabla nueva. El precedente más cercano para lo público es 0133 (tabla de intentos por IP), pero cuenta con count-then-insert (con carrera), guarda la IP en claro y abre si la IP falta: la propuesta lo endurece en los tres puntos.

**Propuesta (0154 + helper, sin aplicar):**
- **Contador atómico:** tabla `public_attempt_counters` (PK por tipo/clave/ventana) y RPC `consume_public_attempt` security definer con `search_path` fijo; `revoke` de public/anon/authenticated y EXECUTE **solo para `service_role`**. El incremento es un upsert (atómico por PK, orden fijo código→IP para no deadlockear) y la comparación va en la misma función.
- **Claves:** por código = `hotel_id:código-normalizado`; por IP = `hotel_id:HMAC-SHA256(ip)`. **Recomendación: HMAC con secreto fuera del repo** (`IP_HASH_SECRET`, secreto del Worker, nunca en `wrangler.jsonc`) en vez de IP truncada o hash pelado: el espacio IPv4 se enumera en segundos, así que un SHA-256 sin secreto se revierte por diccionario si la tabla se filtra, y truncar a /24 pierde resolución (colisiones en NAT) sin ganar irreversibilidad. El HMAC con secreto es irreversible sin la clave; rotarlo solo invalida contadores de una ventana de minutos.
- **IP en Cloudflare Workers:** `cf-connecting-ip` la fija el edge de Cloudflare (el cliente no la puede falsificar atravesando Cloudflare, y el origen solo se publica por Cloudflare: `workers_dev:false` y rutas por dominio/zona). Es el mismo origen que ya usa `getClientIp()`; sin IP verificada (o exigida por `TRUSTED_IP_REQUIRED`), el helper corta o consume solo por código según configuración.
- **Topes y ventana propuestos (configurables en el helper; la RPC valida rangos):** 5 intentos por hotel+código y 20 por hotel+IP en ventana fija de 900 s (15 min), consumidos antes de validar el código/token. Bloqueado o inválido, la acción futura responde con el mismo mensaje genérico de hoy: no se revela si el código existe.
- **Limpieza:** el consume borra las ventanas anteriores de las mismas claves; `prune_public_attempt_counters` (solo service_role) borra lo vencido para el cron interno diario futuro — sin asumir pg_cron. Sin auditoría por intento y sin datos personales: ni IP, ni token ni código en logs de fallo del helper.
- **Si el contador falla: cerrar (recomendación).** Error de RPC, excepción o secreto de hash ausente con IP presente → intento denegado con el mensaje genérico. Motivo: código+token son la única credencial del flujo y abrir ante la avería dejaría la enumeración sin freno justo cuando el sistema está degradado; el costo (pago online caído con la reserva pendiente, que el hotel confirma por otros canales) es el mismo que ya existe si Mercado Pago no responde. Queda como pregunta abierta (ver ASSUMPTIONS A-142).
- **Punto de conexión futuro (no implementado acá):** en `initiateWebPayment`, después de resolver el hotel por slug y antes de buscar la reserva, consumir el intento con el código tipeado y la IP de `getClientIp()`; si no permite, `notFound()` genérico. Orden de rollout cuando se autorice: secreto `IP_HASH_SECRET` cargado → respaldo → aplicar 0154 → deploy del cableado.
- **Verificación local (solo efímero):** unitarios del helper 8/8 (fail-closed incluido), test de DB 8/8 (topes por código/IP, atomicidad en paralelo, privilegios solo service_role, limpieza y prune) y allowlist de anon 9/9, con typecheck/lint en 0. La 0154 se aplicó únicamente en la base efímera de tests: **no** en la remota (sigue en 153, no tocada en esta tarea).

**Supuesto:** ver A-142 (tráfico legítimo dentro de los topes; ingreso solo por Cloudflare; tokens URL de alta entropía como prioridad menor).

**Pregunta abierta:** ver A-142 (topes aceptables con NAT compartida, fail-closed vs fail-open, quién carga el secreto, si los flujos por token URL entran después, y por qué vía corre el prune periódico).

## 2026-12-21 - Revisión 0154: IP primero, privilegios, cableado en initiateWebPayment y propuesta de cron (8.350)

**Contexto:** revisión de la propuesta 8.349 en la misma rama (sin aplicar la migración, sin publicar, sin PR de merge todavía): se invierte el orden de consumo, se endurecen los privilegios pedidos, se conecta el helper en la acción y se deja la propuesta de prune por cron.

**Hecho comprobado:**
- **Cron interno del Worker: existe.** `wrangler.jsonc` trae `triggers.crons: ["0 9 * * *"]` (diario 09:00 UTC) y `worker.ts` implementa `scheduled()`: con `MP_REFRESH_CRON_SECRET` y `APP_HOST` cargados, hace POST a `/api/internal/mp-token-refresh` con `Authorization: Bearer <secreto>` vía el handler de Next y loguea el status; sin secreto u host, no hace nada. La ruta interna valida el secreto (503 si no está configurado, 401 si no coincide) y responde solo cantidades.
- **Conexion actual de la rama:** `initiateWebPayment` resuelve el hotel por slug y recién ahí consume el intento (helper con IP hasheada) antes de buscar la reserva; si no permite, `notFound()` con el mismo `WEB_PAYMENT_NOT_FOUND` de código/token inválido.
- **Tests locales (efímeros, nada remoto):** DB dirigida + allowlist **18/18** (incluye IP bloqueada que no crea fila del código, concurrencia con exactamente el límite en true, ventana nueva que resetea, rangos y privilegios reales). Sobre la rama cableada: typecheck 0, lint 0 y **`npm test` 604 unitarias + 474 DB** verdes (el mock de `web-payment-initiate.test.ts` suma el consumo permitido por defecto y un caso bloqueado con el mismo genérico y cero llamadas a Mercado Pago).

**Propuesta:**
- **Orden IP → código en `consume_public_attempt`:** primero se incrementa la IP; si excede, `false` sin incrementar el código ni crear su fila; solo con la IP dentro del tope se consume el código. Orden de locks fijo IP→código documentado en la SQL. Sin clave de IP, solo código.
- **Privilegios de tabla corregidos:** `revoke all` explícito también para `service_role` sobre `public_attempt_counters`. Nada legítimo necesita acceso directo a la tabla: consumo y prune entran solo por las RPC security definer (como dueño), y el test de DB verifica los privilegios reales (tabla sin SELECT/INSERT/UPDATE/DELETE para service_role/anon/authenticated; EXECUTE solo service_role en ambas RPC) además de mantener verde `anon_execute_allowlist`.
- **Valores concretos configurables:** **5 intentos por hotel+código, 20 por hotel+IP, ventana fija de 900 s** (constantes del helper, validadas por rango en la RPC). Un huésped legítimo que se equivoca puede reintentar hasta 5 veces en la ventana; al agotarlas ve el mensaje genérico (sin saber que hay un tope) y puede volver cuando abra la ventana siguiente — espera máxima de menos de 15 minutos desde el inicio de ventana, porque es ventana fija y no deslizable: los intentos bloqueados no la extienden. Que la IP esté bloqueada no le quema intentos al código (orden nuevo), así que al resetear la ventana de IP el código arranca limpio.
- **Prune por cron (propuesto, no implementado en este PR):** segunda llamada del mismo `scheduled()` a un nuevo `POST /api/internal/prune-attempt-counters` con el mismo secreto `MP_REFRESH_CRON_SECRET` (sin secreto nuevo), ruta espejo de la de Mercado Pago (503 sin secreto, 401 si no coincide, responde solo `deleted`), con el status de cada trabajo logueado por separado para que un fallo no oculte el otro. Alternativa descartada: meter el prune adentro de `mp-token-refresh` (si la config de MP falta, esa ruta corta en 503 antes de prunear, y los fallos quedan acoplados). Impacto mientras no se implemente: solo corre la limpieza oportunista por clave; las filas vencidas de claves abandonadas quedan en la tabla sin afectar topes (las ventanas vencidas no cuentan), es solo higiene.
- **Secreto nuevo: `IP_HASH_SECRET`** (solo se registra el nombre). Rollout obligatorio: cargarlo como secreto del Worker **antes** de desplegar el cableado y de correr E2E locales desde esta rama; en el servidor nunca va en `wrangler.jsonc` ni en el repo.
- **Falta del secreto:** en producción (IP siempre presente vía Cloudflare) el helper corta fail-closed → pago web con mensaje genérico hasta cargarlo. En desarrollo local: sin cabecera de confianza (IP null) y sin `TRUSTED_IP_REQUIRED`, consume solo por código; con IP presente y sin secreto, también corta. En los tests no hace falta: los unitarios pasan el secreto explícito (ficticio) y los de DB usan claves ya hasheadas contra la base efímera local. Ojo: como la migración aún no está aplicada en la base compartida, correr la acción real desde esta rama contra esa base también corta fail-closed (RPC inexistente) hasta aplicar la 0154 con autorización aparte.

**Supuesto:** los valores 5/20/900 s y el fail-closed siguen siendo propuesta del responsable; el cableado ya está en la rama pero producción no cambia hasta merge + aplicación de la migración + deploy, en ese orden.

**Pregunta abierta:** ¿se acepta implementar el enganche de prune al cron en este mismo PR o queda para el paso de implementación? ¿Quién carga `IP_HASH_SECRET` (Worker y `.env.local` de desarrollo, con valores distintos) y en qué momento respecto de aplicar la migración? ¿Los topes 5/20/900 s quedan así o se ajustan por NAT compartida?

## 2026-12-21 09:00 (-03:00) - Migración 0154 aplicada y merge #235, sin publicar (8.351)

**Contexto:** autorización del responsable para aplicar solo la `0154_public_attempt_limits.sql` en la base remota y mergear el PR #235, **sin publicar** todavía (el cableado del pago web ya está en master, pero el Worker publicado anterior no lo trae, y el deploy queda pendiente de cargar `IP_HASH_SECRET` en el Worker).

**Hecho comprobado:**
- **Puerta previa:** `npm run check:globals` → **2 globales, cuenta E2E no global** (antes de respaldar/aplicar, antes de la suite E2E y después, siempre igual).
- **Respaldo previo:** `npm run db:backup` exit 0, marca **`20261221-085847`**, SHA-256 verificado contra manifiesto en `D:` y segunda copia verificada en `E:\Respaldos\tuhotel\20261221-085847` (ambos dumps).
- **Aplicación:** conteo justo antes en solo lectura: 153 aplicadas, único pendiente `0154_public_attempt_limits.sql`. `npm run db:migrate` aplicó **exactamente 1** archivo (`0154_public_attempt_limits.sql`, 21/12 ~09:00 -03:00, exit 0; sin SQL ad hoc de escritura). No se ejecutó `consume_public_attempt` contra producción.
- **Verificación posterior (solo lectura, catálogos):** tabla `public_attempt_counters` existe con **RLS activo**; permiso directo sobre la tabla: `anon=false`, `authenticated=false`, **`service_role=false`**; funciones `consume_public_attempt` y `prune_public_attempt_counters` existen con EXECUTE **solo `service_role=true`** (anon/authenticated/public=false); remota en **154 aplicadas, 0 pendientes**.
- **Merge y puertas:** PR #235 mergeado **`78a9f0c`** (CI verde); sobre master actualizado: typecheck 0, lint 0, `npm test` **604 unitarias + 474 DB**.
- **Suite E2E completa una vez sobre master** (build fresca vía `test:e2e`; servidor local sin IP de borde: el contador consumió solo por código, sin necesitar el secreto): **118 passed / 1 failed / 3 skipped (39,4 min)**. Único fallo: `calendar.spec.ts:178` por timeout esperando el heading «Nueva reserva» — el flake conocido de las suites completas (mismo fallo en corridas anteriores sobre master sin este cambio)—; **repetido aislado verde (2/2)**. Sin fallas nuevas en las áreas tocadas (pagos/web). `check:globals` antes y después: 2 globales, E2E no global (también tras el aislado).

**Pendiente:** cargar `IP_HASH_SECRET` como secreto del Worker (valor fuera del repo) y recién ahí autorizar la publicación del código ya mergeado; enganche de prune al cron diario (E.241, propuesto en 8.350). Merge de este registro con autorización aparte.

## 2026-12-22 02:27 (-03:00) - Publicación del límite de intentos del pago web (Worker `3b264cf8…`) (8.352)

**Contexto:** autorización del responsable para mergear el registro #236 y publicar con `npm run deploy:cloudflare` desde master actualizado (código del límite de intentos del PR #235; migración 0154 ya aplicada en 8.351). Sin migraciones nuevas ni SQL de escritura.

**Hecho comprobado:**
- **Worker vigente antes de publicar (punto de vuelta):** `wrangler deployments list` a las 02:20 (-03:00) mostró como vigente al 100 % el **`2f87c333-f8bb-44c3-ac5e-ca26e16a8f08`** (creado el 22/12 05:19:39Z, la versión que creó la carga del secreto desde el panel de Cloudflare). Re-verificado justo antes del deploy, sin cambios.
- **Secreto:** `wrangler secret list` (solo nombres, nunca valores) confirma que **`IP_HASH_SECRET` existe** en el Worker.
- **Merge y puertas:** PR #236 mergeado (`873f334`, CI verde); sobre ese master, typecheck 0 y `npm test` **604 unitarias + 474 DB** (sin repetir la suite E2E completa: ya se había corrido sobre este mismo código en 8.351).
- **Variables:** `wrangler.jsonc` sin cambios desde la publicación MFA (`d56b67b`): **`MFA_ENFORCEMENT_ENABLED="true"` sigue activo**, `APP_ENV="staging"` y el resto de las variables intactos.
- **Deploy:** `npm run deploy:cloudflare` desde master `873f334` (22/12 02:27 -03:00), exit 0. **Worker nuevo: `3b264cf8-bc0d-485b-9445-1de8f7bee197`**. Punto de vuelta: `2f87c333-f8bb-44c3-ac5e-ca26e16a8f08`.
- **Smoke sin sesión:** `/login` 200, `/h/demo-giraldilla` 200 y `/api/health` 200. Sin rollback.
- **Efecto vigente:** `initiateWebPayment` ya publica el contador (IP primero, tope por código) contra la 0154 aplicada, con la IP del borde hasheada por `IP_HASH_SECRET`; sin IP de confianza consume solo por código, y ante fallo del contador corta con el mensaje genérico.

**Pendiente:** prueba manual de pago web del responsable en el hotel demo y su verificación de solo lectura posterior; merge de este registro con autorización aparte. Queda además el enganche de prune al cron (E.241).
## 2026-12-22 - Diagnóstico (sin implementar): la solicitud pendiente hoy sí bloquea; textos y coordinación (8.353)

**Contexto:** decisión del responsable (D-323, 22/12/2026): una solicitud pendiente **no** debe bloquear la habitación hasta que se pague la seña/total o el hotel la confirme a mano si su política lo permite; la pantalla posterior al envío debe decir «solicitud» mientras esté pendiente y ofrecer «Prefiero coordinar con el hotel» con el contacto del hotel en enlaces simples. Este registro es solo el diagnóstico y la propuesta; no hay cambios de código.

**Hecho comprobado:**
- **Hoy `pending` sí bloquea, en tres capas coincidentes:** (a) restricción de exclusión `booking_rooms_no_overlap` (0013:24-30): `exclude using gist (hotel_id, room_id, daterange) where (status in ('pending','confirmed'))` — dos líneas solapadas mismo cuarto, una `pending` y otra `pending`/`confirmed`, violan la base aunque nadie haya pagado; ninguna migración posterior la redefine. (b) Buscador público: `category_availability` (0021:40-45) cuenta como ocupada toda habitación con línea `pending`/`confirmed` solapada, y la consumen `getAvailability` (`src/lib/website.ts:255-269`) y la pantalla pública. (c) Creación web: `create_web_booking_server` vigente (0127:1254-1259) elige habitaciones libres excluyendo líneas `pending`/`confirmed`; agotarlas levanta «No hay suficientes habitaciones libres en esas fechas» (0127:1273-1276).
- **Vencimiento automático: existe y corre.** Al crear, la web fija `expires_at = now() + settings.web_booking_ttl_hours` (default 24 h; 0127:1281-1282, editable en Inicio). `expire_pending_bookings` (0016:16-37) pasa las vencidas a `expired` y sus líneas a `cancelled` (libera). Hay job pg_cron `expire-pending-bookings` **cada minuto** (0044:9-13); verificado en solo lectura contra la remota: fila presente con `active=true` y **0 pendientes vencidas sin barrer**. Además, abrir el panel de Reservas de un hotel barre ese hotel (`expire_pending_bookings_for_hotel`, bookings/page.tsx:176).
- **Caso crítico hoy:** dos pendientes para la **misma habitación** y fechas no pueden nacer por los caminos normales (la segunda solicitud directamente no la elige libre, y la exclusión frena cualquier inserción solapada). Sí pueden coexistir dos pendientes de la misma **categoría** en habitaciones distintas. Si una se confirma, la otra no se toca: sigue `pending` hasta su vencimiento o cancelación manual.
- **Chequeos al confirmar/pagar — no hay re-chequeo de disponibilidad en ningún paso:** `initiateWebPayment` (actions.ts:238-362) valida hotel por slug, contador, booking `pending` + token, importes y cuenta MP, y crea la preferencia sin mirar si el cuarto sigue libre. La confirmación manual `confirm_booking` (0018:18-42) valida permiso y que esté `pending`, y pasa las líneas a `confirmed` confiando en la exclusión. El webhook valida la reserva `pending`, firma/acceso a MP y pago aprobado por al menos la seña (ruta:60-63, 143-166), y `confirm_web_payment` (0136) inserta el pago y confirma sin chequeo explícito. **El único freno real es la restricción de exclusión.**
- **¿Qué pasa con el dinero si al confirmar el cuarto ya está tomado?** Hoy el caso es casi inalcanzable (el `pending` bloquea desde la creación). Si aun así ocurriera: el update de líneas a `confirmed` viola la exclusión y aborta la RPC entera (webhook responde 500, reintentos de MP); el pago **no queda registrado** en el sistema aunque MP ya cobró — el dinero queda en la cuenta del hotel en MP a reconciliar a mano (devolver por MP, o registrar/cambiar de habitación por coordinación). Peor caso silencioso ya existente: si al llegar el webhook la reserva ya no está `pending` (vencida/confirmada a mano), la ruta responde `ok:true` sin registrar nada (webhook:60-63) y el dinero cobrado por una preferencia vieja queda invisible en el sistema.
- **Pantalla posterior al envío hoy** (`/h/demo-giraldilla/reservar?code=…` parcheada desde el alta): cartel verde con el `ok` recibido («Solicitud recibida.»), y la caja dice «**Número de reserva**: …» (traducciones.ts:35), Total, «Pagás ahora (seña)» y «Resto a pagar en el hotel» (translations.ts:67-70), botón **«Pagar online»** (`t.pagarOnline`), enlace «Completar datos de los huéspedes» si hay token, y un párrafo «¿Preferís reservar con una seña? Contactanos por WhatsApp o email.» con enlaces simples a `wa.me` y `mailto:` solo si el hotel cargó esos datos (reservar/page.tsx:135-207). **No muestra la palabra «pendiente» ni «solicitud» dentro de la caja** (el alta sí se llama «Enviar solicitud», translations.ts:12). La variante en la home del sitio (site-block.tsx:100-117) muestra lo mismo pero solo número + botón.
- **Contacto del hotel:** `hotels.contact` (JSON) con `email`, `phone` y `whatsapp` (settings/page.tsx:188-192), editable en Ajustes → Contacto (settings/page.tsx:1046-1099). En la pantalla posterior hoy solo se enlazan WhatsApp y email; el teléfono existe en la configuración pero no se enlaza ahí.
- **Política «permite coordinar/pagar sin pago previo»: no existe tal cual.** Lo más cercano es `settings.pay_at_hotel_allowed` (default `false`): «las reservas **confirmadas** pueden pagar al llegar y su QR se habilita sin seña» (0109:7-8,52; interruptor en Inicio inicio/page.tsx:221-231 y en Ajustes settings/page.tsx:752-769, RPC `set_hotel_pay_at_hotel` settings.manage). Habilita el pase de una reserva **ya confirmada**, no la coordinación de una solicitud pendiente, y la pantalla pública de pago web no la consulta hoy. Por reserva existe además la marca auditada «paga en el hotel» del detalle de cuenta (0109).

**Propuesta (sin implementar):**
- **Textos:** mientras la reserva esté `pending`, la caja posterior dice «**Número de solicitud**» y una línea «Tu solicitud quedó registrada y está pendiente de confirmación. El hotel la confirma al acreditarse la seña o al coordinar con vos.» (la página hoy no lee el estado: habría que traer `status` junto a los montos para rotular según estado sin mentir si ya venció/confirmó).
- **Botón de coordinación:** junto a «Pagar online», opción secundaria «**Prefiero coordinar con el hotel**» que despliega/muestra los enlaces simples ya existentes (WhatsApp `wa.me` con texto pre-cargado con el n.° de solicitud, email `mailto:`, teléfono `tel:` si está cargado), sin envíos automáticos. Gate: propuesta reutilizar `pay_at_hotel_allowed` como interruptor «el hotel permite coordinar/pagar sin pago online previo» (sin migración) **o** crear clave propia (RPC nueva estilo 0148) si el responsable quiere separar «coordinar la solicitud» de «pagar al llegar ya confirmado» — pregunta abierta.
- **Competencia entre pendientes (necesita migración):** que `pending` deje de contar como ocupado en las tres capas (exclusión parcial solo `confirmed`; `category_availability` y la elección de habitación libre en la creación web ignoran `pending` para bloquear —pueden seguir mostrándola como referencia—) y **re-chequeos explícitos con mensaje claro** en los tres momentos: al iniciar el pago (si el cuarto ya está confirmado para otra reserva, no crear la preferencia: «Esta solicitud ya no está disponible…»), al confirmar a mano (error amable en el panel si la exclusión frena) y en el webhook (si tras cobrar el cuarto ya no está, registrar el pago y dejar la reserva `pending` marcada para revisión manual en vez de abortar en silencio: el dinero ya entró y los pagos son inmutables, se compensa/devolución por MP con procedimiento escrito). La primera confirmación/pago gana; la otra solicitud sigue hasta su TTL.
- **¿Migración?** Sí para el cambio de comportamiento (restricción + funciones de disponibilidad/creación/webhook); no para textos + botón de contacto solos, que podrían publicarse antes como paso intermedio sin cambiar bloqueos.

**Estimación de impacto (D-224):** el cambio completo es **publicación grande** (toca reservas y cobros, incluye migración, con criterio D-224): exige suite E2E completa antes de publicar.

**Supuesto:** A-143 (gana quien confirma/paga primero; la preferencia creada no reserva nada; la perdedora vence por TTL o coordinación manual).

**Pregunta abierta:** ¿interruptor reutilizado (`pay_at_hotel_allowed`) o clave propia? ¿La solicitud sigue guardando habitación concreta asignada o pasa a categoría hasta confirmarse? ¿Mensaje y procedimiento exactos cuando al pagar/webhook el cuarto ya está tomado (incl. si el dinero ya entró)? ¿Se publica primero el paso de textos+contacto sin cambiar bloqueos?

## 2026-12-22 - Textos de solicitud y botón «Consultar al hotel» en /reservar, sin migración (8.354)

**Contexto:** paso intermedio de D-323 (solo textos y botón, sin cambiar la lógica de reservas ni de pagos y sin migración): primero se mergearon los registros #237 (8.352/D-322) y #238 (8.353/D-323) conservando todas las entradas.

**Hecho comprobado:**
- **Etiqueta según estado:** la caja posterior al envío ahora lee el `status` junto a los montos; si está `pending` dice «**Número de solicitud**» con la línea «**Pendiente de confirmación**»; en otro estado conserva «Número de reserva». Sin cambios en disponibilidad, vencimiento ni confirmación.
- **Botón de consulta:** junto a «Pagar online», un desplegable «**Consultar al hotel**» (details/summary, sin envíos automáticos) que muestra solo los datos cargados en `hotels.contact`: WhatsApp (`wa.me` con mensaje pre-cargado «Hola, consulto por mi solicitud {código}.»), teléfono (`tel:`) y email (`mailto:` con ese texto en el asunto). Si el hotel no cargó ningún dato, no se muestra nada. Reemplaza al párrafo «¿Preferís reservar con una seña? …» anterior. El texto no promete reservar sin seña: solo inicia una consulta.
- **Idiomas:** claves nuevas en `translations.ts` para **es y en** (`numeroSolicitud`, `pendienteConfirmacion`, `consultarHotel`, `consultaPorSolicitud`); se reutilizan `porWhatsApp`, `telefono` y `porEmail` existentes.
- **Verificación:** typecheck 0, lint 0, `npm test` **604 unitarias + 474 DB**; E2E solo del flujo de reserva web (`public.spec.ts`, build fresca) **8/8 una vez**; `npm run check:globals` antes y después: **2 globales, cuenta E2E no global**.

**Pendiente:** el cambio de comportamiento de D-323 (que `pending` deje de bloquear) sigue sin implementar y requiere migración + chequeos, con autorización aparte; merge de este PR con autorización aparte. El paso de textos/contacto no habilita por sí solo la coordinación sin pago como confirmación: el hotel confirma a mano desde el panel como hoy.

## 2026-12-22 03:14 (-03:00) - Publicación de textos de solicitud y «Consultar al hotel» (Worker `31bc3aa7…`) (8.355)

**Contexto:** autorización del responsable para mergear el PR #239 y publicar con `npm run deploy:cloudflare` desde master actualizado (solo textos y botón en `/reservar`, PR #239; sin migración y sin cambios de lógica de reservas/pagos).

**Hecho comprobado:**
- **Worker vigente antes de publicar (punto de vuelta):** `wrangler deployments list` mostró al 100 % el **`3b264cf8-bc0d-485b-9445-1de8f7bee197`** (el esperado), re-verificado justo antes del deploy sin cambios ajenos.
- **Merge y puertas:** PR #239 mergeado (`46710e9`, CI verde); sobre master actualizado, typecheck 0, lint 0 y `npm test` **604 unitarias + 474 DB**. **No se corrió la suite E2E completa** en esta publicación (la focalizada `public` 8/8 con build fresca ya se había corrido sobre este código en la rama, 8.354).
- **Variables del Worker sin cambios:** `wrangler.jsonc` no se tocó en el #239 (último cambio `d56b67b`): `MFA_ENFORCEMENT_ENABLED="true"` sigue activo y `APP_ENV` y demás variables intactos.
- **Deploy:** `npm run deploy:cloudflare` desde master `46710e9` (22/12 03:14 -03:00), exit 0. **Worker nuevo: `31bc3aa7-09c9-4f33-9e81-e5b70cb5140c`**. Punto de vuelta: `3b264cf8-bc0d-485b-9445-1de8f7bee197`.
- **Smoke sin sesión:** `/login` 200, `/h/demo-giraldilla/reservar` 200 y `/api/health` 200. Sin rollback.
- **Efecto vigente:** en la pantalla posterior al envío, una solicitud `pending` se rotula «Número de solicitud / Pendiente de confirmación» y ofrece «Consultar al hotel» con enlaces simples al contacto cargado, junto a «Pagar online».

**Pendiente:** merge de este registro con autorización aparte; el apartado de 30 minutos al pagar online (D-324) y el cambio de bloqueo de `pending` (D-323) siguen sin implementar.

## 2026-12-22 - Rediseño de Recepción etapa 1: base reutilizable y pantalla «El día» (8.356)

**Contexto:** etapa 1 del rediseño aprobado (láminas en `docs/diseno/recepcion/`, LEEME 22/12/2026): base de diseño reutilizable + pantalla «El día» según `1-dia-celular`/`1-dia-computadora`, incluida «En casa» (`4-encasa-*`) solo en lo visual. Sin migración, sin cambios de permisos/cobros/reservas ni de lógica; menú lateral y navegación general intactos; pantallas de check-in/check-out/cambio de habitación/escaneo quedan para etapas siguientes (sus formularios actuales se despliegan desde la tarjeta). Decisiones de ubicación tomadas con el responsable antes de implementar: detalle colapsado por defecto, «Código» = reemisión del PIN de cargo, lupa móvil con etiquetas responsive.

**Hecho comprobado:**
- **Base en un solo lugar:** tokens `--rec-*` acotados a `.reception-scope` en `reception/reception-tokens.css` (colores de las láminas, radios 18/12/16, alturas 44/56, fuentes Bricolage Grotesque 800 + Inter vía `next/font` solo en esta pantalla); ningún otro módulo cambia (los componentes nuevos usan los tokens con fallback a la marca actual). Guía corta en `docs/diseno/COMO-CAMBIAR.md`.
- **Componentes extendidos, no duplicados:** `Button` suma variante `accentOutline`, tamaño `touch` (44 px) y pases `ariaLabel`/`ariaExpanded`; `Tabs` suma tono `display` (número grande + etiqueta corta en móvil, nombre accesible completo). Nuevos: `RoomNumber`, `BottomSheet` (ventana inferior, `Escape`/fondo), `ActionBar` (barra inferior) y `ReceptionBookingCard` (dibujo separado de las acciones: lista de descriptores link/toggle-detalle/toggle-PIN; sumar una acción no rehace la tarjeta).
- **Pantalla «El día»:** encabezado con fecha y «Ocupación hoy %» (el detalle «X de Y» queda como título y texto en escritorio), lupa que en móvil abre el buscador en ventana inferior (en escritorio el buscador queda visible), «Recepción móvil» y «Escanear con celular» en escritorio, pestañas con contador grande en el orden del dibujo (Llegan/Salen/En casa/Pronto), franja de novedades con la misma resolución por novedad, y tarjetas con baldosa de habitación, huésped/código/insignias, estadía y pago/llegada («Debe $…» en deuda, «Pagado», «0 de 3 llegaron» en el encabezado). En celular, barra inferior fija «Escanear pase» (56 px) a la pantalla móvil actual. Sin desborde a 360 px (medido: 0 px), botones principales de 44 px+, foco visible.
- **Funciones conservadas — ninguna se quitó:** todo el detalle actual vive dentro de la tarjeta colapsada y se despliega con el botón principal, «Código» o el desplegable del encabezado: lista de personas con llegadas individuales y «Llegaron todos», carga/guardado de nombres y documentos (`saveBookingGuests`), completar datos de check-in, enlaces de check-in/Mi Estadía con copia y QR (de Mi Estadía y el QR de check-in de la reserva), envío por WhatsApp del huésped/titular, formulario de check-in con seña (componente actual sin tocar), registro de pago, cuenta completa, formulario de check-out compartido, traslado de habitación, reemisión del código de cargo con motivo, búsqueda con resultados (incluye `pending`), tarjeta imprimible del PIN, mensajes de error/éxito, estados vacíos, insignias (atrasada/vencida/anticipado, recurrente, código bloqueado/renovado, cobrado de más, todos/faltan llegar), «Ver en Reservas», novedades y su resolución, refresco automático y la pantalla móvil. Las tarjetas estadísticas se reemplazaron por la ocupación del encabezado y los contadores de pestañas (la ocupación de un período sigue en Reportes).
- **Diferencias con las láminas:** el detalle colapsado no aparece en los dibujos (por decisión: se abre desde la tarjeta); el desplegable del encabezado no está dibujado; «Cambiar hab.» solo aparece en líneas vigentes hoy (como hasta ahora) y el nombre puede truncarse en celular con nombres largos junto al botón principal.
- **Verificación:** typecheck 0, lint 0, `npm test` **604 unitarias + 474 DB**. E2E de Recepción **una vez**: 1 failed por un duplicado de texto entre el resumen del encabezado y la lista colapsada (violación de modo estricto, determinista); corregido montando el detalle solo abierto, **sin repetir la corrida por instrucción** — queda pendiente una re-corrida autorizada. Capturas con datos del demo en `D:\Desktop\diseno-illustrator\capturas\recepcion-etapa1-{celular,computadora,encasa-*}.png` (fuera del repo), revisadas contra las láminas.

**Pendiente:** re-corrida de la E2E de Recepción autorizada; merge/publicación con autorización aparte. Etapa 2: pantallas propias de check-in/check-out/cambio de habitación/escaneo y el cambio de comportamiento de solicitudes pendientes (D-323/D-324, E.242); diseño UX/UI completo del flujo (E.243).

## 2026-12-22 - Recepción etapa 1: tarjeta abierta en búsqueda única y detalle persistente tras acciones (8.357)

**Contexto:** ajuste sobre el PR #241 en la misma rama: (1) si la búsqueda (o el escaneo, que vuelve por `?code=`) devuelve una sola reserva, su tarjeta aparece abierta; (2) el detalle queda abierto después de cada acción de la tarjeta; (3) revisión de todos los specs que usan Recepción.

**Hecho comprobado:**
- **Apertura por resultado único:** en la sección de búsqueda, si `found.length === 1` esa tarjeta nace abierta (`defaultOpen`); el escaneo de PC redirige con `?code=` a esa misma búsqueda, así que queda cubierto por el mismo camino. La pantalla móvil de escaneo no cambió.
- **Persistencia tras acciones:** abierto/cerrado (detalle y zona de PIN) se recuerda por reserva en `sessionStorage` y se restaura al montar tras los redirects de marcar llegada, guardar personas, reemitir código y registrar pago —incluidos los casos de error que vuelven por redirect—; un toggle manual escribe el nuevo estado. Sin storage, vale `defaultOpen`/memoria.
- **Specs de Recepción revisados (todos):** `reception`, `guest-pin`, `room-charges`, `noshow-damages`, `comercio`, `scan-manual` (únicos que mencionan Recepción). Ajustes de pasos sin sacar comprobaciones: apertura de la zona «Código» antes de reemitir en guest-pin/room-charges, `exact:true` en el botón de envío de check-out (noshow-damages/comercio, para no confundirlo con el desplegable), y en `reception` ya no se abre a mano lo que la búsqueda única abre sola.
- **Corrida autorizada (una vez por spec, build fresca): 4 passed, 2 failed.** Verdes: `guest-pin`, `room-charges`, `noshow-damages`, `scan-manual`. Fallas con causa identificada, **sin re-correr por instrucción**:
  - `reception`: violación de modo estricto — «0 de 3 llegaron» existía dos veces visibles a la vez (resumen del encabezado nuevo y título de la lista de personas, ahora montada porque la búsqueda única abre la tarjeta). Corrección aplicada sin re-correr: el título interno de la lista pasó a «Llegadas: 0 de 3 · faltan 3», dejando el resumen del encabezado como única aparición de la frase buscada.
  - `comercio`: esperaba el texto viejo «Pendiente» del saldo; el diseño nuevo muestra «Debe $…» en el encabezado. Corrección aplicada sin re-correr: la aserción ahora busca `/Debe \$ ?4\.400/` (misma comprobación de saldo, texto nuevo).
- Typecheck 0, lint 0 y `npm test` **604+474** sobre el código previo a esas dos correcciones de texto/aserción (sin cambios de lógica); las correcciones se verificaron con typecheck/lint.

**Pendiente:** re-corrida autorizada de `reception` y `comercio` para cerrar la verificación E2E; merge/publicación del PR #241 con autorización aparte.

## 2026-12-22 - Recepción etapa 1: fecha en español, fondo completo y código solo en computadora (8.359)

**Contexto:** tres ajustes pedidos sobre el PR #241 (misma rama, sin mergear ni publicar), antes de re-correr `reception.spec.ts` una vez.

**Hecho comprobado:**
- **Fecha en español correcto:** el encabezado arma la fecha a mano (días de semana y meses en arrays es-ES propios) en vez de `Intl`, que en este entorno devolvía «Martes, 22 De Diciembre». Ahora se lee «Martes 22 de diciembre» en computadora y «mar 22 dic» en celular.
- **Fondo completo:** `.reception-scope` suma una capa fija (`::before`, `inset:0`, detrás del contenido pero sobre el fondo del shell) con `--rec-bg`: el área de contenido queda uniforme en celular y computadora, sin franjas laterales ni recuadro beige del contenedor general. Solo aplica en Recepción; el layout compartido no cambió.
- **Código solo en computadora:** debajo del nombre vuelve el código de reserva (y «Recurrente» si aplica) solo en `lg` (como `1-dia-computadora.png`); en celular la fila cerrada sigue sin código ni insignias. El código duplicado del detalle se retiró (queda una vez en la línea superior del detalle).
- **Capturas nuevas** (mismo juego, fuera del repo): `recepcion-etapa1-celular.png` y `recepcion-etapa1-computadora.png` en `D:\Desktop\diseno-illustrator\capturas\`, revisadas contra las láminas.
- **E2E:** `reception.spec.ts` corrida **una vez** tras los ajustes: **1 passed** (cierra las dos correcciones de 8.358: frase de llegadas sin duplicar y búsqueda por nombre en el refresco automático). Typecheck y lint en 0 sobre este estado.
- **Punto 3 sin riesgo para otros specs:** el código visible en computadora no altera los localizadores existentes (todos acotan por tarjeta `li` con el código o usan `.first()`); no hizo falta re-correr ningún otro spec en este paso (los demás ya pasaron en 8.358).

**Pendiente:** merge/publicación del PR #241 con autorización aparte.

## 2026-12-22 - Recepción «El día» celular: contadores 36 px, fila compacta y estado en una línea (8.360)

**Contexto:** ajustes pedidos contra `1-dia-celular.png` sobre el PR #241 (sin cambios de funciones, sin E2E en este paso por instrucción).

**Hecho comprobado:**
- **Contadores:** en el tono `display` de `Tabs` el número pasó a 36 px en todos los tamaños (`text-4xl`) y la etiqueta a 13 px en celular (14 px desde `sm`). El nombre accesible de cada pestaña sigue siendo la etiqueta completa con su contador.
- **Fila compacta:** el botón-encabezado de la tarjeta es ahora una grilla: en celular la línea de estado va en la columna del huésped, directamente bajo «N personas · N noche(s)» y sin hueco extra (`gap-y-0`); en computadora sigue en su columna. Habitación y botón principal quedan centrados en vertical (`self-center`, contenedor `items-center`).
- **Estado en una línea:** la línea de estado se compone de tramos que no se parten por dentro (pago, «·», situación) con `flex-wrap`: si no entra, el corte ocurre solo entre tramos (en el «·»), nunca dentro de «Atrasada 12 días». A 390 px el estado típico («Debe $ 1.000 · Atrasada 12 días») entra en una línea.
- **Aviso de novedad importante:** confirmado — la franja se renderiza cuando hay novedades `important` sin resolver (`importantNotes.length > 0`, con resolver por novedad y «Ver todas»). Hoy el demo tiene **0** (conteo de solo lectura), por eso no aparece en las capturas; la E2E de Recepción que crea una novedad importante y la resuelve desde la franja pasó en la corrida de 8.359.
- Typecheck 0, lint 0, `npm test` **604+474**. Sin E2E en este paso, por instrucción.

**Pendiente:** merge/publicación del PR #241 con autorización aparte (re-corrida E2E de recepción ya verde en 8.359 sobre el código previo a estos ajustes de dibujo).

## 2026-12-22 - Menú nuevo: sin barra verde, lateral abierto y menú a pantalla completa en celular (8.361)

**Contexto:** diseño aprobado en `docs/diseno/menu/` (LEEME + láminas). Primero se mergeó la etapa 1 de Recepción (#241, sin publicar); este trabajo va en rama nueva desde ese master, **sin mergear ni publicar todavía**.

**Hecho comprobado:**
- **Computadora:** sin barra verde superior. Lateral blanco siempre abierto (260 px): logo `tuhotel`, hotel (selector si hay más de uno) y usuario arriba; módulos por grupo con el activo resaltado en suave; pie fijo con Buscar (dispara el buscador global, Ctrl+K intacto), Avisos (con contador), Seguridad y Salir; «Administración global» solo para quien ya la veía. Los grupos siguen siendo plegables en escritorio. El contenido corre fijo a 260 px (sin estado contraído ni hover que expanda).
- **Celular:** sin barra verde ni fila de módulos. En los módulos no rediseñados, franja blanca fina y pegajosa con botón de menú (punto si hay avisos sin leer) y nombre del hotel (selector si hay más de uno). En «El día» la franja no está: el botón de menú va junto al título (componente `MobileMenuButton` vía contexto del layout). El menú abre a pantalla completa: cerrar (×), hotel + usuario, buscador general como campo, módulos en dos columnas por grupo con el actual en verde, y abajo Avisos (con cantidad), Seguridad y Salir.
- **«El día» en computadora (ajustes del mismo diseño):** encabezados de tabla en Llegadas/Pronto (Hab. · Huésped · Estadía · Pago y llegada), pago en dos renglones (monto y situación) y buscador de Recepción en un solo campo con lupa (envía con Enter; la búsqueda automática al tipear se conserva).
- **Sin funciones perdidas, mismos permisos:** selector de hotel, buscador general (Ctrl+K y overlay sin cambios), avisos con contador, seguridad, administración global solo para quien la ve, usuario y Salir se conservan en ambas vistas; las pantallas propias de venta (POS), editor de sitio/agenda y sitio público no usan esta barra (verificado por código: el `Sidebar` solo lo monta `(app)/layout`), así que no se tocaron. El menú lateral contraíble de la etapa anterior fue reemplazado por el diseño aprobado de siempre abierto.
- **Verificación:** typecheck 0, lint 0, `npm test` **604+474**. Specs que dependen de la barra/menú corridos **una vez** (build fresca): **26 passed, 1 skipped, 0 failed** — `sidebar` (adaptado al menú siempre abierto, sin sacar comprobaciones de posición/recarga), `panel`, `rooms-create`, `reception`, `editor`, `object-rotation`, `object-video`, `site-header`. Capturas nuevas en `D:\Desktop\diseno-illustrator\capturas\menu-{celular-cerrado,celular-abierto,computadora}.png` (fuera del repo), revisadas contra las láminas; desborde a 390 px en menú abierto: 0.

**Pendiente:** merge/publicación con autorización aparte. La etapa 1 de Recepción (#241) ya está en master pero sigue **sin publicar** (su publicación quedó autorizada solo hasta el merge en ese paso).

## 2026-12-22 - Menú: lateral colapsable restaurado y cierre automático en celular (8.362)

**Contexto:** ajuste sobre el PR #242 en la misma rama: (1) el lateral de escritorio vuelve a abrirse/cerrarse como en master (angosto con íconos, se abre al pasar el mouse o al recibir foco, botón para dejarlo fijo, recuerda la elección por cookie/localStorage y no salta al recargar) manteniendo el estilo nuevo y sin barra verde; (2) el menú móvil a pantalla completa se cierra solo al cambiar de página.

**Hecho comprobado:**
- **Colapsable restaurado:** `sidebar-expanded` vuelve a leerse en el servidor (cookie → `data-sidebar`, sin salto al recargar) y el toggle escribe cookie + localStorage y el atributo (el `main` corre por la regla CSS existente, ahora a 260 px). Cerrado: íconos de módulos y, abajo en columna, Buscar/Avisos/Seguridad/Salir solo con ícono (pie siempre visible: el nav scrollea solo); abierto: ícono y nombre. «Administración global» se puede usar en los dos estados (ícono solo cerrado, con etiqueta abierto/hover). Los grupos siguen siendo plegables en escritorio.
- **Cierre automático en celular, en un solo lugar:** el proveedor del menú (`AppMenuProvider`) solo considera abierto el menú en la ruta donde se abrió; al cambiar de página (links, Avisos o resultados del buscador por Enter) la navegación lo cierra. Al elegir la página actual, el clic en cualquier enlace del menú lo cierra por una delegación única en la raíz del overlay. Nueva prueba en `sidebar.spec.ts` (390 px): navegar a Avisos cierra, y elegir «Recepción» estando en Recepción también cierra.
- **Verificación:** typecheck 0, lint 0, `npm test` **604+474**. Specs de la barra/menú corridos **una vez**: **26 passed, 1 skipped, 1 failed**. Verdes: `panel`, `rooms-create`, `reception`, `editor`, `object-rotation`, `object-video`, `site-header` y el test de escritorio de `sidebar`. Fallo solo en el test móvil nuevo: sacaba el `hotelId` de la URL tras el login (cae en el selector de hotel, sin id) e iba a un hotel inexistente (403 del servidor, boundary «Algo salió mal») — causa del **test**, no del menú. Corrección aplicada sin re-correr por instrucción: el test ahora resuelve el hotel demo por slug con cliente admin, como los demás specs.
- **Capturas nuevas:** `menu-computadora-cerrado.png` y `menu-computadora-abierto.png` en `D:\Desktop\diseno-illustrator\capturas\` (fuera del repo), revisadas contra el comportamiento pedido.

**Pendiente:** re-corrida autorizada del test móvil nuevo de `sidebar.spec.ts` para cerrar la verificación; merge/publicación del PR #242 con autorización aparte.

## 2026-12-22 - Re-corrida del test móvil de `sidebar.spec.ts`: verde (8.363)

**Hecho comprobado:** con autorización expresa del responsable se corrió **una vez** la prueba móvil que había fallado en 8.362 («se cierra al navegar a Avisos y al elegir la página actual», `sidebar.spec.ts` con el `hotelId` resuelto por slug demo): **1 passed** (build fresca vía `test:e2e`, 21,3 s). Queda cerrada la verificación E2E del menú en esta rama: en la corrida anterior pasaron `panel`, `rooms-create`, `reception`, `editor`, `object-rotation`, `object-video`, `site-header` y el test de escritorio de `sidebar`.

**Pendiente:** merge/publicación del PR #242 con autorización aparte.

## 2026-12-22 - Menú cerrado en computadora: solo el cuadrado del ícono activo (8.364)

**Hecho comprobado:** con el lateral contraído, el fondo suave del módulo activo ocupaba todo el ancho del enlace y se veía cortado/corrido a la izquierda. Ahora, contraído, el enlace no tiene fondo ancho ni padding lateral: se ve únicamente el cuadrado del ícono activo (y el suave en el resto), centrado en el riel; al expandirse (fijo o por hover) el fondo vuelve a ocupar la fila como en el diseño abierto. Verificado con typecheck 0, lint 0 y captura nueva `menu-computadora-cerrado.png` en `D:\Desktop\diseno-illustrator\capturas\` (fuera del repo), sin E2E en este ajuste. Con CI verde, el PR #242 se mergea a master sin publicar, por autorización del responsable en este mismo mensaje.

## 2026-12-22 - Recepción etapa 1: fila móvil según lámina (bloque único, sin flecha) y re-corrida de specs (8.358)

**Contexto:** corrección sobre el PR #241 pedida por el responsable: en celular la tarjeta no coincidía con `1-dia-celular.png`. Sin tocar lógica de reservas/pagos ni otros módulos.

**Hecho comprobado:**
- **Bloque único:** en celular la lista es ahora un solo contenedor con filas separadas por una línea (antes cada reserva era una tarjeta suelta con sombra). El detalle se abre tocando la fila: el encabezado es un `<button>` real (nombre accesible «Ver/Ocultar detalle de la reserva {código}», `aria-expanded`, foco visible) y la flecha desplegable se eliminó; el botón principal conserva su función de desplegar su propio formulario.
- **Fila cerrada mínima:** baldosa de habitación, nombre completo hasta 2 líneas sin corte por ellipsis (`line-clamp-2`), «N personas · N noche(s)» y **una** línea de estado que combina pago y situación («Debe $ 1.000 · Atrasada 12 días», «Pagado · 0 de 3 llegaron», «Faltan llegar», «Sale hoy/Vencida hace…»). Siguen visibles con la fila cerrada, sin repetirse: deuda (en la línea), atraso (en la línea), «Faltan llegar» (en la línea, en casa) y «Código bloqueado» (insignia en la misma línea).
- **Al detalle abierto:** código de reserva, «Recurrente», «Ver en Reservas», insignias de lista (atrasada/vencida/anticipado), renovación del PIN, «todos», estado y fechas (`formatStayRange`) y total.
- **Franja vacía:** sacada compensando solo en el contenedor de Recepción el `py-8` superior del layout general (`-mt-8 pt-3`); el menú y la navegación no se tocaron. En computadora la pantalla sigue coincidiendo con `1-dia-computadora.png` (columnas, buscador, botones y estado en una línea; única diferencia deliberada: código/«Recurrente» ahora viven en el detalle, por el punto 3 del pedido).
- **Capturas nuevas** (datos del demo, fuera del repo): `recepcion-etapa1-celular.png` (390), `recepcion-etapa1-chico360.png` (360) y computadora, más «En casa» de cada tamaño. Desborde horizontal medido a 360 y 390 px: **0 px**. A 360 el nombre se parte en dos líneas sin ellipsis cuando no entra en una.
- **Specs (una corrida por spec, build fresca): 5 passed, 1 failed.** Verdes: `guest-pin`, `room-charges`, `noshow-damages`, `comercio` (su ajuste «Debe $4.400» de 8.357 funcionó) y `scan-manual`. Falla `reception` con causa identificada, **sin re-correr por instrucción**: en el paso de refresco automático se esperaba el código de la reserva nueva como texto visible, pero con la fila cerrada el código ya no se muestra (vive en el detalle, punto 3). Corrección aplicada sin re-correr: esa aserción ahora busca el nombre del huésped («QA Segunda Gómez», visible en el encabezado), misma comprobación de refresco sin recargar. Los tramos posteriores de esa spec (atrasadas/anticipadas, seña, guardar personas) no llegaron a ejecutarse en esta corrida; por lectura estática quedan cubiertos por el detalle abierto de la búsqueda única y el encabezado.
- Typecheck 0 y lint 0 sobre el estado final; `npm test` 604+474 había corrido verde sobre el código previo a estos ajustes de dibujo (sin cambios de lógica).

**Pendiente:** re-corrida autorizada de `reception` para cerrar la verificación; merge/publicación del PR #241 con autorización aparte.

## 2026-12-22 08:40 (-03:00) - Publicación del menú nuevo y «El día» (Worker `33781769…`) (8.365)

**Contexto:** autorización del responsable para correr la suite E2E completa una vez y publicar con `npm run deploy:cloudflare` desde master si todo pasaba (sin migraciones nuevas: el diff de `supabase/migrations` desde lo publicado en `46710e9` es vacío; master confirmado en `a3ba077` exacto, sin commits ajenos).

**Hecho comprobado:**
- **Puertas y suite (una vez):** typecheck 0, lint 0, `npm test` **604+474**; suite E2E completa **120 passed / 3 skipped / 0 failed (37,4 min)**, sin fallos. `check:globals` antes y después: **2 globales, cuenta E2E no global** (el teardown la degradó solo).
- **Respaldo previo al deploy:** marca `20261222-083652`, SHA-256 verificado contra manifiesto en `D:` y segunda copia verificada en `E:` (ambos dumps).
- **Worker vigente antes de publicar (punto de vuelta):** `31bc3aa7-09c9-4f33-9e81-e5b70cb5140c`, re-verificado justo antes del deploy, sin cambios ajenos. Variables sin cambios (`MFA_ENFORCEMENT_ENABLED="true"` sigue activo; `APP_ENV` y demás intactos).
- **Deploy:** `npm run deploy:cloudflare` desde master `a3ba077` (22/12 08:40 -03:00), exit 0. **Worker nuevo: `33781769-842e-4bf6-8379-b60c7d6cbf67`**. Punto de vuelta: `31bc3aa7-09c9-4f33-9e81-e5b70cb5140c`.
- **Smoke sin sesión:** `tuhotel.app/` 307, `/h/demo-giraldilla` 200, `/login` 200 y `/api/health` 200. Sin rollback.
- **Efecto vigente:** el menú nuevo (lateral colapsable en computadora, pantalla completa en celular) y «El día» rediseñado quedan publicados; la etapa 1 de Recepción entra con este mismo despliegue.

**Pendiente:** merge de este registro con autorización aparte. Siguen pendientes de implementación la etapa 2 de solicitudes (D-323/D-324, E.242), el diseño UX/UI completo del flujo (E.243) y el prune por cron (E.241).

## 2026-12-22 09:20 (-03:00) - Recepción etapa 2: pantalla propia de check-in (8.366)

**Contexto:** autorizado por el responsable (22/12/2026): completar las etapas 2–5 de Recepción en ramas/PR separados, mergeados en orden tras verificar cada etapa, **sin publicar al final**. Rama `feat-recepcion-etapa2` desde master `43e6268`. Sin migraciones nuevas (la base sigue en 154 aplicadas) ni cambios de reglas de negocio, permisos o cobros: mismas RPC y acciones actuales, solo cambia dónde se presentan.

**Hecho comprobado:**
- **Pantalla propia** `/dashboard/[hotelId]/reception/checkin/[bookingId]` (láminas 2-checkin celular/computadora/hecho): secciones Personas, Pago (seña con el `CheckInForm` actual, con botón principal externo `form=` en computadora y barra inferior en celular) y Portal del huésped (QR «Mi estadía», WhatsApp, completar datos y copiar enlaces, reutilizando `whatsappStayPin`). Solo para reservas `confirmed`; cualquier otro estado rebota a la lista. Tras el check-in, la vista «Check-in hecho» muestra la tarjeta del PIN (`PinCard` variante éxito, con envío por WhatsApp) y el regreso a Recepción → En casa.
- **Personas unificadas en cliente** (decisión del responsable): una fila por persona con casilla de llegada, nombre y documento. La casilla llama la misma RPC `set_booking_guest_arrival` sin navegar: conserva nombres/documentos tipeados sin guardar, se deshabilita mientras guarda, y si falla revierte con error visible. El PIN emitido por la primera llegada se muestra en la misma pantalla sin recargar (sin perder lo tipeado). «Guardar personas» sigue siendo `saveBookingGuests` (0149); «Llegaron todos» reutiliza la misma RPC en lote. Sin permiso de operar no hay controles de edición.
- **Acciones:** `returnTo` extendido a `checkin:{uuid}` validado en `receptionBase` (errores y éxitos vuelven a la pantalla propia); wrappers cliente `setGuestArrivalFromClient`/`markAllArrivalsFromClient` con el mismo permiso `reception/operate` y sin redirect; `checkInSuccessRedirect` suma `hecho=1` al venir de la pantalla propia. `CheckInForm` suma `formId`/`hideSubmit`/`returnTo` sin cambiar su uso en Reservas.
- **Lista «El día»:** el botón «Check-in» ahora es un enlace a la pantalla propia (ya no despliega el formulario en la tarjeta; se retiraron de `page.tsx` el formulario, los métodos y la seña sugerida duplicados). `GuestList`, `PinCard` y las fuentes (`fonts.ts`) se extrajeron a componentes/archivos compartidos entre la lista y la pantalla propia.
- **Rebote con aviso:** la primera llegada pasa la reserva a «En casa»; al volver de guardar personas, `ok`/`error`/`pin` se preservan en el rebote a la lista (antes el guard descartaba el aviso «Personas actualizadas»).
- **Shell:** la franja móvil del menú ya no aparece en las subrutas de Recepción (solo en la raíz «El día», como en las láminas).

**Verificación:** typecheck 0 y lint 0; `npm test` **604+474**; E2E solo de Recepción (`e2e/reception.spec.ts`, una prueba) **1 passed (2,4 min)** tras corregir las causas informadas de las corridas previas (selectores ambiguos `/Seña/` y `role=alert` sin acotar, y el aviso perdido en el rebote; el caso nuevo exige que un nombre tipeado sin guardar sobreviva a marcar una llegada y persista al guardar). Unitario del redirect de check-in 6/6 (la regex sigue el nuevo formato con código/pestaña). Capturas QA en `D:\Desktop\diseno-illustrator\capturas\recepcion-checkin-celular.png`, `recepcion-checkin-computadora.png` y `recepcion-checkin-hecho-celular.png`; desborde horizontal en celular medido en 0 (390/390). Las maquetas `diseno-propuestas*.html` sin versionar quedaron intactas.

**Pendiente:** abrir el PR de la etapa 2 y, con CI verde, mergearlo a master (autorización vigente por etapa; **sin publicar**: el Worker `33781769…` sigue vigente). Siguen las etapas 3 (check-out y confirmar pago), 4 (cambio de habitación/código) y 5 (escaneo), cada una en su rama/PR.

## 2026-12-22 09:48 (-03:00) - Recepción etapa 3: pantalla propia de check-out (8.367)

**Contexto:** rama `feat-recepcion-etapa3` desde master `f756046` (etapa 2 mergeada por #244), con la autorización vigente de seguir las etapas sin esperar entre sí, mergeando cada una tras verificar y **sin publicar**. Sin migraciones ni cambios de reglas de cobros/reservas o permisos: mismas acciones (`checkOut`/`registerPayment`, núcleo 0152 y RPC 0141) y mismos permisos.

**Hecho comprobado:**
- **Pantalla propia** `/dashboard/[hotelId]/reception/checkout/[bookingId]` (láminas 3-checkout celular/computadora): encabezado con volver, huésped/habitación y botón «Hacer check-out» (arriba en computadora, barra inferior en celular). Solo para `checked_in`; otro estado rebota a la lista preservando `ok`/`error`/`pin`. Sin permiso de operar no hay formularios ni botón de cierre.
- **Cuenta agregada** (`accountSummary`, espejo de `booking_balance`): «Alojamiento · N noches», «Consumos» (cargos no anulados, neto de compensatorios) y «**Pagado**» (total neto de pagos, no solo la seña), con el Saldo destacado (debe / pagado / cobrado de más). «Ver cuenta completa» enlaza a la Cuenta existente solo con permiso `bookings/view` (el mismo que exige esa pantalla).
- **Registrar pago** (componente cliente nuevo `checkout-register-payment.tsx`): importe y método, botón «Total» que precarga el saldo y **hoja inferior de confirmación** («¿Registrar un pago de $ X en efectivo?», lámina 3-confirmar-pago). Usa la misma acción `registerPayment` con `returnTo=checkout:`: el error vuelve en línea conservando lo tipeado y el éxito muestra el aviso en la misma pantalla (solo el cierre exitoso vuelve a la lista). Corrección de la primera versión: cerrar la hoja en el clic del botón submit abortaba el envío; ahora se cierra cuando la acción vuelve con error.
- **Cierre:** `CheckoutForm` suma `stacked`/`formId`/`hideSubmit` (sin cambiar su uso en lista/Reservas): aviso de saldo, motivo obligatorio si queda saldo, N° de comprobante y descargo de factura. Los errores del cierre vuelven a esta pantalla por `returnTo`.
- **Lista «El día»:** el botón «Check-out» es ahora un enlace a la pantalla propia; se retiraron `CheckoutActions` y los formularios de pago/cierre desplegables de la tarjeta (la Cuenta y Reservas conservan los suyos).

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **604+474**; E2E de lo tocado: `reception` + `comercio` **2 passed (3,5 min)** en la corrida final y `noshow-damages` **1 passed** en la corrida previa (tras corregir, con causa informada, la hoja que abortaba el submit y un «2 noches» duplicado en el meta). Capturas QA `recepcion-checkout-celular.png`, `recepcion-checkout-computadora.png` y `recepcion-confirmar-pago-celular.png` en `D:\Desktop\diseno-illustrator\capturas\`.

**Pendiente:** PR de la etapa 3 y merge a master con CI verde (**sin publicar**). Siguen las etapas 4 (cambio de habitación/código) y 5 (escaneo) en ramas propias.

## 2026-12-22 10:00 (-03:00) - Recepción etapa 4: cambio de habitación y código nuevo (8.368)

**Contexto:** rama `feat-recepcion-etapa4` desde master `d231c45` (etapa 3 mergeada por #245), misma autorización vigente y **sin publicar**. Sin migraciones ni cambios de lógica de reservas/permisos: `transferGuests` (RPC 0110) e `issueChargePin` (RPC 0148) intactas, con los mismos campos, validaciones y redirects.

**Hecho comprobado:**
- **Traslado rediseñado** (láminas 4-cambiar-habitacion celular/computadora) bajo el scope de Recepción: encabezado con volver y «Cambiar de habitación», tarjeta «Estadía actual», «Habitación nueva (libres)» con **buscador local y tiles seleccionables** (`aria-pressed`, número + categoría) sobre la misma lista de libres que calcula el servidor, y «Cuándo y por qué» con la fecha («Duerme en la nueva desde la noche del», conservando la ayuda de libres calculadas), el motivo y la nota «Se conservan la reserva, los consumos, el código y los huéspedes. El total no cambia.». El botón principal es dinámico («Pasar a la {habitación}»; en computadora en la columna, en celular en la barra inferior fija). El `SearchSelect` se reemplazó solo en presentación (componente cliente `transfer-form.tsx`); la precarga por ticket de Mantenimiento y la condición `movable` no cambian.
- **Código nuevo como hoja inferior** (lámina 4-codigo-nuevo): el botón «Código» de la tarjeta abre un `BottomSheet` «Código de consumos» con subtítulo huésped·habitación, **alerta solo si el código está bloqueado** («El código está bloqueado. Generá uno nuevo.»), motivo y botones «Generar código nuevo»/«Cancelar». Misma acción y ocultos de siempre; el PIN nuevo sigue sin mostrarse en recepción (solo «Mi estadía» una vez) y el éxito vuelve con el aviso y el envío por WhatsApp existentes. La hoja solo abre por el toque (ya no queda reabierta tras los redirects). La reemisión inline de la pantalla móvil (pos) no cambia.
- **Lista:** la zona PIN en línea dentro de la tarjeta se retiró; el detalle conserva el resto de sus contenidos.

**Verificación:** typecheck 0, lint 0, build 0 (tras corregir una ruta de CSS), `npm test` **604+474**; E2E de lo tocado **3 passed (4,4 min)**: `reception` (caso nuevo de traslado real con línea propia —busca una libre, la elige por tile y verifica la línea resultante en la base— y de la hoja de código con el interruptor restaurado al terminar), `guest-pin` y `room-charges` (actualizados al nuevo texto «Generar código nuevo»). No se tomó captura del traslado: el demo no tenía una línea vigente con «Cambiar hab.» al momento; el flujo quedó cubierto por la E2E.

**Pendiente:** PR de la etapa 4 y merge a master con CI verde (**sin publicar**). Sigue la etapa 5 (escaneo) en su rama.

## 2026-12-22 10:20 (-03:00) - Recepción etapa 5: escaneo con celular (8.369)

**Contexto:** rama `feat-recepcion-etapa5` desde master `bacb6b5` (etapa 4 mergeada por #246), misma autorización vigente y **sin publicar**. Sin migraciones ni cambios de lógica/permisos: `scan-actions` (resolución de código, sesión y envío), `markGuestArrival`/`markAllGuestsArrived` y las rutas `(pos)` no cambian; solo presentación.

**Hecho comprobado:**
- **Escaneo directo en el celular** (láminas 5-escanear/5-pase-leido) bajo el scope de Recepción: visor con el marco de las láminas (esquinas, línea central y «Apuntá al QR del huésped», componente compartido `scan-frame.tsx`) sobre el video real, que sigue montado y se abre con el toque en «Escanear pase del huésped» (gesto que exige el permiso de cámara). Sin pase: título «Escanear pase», manual con el texto de la lámina y lista «LLEGAN HOY (N)» con tile de habitación, nombre completo y «X de Y». Con pase leído: tarjetas «PASE LEÍDO · POR LLEGAR/EN CASA» (habitación, huésped, rango/personas/código y estado de pago calculado con `accountSummary`; el `SELECT` móvil sumó `total_cents`/pagos/cargos solo lectura), llegadas por persona con «Llegó»/«Desmarcar», «Escanear otro pase» y **footer fijo «Llegaron todos (faltantes)»**. Se conservan los extras actuales (tarjeta del PIN, aviso por WhatsApp, «Hacer check-in» sin personas y reemisión móvil inline). Al llegar todos la reserva pasa a «En casa» y la tarjeta de llegadas se retira, como antes el contador.
- **Sesión PC** (lámina 5-qr-computadora): el QR de sesión se muestra en un **diálogo centrado de 440px** («Escaneá con el celular», QR de 220px, texto exacto, «Vence en m:ss») con «Copiar enlace» y «Cancelar» parejos (cierra con Escape o tocando el fondo; sin URL visible). Polling cada 2s, apertura automática de la reserva y cuenta regresiva de 300s intactos.
- **Cámara para PC** (láminas 5-camara-para-pc/5-enviado): mismo visor con marco, tarjeta «¿NO ANDA LA CÁMARA?» con «Enviar a la computadora» y pie de la lámina; al enviar (y al releer una sesión ya enviada) pantalla centrada «Enviado a la computadora» con la tilde y el texto de la lámina. El botón de cámara se conserva como gesto para el permiso.

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **604+474**; E2E de lo tocado verde: `scan-manual` **1 passed** (actualizado al portapapeles de «Copiar enlace» y a los textos nuevos) y `reception` **1 passed** tras corregir, con causa informada, el selector «Copiar enlace» (acotado al diálogo), la expectativa posterior a «Llegaron todos» (pase «EN CASA» con PIN) y la búsqueda de «Llegan hoy» por rol (el texto literal va en minúsculas y solo se ve en mayúsculas por CSS); el caso nuevo cubre la búsqueda manual en el celular. Capturas QA `recepcion-qr-computadora.png` y `recepcion-escanear-celular.png`; la de pase leído no se tomó porque el demo no tenía llegadas confirmadas de hoy al momento (el flujo quedó cubierto por la E2E).

**Pendiente:** PR de la etapa 5 y merge a master con CI verde (**sin publicar**). Con esto quedan completadas las etapas 2–5 de Recepción en master; la publicación de todo el lote requiere autorización aparte.

## 2026-12-22 10:27 (-03:00) - Barra lateral de computadora: «Expandir» no fijaba (8.370)

**Contexto:** rama `fix-sidebar-fija` desde master `54bcba9`, pedida por el responsable tras las etapas 2–5, **sin publicar**. Bug reportado: «Expandir» no dejaba la barra fija (quedaba angosta, con nombres cortados y botones de abajo encimados) y tras «Contraer» podía quedar ancha con íconos centrados y sin nombres.

**Hecho comprobado (causa verificada por código):**
- En el rediseño del menú, el `<aside>` de escritorio de `src/app/(app)/sidebar.tsx` perdió el atributo **`data-app-sidebar`** del que depende `globals.css` para fijar el ancho expandido (`.app-shell[data-sidebar="expanded"] aside[data-app-sidebar] { width: 260px }`). Sin el atributo, el único ancho permanente era `w-16`: expandida se veía bien solo mientras el mouse o el foco estaban dentro (`hover:`/`focus-within:`), y al salir quedaba en 64px con los nombres visibles cortados por `overflow-x-hidden` y el pie en grilla de 4 aplastado (el `<main>` sí se corría por el padding del shell).
- Segundo desacople: el aside se ensancha con `focus-within:` pero ningún nombre respondía al foco, solo a `group-hover:`; tras «Contraer», el foco quedaba en el botón y la barra quedaba ancha (260px) con íconos centrados y sin nombres.

**Corrección (solo el aside de escritorio; el menú de celular no cambia):** se restaura `data-app-sidebar=""` en el `<aside>` y se agregan las variantes `group-focus-within:` simétricas a cada `group-hover:` de nombres/contenedores (logo, hotel/usuario, administración global, encabezados de grupo, ítems, botón Expandir/Contraer y pie). No se tocan `globals.css`, el layout, la cookie/`localStorage` ni las ramas móviles.

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **604+474**; E2E `sidebar` **2 passed (33s)** con la prueba de escritorio extendida para **medir el ancho del aside** (`boundingBox`) en todos los estados: contraída ≈64, hover temporal 260 y vuelta a 64 al salir, **expandida fijada en 260 sin hover ni foco** (regresión del bug), tras recargar, contraída con foco (ancha **con** los nombres visibles) y vuelta a 64 al salir foco y mouse; la prueba móvil existente sigue verde sin cambios.

**Pendiente:** PR de esta corrección y merge a master con CI verde (**sin publicar**). El lote completo (etapas 2–5 de Recepción + esta corrección) sigue esperando autorización de publicación.

## 2026-12-22 14:00 (-03:00) - Publicación del lote Recepción etapas 2–5 + sidebar (Worker `318565b0…`) (8.371)

**Contexto:** publicación autorizada por el responsable (22/12/2026), con excepción registrada a su decisión (D-334): publicar **sin volver a correr la suite completa**, aceptando el fallo de `iphone-filas.spec.ts:73` como prueba inestable. Master confirmado en `90695d8` justo antes (cadena de merges #245–#249 solo nuestras, sin otra sesión ni deploys ajenos), sin migraciones nuevas desde lo publicado (última `0154`; diff desde `a3ba077` vacío) y Worker vigente `33781769-842e-4bf6-8379-b60c7d6cbf67` re-verificado antes del deploy.

**Hecho comprobado:**
- **Puertas:** typecheck 0, lint 0, `npm test` **604+474** sobre `90695d8`. Historial de suites de este lote: corrida sobre `764c104` **119 passed / 3 skipped / 1 failed** (`transfer-in-house`, spec desactualizada por la Etapa 4; corregida en #249 sin tocar producto y verificada focal 1 passed); corrida sobre `90695d8` **119 passed / 3 skipped / 1 failed** (`iphone-filas` WebKit: el tap no navegó en 10s; la misma spec había pasado en la corrida anterior y pasó sola 1/1 al re-correrla focal —flake, con el árbol de producto idéntico entre corridas—). Con esa evidencia, el responsable aceptó el fallo como inestable y autorizó publicar sin una tercera suite completa (D-334).
- **Respaldo previo:** marca `20261222-135242` con `npm run db:backup`; SHA-256 verificado contra manifiestos en `D:\Respaldos\tuhotel` y segunda copia verificada en `E:\Respaldos\tuhotel` (ambos dumps).
- **Deploy:** el primer `npm run deploy:cloudflare` fue **rechazado por Cloudflare sin publicar** (error 10021, «Script startup exceeded CPU time limit» en la validación de arranque; el Worker siguió en `33781769…`); el segundo intento, minutos después, salió bien (exit 0). **Worker nuevo: `318565b0-5594-4330-9cee-b5c18b5faa08`**. Punto de vuelta: `33781769-842e-4bf6-8379-b60c7d6cbf67`. Sin cambios de variables/secrets.
- **Smoke sin sesión:** `tuhotel.app/` 307, `/h/demo-giraldilla` 200, `/login` 200 y `/api/health` 200. Sin rollback.
- **Efecto vigente:** quedan publicados el rediseño de Recepción completo (etapas 2–5: check-in, check-out, traslado/código y escaneo) y la corrección de la barra lateral de computadora, desde master `90695d8`.

**Pendiente:** merge de este registro. Queda anotada la estabilización de `iphone-filas.spec.ts` (E.246); el resto del flujo de reserva web (E.243) y los pendientes previos no cambian.

## 2026-12-22 14:36 (-03:00) - Calendario rediseñado (completo) + estabilización de iphone-filas (8.372)

**Contexto:** diseños extraídos de `disenos-modulos.zip` a `plataforma/docs/diseno` (sin pisar `menu/` ni `recepcion/`; el `.zip` no se versiona, igual que las carpetas de diseño anteriores, que viven fuera del git de la plataforma) y leído su `LEEME.md` general y el de `calendario/`. Rama `feat-calendario` desde master `4925467`, **sin publicar**, sin migraciones ni cambios de lógica de reservas, base o permisos. El HTML de las láminas se usó solo como referencia.

**Hecho comprobado:**
- **Tokens y scope propios** (`calendar-tokens.css`, `.calendar-scope` con `--cal-*`), aplicados en las dos entradas del módulo (panel `(app)` y pantalla completa `(pos)`), que comparten `CalendarView`. Fuentes Bricolage/Inter reutilizadas desde Recepción.
- **Encabezado del panel:** título «Calendario», subtítulo con la fecha larga del hotel y «Ocupación hoy N%» calculado de las reservas visibles, y acciones «Abrir en pestaña nueva» (icono en celular), «Nuevo bloqueo» (hoja/formulario estilizado con los mismos campos y acción `createBlock`) y «Nueva reserva». Barra inferior móvil (solo panel) con «Bloquear» (ancla al formulario) y «Nueva reserva».
- **Navegación por flechas y botón de fecha** (componente cliente `calendar-date-jump.tsx`): reemplazan los saltos de días de pantalla completa y los enlaces Anterior/Siguiente, generando **los mismos hrefs y parámetros** (`generalHref`, `view=room&month=`); el botón de fecha despliega «Ir a fecha» (mismo form por GET vía router). Rangos 7/14/30/Mes segmentados (el 30 ya existía como parámetro; en el panel no tenía enlace). Corrección propia detectada por E2E: el input de fecha va no controlado con remount por fecha inicial, porque el estado local quedaba viejo tras navegar con las flechas.
- **Grilla general y mensual:** estados con el lenguaje de las láminas (Confirmada verde oscuro, En casa suave con ✓, Pendiente pálido con borde punteado, Bloqueo rayado, Bloqueo de hotel gris), encabezados de día con hoy destacado, bandas por categoría, leyendas y pie «Ocupadas». Sin tocar contratos: tabla con `td[data-room-id][data-day]`, `th[data-col]`, `title="{código} · …"`, precedencias de celda, visibilidad responsive existente y celdas libres como `<a>` a `bookings/new` con `roomId/checkIn/checkOut`.
- **Detalle y movimiento:** el panel rápido es hoja inferior en celular y lateral en escritorio, con el resumen de cuenta de la lámina (mismos campos, textos y roles); el modal «Confirmar movimiento» es hoja inferior en celular con el resumen antes/después (fechas, habitación, noches, total) y la misma confirmación de precio con pagos; el formulario de panel «Cambiar fechas / habitación», el toast con Deshacer (10s), el drag táctil/mouse y los bordes de resize no cambian. La lista mensual por habitación suma la leyenda y filas con barra de estado y fechas cortas.
- **Estabilización de `iphone-filas.spec.ts` (E.246, sin debilitarla):** el tap va ahora al enlace de la celda (en bloque, llena la celda) esperando su visibilidad, en vez del `<td>`; las verificaciones son idénticas (la pestaña no abre habitación; tocar una celda no primera abre la sala de esa fila).
- **Medición del Worker (pedido aparte, sin aplicar cambios):** el deploy exitoso anterior reportó **Total Upload 15.746,75 KiB (gzip 3.267,14 KiB)** y **Worker Startup Time 788 ms** contra el límite de **1 s de CPU de arranque** (error 10021): quedan **~212 ms de margen (~21%)**, y el primer intento de esa publicación lo superó, entrando el segundo —hay varianza entre validaciones—. Local, `wrangler check startup` midió 387,5 ms activos en esta PC (CPU distinta: no comparable 1:1, sirve para perfilar con el `.cpuprofile` generado). Propuesta **sin aplicar**: perfilar el grafo de arranque, cargar bajo demanda (`import()` dinámico) los módulos pesados no críticos (p. ej. la cadena de PDF/reportes), evaluar `minify` y medir el startup en CI antes de desplegar; el límite de 1 s no se puede subir por configuración.

**Verificación:** typecheck 0, lint 0, `npm test` **604+474**; E2E de todo lo que usa el Calendario en una corrida final: `calendar`, `calendar-move`, `calendar-full`, `calendar-confirm`, `sidebar`, `panel`, `iphone-filas` y `lodging` = **15 passed / 1 skipped** (tras corregir, con causa informada, el input de fecha desincronizado y el `<details>` de fecha abierto contando como «en uso» para el auto-refresh en la spec de pantalla completa). Capturas QA `calendario-computadora.png`, `calendario-completo.png` y `calendario-celular.png`.

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar**; la publicación debe contemplar el margen de arranque medido arriba). Sigue en la cola de diseños el módulo Reservas (punto 7), solo cuando se pida.

## 2026-12-23 08:51 (-03:00) - Publicación del Calendario (Worker `ed28ea29…`) y regla E2E nueva (8.373)

**Contexto:** publicación autorizada por el responsable (23/12/2026) **sin repetir la suite completa**. Master confirmado en `7197945` justo antes (sin otra sesión ni deploys ajenos), Worker vigente `318565b0-5594-4330-9cee-b5c18b5faa08` re-verificado antes del deploy, y cero migraciones nuevas desde lo publicado (diff desde `90695d8` vacío; última `0154`).

**Hecho comprobado:**
- **Puertas:** typecheck 0, lint 0, `npm test` **604+474** sobre `7197945`. La suite completa previa sobre este mismo árbol (anticipo de la publicación del 22/12) había dado **118 passed / 3 skipped / 2 failed** —`comercio` (la navegación a «Vender» no completó en 10s bajo carga) y `panel` (timeout total de 30s llegando casi al final del recorrido)—, sin publicar en ese momento. Con la autorización actual se corrieron **solo esas dos specs, sin cambiarlas**: **4 passed / 1 skipped**, por lo que se siguió según la regla de demora (D-336).
- **Nueva regla de E2E (decisión del responsable del 23/12, D-336, reemplaza a D-224; ya actualizada en `CLAUDE.md`):** cambios de diseño/pantallas → solo las E2E de las pantallas tocadas (incluidas las de otras áreas), una vez, sin suite completa ni siquiera antes de publicar; suite completa solo si hay migración o cambia la lógica de login/permisos/cobros/reservas, avisando y esperando el OK antes de correrla; si una prueba falla por demora, correrla sola una vez y, si pasa, seguir y anotarlo; typecheck/lint/`npm test` siempre.
- **Respaldo previo:** marca `20261223-084730` con `npm run db:backup`; SHA-256 verificado contra manifiestos en `D:\Respaldos\tuhotel` y segunda copia verificada en `E:\Respaldos\tuhotel` (ambos dumps).
- **Deploy:** `npm run deploy:cloudflare` al primer intento (exit 0). **Worker nuevo: `ed28ea29-7657-44d7-bd71-54688ce039a6`** (Total Upload 15.762,93 KiB / gzip 3.267,26 KiB; Worker Startup Time reportado esta vez **247 ms**, contra los 788 ms de la publicación anterior —la métrica varía entre validaciones; el margen sobre el límite de 1 s queda entre ~212 y ~753 ms según la corrida—). Punto de vuelta: `318565b0-5594-4330-9cee-b5c18b5faa08`. Sin cambios de variables/secrets; no hizo falta reintentar ni rollback.
- **Smoke sin sesión:** `tuhotel.app/` 307, `/h/demo-giraldilla` 200, `/login` 200 y `/api/health` 200.
- **Efecto vigente:** el rediseño completo del Calendario queda publicado desde master `7197945`.

**Pendiente:** merge de este registro (incluye la regla nueva en `CLAUDE.md`). Siguen en la cola de diseños los módulos desde Reservas (punto 7), solo cuando se pidan; la mejora del margen de arranque del Worker sigue como propuesta sin aplicar (8.372).

## 2026-12-23 09:46 (-03:00) - Reservas rediseñado completo (8.374)

**Contexto:** rama `feat-reservas` desde master `8178bb6`, según `docs/diseno/reservas/` (LEEME + 8 láminas; HTML solo referencia), **sin publicar**. Sin migraciones ni cambios de reglas de reservas/cobros o permisos: mismas acciones, RPC, campos, parámetros de URL, anclas `#booking-{código}`/`#personas` y `data-testid` existentes. Tokens propios `--res-*` acotados a `.bookings-scope` (lista, nueva y cuenta).

**Hecho comprobado:**
- **Lista sin desglose de cuenta:** se retira la columna ítem por ítem (Alojamiento/cargos/Pagos/Saldo sueltos y «Ver ticket», que sigue en la cuenta); quedan total y saldo resumen (Debe/Pagado/Cobrado de más) por fila, tile de habitación, huésped con código·origen y Recurrente, estadía, insignia de estado y paginación existente. Encabezado con conteo total, «Descargar iCal» y «Nueva reserva»; pestañas de estado en tono display con conteos (mismos hrefs/labels) y buscador con el placeholder de la lámina. Barra inferior móvil «Nueva reserva».
- **«Check-in» abre Recepción:** en confirmadas el botón es ahora un enlace a la pantalla propia `/reception/checkin/{id}` (mismo gate `reception.operate`); se retiran el `CheckInForm` inline, los métodos y la seña sugerida de la lista. `checkInBooking` no se toca (lo sigue usando el panel del Calendario). La vuelta desde esa pantalla sigue yendo a Recepción, como ya estaba.
- **Hoja de acciones (⋯):** botón por fila que abre la hoja inferior de la lámina con «Ver detalle de cuenta», «Hacer check-in», «Marcar como no show»/«Deshacer no-show» (mismos formularios, motivos y confirmación en `<details>`), check-out inline (`CheckoutForm` actual), «Pedir reseña» cuando corresponde y «Cancelar reserva» con su confirmación única — todas las acciones de siempre, ahora detrás del toque.
- **Nueva reserva en una columna con resumen al costado (PC):** `GuestsAndPrice` se refactorizó en proveedor de cotización por contexto (`GuestsAndPriceProvider` + `GuestsCountFields`): los campos de personas quedan en la tarjeta «Estadía» y el resumen (huésped, fechas·habitación, personas, líneas de precio con el detalle M7, un solo hidden `newBookingTotalCents` y el `data-testid="new-booking-total"`) va en el aside junto a «Registrar pago ahora» y «Crear reserva». La lógica de cotización (listeners del formulario, `panel_booking_quote`, debounce) no cambia. En celular el mismo orden se apila y el botón de crear es único (sin barra inferior duplicada, para no perder la confirmación de pago de `CreateBookingSubmit`). Huésped (con labels visibles conservando placeholders), habitaciones (tiles seleccionables con el mismo checkbox) y pago ahora (segmentado No/Seña/Total, mismos radios) se restilaron sin cambiar nombres ni textos que asertan las E2E.
- **Cuenta:** hero de saldo pendiente (el `data-testid="pending-balance"` se mueve ahí, con la insignia de renovación del PIN), grilla de dos columnas en PC (Pagos y colapsables a la izquierda; Personas, Pase y Detalle a la derecha) y orden apilado en celular. «Cargar consumo», «Cargo posterior» y «Pago en el hotel» quedan **cerrados** en `<details>` que se abren al tocarlos (el tercero extraído del panel Pase a su propia sección, con los mismos gates, textos y campos); «Registrar pago» sigue visible en Pagos. Pase y Mi estadía (QR ampliable, copiar/ver enlaces, email/WhatsApp) y el detalle imprimible conservan sus contenidos y `data-testid`.

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **604+474**; E2E de las pantallas tocadas (incluidas las de otras áreas) en una corrida final: `bookings-tabs`, `booking-payments`, `new-booking-availability`, `noshow-damages`, `checkin-pass`, `room-charges`, `guest-one-time-code`, `void-payment`, `comercio`, `reception`, `guest-pin`, `calendar`, `guests`, `rates-occupancy`, `rates` y `panel` = **28 passed / 1 skipped**, tras corregir con causa informada la duplicación de «Extras por estadía» entre el resumen y el detalle del precio, y la espera del redirect al crear desde el Calendario (`calendar.spec` consultaba el huésped antes de que el alta terminara bajo carga). Las specs se actualizaron solo en localizadores/aperturas (link de check-in + «Hacer check-in» en Recepción, hoja ⋯, secciones cerradas de la cuenta), sin debilitar verificaciones. Capturas QA `reservas-computadora.png`, `reservas-celular.png`, `reservas-nueva-computadora.png`, `reservas-cuenta-computadora.png` y `reservas-acciones-computadora.png` (la primera recapturada tras corregir un solape Estadía/Total).

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar**). Sigue en la cola de diseños Huéspedes (punto 8), solo cuando se pida.

## 2026-12-23 10:24 (-03:00) - Publicación de Reservas (Worker `1f645dd3…`) (8.375)

**Contexto:** publicación autorizada por el responsable (23/12/2026), **sin suite completa ni repetir las E2E** (el conjunto del área ya estaba verde en la rama, 28 passed / 1 skipped, y rige la regla nueva D-336). Master confirmado en `33bc009` justo antes (sin otra sesión ni deploys ajenos), Worker vigente `ed28ea29-7657-44d7-bd71-54688ce039a6` re-verificado antes del deploy, y cero migraciones nuevas desde lo publicado (diff desde `7197945` vacío; última `0154`).

**Hecho comprobado:**
- **Puertas:** typecheck 0, lint 0, `npm test` **604+474** sobre `33bc009`. Sin suite completa (D-336: cambio de diseño/pantallas, sin migración ni cambios de lógica en login/permisos/cobros/reservas).
- **Respaldo previo:** marca `20261223-102125` con `npm run db:backup`; SHA-256 verificado contra manifiestos en `D:\Respaldos\tuhotel` y segunda copia verificada en `E:\Respaldos\tuhotel` (ambos dumps).
- **Deploy:** `npm run deploy:cloudflare` al primer intento (exit 0, sin rechazo 10021). **Worker nuevo: `1f645dd3-5a76-4e4e-88f4-b1e96c712a4f`** (Total Upload 15.777,82 KiB / gzip 3.272,79 KiB; Worker Startup Time reportado 257 ms, dentro del margen ya medido en 8.372). Punto de vuelta: `ed28ea29-7657-44d7-bd71-54688ce039a6`. Sin cambios de variables/secrets; no hizo falta rollback.
- **Smoke sin sesión:** `tuhotel.app/` 307, `/h/demo-giraldilla` 200, `/login` 200 y `/api/health` 200.
- **Efecto vigente:** el rediseño completo de Reservas queda publicado desde master `33bc009`.

**Pendiente:** merge de este registro. Sigue en la cola de diseños Huéspedes (punto 8), solo cuando se pida.

## 2026-12-23 10:42 (-03:00) - Huéspedes rediseñado completo (8.376)

**Contexto:** rama `feat-huespedes` desde master `fe750a0`, según `docs/diseno/huespedes/` (LEEME + 9 láminas), **sin publicar** y sin migraciones ni cambios de lógica/permisos: mismas acciones (`createGuest`/`updateGuest`/`mergeGuest`), RPC `merge_guests`, parámetros de URL (`guest/tab/edit/nuevo/dup*/q/page`) y gates `guests.view/create/edit` + `bookings.view` para visitas/historial. Tokens propios `--gue-*` acotados a `.guests-scope`.

**Hecho comprobado:**
- **Lista:** filas tocables que abren la ficha (sin botones «Expediente» ni «Editar»; el parámetro `?edit=` sigue abriendo la edición rápida), avatar de iniciales, contacto y visitas como en las láminas, e insignia **«No contactar» visible** en la fila (corrección del LEEME). El alta sigue en el `<details>` de la lista, ahora como panel lateral en computadora y hoja inferior en celular, con los mismos campos, placeholders y botón «Crear huésped». El pop-up de posible duplicado compartido **no cambia** (mismos textos que asertan tres specs).
- **Ficha:** en computadora Datos y Estadías se ven **juntos** (formulario a la izquierda con guardar al pie; stats y tarjetas de estadías a la derecha, con fechas humanas, código enlazado, personas, origen, total y estado); en celular, pestañas segmentadas Datos/Estadías con los mismos hrefs. La variante solo-lectura sin `guests.edit` y la alerta sin `bookings.view` se conservan.
- **Fusión con confirmación (corrección del LEEME):** la sección inline pasa a tarjeta «Fusionar con otra ficha» que abre la hoja «Fusionar fichas» (explica que las estadías pasan a la ficha principal y la otra se elimina, aviso «No se puede deshacer.», Volver y «Fusionar en esta ficha» en rojo); la acción y la RPC no cambian.

**Verificación:** typecheck 0, lint 0, `npm test` **604+474**; E2E de lo tocado en una corrida final: `guests` + `booking-payments` + `panel` = **verdes** (tras corregir con causa informada el título duplicado del panel de alta que rompía un selector estricto, y la búsqueda del enlace de la fila por nombre ya capitalizado). `guests.spec` se actualizó solo en localizadores/flujo (fila tocable y Datos+Estadías juntos en escritorio), sin debilitar verificaciones. Capturas QA `huespedes-computadora.png` y `huespedes-celular.png` (la de ficha no se conserva: la captura salió como la lista y el flujo quedó cubierto por la E2E).

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**: la publicación de este lote de cuatro módulos va al final, con los cuatro mergeados). Sigue Novedades (punto 9).

## 2026-12-23 10:54 (-03:00) - Novedades rediseñado completo (8.377)

**Contexto:** rama `feat-novedades` desde master `7bb0852` (Huéspedes mergeada por #255), según `docs/diseno/novedades/` (LEEME + 4 láminas), **sin publicar todavía** y sin migraciones ni cambios de lógica/permisos: mismas acciones (`createShiftNote`/`resolveShiftNote`), RPCs, parámetros (`q/from/to/day/page`, legacy `day` incluido) y gates `notes.view/create/resolve`. Tokens propios `--nov-*` acotados a `.novedades-scope`.

**Hecho comprobado:**
- **Pendientes y resueltas separadas:** la lista se presenta en dos secciones con conteos del conjunto filtrado («Pendientes · N» / «Resueltas · N»), manteniendo el orden y la paginación de siempre (el corte de página no cambia; cada sección muestra su parte de la página). Tarjetas con franja y chips de la lámina (Importante / Hab. / código·huésped), fecha y autor, «Marcar resuelta» solo en pendientes con permiso, y línea «✓ Resuelta … por …» en resueltas. La insignia «Pendiente» redundante se retira.
- **Corrección del código de reserva (LEEME):** el chip de una novedad ligada a una reserva terminada mostraba el literal «Reserva» porque el mapa de códigos solo incluía reservas confirmadas/en casa (primeras 50). Ahora las reservas referenciadas por las notas visibles se buscan por id **sin filtro de estado** y el chip muestra código y huésped (p. ej. «RG-000329 · SIM Fabián Prueba»); las opciones del alta no cambian.
- **Alta según dispositivo:** en computadora el formulario va **al costado** (columna derecha fija, mismos campos y «Dejar novedad»); en celular es **pantalla propia** tras «+ Nueva novedad» (barra inferior; título «Nueva novedad», volver atrás), con prioridad segmentada Normal/Importante (mismos valores `priority`). El filtro de fechas vive en el desplegable «Fechas» del buscador (mismos `name="from"/"to"`, se aplican al elegirlas, como antes).

**Verificación:** typecheck 0, lint 0, `npm test` **604+474**; E2E de lo tocado: `reception` + `panel` = **verdes** (la única spec que ejercita Novedades es el bloque de `reception.spec`, actualizada solo en el control de prioridad: radio «Importante» en vez de `<select>`). Capturas QA `novedades-computadora.png` y `novedades-celular.png` (el demo no tenía pendientes al momento; se ven las resueltas con su chip de código·huésped).

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**: el lote se publica al final, con los cuatro módulos). Sigue Limpieza (punto 10).

## 2026-12-23 11:04 (-03:00) - Limpieza rediseñado completo (8.378)

**Contexto:** rama `feat-limpieza` desde master `35bc385` (Novedades mergeada por #256), según `docs/diseno/limpieza/` (LEEME + 3 láminas), **sin publicar todavía** y sin migraciones ni cambios de lógica/permisos: misma acción `setCleanStatus` (RPC `set_room_clean_status`), mismos hidden (`hotelId/roomId/status`) y parámetros (`q/status/page`). Tokens propios `--lim-*` acotados a `.limpieza-scope`.

**Hecho comprobado:**
- **Primero lo que falta limpiar (corrección del LEEME):** la consulta ordena por `clean_status` descendente **antes** de paginar (sucias primero en todo el listado, no solo en la página visible) y dentro de cada grupo por código de habitación; la lista se presenta en secciones «Por limpiar · N» y «Limpias · N» con los conteos del conjunto filtrado por búsqueda.
- **Filtro en tres pestañas con cantidades:** «Todas / Por limpiar / Limpias» con conteos que respetan la búsqueda pero no el filtro de estado (consultas de conteo extra, solo lectura), enlazando a los mismos `?status=` de siempre; el `<select>` de estado se retira. Buscador con el placeholder de la lámina («Número de habitación») y paginación existente.
- **Tarjetas según lámina:** número en tile, Libre/Ocupada y piso (en escritorio también el estado de limpieza), «Marcar limpia» sólido solo en sucias y **«Marcar por limpiar» discreto** (borde suave) en limpias — mismo formulario y textos de siempre. Encabezado con «N por limpiar» en celular y la descripción habitual en escritorio.

**Verificación:** typecheck 0, lint 0, `npm test` **604+474**; E2E del área: `noshow-damages` (el check-out deja la habitación por limpiar en la base) verde y `panel` verde al re-correrla sola tras un fallo por demora de la corrida conjunta (al llegar a Reportes; el recorrido por Limpieza ya había pasado) — ninguna spec visita hoy esta pantalla, así que no hubo selectores que migrar. Capturas QA `limpieza-computadora.png` y `limpieza-celular.png`.

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**: el lote se publica al final, con los cuatro módulos). Sigue Mantenimiento (punto 11).

## 2026-12-23 11:14 (-03:00) - Mantenimiento rediseñado completo (8.379)

**Contexto:** rama `feat-mantenimiento` desde master `0bb078a` (Limpieza mergeada por #257), según `docs/diseno/mantenimiento/` (LEEME + 4 láminas), **sin publicar todavía** y sin migraciones ni cambios de lógica/permisos: mismas acciones (`createTicket`/`setTicketStatus`), RPC `maintenance_ticket_conflicts`, permisos `maintenance.view/create/manage` + `reception.operate` para trasladar, y parámetros `q/status/page`. Tokens propios `--man-*` acotados a `.mantenimiento-scope`.

**Hecho comprobado:**
- **Filtro en pestañas con cantidades:** «Pendientes / Abiertas / En curso / Resueltas / Todas» con conteos que respetan la búsqueda (consultas de conteo por estado, solo lectura), enlazando a los mismos `?status=` de siempre (sin parámetro = pendientes, como hoy). El `<select>` de estado se retira.
- **Incidencias en tarjetas:** franja por prioridad/estado, chips de habitación o «Todo el hotel», prioridad y estado, caja ámbar «Hay huéspedes en casa» con el enlace «Trasladar huéspedes» de siempre (mismo href con `?ticket=`), línea de fuera de servicio y botón según estado: «Pasar a en curso» (borde) en abiertas y «Resolver» (sólido) en curso.
- **Corrección del LEEME — las resueltas ya no muestran «Resolver»:** el formulario de cambio de estado solo se renderiza si `status !== "done"` (antes el botón aparecía en resueltas y reenviaba `done→done` reiniciando `resolved_at`). Sin reapertura nueva: la UI sigue sin ofrecerla, como hasta hoy.
- **Aviso de reservas a reubicar destacado:** tarjeta ámbar persistente sobre la lista cuando hay incidencias abiertas fuera de servicio con conflictos (misma RPC `maintenance_ticket_conflicts` que al crear, una lectura por incidencia visible): «Habitación fuera de servicio y bloqueada en el Calendario. Tiene reservas en esas fechas que hay que reubicar: {códigos}.»
- **Alta según dispositivo:** en escritorio el formulario va **al costado** (columna derecha fija, mismos campos: habitación, «¿Qué hay que reparar?», prioridad segmentada Baja/Normal/Alta con los mismos valores, fuera de servicio con Desde/Hasta estimados y su ayuda); en celular es **pantalla propia** con `?nueva=1` y barra inferior «+ Nueva incidencia» (un solo formulario en el DOM). El buscador lleva el placeholder de la lámina («Descripción o habitación»).

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **604+474**; E2E del área (una corrida): `maintenance-out-of-service` + `transfer-in-house` + `panel` = **verdes** (la spec dedicada se actualizó solo en localizadores: el alta ya visible en escritorio y la descripción como `<textarea>`). Capturas QA `mantenimiento-computadora.png` y `mantenimiento-celular.png`.

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**: con este módulo quedan los cuatro mergeados y sigue la publicación del lote autorizada en el pedido). Cierra la cola de diseños programados en esta tanda (Huéspedes, Novedades, Limpieza, Mantenimiento).

## 2026-12-23 11:22 (-03:00) - Publicación del lote Huéspedes + Novedades + Limpieza + Mantenimiento (Worker `6f93ea71…`) (8.380)

**Contexto:** publicación del lote autorizada por el responsable (23/12/2026) con los cuatro módulos mergeados y verdes en sus ramas, **sin suite completa** (regla D-336). Master confirmado en `3e78c1c` justo antes (sin otra sesión ni deploys ajenos), Worker vigente `1f645dd3-5a76-4e4e-88f4-b1e96c712a4f` re-verificado antes del deploy, y cero migraciones nuevas desde lo publicado (diff desde `33bc009` vacío; última `0154`).

**Hecho comprobado:**
- **Puertas:** typecheck 0, lint 0, `npm test` **604+474** sobre `3e78c1c`. Sin suite completa (D-336: cambios de diseño sin migración ni cambios de lógica en login/permisos/cobros/reservas; el conjunto E2E de las pantallas tocadas ya estaba verde por módulo en sus ramas).
- **Respaldo previo:** marca `20261223-111926` con `npm run db:backup`; SHA-256 verificado contra manifiestos en `D:\Respaldos\tuhotel` y segunda copia verificada en `E:\Respaldos\tuhotel` (ambos dumps).
- **Deploy:** `npm run deploy:cloudflare` al primer intento (exit 0, sin rechazo 10021). **Worker nuevo: `6f93ea71-1859-44cf-9f2d-d57d3140b7ce`** (Total Upload 15.845,51 KiB / gzip 3.290,52 KiB; Worker Startup Time reportado 286 ms, dentro del margen medido en 8.372). Punto de vuelta: `1f645dd3-5a76-4e4e-88f4-b1e96c712a4f`. Sin cambios de variables/secrets; no hizo falta rollback.
- **Smoke sin sesión:** `tuhotel.app/` 307, `/h/demo-giraldilla` 200, `/login` 200 y `/api/health` 200.
- **Efecto vigente:** quedan publicados los rediseños completos de Huéspedes, Novedades, Limpieza y Mantenimiento desde master `3e78c1c`.

**Pendiente:** merge de este registro. La cola de diseños sigue con módulos desde Alojamiento (punto 12 en adelante), solo cuando se pidan.

## 2026-12-23 11:43 (-03:00) - Habitaciones rediseñado completo (8.381)

**Contexto:** rama `feat-habitaciones` desde master `4583490`, según `docs/diseno/alojamiento-habitaciones/` (LEEME: «Solo estilo nuevo; en celular, tarjetas y edición a pantalla completa»), **sin publicar todavía** y sin migraciones ni cambios de lógica/permisos: mismas acciones (`createRoom`/`createRoomRange`/`updateRoom`/`setRoomStatus`), RPCs (`hotel_room_prices`, `assign_rate`, `set_room_prices`), permisos `rooms.view/create/edit` + `rates.view/edit` para el precio, y parámetros `tab/edit/nuevo/varias/q/tipo/page`. Tokens propios `--alo-*` acotados a `.alojamiento-scope`; solo la pestaña Habitaciones usa la cabecera nueva (las demás conservan `PageTemplate`/píldoras hasta sus etapas).

**Hecho comprobado:**
- **Lista:** tabla en escritorio (baldosa de código, tipo, piso, precio con su sufijo y píldora de estado) y **tarjetas en celular** (baldosa, tipo, «Piso X»/«Sin piso», precio a la derecha y chevron; la píldora de estado solo si no está activa). Buscador «Código o piso» y chips por tipo con los mismos `q`/`tipo`. La semántica de enlaces no cambia: un único enlace accesible «Habitación {código}» por fila/tarjeta si hay `rooms.edit` (el resto `aria-hidden`, como antes); sin permiso, texto plano.
- **Cabecera solo en esta pestaña:** título «Alojamiento y tarifas» (en celular «Alojamiento / Habitaciones y tarifas»), pestañas grandes con contadores (`Tabs tone="display"`, mismo nombre accesible) y «+ Nueva habitación» arriba en escritorio / **barra fija inferior en celular** (un solo CTA visible por tamaño).
- **Paneles intactos en contrato, nuevos en presentación:** edición a pantalla completa en celular con cada grupo en tarjeta (CSS acotado al scope) y lateral derecho en escritorio; «Cuánto cobra por noche» como tarjetas de radio (mismos valores, ayuda, bloqueos por permiso y campos ocultos que vacían lo no elegido), con precio propio apilado; foto con caja punteada «Sin foto»/vista previa grande y «Elegir foto…» a todo ancho (variante opt-in de `RoomPhotoInput`; Tipos conserva el aspecto anterior); subtítulos de lámina en «Nueva»/«Varias». La confirmación de baja conserva su texto exacto y «Cancelar» (la lámina usa «Volver»/«¿Dar de baja la 102?», pero el spec verifica el texto actual: no se debilita).
- `iphone-filas.spec.ts` actualizado solo en localizador: en celular toca el enlace de la tarjeta (ya no hay `<td>`), misma verificación (abre la habitación de esa tarjeta).

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **604+474**; E2E del área (una corrida): `lodging` + `rooms-create` + `rooms-range` + `rooms-rate` + `room-photo` + `iphone-filas` + `panels` = **13 verdes**. Capturas QA `habitaciones-computadora.png`, `habitaciones-celular.png` y `habitaciones-editar-celular.png`.

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**: el lote de los cuatro de Alojamiento se publica al final). Siguen Tipos (punto 13), Tarifas (14) y Promos (15).

## 2026-12-23 11:57 (-03:00) - Tipos rediseñado completo (8.382)

**Contexto:** rama `feat-tipos` desde master `b6540a4`, según `docs/diseno/alojamiento-tipos/` (LEEME: «Solo estilo nuevo»), **sin publicar todavía** y sin migraciones ni cambios de lógica/permisos: mismas acciones (`createCategory`/`updateCategory`), RPCs (`assign_rate`/`set_category_own_price`), permisos `rooms.view/create/edit` + `rates.view` donde ya aplicaban, y parámetros `tab/nuevo/edit`. La cabecera nueva se extendió a `tab=tipos` (Habitaciones conserva byte a byte su render); Tarifas/Promos siguen en `PageTemplate` hasta sus etapas.

**Hecho comprobado:**
- **Lista en tarjetas (misma estructura de siempre, nuevo aspecto):** foto más alta o «Sin foto», nombre con chevron decorativo, «personas · habitaciones», y fila de cobro dividida («Hoy cobra · Tarifa X» + monto grande de esta noche, con «(fin de semana)» cuando corresponde). Un único enlace «Tipo {nombre}» por tarjeta si hay `rooms.edit`; sin buscador/chips/paginación, como hoy y como en la lámina.
- **Cabecera:** la misma de Habitaciones (pestañas grandes, «+ Nuevo tipo» arriba en escritorio / barra fija inferior «Nuevo tipo» en celular).
- **Paneles:** mismos campos, validaciones y textos de contrato (título «Nuevo tipo de habitación», «Crear tipo», leyenda «Personas, desde / hasta» con «Desde»/«Hasta» exactos, sin inputs de precio en edición —se verifican y se sigue sin tener—). Presentación nueva: inputs del scope, caja de cobro suave con el monto destacado (`category-panel-charge` conserva tarifa y persona extra), foto con `layout="panel"` en alta y edición con su ayuda «Es la foto que ve el huésped en la web.», subtítulo «Se crea con su tarifa» en el alta y singular «1 habitación» en edición.
- Sin baja/reactivar de tipo: **no existía** en la UI ni se agrega (excedería «solo estilo»); la rama de precio propio dormida de `updateCategory` no se tocó.

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **604+474**; E2E del área (una corrida): `lodging` + `rooms-rate` (describe de Tipos) + `panels` + `room-photo` + `iphone-filas` = **11 verdes**. Capturas QA `tipos-computadora.png`, `tipos-celular.png` y `tipos-editar-celular.png`.

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**). Siguen Tarifas (punto 14, con la misma reserva de prueba cotizando igual antes/después) y Promos (15).

## 2026-12-23 12:16 (-03:00) - Tarifas rediseñado completo (8.383)

**Contexto:** rama `feat-tarifas` desde master `6300835`, según `docs/diseno/alojamiento-tarifas/` (LEEME: fin de semana, menores y aviso por dólar pasan a «Para todo el hotel» y se abren aparte; mismas funciones, reglas de precios y permisos), **sin publicar todavía** y **sin tocar la regla de precio**: el diff no incluye `rates/actions.ts`, `stay-price.ts`, `occupancy.ts`, `room-prices.ts`, `rate-assignment.ts`, `usd-alert(s).ts` ni migraciones. CABECERA: la rama nueva se extendió a `tab=tarifas` (Promos sigue en `PageTemplate`).

**Hecho comprobado:**
- **Cotización igual antes/después (pedido expreso):** reserva de prueba fijada ANTES de editar con `stayPrice` (viernes→lunes, 2 adultos + menor como adulto + menor fijo, extras por estadía/noche; y variante por tramos): persona extra **53.800.000** centavos y por tramos **46.600.000**, línea por línea. Después del rediseño la misma entrada dio **byte a byte igual**. Además las E2E con montos exactos quedaron verdes: `rates-occupancy` ($400 M8; $1.500 M6; $1.000/$1.300/$1.500 panel+web), `rates` ① ($23.456 y fin de semana $34.567 en reserva nueva), `lodging` Paquete 20 ($100.000/$130.000 y snapshot de `price_cents` intacto).
- **Lista:** tabla en escritorio (mismas 5 columnas y textos: tarifa, días de semana/fin de semana dinámicos, extras, «Se aplica a» con sus enlaces) y **tarjetas en celular** (semana/fin de semana con «igual que la semana» cuando no hay precio de fin de semana, extras y uso en texto plano). Un único enlace por nombre de tarifa; sin buscador/paginación como hoy.
- **«Para todo el hotel»:** tres tarjetas (Días de fin de semana / Menores por edad con «Cambiar»; Aviso por dólar con «Ver» y subtítulo «Opción avanzada · N tarifa(s) desactualizada(s)»). Cada una abre su **panel aparte** (pantalla completa en celular, lateral en escritorio) con **los mismos formularios**: fin de semana y menores reutilizan `?cambiar=finde|menores` con `SidePanel submit` (mismos botones «Guardar fin de semana»/«Guardar tramos de edad»); el dólar suma `?cambiar=dolar` y conserva adentro cotización, lista por tarifa y sus dos formularios con botones propios. Precedencia: un panel de tarifa (`edit`/`nuevo`) no se apila con estos. Permisos intactos (finde/menores exigen `rates.edit` como hoy; el dólar se ve con `rates.view` y sus formularios siguen gateados).
- **Paneles de tarifa:** mismos campos/valores/ocultos (ambos modos viajan y el servidor decide), «Cómo cobra» como tarjetas de radio con subtítulos de lámina, inputs del scope en precio/tramos/menores/extras/referencia. «Aplicar» conserva `ConfirmSubmit` y su texto (la lámina dice «Volver»; se conserva «Cancelar» porque el spec lo verifica como botón).
- Specs actualizadas solo en localizadores: `rates.spec` ⑤ (región → tarjeta + dialog) y `usd-alert.spec` (`<details>` → tarjeta «Ver» + dialog; se cierra el panel del aviso antes de abrir la tarifa porque tapa la lista). Sin debilitar aserciones.

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **604+474**; E2E del área (una corrida + re-corrida de la spec del dólar tras el ajuste de secuencia): **21 verdes** (`rates` 5, `rates-occupancy` 3, `usd-alert` 2, `lodging`, `rooms-rate`, `iphone-filas`, `panels`). Capturas QA `tarifas-computadora.png`, `tarifas-celular.png` y `tarifas-finde-celular.png`.

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**). Sigue Promos (punto 15). El formulario de menores no tiene E2E de UI (solo unitarios/DB): se verificó por captura y por los mismos campos/valores que hoy.

## 2026-12-23 12:28 (-03:00) - Promos rediseñado completo (8.384)

**Contexto:** rama `feat-promos` desde master `ce8c51a`, según `docs/diseno/alojamiento-promos/` (LEEME: «Promos en tarjetas y estadía mínima en «Para todo el hotel». Mismas funciones y reglas»), **sin publicar todavía** y **sin tocar la regla de promo/precio**: el diff no incluye `rates/promos/actions.ts`, `lib/promos.ts`, `stay-price.ts` ni migraciones. CABECERA: Promos se sumó a la rama nueva y se eliminó el fallback `PageTemplate` (las cuatro pestañas quedan en el scope).

**Hecho comprobado:**
- **Cotización igual antes/después (pedido expreso):** la misma reserva de prueba fijada ANTES (`stayPrice`: persona extra **53.800.000** centavos / por tramos **46.600.000**, línea por línea) dio **byte a byte igual** DESPUÉS. La promo en sí la calcula la base (`room_stay_quote_people`, 0137) y `tests/db/promos` no se tocó; `npm test` incluye esas suites de cotización en verde.
- **Lista en tarjetas:** chip de estado (Vigente/Próxima/Vencida con la misma lógica de `promoState`), nombre, valor grande («10 % de descuento» / «$ X por N noches»), detalle corto (fechas · base · prioridad · mínimo) y alcance («Todas las tarifas» / «Tarifas: …»). Las alertas ámbar de vencimiento conservan su texto. Un único enlace «Promo {nombre}» por tarjeta si hay `rates.edit`.
- **Estadía mínima en «Para todo el hotel»:** tarjeta con resumen (tarifas y fechas especiales con mínimo, o «Sin mínimo cargado») y «Cambiar» que abre su panel (`?cambiar=estadia`) con **los mismos tres formularios** (por tarifa, alta y baja de fecha especial), mismos labels y botones. Sin `rates.edit`, resumen solo lectura.
- **Paneles nueva/editar:** de ventana ancha centrada (760 px) a **lateral de 480 px** como el resto de Alojamiento (celular pantalla completa igual). «Tipo» y «Noches de más» y «Las fechas cuentan por» como tarjetas de radio (mismos `name`/valores; los campos del tipo no elegido siguen en el DOM ocultos y el servidor los anula por tipo, como antes); etiquetas cortas de lámina («Noches», «Precio ($)») y tarifas como chips con checkbox real. Archivar conserva `ConfirmSubmit` y su texto (no «Volver» de la lámina, por el compartido).
- Specs actualizadas solo en localizadores/aserciones de tamaño: `promos.spec` (fila→tarjeta, `Tipo` select→radio, fecha especial vía panel) y `panels.spec` (ancho 760 centrado→480 lateral, labels cortos, radio de descuento). Sin debilitar verificaciones de montos/DB.

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **604+474**; E2E del área (una corrida): `promos` + `panels` + `lodging` + `iphone-filas` = **10 verdes**. Capturas QA `promos-computadora.png`, `promos-celular.png` (estado vacío del demo) y `promos-nueva-celular.png`; el contenido de tarjeta quedó verificado por E2E.

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**: con este módulo quedan los cuatro de Alojamiento mergeados y sigue la publicación del lote autorizada en el pedido).

## 2026-12-23 12:36 (-03:00) - Publicación del lote Alojamiento (Habitaciones + Tipos + Tarifas + Promos) (Worker `1f4eb3a2…`) (8.385)

**Contexto:** publicación del lote autorizada por el responsable (23/12/2026) con los cuatro módulos mergeados y verdes en sus ramas, **sin suite completa** (regla D-336) y con la cotización de la reserva de prueba idéntica antes/después en Tarifas y Promos. Master confirmado en `2d8fd1b` justo antes (sin otra sesión ni deploys ajenos; el otro worktree sigue viejo sin trabajo nuevo), Worker vigente `6f93ea71-1859-44cf-9f2d-d57d3140b7ce` re-verificado antes del deploy, y cero migraciones nuevas desde lo publicado (diff desde `4583490` vacío; última `0154`).

**Hecho comprobado:**
- **Puertas:** typecheck 0, lint 0, `npm test` **604+474** sobre `2d8fd1b`. Sin suite completa (D-336: rediseños sin migración ni cambios de lógica de precio/permisos; cada módulo verificó las E2E de sus pantallas en su rama, incluidas las de cotización con montos exactos).
- **Respaldo previo:** marca `20261223-123321` con `npm run db:backup`; SHA-256 verificado contra manifiestos en `D:\Respaldos\tuhotel` y segunda copia verificada en `E:\Respaldos\tuhotel` (ambos dumps).
- **Deploy:** `npm run deploy:cloudflare` al primer intento (exit 0, sin rechazo 10021). **Worker nuevo: `1f4eb3a2-7c6b-4564-b11d-cf82682879ba`** (Total Upload 15.893,29 KiB / gzip 3.294,05 KiB; Worker Startup Time reportado 630 ms, dentro del límite de 1 s medido en 8.372 aunque por encima de los 286 ms del deploy anterior). Punto de vuelta: `6f93ea71-1859-44cf-9f2d-d57d3140b7ce`. Sin cambios de variables/secrets; no hizo falta rollback.
- **Smoke sin sesión:** `tuhotel.app/` 307, `/h/demo-giraldilla` 200, `/login` 200 y `/api/health` 200.
- **Efecto vigente:** quedan publicados los rediseños completos de las cuatro pestañas de Alojamiento (Habitaciones, Tipos, Tarifas y Promos) desde master `2d8fd1b`, con «Para todo el hotel» (fin de semana, menores, dólar y estadía mínima) abriéndose en panel aparte.

**Pendiente:** merge de este registro. La cola de diseños quedó sin módulos programados en esta tanda (puntos 12–15 completos); siguen Reportes/Configuración cuando se pidan.

## 2026-12-23 12:58 (-03:00) - Comercio rediseñado completo (8.386)

**Contexto:** rama `feat-comercio` desde master `f76397a`, según `docs/diseno/comercio/` (LEEME punto 16), **sin publicar todavía** y sin tocar la lógica de venta/cobro/cierre (mismas actions/RPCs/permisos `pos.*`/`settings.manage`, mismos campos y valores). Tokens propios `--com-*` acotados a `.comercio-scope`. **La corrección de «Abrir venta» del LEEME NO se hizo** (orden del responsable): quedó anotada como tarea aparte en BACKLOG (E.257).

**Hecho comprobado:**
- **Tres pestañas** (`?tab=vender|ventas|productos`): Ventas del día deja de ser sección de Vender y pasa a pestaña propia (sin `pos.sell` se aterriza ahí, como antes se veía la sección); Productos conserva el gate `pos.manage` y su alerta sin permiso.
- **Vender:** punto de venta con el mismo `SearchSelect` (`#pos-point-select` intacto); categorías como **chips** con el mismo filtro cliente; tarjetas por categoría con precio y «En el pedido: N»; modo bulk con stepper y «Agregar» a todo ancho. **Pedido y cobro en pantalla aparte en celular** (estado cliente del mismo `SellPanel` y único `<form>` con todos los ocultos; barra fija «Ver pedido · N $total», volver con ‹) y panel al costado en escritorio. Medio de pago como chips con los mismos valores (`cash/debit/credit/transfer/qr` viajan por el hidden de siempre). Cargar a habitación conserva buscador de huésped, selects obligatorios, PIN y confirmación de adulto exactamente iguales.
- **Ventas del día:** tarjetas por venta (badge de estado, total, «Ver ticket», anulación inline con motivo obligatorio —sin confirmación nueva, como hoy—), banner móvil «Total de hoy» con ancla al cierre, y **cierre al costado en escritorio** con los mismos chips/filtros, totales e impresión (`#cierre-imprimible` intacto). Las cifras no cambian: mismos datos y mismos cálculos de página.
- **Productos:** filas clicables que abren el panel del producto (**el precio se cambia al abrir el producto**: Precio/Orden con los mismos `aria-label`, badge de estado y Activar/Desactivar con la misma acción); «+ Nuevo producto» abre su panel; «Puntos de venta y categorías» abre su panel con los mismos formularios (puntos, categorías con Eliminar solo en 0, y cuentas MP por punto solo con `settings.manage`).
- **Ticket:** header con «Ticket N°» y botón de impresión fijo abajo en celular (en escritorio queda arriba); el cuerpo monoespaciado, el QR y los textos no cambian (se conserva `font-mono`).
- Specs actualizadas solo en localizadores: `comercio.spec` (chips de categoría, `?tab=ventas`, totales acotados al formulario/cierre porque el total ahora también está en la barra móvil y el banner), `pos-qr.spec` (medio de pago por chip). Sin debilitar verificaciones de montos ($1.400, cierre, ticket, recepción).

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **604+474**; E2E del área (una corrida + re-corridas de `comercio.spec` tras ajustes de localizadores por totales duplicados en DOM): `comercio` + `pos-qr` + `pos-points` = **verdes**. Capturas QA `comercio-computadora.png`, `comercio-celular.png` y `comercio-pedido-celular.png` (con punto/productos temporarios en el demo, ya retirados).

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**: el lote Comercio+Agenda+Reportes se publica al final). Siguen Agenda (punto 17) y Reportes (18, con la corrección de centavos del CSV + prueba unitaria).

## 2026-12-23 13:07 (-03:00) - Agenda rediseñado completo (8.387)

**Contexto:** rama `feat-agenda` desde master `1b1bce5`, según `docs/diseno/agenda/` (LEEME punto 17), **sin publicar todavía** y sin tocar funciones/permisos/paginación: el panel del hotel no tiene alta/edición (eso vive en el editor, fuera de alcance y sin cambios); se conserva la única acción `setAgendaHighlight` con su RPC, mensajes y redirect, el orden de `fetchCityAgenda`, el tamaño de página 25 y el `<li>` por evento con el título enlazado a la página pública. Tokens propios `--age-*` acotados a `.agenda-scope`. Kiosco, página pública del evento, mapa compartido, editor y admin **no se tocaron**.

**Hecho comprobado:**
- **Pestañas Eventos/Estadísticas** (`?tab=` nuevo, con `q/category/page` preservados al volver a Eventos): las estadísticas salen del pie de la lista a su pestaña, con los **mismos datos y textos** (tarjetas en celular con «N vistas» grande y grilla 2×2; tabla en escritorio). Mismo vacío y mismo pie «Solo las de tu hotel».
- **Eventos en tarjetas:** foto **también en celular** (antes `hidden sm:block`; sin foto no hay área en celular y en escritorio va el marco «Sin foto»), tile de fecha día/mes de la próxima ocurrencia, badges y línea `fecha · lugar · categoría` intactos, acciones «Ver ubicación»/«Destacar»/«Quitar destacado» con el mismo formulario. Categorías como **botones píldora** (enlaces `?category=`, resetean página y conservan `q`; el «Limpiar» de la toolbar sigue limpiando categoría por URL). Buscador y paginación de `ListToolbar` sin cambios de comportamiento.
- **Acciones fijas abajo en celular** (barra con «Abrir kiosco»/«Imprimir QR») y arriba en escritorio, mismos destinos. Sin ciudad: subtítulo corto + el mismo aviso largo como alerta.
- **QR tarjeta/A4:** segmented Tarjeta/A4, impresión fija abajo en celular y arriba en escritorio; misma URL del QR (`/h/{slug}/agenda`), mismos textos y `?tipo=`.
- Sin cambios en specs: `agenda-public` pasó tal cual (el `li`, «Destacar», `Tu destacado` y el QR se conservaron).

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **604+474**; E2E del área (una corrida): `agenda-public` **verde** (panel + QR; público/kiosco sin tocar). Capturas QA `agenda-computadora.png`, `agenda-celular.png` y `agenda-stats-celular.png` (módulo habilitado en el demo solo para la captura, ya restaurado).

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**). Sigue Reportes (punto 18).

## 2026-12-23 13:18 (-03:00) - Reportes rediseñado completo + CSV en pesos (8.388)

**Contexto:** rama `feat-reportes` desde master `87ff933`, según `docs/diseno/reportes/` (LEEME punto 18), **sin publicar todavía** y **sin tocar cifras ni permisos**: mismos RPCs (`revenue_report`, `arrivals_departures`, `owner_metrics`, `cash_close_report`), misma fórmula TS `occupancyPct`, misma agregación de Comercio en página, mismos defaults (últimos 7 días TZ hotel), mismo tope de 366 días y mismos mensajes de rango. Tokens propios `--rep-*` acotados a `.reportes-scope`. Las cifras de pantalla no cambian (verificado por E2E con montos y por no tocar ningún cálculo).

**Hecho comprobado:**
- **Corrección del CSV (autorizada, con prueba):** `toCSV` salió de la ruta a `src/lib/report-csv.ts` (`toReportCSV` + `montoPesosCsv`): los 6 importes monetarios ahora van en **pesos con 2 decimales y punto decimal, sin `$` ni miles** (`1234.50`, `0.00`, negativos y valores texto de RPC cubiertos), con las **mismas secciones, filas, orden y valores no monetarios**. Prueba nueva `tests/unit/report-csv.test.ts` (3 casos) fija ambos formatos; la fila no monetaria del CSV sigue byte a byte igual y `reports.spec` (que la aserta) pasó sin tocar esa aserción. El PDF no cambia (ya usaba `pesos()`).
- **Pestañas Resumen/Caja/Ocupación/Comercio** por `?tab=` conservando `from/to/arqueo` (la de Comercio solo con su doble gate de siempre). Resumen reagrupa los KPI actuales (con «Año anterior:» y coma decimal), el gráfico suma ejes 0/50/100, puntos y etiquetas DD, y «Reservas por origen» va nombre/detalle/monto/barra.
- **Período:** en escritorio el mismo formulario Desde/Hasta/Ver (conserva pestaña); en celular, chip «Período: DD/MM al DD/MM · Cambiar» que abre panel con Desde/Hasta, presets **Últimos 7 días / Este mes (1°..hoy) / Mes pasado (mes anterior completo)** y nota de máximo. La alerta de rango inválido conserva su texto exacto.
- **Descargar:** en escritorio los mismos links CSV/PDF arriba; en celular barra fija «Descargar» que abre el panel con las mismas opciones y la nota del PDF. El CSV sigue siendo el global único (no por pestaña).
- **Caja:** tarjeta de total del día y lista por método en celular, tabla en escritorio; mismo RPC, mismos textos y vacío exactos. **Ocupación:** ambas tablas lado a lado en escritorio con fechas DD/MM; mismos conteos. **Comercio:** segmentado Por día/Punto/Producto en celular y las tres columnas en escritorio, con los mismos agregados y textos.
- Spec `reports.spec` actualizada solo en localizadores/formato visible (hint corto, coma decimal, click a la pestaña Ocupación y fila `10/02`); la aserción del CSV no monetario quedó intacta.

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **607+474** (82→83 archivos por la prueba nueva del CSV), E2E del área (una corrida): `reports` **verde**. Capturas QA `reportes-computadora.png`, `reportes-celular.png` y `reportes-caja-celular.png`, con las mismas cifras del demo antes/después de la reorganización.

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**: con este módulo quedan los tres mergeados y sigue la publicación del lote autorizada en el pedido).

## 2026-12-23 13:26 (-03:00) - Publicación del lote Comercio + Agenda + Reportes (Worker `998a9b66…`) (8.389)

**Contexto:** publicación del lote autorizada por el responsable (23/12/2026) con los tres módulos mergeados y verdes en sus ramas, **sin suite completa** (regla D-336). Master confirmado en `639b1bf` justo antes (sin otra sesión ni deploys ajenos; el otro worktree sigue viejo sin trabajo nuevo), Worker vigente `1f4eb3a2-7c6b-4564-b11d-cf82682879ba` re-verificado antes del deploy, y cero migraciones nuevas desde lo publicado (diff desde `2d8fd1b` vacío; última `0154`).

**Hecho comprobado:**
- **Puertas:** typecheck 0, lint 0, `npm test` **607+474** sobre `639b1bf` (incluye la prueba nueva del CSV). Sin suite completa (D-336: rediseños sin migración ni cambios de lógica de cobros/precios/permisos; cada módulo verificó las E2E de sus pantallas en su rama).
- **Respaldo previo:** marca `20261223-132258` con `npm run db:backup`; SHA-256 verificado contra manifiestos en `D:\Respaldos\tuhotel` y segunda copia verificada en `E:\Respaldos\tuhotel` (ambos dumps).
- **Deploy:** `npm run deploy:cloudflare` al primer intento (exit 0, sin rechazo 10021). **Worker nuevo: `998a9b66-c917-4401-8281-8282851262c1`** (Total Upload 15.936,60 KiB / gzip 3.300,90 KiB; Worker Startup Time reportado 293 ms). Punto de vuelta: `1f4eb3a2-7c6b-4564-b11d-cf82682879ba`. Sin cambios de variables/secrets; no hizo falta rollback.
- **Smoke sin sesión:** `tuhotel.app/` 307, `/h/demo-giraldilla` 200, `/login` 200 y `/api/health` 200.
- **Efecto vigente:** quedan publicados Comercio, Agenda y Reportes desde master `639b1bf`, incluido el CSV de reportes en pesos (antes en centavos). La corrección de «Abrir venta» (E.257) **no** forma parte de esta publicación: sigue como tarea aparte en BACKLOG.

**Pendiente:** merge de este registro. La cola de diseños de módulos (puntos 12–18) quedó completa; faltan solo las tareas anotadas en BACKLOG cuando se pidan (p. ej. E.257).

## 2026-12-23 13:41 (-03:00) - Sitio web rediseñado completo (solo chrome del editor) (8.390)

**Contexto:** rama `feat-sitio-web` desde master `b749e64`, según `docs/diseno/sitio-web/` (LEEME punto 19: «Solo estilo nuevo, mismas funciones y permisos»), **sin publicar todavía** y **sin tocar lo que ven los visitantes**: el diff es solo `website/page.tsx` (scope) + `website/editor.tsx` (clases del chrome) + `sitio-tokens.css` nuevo; `canvas-editor.tsx`, los paneles hijos, las actions, la preview y **toda la web pública (`/h/[slug]`, `SiteVisual`) quedaron intactos**.

**Hecho comprobado:**
- **Scope acotado:** `.sitio-scope` con variables `--sit-*` aplicado solo en la raíz del editor del panel (`(studio)`), nunca en `/preview` ni en `/h/[slug]`. Sin selectores genéricos sobre el lienzo: los objetos del canvas conservan sus estilos inline del borrador y la paridad editor↔publicado.
- **Chrome de escritorio:** bordes y acentos con las variables del scope, segmented «Páginas|Editar» y «Escritorio|Celular» como píldoras, Publicar píldora, riel y paneles con el mismo ancho/geometría (sin mover el lienzo: los clics por coordenadas de la suite no cambian).
- **Teléfono:** título «Sitio web / {hotel}» con pill de estado, nota en tarjeta suave, selector de página como card, tarjetas de objetos con radio/sombra del sistema, hoja inferior con título por tipo y ✕ de cierre (conservando Descripción obligatoria y Enlace, que la lámina omite pero son regla), «Listo» a todo ancho, y **Publicar como barra fija inferior** (mismo botón, handler y disabled que el del header, que se retira en teléfono). El aviso de botones sin destino pasa a hoja inferior en teléfono con los mismos textos y botones («Revisar vínculos» primario a la izquierda).
- Sin cambios de specs: las 20 pruebas del editor pasaron tal cual, incluidas las verificaciones de salida a la web pública (publicar y ver en `/h/demo-giraldilla`).

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **607+474**; E2E del área (una corrida): `editor` (14) + `object-rotation` + `object-video` + `site-header` = **20 verdes**, sin tocar ninguna spec. Capturas QA `sitio-computadora.png` y `sitio-celular.png`.

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**: el lote Sitio+Portal+Configuración+Equipo se publica al final). Sigue Portal del huésped (punto 20).

## 2026-12-23 13:54 (-03:00) - Portal del huésped rediseñado completo (solo editor del panel) (8.391)

**Contexto:** rama `feat-portal` desde master `b387202`, según `docs/diseno/portal/` (LEEME punto 20), **sin publicar todavía** y **sin tocar lo que ve el huésped**: el diff es `portal/page.tsx` (scope/encabezado) + `settings/guest-portal-editor.tsx` (chrome del editor) + `portal-tokens.css` nuevo; la vista pública (`/h/[slug]/mi-estadia`), `PortalBlockView` y el interior de la vista previa no cambiaron. Tokens `--por-*` acotados a `.portal-scope` (solo en `/portal`, sin filtrar a Configuración).

**Hecho comprobado:**
- **Tres columnas en escritorio** (bloques | edición | vista previa) y **pestañas Bloques/Vista previa en celular** (estado cliente; en escritorio no ocultan nada). El formulario de guardado ahora envuelve todo el editor (mismos hidden `hotelId/layout`, misma validación cliente y misma action/RPC) con «Ver como huésped» y «Guardar diseño del portal» arriba en escritorio y barra fija abajo en celular.
- **Edición a pantalla completa en celular** (volver ‹, título por tipo, «Listo» fijo) y panel en la columna central en escritorio, con los **mismos campos, labels e ids** por tipo (incluidos Título ES/EN en foto, que la lámina omite). **«Borrar bloque» ahora también vive dentro de la edición** (texto rojo con la misma confirmación «¿Borrar este bloque?» / «Sí, borrar» / «No»); en la fila queda solo en escritorio.
- **Editar página** abre la vista de la página en la columna central (o pantalla completa en celular) con los mismos nombres ES/EN; al crear una página se abre sola para nombrarla. Las pestañas de página conservan sus botones ←/→/Borrar con los mismos `data-testid` y aria-labels.
- **Agregar bloque** como hoja inferior en celular (mismas 6 opciones) e inline en escritorio; filas sin handle en celular y con texto Ocultar/Mostrar/Fijo (mismos aria-labels, PIN deshabilitado como antes). Plantillas a pantalla completa en celular conservando preview real, confirmación en 2 pasos y Deshacer. Solo lectura: aviso ámbar arriba con el mismo texto y todos los controles deshabilitados como hoy (la lámina los muestra activos: prevalece la regla).
- Sin cambios de specs: las 5 pruebas del editor pasaron tal cual.

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **607+474**; E2E del área (una corrida): `guest-portal-editor` + `guest-portal-pages` + `guest-portal-templates` + `guest-portal-media` = **5 verdes**, sin tocar ninguna spec. Capturas QA `portal-computadora.png` y `portal-celular.png`.

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**). Sigue Configuración (punto 21, con la verificación de permisos de subdominio sin cambiar nada).

## 2026-12-23 14:05 (-03:00) - Configuración rediseñado completo (8.392)

**Contexto:** rama `feat-configuracion` desde master `95871ad`, según `docs/diseno/configuracion/` (LEEME punto 21), **sin publicar todavía** y sin tocar permisos, roles, cobros, Mercado Pago, dominios ni contraseñas: mismos `?tab=` (general/reservas/cobros/contacto/web/checkin), mismas 24 forms con sus actions/RPCs y mensajes, mismos defaults y `<details>` de avanzadas. Tokens propios `--cfg-*` acotados a `.configuracion-scope`.

**Verificación de dominio pedida (solo lectura, SIN cambiar nada):** la UI sí muestra «Crear subdominio» y «Quitar» sin mirar permiso alguno (es el único campo sin `disabled={!canManage}`). El servidor **sí frena**, por duplicado: las actions `requestSubdomain`/`removeDomain` exigen `requirePermission("staff","manage")` en TS (`settings/actions.ts:148-150,183-185`) y la RLS `hotel_domains_write` (migración 0043) exige `has_permission('staff','manage')`. Pero el permiso exigido es **`staff.manage`** (administrar usuarios/roles), **no** `settings.manage` como el resto de Configuración: un usuario con `settings.manage` sin `staff.manage` ve los botones habilitados y recibe el FORBIDDEN al usarlos, y uno con `staff.manage` + solo `settings.view` puede crear/quitar dominios. El `hotel_admin` de plantilla trae ambos y por eso no se nota. Queda anotado como tarea aparte en BACKLOG (E.263) para decisión del responsable; en esta etapa no se cambió ni la UI ni el servidor.

**Hecho comprobado:**
- **Escritorio:** temas al costado (misma navegación `?tab=` con `aria-current`, mismos nombres) y las secciones de siempre en tarjetas del sistema a la derecha; avanzadas cerradas como hoy (las claves MP siguen abiertas si ya hay cuenta, como exige la spec).
- **Celular:** índice de temas agrupado (General / Reservas y estadías / Cobros / Contacto / Web y dominio / Check-in y portal) con resumen vivo de cada apartado; tocar uno abre su pestaña (mismo `?tab=` + ancla de sección nueva) con «‹ Configuración» para volver. Sin `?tab=` explícito, en celular se ve el índice; en escritorio, General como hoy.
- Cada apartado sigue guardando por separado (mismos forms, hidden y botones, incluida la lectura silenciosa sin `settings.manage`: campos deshabilitados y Guardar ocultos, como hoy; la lámina de solo lectura no se copió literal). Ancla `#informacion-huespedes` intacta para el enlace desde el editor del portal.

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **607+474**; E2E del área (una corrida): `settings` + `backup` + `mp-connect` + `guest-portal-content` + `guest-rules-pdf` = **7 verdes, 2 skipped** (de entorno), sin tocar ninguna spec. Capturas QA `configuracion-computadora.png` y `configuracion-celular.png`.

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**). Sigue Equipo (punto 22, último de la tanda).

## 2026-12-23 14:14 (-03:00) - Equipo rediseñado completo (8.393)

**Contexto:** rama `feat-equipo` desde master `c968fbd`, según `docs/diseno/equipo/` (LEEME punto 22), **sin publicar todavía** y sin tocar permisos, roles ni contraseñas: mismo permiso único `staff.manage`, mismas actions/RPCs, mismos campos/mensajes/confirmaciones y mismas protecciones (sin auto-editarse, sin tocar cuentas globales, último administrador). Tokens propios `--eq-*` acotados a `.equipo-scope`.

**Hecho comprobado:**
- **Personas en tarjetas:** avatar con inicial, nombre con badges «Vos»/«Admin global», email, roles y «Acceso desactivado» cuando aplica; la tarjeta entera enlaza al mismo `?edit=` con el mismo nombre accesible `Persona {nombre}`. Buscador GET por nombre/email con el mismo placeholder/label y sin paginación, como hoy.
- **Detalle al costado en escritorio y a pantalla completa en celular** (mismo `SidePanel` por URL, grupos en tarjeta en celular vía CSS acotado): Roles, Puntos de venta y Contraseña con los mismos forms, botones y visibilidad condicional (global / yo / solo-lectura de POS). Restablecer sigue siendo el `<details>` de siempre dentro del panel (en celular el panel ya es pantalla completa); eliminar conserva su confirmación exacta («¿Eliminar a … de este hotel?», «Sí, eliminar», «Cancelar») y desactivar/reactivar sin confirmación, como hoy.
- **Roles en tarjetas** (1 columna en celular, 2 en escritorio) con el mismo `<details>` «Qué puede hacer (N permisos)» y los mismos grupos/descripciones. «+ Nuevo usuario» arriba en escritorio y **barra fija abajo en celular** (mismo enlace `?nuevo=1`).
- Spec `team.spec` actualizada solo en localizadores de lista (fila de tabla → tarjeta): mismas verificaciones de alta, roles, eliminar y aislamiento.

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **607+474**; E2E del área (una corrida): `team` + `own-password` + `pos-points` = **5 verdes**. Capturas QA `equipo-computadora.png` y `equipo-celular.png`.

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**: con este módulo quedan los cuatro mergeados y sigue la publicación del lote autorizada en el pedido).

## 2026-12-23 14:22 (-03:00) - Publicación del lote Sitio web + Portal + Configuración + Equipo (Worker `94e01d3f…`) (8.394)

**Contexto:** publicación del lote autorizada por el responsable (23/12/2026) con los cuatro módulos mergeados y verdes en sus ramas, **sin suite completa** (regla D-336) y sin tocar lo que ven visitantes y huéspedes. Master confirmado en `7c1e3a7` justo antes (sin otra sesión ni deploys ajenos; el otro worktree sigue viejo sin trabajo nuevo), Worker vigente `998a9b66-c917-4401-8281-8282851262c1` re-verificado antes del deploy, y cero migraciones nuevas desde lo publicado (diff desde `639b1bf` vacío; última `0154`).

**Hecho comprobado:**
- **Puertas:** typecheck 0, lint 0, `npm test` **607+474** sobre `7c1e3a7`. Sin suite completa (D-336: rediseños de panel sin migración ni cambios de permisos/roles/cobros/dominios/contraseñas; cada módulo verificó las E2E de sus pantallas en su rama, y las specs de la web pública y del portal del huésped quedaron verdes sin cambios porque esas vistas no se tocaron).
- **Respaldo previo:** marca `20261223-141932` con `npm run db:backup`; SHA-256 verificado contra manifiestos en `D:\Respaldos\tuhotel` y segunda copia verificada en `E:\Respaldos\tuhotel` (ambos dumps).
- **Deploy:** `npm run deploy:cloudflare` al primer intento (exit 0, sin rechazo 10021). **Worker nuevo: `94e01d3f-d11d-4894-8d84-680f909aac8e`** (Total Upload 15.943,54 KiB / gzip 3.302,74 KiB; Worker Startup Time reportado 292 ms). Punto de vuelta: `998a9b66-c917-4401-8281-8282851262c1`. Sin cambios de variables/secrets; no hizo falta rollback.
- **Smoke sin sesión:** `tuhotel.app/` 307, `/h/demo-giraldilla` 200, `/login` 200 y `/api/health` 200.
- **Efecto vigente:** quedan publicados los rediseños de los cuatro paneles desde master `7c1e3a7`. La verificación de dominio de Configuración (E.263) **no** forma parte de esta publicación: el servidor ya frenaba con `staff.manage` y sigue igual; queda la tarea aparte para decisión del responsable.

**Pendiente:** merge de este registro. La cola de diseños de módulos (puntos 12–22) quedó completa; faltan solo las tareas anotadas en BACKLOG cuando se pidan (E.257 «Abrir venta», E.263 dominio).

## 2026-12-23 14:34 (-03:00) - Inicio/Avisos/Hoteles rediseñado completo (8.395)

**Contexto:** rama `feat-inicio-avisos` desde master `f736451`, según `docs/diseno/inicio-avisos-hoteles/` (LEEME punto 23), **sin publicar todavía** y sin tocar lógica: el asistente ya guardaba por paso (mismas 4 actions/RPCs, mismo `?paso=` con salto libre y mismo primer paso pendiente), Avisos conserva sus 4 actions y el límite de 50, y el selector conserva destinos y redirects de 1 hotel. Tokens compartidos `--ini-*` acotados a `.inicio-scope` en las tres pantallas.

**Hecho comprobado:**
- **Inicio:** barra segmentada móvil con «Paso N de 4» (enlaces a cada paso, misma navegación libre de hoy) y tarjetas de pasos en escritorio con etiquetas cortas; subtítulo por tamaño; cada botón de paso fijo abajo en celular y en su lugar en escritorio (mismo submit del form de cada paso). El conteo de habitaciones con precio va en tarjeta con número grande (mismo `data-testid`). Completado el asistente y sin `?paso=` explícito, se muestra el resumen «¡Listo!» con las 4 filas enlazadas a cada paso (re-editar sigue siendo posible entrando por `?paso=N`, como hoy) y el CTA al calendario.
- **Avisos:** título «Avisos» con el mismo conteo exacto sin leer; grupos por tipo con su badge; tarjetas con acento izquierdo en no leídas, «Marcar leída» y «Borrar» como acciones de texto (mismos botones, preguntas y confirmaciones exactas, baja lógica igual); «Marcar todas leídas»/«Borrar leídas» arriba como píldoras. Las novedades importantes quedan en columna lateral en escritorio y arriba en celular, con los mismos enlaces a Novedades. Vacío con el mismo texto.
- **Tus hoteles:** título «Tus hoteles», tarjetas con avatar de inicial, nombre y **solo el rol** (sin «N permisos» ni slug), mismo destino `/calendar`; sin acceso con el texto fusionado de la lámina en celular y el texto actual en escritorio. El redirect de un solo hotel no cambió.

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **607+474**; E2E del área (una corrida): `onboarding` + `notifications` + `sidebar` + `panel` = **7 verdes, 1 skipped**, sin tocar ninguna spec. Capturas QA `inicio-celular.png`, `inicio-computadora.png` y `avisos-celular.png` (onboarding del demo marcado pendiente solo para la captura, ya restaurado; el selector no se capturó porque el demo tiene un solo hotel y entra directo, igual que en las specs).

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**: el lote Inicio+Acceso+Administración+Organizadores se publica al final). Sigue Acceso (punto 24).

## 2026-12-23 14:44 (-03:00) - Acceso rediseñado completo (solo aspecto y textos de error) (8.396)

**Contexto:** rama `feat-acceso` desde master `9300b1f`, según `docs/diseno/acceso/` (LEEME punto 24), **sin publicar todavía** y **sin tocar la lógica** de login, 2 pasos, contraseñas ni sesiones: mismas actions y flujos (`signIn`, `changeTemporaryPassword`, `changeOwnPassword`, `mfa.*` del cliente, guards de `mfaRequirement`/`mustChangePassword` y del proxy), mismos campos/ids/placeholders que usa el helper de login de toda la suite. Tokens propios `--acc-*` acotados a `.acceso-scope`, importados solo por `/login`, `/mfa` y `/account/*` (nunca en `:root` ni en componentes compartidos, para no filtrar a las rutas públicas).

**Hecho comprobado:**
- **Errores genéricos en español, sin enumeración:** el login ya colapsaba todo error de Supabase a un mismo texto; ahora es «Correo o contraseña incorrectos.» (mismo texto para email inexistente y contraseña incorrecta, sin inspeccionar el error). La página ya no imprime el `?error=` crudo: mapea los dos valores conocidos de la action (y ante cualquier otro valor muestra el genérico), conservando el parámetro (lo aserta una spec). MFA muestra «El código no es correcto.» ante verify/challenge y un genérico ante fallas de listado, en vez del inglés crudo del proveedor; Seguridad mapea enroll/challenge/verify/unenroll a textos propios en español conservando la frase con «desafío» que gatilla el enlace a `/mfa`. Los textos propios ya existentes de cambio de contraseña no se tocaron (incl. los substrings que asertan las specs: «no coinciden», «no es correcta», «Contraseña cambiada»).
- **Fuera el texto demo:** se quitó «Versión de demostración con datos ficticios…» (y su par en inglés) del pie del login, único lugar donde aparecía.
- **Aspecto:** tarjetas centradas en escritorio y planas en celular para MFA y contraseña temporal, Seguridad en dos columnas en escritorio (2FA a la izquierda conservando «2FA activada», «Activar 2FA», «Verificar y activar» y el secreto como primer `<code>`, que usa el helper de toda la suite), inputs/botones del sistema con alturas de 44/56 y error como píldora suave. Subtítulo del login según lámina («Cada hotel ve únicamente sus propios datos.»).

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **607+474**; E2E del área (una corrida): `raiz-login` + `temp-password` + `own-password` = **5 verdes**, sin tocar ninguna spec (el helper de login compartido siguió funcionando tal cual). Capturas QA `acceso-login-celular.png`, `acceso-seguridad-celular.png` y `acceso-login-computadora.png`, sin el texto de demo.

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**: el lote Inicio+Acceso+Administración+Organizadores se publica al final). Sigue Administración (punto 25, sin acortar el alta de evento).

## 2026-12-23 14:57 (-03:00) - Administración rediseñado completo (8.397)

**Contexto:** rama `feat-administracion` desde master `3500ec3`, según `docs/diseno/administracion/` (LEEME punto 25), **sin publicar todavía** y sin tocar permisos (sigue binario: administrador global sí/no, con 404 en páginas y FORBIDDEN en actions), pagos ni publicación de eventos. Tokens propios `--adm-*` acotados a `.administracion-scope` en el layout `(platform)`; el header oscuro conserva su identidad.

**Hecho comprobado:**
- **Menú:** escritorio con el mismo sidebar (activo con el acento del sistema) y **menú móvil a pantalla completa** (tarjetas de sección, buscador de hotel con el mismo destino, Seguridad y Salir) en vez de la barra horizontal. Mismos links y nombres.
- **Hoteles:** tarjetas con estado/publicado/cobros (mismos datos y textos derivados de los mismos campos), filtros por píldoras Todos/Activos/Suspendidos conservando `q` (el buscador y la paginación de `ListToolbar` no cambian), y «Nuevo hotel» con el mismo formulario completo en su `<details>`.
- **Usuarios:** cada persona en tarjeta con sus membresías y, al final, el grupo **«Acciones delicadas»** (Quitar 2FA / Hacer o quitar administrador global / Eliminar usuario) con las mismas confirmaciones, motivos obligatorios y guardas de visibilidad (no a uno mismo ni a globales). Alta de usuario global sin cambios de campos.
- **Agenda:** cola de revisión y todos los eventos en tarjetas (mismo `<li>`, mismos botones Aprobar/Rechazar/Publicar/Enviar/Archivar y el mismo `aria-label` del motivo), organizadores y editores en tarjetas. **El alta de evento NO se acortó**: `NewEventForm` conserva los 15 grupos de campos de hoy (organizador, título, resumen, descripción, categoría, lugar, dirección+mapa, precio, entradas, redes, video, contacto, fechas repetibles, inglés y preview) solo con el nuevo estilo; la idea de pedir solo organizador y título quedó anotada en BACKLOG (E.268) porque requiere lógica nueva.
- **Ficha de hotel, pagos, auditoría, sistema y resumen:** mismas tabs `?tab=`, campos, RPCs y mensajes, con las superficies del sistema nuevo. Sin cambios de specs.

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **607+474**; E2E del área (una corrida): `admin` + `temp-password` + `backup` + `agenda-events` + `agenda-payments` + `audit` = **10 verdes, 1 skipped**, sin tocar ninguna spec. Capturas QA no obtenidas: el usuario de plataforma de la suite no es administrador global en la base local (devuelve el 404 correcto sin escribir nada en la base); la verificación visual queda cubierta por las E2E verdes de este panel.

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**: el lote Inicio+Acceso+Administración+Organizadores se publica al final). Sigue Organizadores (punto 26, último).

## 2026-12-23 15:10 (-03:00) - Organizadores rediseñado completo (8.398)

**Contexto:** rama `feat-organizadores` desde master `eb4a66e`, según `docs/diseno/organizadores/` (LEEME punto 26), **sin publicar todavía** y sin tocar lógica de publicación/pagos/permisos: mismos guards de editor, mismas actions/RPCs y mensajes, mismo autosave (delay 1500 ms, captura del form completo, flush previo a fechas/fotos/kiosco/enviar) y misma checklist. Tokens propios `--ed-*` acotados a `.editor-scope` en el layout `(editor)`.

**Hecho comprobado:**
- **Celular: cada sección en pantalla propia** sin desmontar nada: índice de secciones (con estado Listo/Falta y resúmenes) → al tocar una, esa sección ocupa la pantalla con volver ‹; el resto queda montado pero oculto, así el autosave sigue capturando el formulario completo. El pie de sección dice **«Listo»** en borrador/rechazado (solo navega; el autosave ya guardó) y **«Guardar cambios»** en publicado (envía el form principal, como el botón de la barra). La vista previa se abre como pantalla propia en celular desde el botón «Vista previa» (en escritorio conserva su toggle/scroll de hoy). Escritorio queda como hoy (secciones plegables apiladas + preview), con Inglés y Pantalla de los hoteles como secciones separadas (antes iban juntas; mismos campos y slots).
- **Confirmar antes de archivar:** el botón «Archivar» del pie ahora abre hoja inferior («¿Archivar el evento?» / «Deja de mostrarse en los hoteles.» / Cancelar / «Sí, archivar») reutilizando el mismo form y action; antes enviaba directo.
- **Lista «Mis eventos»** en tarjetas (mismo `<li>`, título enlazado, badge de estado, categoría·lugary próxima fecha, Duplicar/Editar intactos), buscador y filtros por URL sin cambios, y «Nuevo evento» fijo abajo en celular. El botón principal por estado ya era el del LEEME y no se tocó (municipal «Publicar», privado «Enviar a revisión», publicado «Guardar cambios» en la barra).
- Sin cambios de specs: las 5 pruebas del portal pasaron tal cual (autosave, checklist, pago y estadísticas incluidos).

**Verificación:** typecheck 0, lint 0, build 0, `npm test` **607+474**; E2E del área (una corrida): `agenda-editor` + `agenda-events` + `agenda-payments` + `agenda-stats` = **5 verdes**, sin tocar ninguna spec. Capturas QA `organizadores-lista-computadora.png` y `organizadores-lista-celular.png` (con el usuario editor de la suite E2E).

**Pendiente:** PR de esta rama y merge a master con CI verde (**sin publicar todavía**: con este módulo quedan los cuatro mergeados y sigue la publicación del lote autorizada en el pedido).

## 2026-12-23 15:18 (-03:00) - Publicación del lote Inicio/Avisos/Hoteles + Acceso + Administración + Organizadores (Worker `43ab12c0…`) (8.399)

**Contexto:** publicación del lote autorizada por el responsable (23/12/2026) con los cuatro módulos mergeados y verdes en sus ramas (#274 Inicio/Avisos/Hoteles, #275 Acceso, #276 Administración, #277 Organizadores), **sin suite completa** (regla D-336) y sin tocar lo que ven visitantes y huéspedes. Master confirmado en `d15df01` justo antes (sin otra sesión ni deploys ajenos; el otro worktree sigue viejo sin trabajo nuevo), Worker vigente `94e01d3f-d11d-4894-8d84-680f909aac8e` re-verificado antes del deploy, y cero migraciones nuevas desde lo publicado (diffs desde `2d8fd1b` y desde `f736451` vacíos; última `0154_public_attempt_limits.sql`).

**Hecho comprobado:**
- **Puertas:** typecheck 0, lint 0, `npm test` **607+474** sobre `d15df01`. Sin suite completa (D-336: rediseños de panel sin migración ni cambios de lógica de permisos/cobros/reservas; cada módulo verificó las E2E de sus pantallas en su rama).
- **Respaldo previo:** marca `20261223-151506` con `npm run db:backup`; SHA-256 verificado contra manifiestos en `D:\Respaldos\tuhotel` y segunda copia verificada en `E:\Respaldos\tuhotel` (ambos dumps: public `6f777685…7e5`, auth `878c0b8b…982`).
- **Deploy:** `npm run deploy:cloudflare` al primer intento (exit 0, sin rechazo 10021). **Worker nuevo: `43ab12c0-0490-4804-ab4c-3a1e7416842c`** (Total Upload 16.003,33 KiB / gzip 3.310,46 KiB; Worker Startup Time reportado 330 ms). Punto de vuelta: `94e01d3f-d11d-4894-8d84-680f909aac8e`. Sin cambios de variables/secrets; no hizo falta rollback.
- **Smoke sin sesión:** `tuhotel.app/` 307 a `/login`, `/h/demo-giraldilla` 200, `/login` 200 y `/api/health` 200.
- **Efecto vigente:** quedan publicados los rediseños de los cuatro módulos desde master `d15df01` y la **cola de diseños de módulos (puntos 12–26) queda completa**. La verificación de dominio de Configuración (E.263) **no** forma parte de esta publicación: el servidor ya frenaba con `staff.manage` (TS + RLS) y sigue igual; queda la tarea aparte para decisión del responsable. También siguen pendientes E.257 («Abrir venta» de Comercio) y E.268 (alta de evento corta en Administración), ninguna implementada.

**Pendiente:** merge de este registro. Sin módulos de diseño pendientes: lo que sigue son solo las tareas anotadas en BACKLOG cuando se pidan (E.257, E.263, E.268).

## 2026-12-23 16:09 (-03:00) - Suite E2E completa post-rediseño autorizada: 118 verdes, 2 fallas por demora (8.400)

**Contexto:** excepción a D-336 autorizada expresamente por el responsable (23/12/2026) como revisión después del rediseño, **sin publicar, sin migraciones, sin escrituras manuales en la base remota y sin corregir código ni pruebas** en esta tarea. Master actualizado por fetch a `e5ee52e` (origin/master); sin otra sesión trabajando (el otro worktree sigue en `45da9f2` viejo, solo con archivos sin trackear de docs) y sin deploys ajenos: Worker vigente re-verificado `43ab12c0-0490-4804-ab4c-3a1e7416842c` (último deploy, el de 8.399).

**Hecho comprobado:**
- **Puertas:** typecheck 0, lint 0, `npm test` **607+474** sobre `e5ee52e`.
- **Suite completa (una corrida):** `npm run test:e2e` 15:27–16:07 (39,6 min, contra la build local): **118 passed, 2 failed, 3 skipped**. Las 3 skipped son condicionales preexistentes del entorno local (sin credenciales de recepción definidas: `backup` 403 y `panel` configuración; sin app OAuth de MP configurada: `mp-connect`), no fallas.
- **Falla 1 — `calendar-move.spec.ts:222` «vista mensual por defecto, navegación de meses y pestañas» (prueba #21 de la corrida):** tras «Mes siguiente»/«Mes anterior» correctos, al tocar el enlace «Una habitación» la URL nunca llegó a `view=room`: el `expect.poll` de la línea 263 tiene 30 s y el timeout global del test también es 30 s, así que la prueba venció («Test timeout of 30000ms exceeded») antes de poder cumplirse. **Re-corrida sola: verde en 13,8 s.** Clasificación: **demora por carga** de la corrida conjunta. Pantalla afectada: Calendario del hotel (vista mensual y sus pestañas «Una habitación»/«Todas las habitaciones»).
- **Falla 2 — `promos.spec.ts:40` «crear una promo…; fecha especial con estadía mínima» (prueba #81):** todo lo previo pasó (crear promo, verla en la web pública, crear y listar la fecha especial), pero tras tocar «Quitar» el texto «Fecha especial quitada» no apareció dentro del `expect` por defecto de 10 s (línea 105). **Re-corrida sola: verde (test de 33,2 s, con su timeout propio de 120 s).** Clasificación: **demora por carga**. Pantalla afectada: Alojamiento → Promos, panel «Estadía mínima», al quitar una fecha especial.
- **Descartadas:** prueba desactualizada (ambos textos/links siguen vigentes en el código: «Una habitación» en Calendario y «Fecha especial quitada» como mensaje de la action en `promos/actions.ts`) y falla real del sistema (las dos pasaron solas, una vez cada una, sobre la misma build).
- **Sin correcciones** en esta tarea (pedido expreso). La propuesta de arreglo quedó anotada en BACKLOG (E.271): presupuestos de tiempo explícitos para esas dos aserciones.

**Pendiente:** merge de este registro. Nada publicado. Si se autoriza E.271, el arreglo es solo de timeouts/esperas en esas dos specs, sin tocar pantallas.

## 2026-12-23 16:22 (-03:00) - E.271 hecho: timeouts explícitos en calendar-move y promos (8.401)

**Contexto:** estabilización de pruebas pedida por el responsable tras 8.400, **solo las specs, sin debilitar lo que verifican, sin publicar y sin migraciones**.

**Hecho comprobado:**
- `e2e/calendar-move.spec.ts` (prueba de vista mensual): `test.setTimeout(120_000)` propio, para que las esperas internas de 30 s (heading de cada mes y llegada a `view=room`) tengan presupuesto real dentro de la prueba en vez de empatar con el timeout global de 30 s que las anulaba en la corrida conjunta.
- `e2e/promos.spec.ts`: timeout explícito de 30 s en los tres mensajes posteriores a acciones del panel («Fecha especial creada», «Fecha especial quitada», «Promo archivada»), en vez del `expect` por defecto de 10 s. Mismos textos, mismos pasos, misma limpieza `afterEach`.
- Ninguna aserción cambiada en contenido: solo presupuestos de espera.

**Verificación:** typecheck 0, lint 0; E2E de las dos specs en una corrida: **4 passed** (`calendar-move` mover 17,1 s y vista mensual 13,1 s; `promos` 34,7 s y M9 11,3 s). Sin suite completa (regla D-336: solo cambian presupuestos de dos specs ya revisadas en 8.400).

**Pendiente:** PR de esta rama y merge a master con CI verde. Lo que sigue en esta misma entrega es solo el plan de E.242 (D-323/D-324), sin implementar.

## 2026-12-23 16:29 (-03:00) - Plan E.242 listo sin implementar: solicitud no bloqueante + apartado 30 min (8.402)

**Contexto:** pedido expreso del responsable de preparar el plan y el SQL de E.242 (D-323/D-324) **sin implementar ni aplicar nada**: sin publicaciones, sin migraciones, sin escrituras en la base remota y sin leer `.env`.

**Hecho comprobado:**
- **Plan entregado en `docs/30_PLAN_E242_SOLICITUD_NO_BLOQUEANTE_Y_APARTADO.md`:** comportamiento hoy vs. con el cambio en lenguaje simple para huésped y hotel; los cinco casos borde pedidos (dos huéspedes misma habitación, pago después de los 30 minutos en sus tres subcasos, confirmación manual sobre habitación ocupada, vencimiento del apartado vs. de la solicitud, pendientes existentes al migrar); visibilidad de la solicitud pendiente en calendario y reservas sin bloquear (punteado actual + etiquetas/vencimientos a sumar y el problema de solape en la celda); pruebas necesarias (8 de base de datos + 3 áreas E2E); orden de despliegue (migración primero, app enseguida; publicación grande D-224 con suite completa) y cómo volver atrás.
- **SQL completo en borrador, fuera de las migraciones aplicables:** `docs/e242/borrador-migracion-e242.sql` (columnas de apartado, exclusión solo confirmada/apartada, disponibilidad y cotizaciones con el predicado nuevo, altas web/panel y mover con el mismo criterio, confirmación manual con re-chequeo, nueva `start_web_payment_hold`, `confirm_web_payment` que registra también el pago tardío con `late_payment_review`, barrido de dos relojes) con los cuerpos vigentes de 0013/0016/0021/0037/0122/0127/0136/0137/0018 insertados verbatim y marcados — contraste confirmado contra la carpeta que lee el runner (`supabase/migrations/`), así que el borrador no se aplica solo. Sin ejecutar contra ninguna base: queda para la implementación autorizada.
- **Rollback en `docs/e242/borrador-rollback-e242.sql`:** código anterior primero, exportación de apartados/pagos a revisar, pre-chequeo que aborta si hay solicitudes solapadas que la regla vieja no tolera (resolución manual, nunca en silencio), restauración de las 10 funciones y de la exclusión de 0013, columnas fuera.
- **Decisiones marcadas para el responsable (8, con recomendación en el plan):** re-apartado tras vencer (sí, recomendado), pago tardío con habitación libre confirma (sí, recomendado), el apartado frena también al panel (sí, uniforme), link de MP con vencimiento exacto del apartado y sin efectivo, textos «Solicitud pendiente»/«Apartada hasta…», visibilidad del pago a revisar aun vencida la solicitud, publicación grande con suite completa, y habitación concreta en la solicitud. El borrador asume las recomendaciones (A-183).

**Verificación:** solo lectura y contraste de archivos (definiciones vigentes localizadas por migración y línea en el propio borrador; conteos de funciones/predicados verificados). Sin base remota, sin tests nuevos (no hay implementación que probar todavía).

**Pendiente:** definiciones del responsable sobre las 8 decisiones; recién entonces se copia el SQL a `supabase/migrations/0155_*.sql`, se implementa la app acompañante y se prueba. Merge de este registro por PR.

## 2026-12-23 16:52 (-03:00) - Decisiones 1–8 de E.242 aceptadas y borrador corregido como futura 0156 (8.404)

**Contexto:** aceptación expresa del responsable de las decisiones 1 a 8 de E.242 **con máximo 3 apartados por solicitud**, y pedido de corregir el borrador (sigue sin aplicarse) en cinco puntos. Nada implementado, aplicado ni publicado; sin escrituras en la base remota ni lectura de `.env`.

**Hecho comprobado (correcciones aplicadas a `docs/e242/borrador-migracion-0156-e242.sql` y al plan `docs/30_…`, el borrador pasa a ser la futura 0156 porque la 0155 es el cierre urgente de permisos):**
- **Ninguna línea no-pending bloquea por `held_until`:** el predicado de exclusión ahora exige `status='pending'` para el apartado (una línea cancelada/vencida/confirmada con `held_until` residual no retiene aunque un camino futuro no limpie); `cancel_booking` se reescribe limpiando el apartado y el barrido por vencimiento general ahora también limpia `held_until` al cancelar las líneas. Revisados y documentados en el borrador los demás caminos de estado (check-in/out, no-show, undo) sin cambio: llegan con el apartado ya limpio y el predicado los vuelve inertes igual.
- **`confirm_web_payment`:** un pago **nuevo** sobre reserva ya confirmada también se registra y se marca para revisión; el mismo pago no se duplica comparando la nota de forma **exacta** (lista cerrada de notas conocidas, sin LIKE por prefijo); queda **sin EXECUTE para `authenticated`** (solo `service_role`, revoke explícito a PUBLIC/anon/authenticated al recrearla, por los default privileges).
- **Bloqueos de habitación** (`room_blocks`) ahora frenan también la confirmación manual y la confirmación por pago (en el pago, el dinero se registra igual y va a revisión).
- **Máximo 3 apartados por solicitud:** nueva columna `hold_attempts`; cada apartado nuevo suma uno, el re-toque dentro de la ventana no cuenta, el cuarto intento se rechaza.
- **Inventario completo de «pending como ocupado»** en migraciones y código (tabla nueva en el plan §4): se sumaron al borrador `transfer_booking_room` (0110) y `maintenance_ticket_conflicts` (0108) con el predicado nuevo; el resto quedó clasificado sin cambio con su motivo (`room_occupancy` devuelve estado para mostrar; `booking_guests_*` cuentan líneas propias; cotizaciones/precio sin reservas; app: filtro «Solo disponibles» y solape en celda como trabajo de presentación).
- **Pruebas sumadas** para cada punto (ítems 9–15 del plan §5, con aserciones de `held_until` limpio, pago nuevo sobre confirmada, id exacto vs. prefijo, ACL 42501, bloqueos en ambas confirmaciones y tope de 3).
- El rollback se actualizó en consecuencia (restaura también cancelación/traslado/mantenimiento y borra `hold_attempts`): 1361 líneas, 13 funciones.

**Verificación:** solo lectura y contraste de textos (definiciones vigentes re-localizadas; conteos de predicados/grants verificados en el borrador). Sin ejecutar el SQL contra ninguna base: sigue siendo borrador para la implementación autorizada, que exigirá suite completa al publicar (D-224).

**Pendiente:** implementación de E.242 cuando se autorice (copiar a `supabase/migrations/0156_*.sql` tras la 0155, app acompañante según plan §4, migración primero y app enseguida). Este registro va en rama de documentación separada de la urgente 0155 (PR #282, sin mergear); si se integra después de ella, los números de esta rama (8.404/D-368/A-185) ya son los siguientes libres.

## 2026-12-23 21:10 (-03:00) - Bug hoteles nuevos: website_content por migración 0157 + conteo de filas en guardados (8.405)

**Contexto:** bug reportado por el responsable: en hoteles nuevos el editor del sitio muestra «Guardado» pero al recargar vuelve vacío. Causa verificada en solo lectura, tal como se sospechaba: la 0024 insertó `website_content` solo para los hoteles existentes; `create_hotel` (0006, única definición) nunca crea la fila; `saveDraft`/`saveAndPublish` actualizan por `hotel_id` y no controlaban filas afectadas (0 filas sin error), y `publish_website_content` (0107) es otro update ciego. Rama `fix-website-content-hotel-nuevo`; **sin mergear, sin aplicar y sin publicar** por pedido expreso. Numeración: 0155 (seguridad de pagos, PR #282) y 0156 (E.242, borrador) están reservadas, por eso esta migración es la **0157**.

**Hecho comprobado:**
- **Migración 0157** (`supabase/migrations/0157_website_content_hotel_nuevo.sql`, solo en esta rama): backfill idempotente de las filas faltantes para todos los hoteles existentes; `create_hotel` reescrita creando la fila (defaults de la tabla) en el alta; `publish_website_content` reescrita con chequeo `FOUND` (error `no_data_found` «Contenido del sitio no encontrado», mismo estilo que `propose_website_publication` en la 0145, que ya lo tenía).
- **Conteo de filas en la app** (patrón `{ count: "exact" }` + `count !== 1` → error): `saveDraft` y `saveAndPublish` del editor del sitio. Con el mismo problema (update por id de formulario sin fetch previo con chequeo, éxito anunciado igual ante 0 filas) se corrigieron también: `setTicketStatus` (mantenimiento), `updateGuest` (huéspedes), `updateCategory`, `updateRoom` y `setRoomStatus` (alojamiento), `updateProduct` y `toggleProduct` (comercio) y la sesión de escaneo de Recepción.
- **Auditoría del resto de `.update(` directos:** sin cambio con motivo — notificaciones (marcas idempotentes en masa, 0 filas es estado válido), `profiles` de admin global (ya exige exactamente 1 fila, es el patrón seguido), actualizaciones sobre filas recién leídas y verificadas en el mismo flujo (`bookings/actions` huésped existente, `review_requested_at`, factura post check-out, compensación de venta QR recién creada) y completar documento al crear reserva (best-effort, 0 filas legítimo si el documento ya estaba).
- **Tests:** DB nueva `website_content_hotel_creation.test.ts` (5 casos: `create_hotel` crea la fila con defaults, sigue exigiendo admin global, backfill idempotente, `publish` sin fila falla `P0002` sin escribir, con fila publica borrador→publicado) y adaptación de `hotel_onboarding.test.ts` (su hotel «viejo» no tenía fila: se le crea como haría el backfill, misma aserción de fondo). Todo contra la base local efímera de tests; la remota no se tocó.

**Verificación:** typecheck 0, lint 0, `npm test` **607 unitarias + 479 de base** (474 + 5 nuevos; la falla inicial en `hotel_onboarding` era el cambio de comportamiento buscado). **E2E según D-336 (declaradas, no corridas en esta entrega):** por pantallas tocadas — `editor` (guardado/publicación del sitio), `admin` (alta de hotel), `rooms-create`/`rooms-rate` (habitaciones y tipos), `guests`, `maintenance-out-of-service`, `comercio` y `scan-manual`, una corrida cada una; y **antes de publicar, suite completa** porque hay migración (D-336: avisar y esperar OK del responsable).

**Pendiente:** PR abierto sin mergear ni aplicar (sql completo pegado en el informe al responsable). Merge/aplicación/publicación solo con autorización aparte; al aplicar: respaldo previo y verificación de hoteles sin fila antes/después del backfill.

## 2026-12-23 22:03 (-03:00) - Secuencia 0157 autorizada: respaldo ok, merge y migración aplicados, publicación frenada por E2E de comercio (8.406)

**Contexto:** secuencia autorizada expresamente por el responsable en el mismo mensaje (respaldo → mergear #284 → verificar única pendiente y aplicar solo la 0157 → suite E2E completa una vez sobre master (OK D-336) → publicar solo si todo pasa; frenar ante cualquier falla, deploy o migración ajena). Sin SQL de escritura a mano en la remota: la migración se aplicó con `npm run db:migrate`.

**Hecho comprobado:**
- **Paso 1 — Respaldo:** `npm run db:backup` exit 0, marca `20261223-211533` (public 1,63 MB `b224b65a…c10`, auth `c8b797d0…43ef`), segunda copia verificada por SHA-256 contra manifiestos en `D:\Respaldos\tuhotel` y `E:\Respaldos\tuhotel`.
- **Paso 2 — Merge:** PR #284 mergeado (`c2ed542`, CI verde sobre `c2262c4`); el PR #282 (0155) sigue abierto sin mergear, como se pidió.
- **Paso 3 — Migración:** chequeo de solo lectura contra `schema_migrations` (154 registradas, última `0154`): **única pendiente `0157_website_content_hotel_nuevo.sql`** (0155 y 0156 no están en la carpeta de migraciones de master). `db:migrate` aplicó exactamente esa una, exit 0. Sin deploys ajenos: el Worker vigente seguía siendo `43ab12c0-0490-4804-ab4c-3a1e7416842c` antes y después.
- **Paso 4 — Suite E2E completa (una corrida, 41,1 min): 119 passed, 1 failed, 3 skipped** (las condicionales de siempre). La única falla: `comercio.spec.ts:22` «vende, carga a la habitación…» en la aserción del total exacto del cierre (`#cierre-imprimible` debe decir $ 1.400, línea 305). **Re-corrida sola una vez: volvió a fallar en la misma aserción.** Causa (captura de la propia prueba): el cierre del día del hotel demo muestra **$ 21.650** porque suma un cargo previo de hoy ajeno a la prueba (venta N.º 18, $ 20.250, 18:43, «luna», hab. 302) además del $ 1.400 de la prueba (N.º 19) — la aserción de total exacto depende del estado del día en el hotel demo compartido. Ningún código tocado por la 0157/DD-284 participa de ese cierre (la prueba ni usa los updates de productos corregidos): es contaminación de datos de la corrida/manual del día, no una regresión del cambio. Los pagos no se editan ni se borran, así que no se tocó ese cargo.
- **Paso 5 — NO ejecutado (freno por la regla de la secuencia):** al no pasar todo, **no se publicó**. El sitio sigue en el Worker `43ab12c0-0490-4804-ab4c-3a1e7416842c` (smoke raíz 307 / health 200 verificado al frenar). La base queda con la 0157 aplicada y el código publicado anterior, combinación compatible (el backfill solo creó filas con defaults; `create_hotel` y `publish_website_content` nuevos conservan firma y el código viejo los usa igual).

**Pendiente:** resolver el dato contaminado o la aserción (fuera de esta autorización: nada de SQL a mano ni anulaciones sin pedido) y recién ahí reintentar E2E/publicación con nueva autorización. Este registro va en rama de documentación con su PR.

## 2026-12-23 22:35 (-03:00) - Publicación de la 0157 aceptando la falla de comercio por dato del día (Worker `4e84d231…`) (8.407)

**Contexto:** el responsable confirmó en el mismo mensaje que el cargo de $ 20.250 era de pruebas nuestras de hoy, **aceptó la falla puntual de `comercio.spec` por ese motivo** y autorizó publicar ahora con `npm run deploy:cloudflare` desde master actualizado, verificando antes que no hubiera deploys ni migraciones ajenas y que desde la suite completa solo hubiera cambios de documentación (si no, frenar); sin anular ventas ni cambiar pruebas. Quedaron anotadas en BACKLOG sin arreglar: la dependencia de `comercio.spec` del día sin otras ventas (E.274) y la vista Celular del editor con textos al tamaño mínimo por `forceMobile` sin medición de ancho (E.275).

**Hecho comprobado:**
- **Chequeos previos (todos en verde):** diff `c2ed542..origin/master` = solo los 4 archivos de registro (`edbc07b`, documentación del freno); Worker vigente reconfirmado `43ab12c0-0490-4804-ab4c-3a1e7416842c` justo antes del deploy, sin deploys ajenos; migraciones: 155 registradas con última `0157` y **0 pendientes** (la 0155 sigue solo en el PR #282 sin mergear; la 0156 sigue en borrador en `docs/e242/`).
- **Deploy:** `npm run deploy:cloudflare` al primer intento (exit 0) desde `edbc07b`. **Worker nuevo: `4e84d231-631f-4e5b-8666-c367863343ec`** (Total Upload 16.004,43 KiB / gzip 3.310,73 KiB; Startup reportado 560 ms). Punto de vuelta: `43ab12c0-0490-4804-ab4c-3a1e7416842c`. Sin cambios de variables/secrets.
- **Smoke sin sesión:** raíz 307 a `/login`, `/h/demo-giraldilla` 200, `/login` 200, `/api/health` 200.
- **Efecto vigente:** publicado el código de la 0157 (migración ya aplicada en 8.406 + guardados con control de filas). Los hoteles nuevos ya nacen con su fila de `website_content` y los existentes quedaron completados por el backfill; guardar/publicar sin fila ahora devuelve error en vez de fingir éxito.

**Pendiente:** merge de este registro. Siguen abiertos sin tocar: PR #282 (0155, sin mergear ni aplicar) y el borrador 0156 de E.242; anotadas sin arreglar E.274 (aserción de comercio) y E.275 (vista Celular del editor).

## 2026-12-23 23:58 (-03:00) - Etapa 0 plantillas del huésped: «Reservar» ya no da 404 en subdominios (8.408)

**Contexto:** inicio del proyecto por etapas pedido por el responsable (pantallas del huésped con el estilo de la plantilla del sitio, editables en modo básico y libre como en VAR Store; diseños y reglas en `docs/diseno/plantillas-huesped/`, LEEME leído y láminas de Galería vistas). Esta entrega es **solo la Etapa 0**, en su rama y PR, **sin mergear ni publicar** y con freno al terminar para mostrar evidencia y esperar OK antes de la Etapa 1 (que exige propuesta previa de guardado sin migración).

**Hecho comprobado:**
- **Bug reproducido en producción (GET de solo lectura):** `https://lagiraldilla.tuhotel.app/h/lagiraldilla/reservar` → **404**; en cambio `/reservar` en el subdominio y `/h/lagiraldilla/reservar` en el apex → 200. Causa: el encabezado del sitio enlaza siempre a `/h/{slug}/reservar` (`h/[slug]/layout.tsx:124`, igual que las redirecciones post-envío) y `worker.ts:89` anteponía `/h/{slug}` sin mirar si la ruta ya lo traía → `/h/{slug}/h/{slug}/reservar`.
- **Arreglo (solo esto):** el prefijo se calcula con la función pura nueva `sitePathForSlug` en `worker-routing.ts` (no antepone si la ruta ya es `/h/{slug}` o empieza con `/h/{slug}/`; el corte es por segmento, un slug parecido no cuenta como propio) y `worker.ts` la usa al reescribir. Sin cambios de app, rutas ni reglas.
- **Prueba:** `tests/unit/worker-routing.test.ts` (3 casos: antepone a `/reservar` y `/`, no duplica en `/h/{slug}/reservar` ni en la raíz del slug, y el segmento parecido no se confunde). El worker bundlea limpio con esbuild (externo `cloudflare:workers`, como en el build real).

**Verificación:** typecheck 0, lint 0, `npm test` **610 unitarias + 479 de base**. E2E según D-336: **ninguna spec existente ejercita `worker.ts`** (la suite corre `next start`, que no pasa por el Worker de Cloudflare), así que no hay E2E local que cubra este enrutado; la verificación real será el smoke del subdominio tras una publicación autorizada. Queda declarado en el PR.

**Pendiente:** revisión de este PR (sin mergear ni publicar por pedido expreso) y OK del responsable para seguir con la Etapa 1 (propuesta de guardado del estilo/posiciones dentro del contenido del sitio, sin migración salvo aviso previo con SQL). Sin capturas de la corrección hasta publicar: la evidencia de esta etapa es la reproducción 404 en producción + la prueba unitaria.

## 2026-12-24 00:04 (-03:00) - Etapa 0 mergeada y publicada: «Reservar» abre en el subdominio (Worker `bb5f7fd1…`) (8.409)

**Contexto:** autorización expresa del responsable en el mismo mensaje para mergear el PR #287 y publicar desde master actualizado, verificando antes que el Worker vigente fuera `4e84d231-631f-4e5b-8666-c367863343ec` (si era otro, frenar), y probar después en `lagiraldilla.tuhotel.app` que «Reservar» abra la pantalla sin enviar ninguna solicitud. Sin escrituras en la base ni migraciones en esta secuencia.

**Hecho comprobado:**
- **Merge:** PR #287 mergeado (`88ba523`, CI verde sobre `16c21dc`); master actualizado a ese merge antes de publicar.
- **Worker previo reconfirmado** `4e84d231-631f-4e5b-8666-c367863343ec` (sin deploys ajenos) inmediatamente antes del deploy.
- **Deploy:** `npm run deploy:cloudflare` al primer intento (exit 0) desde master `88ba523`. **Worker nuevo: `bb5f7fd1-fa8e-4155-9f57-35d863d06991`** (Total Upload 16.004,70 KiB / gzip 3.311,13 KiB; Startup 645 ms). Punto de vuelta: `4e84d231-631f-4e5b-8666-c367863343ec`.
- **Prueba en el subdominio (solo GET, sin enviar solicitudes):** la home de `lagiraldilla.tuhotel.app` enlaza el encabezado a `/h/lagiraldilla/reservar` y esa ruta ahora responde **200** con la pantalla de reserva (formulario presente; antes 404). Smoke general: raíz 307 a `/login`, demo/login/health 200.

**Pendiente:** merge de este registro. Sigue la Etapa 1 con propuesta previa presentada al responsable y freno hasta su OK (ver propuesta en el informe: clave opcional validada dentro del JSON del contenido del sitio, borrador/publicado sin migración). El PR #282 (0155) sigue abierto sin mergear ni aplicar.

## 2026-12-24 01:01 (-03:00) - Etapa 1: estilo Galería en Reservar y Mi estadía, por partes (8.410)

**Contexto:** OK del responsable a la propuesta de guardado con cambios (un solo estilo en `guestScreens.style`; aplicar plantilla o primer arranque no puede borrar la clave; clave inválida se ignora sola sin dejar el sitio en blanco; al mostrar, obligatorias siempre y desconocidas ignoradas; lugar previsto para opciones de Etapa 2 sin programarlas). Rama `etapa1-galeria`, **sin mergear ni publicar**; freno al terminar con capturas y espera de OK antes de la Etapa 2.

**Hecho comprobado:**
- **Guardado sin migración:** clave opcional validada `guestScreens` (`version: 1`, `style` único para todas las pantallas, `screens` por pantalla con sus partes, `options` reservada para Etapa 2) en `src/lib/guest-screens.ts`, integrada al tipo y al esquema del contenido del sitio. Viaja en el JSON de `website_content.draft` y al publicar pasa entero a `published` (proponer/aprobar igual), así hereda permisos del servidor (`website.edit/publish`), autosave y conteo de filas de la 0157.
- **Robustez pedida:** `asContent` sanea la clave antes de validar el contenido (`stripInvalidGuestScreens`): inválida → se ignora solo esa clave y el sitio se muestra igual (nunca lienzo vacío); `preserveGuestScreens` en `applyTemplate` y en `finishStart`/`buildStartContent` del editor (lo nuevo manda solo si lo trae, p. ej. plantilla propia). Al guardar, el servidor rechaza partes desconocidas/duplicadas u obligatorias ocultas (`guestScreensSaveError` en `saveDraft`/`saveAndPublish`).
- **Reservar (solo Galería):** secciones armadas como partes (`hero`, buscador, categorías, resumen, formulario, pago-resumen/opciones/acciones y resultado de confirmación) renderizadas por el orden resuelto de `resolveGuestParts`. Piel Galería acotada a `.guest-galeria`: hero con foto de portada del sitio y el título existente, tarjetas rectas, botones del tema del hotel (accent/primary según acción — corrige los dos `bg-brand-800` fijos a color del hotel solo en Galería), WhatsApp post-envío en verde `#178a4a`, y resumen lateral oscuro solo en computadora (sin botones nuevos: los de envío/pago siguen siendo los del formulario). Sin estilo elegido, el DOM y las clases quedan como hoy.
- **Mi estadía (solo Galería):** mismas partes de chrome (`hero` con foto de portada sobre la franja existente, área de bloques configurados intacta en orden y páginas vía `PortalBlockView` con piel opcional, compartir, llegada, cuenta, WhatsApp siempre verde `#178a4a`). La vista previa del editor no pasa la piel: se ve como hoy.
- **Editor:** selector «Estilo de las pantallas» en el modal de Plantillas (Como hoy / Galería) que escribe solo `guestScreens.style` en el borrador actual (autosave existente; no recarga plantilla ni pierde el resto del borrador).
- **Pruebas:** unitarias nuevas de la clave (14 casos en `tests/unit/guest-screens.test.ts`: saneado sin dejar el sitio en blanco, preservación ante plantilla/arranque, resolución con obligatorias siempre y desconocidas ignoradas, validación de guardado y estilo único). Sin tocar specs E2E existentes.
- **Diferencias con las láminas (sin agregar funciones ni campos):** hoy no existe elección Seña/Total ni «Enviar solicitud sin pagar» antes del envío (la seña se calcula y se paga después del envío: no se agregó); el hero de Confirmación es solo foto (sin texto nuevo «Te esperamos»); el resumen de computadora no lleva botones Continuar/Pagar (los existentes están en el formulario); sin aviso de 30 minutos en ninguna pantalla.

**Verificación:** typecheck 0, lint 0, `npm test` **624 unitarias + 479 de base**; E2E de lo tocado una corrida (D-336): `public`, `room-price-web`, `rates-occupancy`, `promos`, `guest-checkin-portal`, `checkin-pass`, `guest-pin`, `guest-portal-content`, `guest-portal-pages`, `editor` = **36 passed**. Capturas locales con inyección temporaria revertida antes del commit (el hotel demo no tiene el estilo elegido en su contenido real): `g1-reservar-{celular,computadora}{,-arriba,-formulario}.png`, `g1-mi-estadia-{celular,computadora}.png` y `g1-editor-estilo.png` en `D:\Desktop\diseno-illustrator\capturas\`.

**Pendiente:** revisión de este PR (sin mergear ni publicar) y OK del responsable con las capturas antes de la Etapa 2 (edición básica: letras, bordes, foto, textos, mostrar/ocultar, guardar como plantilla y restablecer, más el arreglo de `forceMobile`/E.275).

## 2026-12-24 11:42 (-03:00) - Etapa 1 correcciones visuales contra las láminas (misma rama, sin publicar) (8.411)

**Contexto:** la Etapa 1 no fue aprobada todavía; el responsable pidió corregir solo lo visual en la misma rama (PR #289) comparando con `docs/diseno/plantillas-huesped/` (Galería celular/computadora y referencia HTML), sin tocar el guardado, sin agregar funciones y sin mergear ni publicar. Nada de escritura en la base remota ni migraciones en esta corrección (las capturas usaron inyección local temporaria con el tema de La Giraldilla, revertida antes del commit).

**Hecho comprobado:**
- **Colores:** botones principales con `--site-primary` (submit de formularios del huésped, Consultar y Elegir; ya no accent forzado por CSS); bloques oscuros (encabezado, resumen, PIN, cuenta, pie) con `--site-text`; `--site-accent` solo en totales y etiquetas sobre oscuro (total del resumen, código PIN, saldo, chip «Hasta N», segmento activo de la barra de pasos). Con el tema de La Giraldilla (primary `#ff5d3b`, accent `#ffb23f`, text `#0b1230`) verificado legible en capturas.
- **Encabezado y pie Galería:** en Reservar/Mi estadía el encabezado oscuro (nombre del hotel, idioma y barra de 4 pasos según la sección visible por scroll-spy/URL, sin cambiar lógica) reemplaza al común solo con el estilo elegido; pie oscuro con el WhatsApp del hotel cuando está cargado (si no, pie actual). En Mi estadía la franja ya no duplica nombre/idioma.
- **Portadas:** a todo el ancho con foto de portada del sitio y título de la lámina en ES/EN («Elegí tu lugar»/«Choose your place», «Te esperamos»/«We await you», claves nuevas de traducción), solo con Galería; en Confirmación solo se muestra su hero (sin duplicar el de Elegir).
- **Tarjetas de habitación:** foto con etiqueta «Hasta N» en accent sobre la foto (solo Galería), nombre, precio grande por noche, total de la estadía existente y botón «Elegir» (conserva «Seleccionar» sin estilo). Campos con la etiqueta adentro en buscador y formulario (guestName/email/phone/adultos/menores) solo en Galería, mismos `name`, placeholders y textos E2E.
- **Mi estadía:** PIN (pendiente y ya mostrado) y cuenta en bloques oscuros `--site-text` con el valor del PIN y el saldo en accent; Check-in con la misma tarjeta/títulos que el resto (CSS acotado a `#checkin`). Los bloques configurados, su orden y páginas no cambiaron.

**Verificación:** typecheck 0, lint 0, `npm test` **624+479**; E2E de lo tocado una corrida sobre el código final: `public`, `room-price-web`, `rates-occupancy`, `promos`, `guest-checkin-portal`, `checkin-pass`, `guest-pin`, `guest-portal-content`, `guest-portal-pages`, `editor` = **36 passed**. Capturas nuevas con tema La Giraldilla (inyección local revertida): `v2-reservar-{celular,computadora}-{elegir,datos,pago}.png`, `v2-confirmacion-{celular,computadora}.png`, `v2-mi-estadia-{celular,computadora}.png` en `D:\Desktop\diseno-illustrator\capturas\`.

**Pendiente:** revisión del PR #289 actualizado (sin mergear ni publicar) y OK del responsable con las capturas antes de la Etapa 2.

## 2026-12-24 12:20 (-03:00) - Etapa 1 ajustes visuales finos contra las láminas (misma rama, sin publicar) (8.412)

**Contexto:** ajustes pedidos por el responsable sobre la Etapa 1 todavía no aprobada (guardado intacto): paso real en la barra, Confirmación sin título/buscador con tarjeta de la lámina, portadas a todo el ancho pegadas al encabezado sin nombre repetido ni redondeos, Mi estadía sin barra de pasos, esquinas rectas parejas en botones de acción, y captura de Pago real al tocar «Pagar online» sin pagar. Sin mergear ni publicar; sin escrituras manuales en la remota (solo las acciones de la propia UI pedidas para la captura).

**Hecho comprobado:**
- **Barra de pasos:** el paso ya no retrocede (piso por URL: `code`→4, `category`→2) y el scroll-spy ahora re-observa los nodos nuevos tras cada navegación suave (`MutationObserver` en `GuestGaleriaHeader`): Datos marca 2, Pago 3 y Confirmación 4 en las capturas. En Mi estadía la barra ya no se dibuja.
- **Confirmación (solo Galería):** sin título «Reservar» ni buscador de fechas debajo; queda el enlace «Hacer otra reserva» y la tarjeta de la lámina (título «Solicitud enviada», resumen oscuro con total en accent, botones a todo el ancho: Pagar online, Consultar al hotel, Completar datos…). Sin Galería, la caja verde y el buscador quedan como hoy.
- **Portadas:** hero de Reservar y franja de Mi estadía a todo el ancho de pantalla (bleed `w-screen`) pegados al encabezado Galería, sin breadcrumb/nombre repetido arriba y sin esquinas redondeadas en Galería. Sin Galería, franja y hero como hoy.
- **Esquinas rectas parejas:** regla CSS acotada a `.guest-galeria` para `button`/`summary` (Elegir, Renovar mi código, Consultar al hotel y similares) sumada a las tarjetas ya rectas.
- **Pago real:** con el servidor local y los pagos activos solo en ese proceso, se envió una solicitud demo, se tocó «Pagar online» y Mercado Pago sandbox creó la preferencia y redirigió a su checkout (`sandbox.mercadopago.com.ar`), que respondió su página de error de acceso visible en la captura — no se pagó nada ni se cargaron datos de pago. Las capturas de datos/pago ahora son distintas (Datos muestra 2 pasos; Pago se capturó centrando la zona de pago del formulario).

**Verificación:** typecheck 0, lint 0, `npm test` **624+479**; E2E de lo tocado una corrida sobre el código final: las mismas 10 specs = **36 passed**. Capturas nuevas con tema La Giraldilla (inyección temporaria revertida): `v3-reservar-{celular,computadora}-{elegir,datos,pago}.png`, `v3-confirmacion-{celular,computadora}.png`, `v3-pagar-online-{celular,computadora}.png` y `v3-mi-estadia-{celular,computadora}.png`.

**Pendiente:** revisión del PR #289 actualizado (sin mergear ni publicar) y OK del responsable antes de la Etapa 2.

## 2026-12-24 12:46 (-03:00) - Etapa 1 ajustes finos solo computadora (misma rama, sin publicar) (8.413)

**Contexto:** ajustes pedidos por el responsable sobre la Etapa 1 todavía no aprobada, **solo computadora y solo con estilo Galería** (el celular aprobado no se toca): barra de pasos en el paso real, Confirmación sin título/buscador con tarjeta de la lámina, portadas de borde a borde pegadas al encabezado sin nombre repetido ni redondeos, Mi estadía sin barra de pasos, esquinas rectas parejas en botones de acción, y confirmación visual de títulos completos en 1366 y 1920 px abriendo cada captura antes de entregar. Sin mergear ni publicar; sin escrituras manuales en la remota (las capturas usaron inyección local temporaria con tema La Giraldilla, revertida antes del commit; la solicitud demo de las capturas de Confirmación/Mi estadía salió del propio flujo de envío de la captura).

**Hecho comprobado:**
- **Barra de pasos en el paso real:** la causa del «queda en 1» era doble — el `IntersectionObserver` observaba los nodos de la carga inicial y la navegación suave post-envío/elegir reemplazaba el DOM sin re-observar, y el piso por URL se perdía contra la primera entrada. Ahora: piso por URL (`code`→4, `category`→2) con `setStep(max)` (nunca retrocede) y `MutationObserver` que re-observa los nodos nuevos. Verificado en capturas: Elegir 1, Datos 2, Confirmación los 4 segmentos en accent. En Mi estadía la barra ya no se dibuja.
- **Confirmación (solo Galería):** sin título «Reservar» ni buscador de fechas (queda el enlace «Hacer otra reserva»), sin el aviso verde «Solicitud recibida» duplicado, y tarjeta de la lámina (título «Solicitud enviada», resumen oscuro `--site-text` con total en accent, botones a todo el ancho). Sin Galería, pantalla como hoy.
- **Portadas:** Reservar (Elegir y Confirmación) y la franja de Mi estadía se renderizan **fuera** del contenedor máximo, a todo el ancho de la ventana y pegadas al encabezado, con el título completo alineado al contenido (`max-w-6xl`/`max-w-2xl` interno) — se elimina el bleed con `left-1/2 w-screen -translate-x-1/2` bajo ancestro con `overflow-x-clip`, que recortaba el título («u lugar») y el saludo en escritorio. Sin nombre del hotel repetido arriba (sin breadcrumb en Galería; sin fila nombre/idioma en la franja) y sin esquinas redondeadas en Galería (el celular conserva el redondeo inferior aprobado de la franja).
- **Esquinas rectas parejas:** regla CSS acotada `.guest-galeria button/summary` a 4 px, sumada a Elegir/Cuenta/PIN ya rectos; Renovar mi código y Consultar al hotel quedan con el mismo radio que el resto solo en Galería.

**Verificación:** typecheck 0, lint 0, `npm test` **624+479**; E2E de lo tocado una corrida sobre el código final: las mismas 10 specs = **36 passed**. Capturas escritorio revisadas una por una (1366 y 1920 px, títulos completos y alineados): `v4-reservar-computadora{,1920}-{elegir,datos}.png`, `v4-confirmacion-{computadora,computadora1920,celular}.png`, `v4-mi-estadia-{computadora,computadora1920,celular}.png` en `D:\Desktop\diseno-illustrator\capturas\` (sin pantalla de Pago aparte, como se pidió: la zona de pago se ve dentro de Datos). Celular sin cambios visuales respecto de lo aprobado (mismas capturas v4 celular).

**Pendiente:** revisión del PR #289 actualizado (sin mergear ni publicar) y OK del responsable antes de la Etapa 2.

## 2026-12-24 13:04 (-03:00) - Etapa 1 últimos ajustes: ok acotado, Wi-Fi en su orden y portada alineada/recta (8.414)

**Contexto:** últimos ajustes pedidos por el responsable sobre la Etapa 1 todavía no aprobada, en la misma rama (PR #289) y solo con estilo Galería salvo el orden Wi-Fi; el guardado no cambia. Con todo en verde y CI en verde, este mensaje autoriza mergear el PR #289 (sin publicar).

**Hecho comprobado:**
- **Aviso `ok` acotado:** con Galería solo se oculta «Solicitud recibida.» **cuando ya se ve la tarjeta de confirmación** (`code` presente); «Pago recibido» y cualquier otro aviso se muestran siempre (`hideReservarOkAlert` en `guest-screens.ts`, con 3 pruebas unitarias nuevas).
- **Wi-Fi en su orden para todos:** la sección Wi-Fi heredada salió de `bloquesPart` a una parte propia `wifi` del catálogo, entre llegada y cuenta; sin estilo el orden vuelve a ser el de master (bloques → compartir → cómo llegar → Wi-Fi → consumos → WhatsApp), fijado por prueba del resolver.
- **Mi estadía escritorio alineada:** el título de la portada quedó alineado con el contenido (la franja Galería ya no suma su propio padding lateral al del contenedor interno); verificado en capturas 1366/1920 abriendo cada imagen (título y fechas completos).
- **Mi estadía celular recta:** la portada Galería perdió el `rounded-b-3xl` también en móvil (sin esquinas en ninguna vista, solo con Galería; sin estilo conserva su redondeo de hoy).
- **Solicitudes de prueba de las capturas en el hotel demo (sin borrar ni cancelar; quedan `pending` y vencen por su TTL de 24 h):** RG-001084, RG-001085, RG-001086, RG-001087 (ronda Pago real) y RG-001098, RG-001099, RG-001100 (última ronda), todas con email `qa-galeria-*@demo.local` y nombre «QA Galeria Captura», listadas por consulta de solo lectura.

**Verificación:** typecheck 0, lint 0, `npm test` **628+479**; E2E de Reservar y Mi estadía una corrida sobre el código final (public, room-price-web, rates-occupancy, promos, guest-checkin-portal, checkin-pass, guest-pin, guest-portal-content, guest-portal-pages) = **20 passed**. Capturas v5 locales (inyección temporaria revertida): confirmación computadora/celular y Mi estadía arriba/Wi-Fi.

**Pendiente:** merge del PR #289 a master con esta autorización condicionada a verde total (sin publicar); la Etapa 2 sigue a la espera de OK.

## 2026-12-24 13:23 (-03:00) - Sitio público sin marca al cargar, ancho máximo 1200 y escala celular del editor (8.415)

**Contexto:** tres arreglos pedidos por el responsable para **todos los hoteles**, en rama nueva desde master actualizado (`3c5d6a3`, con la Etapa 1 ya mergeada), **sin mergear ni publicar** y sin escrituras en la base remota. Documentación de Next leída antes de programar (`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/loading.md`).

**Hecho comprobado:**
- **Sin marca tuhotel al cargar en `/h/[slug]`:** `h/[slug]/loading.tsx` ahora no muestra nada (antes el logo animado `PantallaDeCarga`); la precarga del logo sale de esas páginas en las dos capas —hint del servidor en el layout raíz (gateado por las cabeceras `x-hotel-site`/`x-pathname` que pone el proxy, también por subdominio/dominio propio) y fetch cliente en `PrecargaDeCarga`— verificado por HTML local: 0 referencias a `tuhotel-carga` en `/h/demo-giraldilla` y 4 en `/login`. La barra fina `BarraDeNavegacion` usa en el sitio público el `--site-primary` del hotel (leído del contenedor del layout del hotel) y conserva el brand-500 en el panel. Panel y login sin cambios (su `loading.tsx` y precarga siguen).
- **Ancho máximo en computadora (`site-visual.tsx`):** el contenido de escritorio se acota a `min(1200, ancho del lienzo)` centrado (`desktopCanvasWidth` en `website-model.ts`), con el fondo del lienzo a todo el ancho en el contenedor externo y las letras en `cqw` escalando contra el contenedor acotado (`containerType` en el div limitado). La vista previa usa el mismo componente, así que se ve igual que el sitio; en celular el diseño no cambia (la rama móvil queda fuera del límite).
- **Vista Celular del editor (`forceMobile`):** el contenedor ya no queda sin ref — se mide como en un celular real (ancho de la vista previa de 390 px) y el efecto re-mide al cambiar de modo. Antes `boxWidth` quedaba en 0 y `compactFontPx` caía al mínimo de 13 px para todos los textos; verificado en captura del editor (título grande, subtítulo medio, pies chicos).
- **Pruebas:** unitarias nuevas `public-site-brand.test.ts` (detección de página/host público: apex `/h`, subdominio y dominio propio vs plataforma/localhost/workers.dev; ancho de escritorio 1200/lienzo).

**Verificación:** typecheck 0, lint 0, `npm test` **632+479**; E2E de lo tocado una corrida (D-336): `public`, `editor`, `guest-portal-pages`, `guest-checkin-portal` = **27 passed**. Capturas locales a 1366/1920 (contenido a 1200 centrado con fondo a todo el ancho) y celular + vista Celular del editor, en `D:\Desktop\diseno-illustrator\capturas\s1-*.png`, abiertas y revisadas antes de entregar. Sin solicitudes nuevas creadas para las capturas (solo GET y editor con sesión demo).

**Pendiente:** revisión de este PR (sin mergear ni publicar por pedido expreso). La Etapa 2 de plantillas sigue a la espera de OK (E.276).

## 2026-12-24 13:35 (-03:00) - Escritorio: imágenes y formas que tocan un borde se extienden a la ventana (8.416)

**Contexto:** complemento del punto 2 de la rama (PR #290) pedido por el responsable: en computadora, las formas rectangulares y las imágenes sin giro que tocan un borde del lienzo se extienden hasta el borde de la ventana de ese lado (ambos si tocan los dos), sin cambiar posición ni alto y sin deformar imágenes (`fit` intacto). Solo con el ancho máximo de escritorio ya aplicado; el celular y el lienzo del editor no cambian, y la vista previa se ve igual que el sitio (mismo componente). Sin mergear ni publicar.

**Hecho comprobado:**
- **Cálculo puro y medido:** `desktopEdgeBleed` en `website-model.ts` recibe el ancho **medido** del contenedor (`boxWidth`, que excluye la barra de desplazamiento; nada de `100vw`), el ancho del lienzo y la geometría del objeto. Devuelve la extensión en px hacia cada lado: `max(0, (contenedor − min(1200, lienzo)) / 2)` solo hacia el/los borde(s) tocado(s) (tolerancia de medio píxel de lienzo), 0 si hay giro o si el contenedor aún no se midió.
- **Aplicación acotada:** en `site-visual.tsx` el bleed se calcula solo para `image` y `shape` rectangulares sin giro; textos, botones, widget de reserva, carruseles, videos y todo objeto que no toca el borde quedan dentro de los 1200 px como hasta ahora, conservando el orden de capas (mismo wrapper absoluto, solo cambian `left`/`width` en px cuando hay extensión; `top`/`height` intactos). El recorte anti-desborde pasa al contenedor externo de ancho completo, así que no aparece barra horizontal (verificado en captura: `scrollWidth == innerWidth` en 1366, 1920 y celular).
- **Pruebas:** 6 casos nuevos de la función pura (ambos bordes, solo izquierdo, solo derecho, ninguno, girado, ventana menor que 1200 y sin medición) en `public-site-brand.test.ts`.

**Verificación:** typecheck 0, lint 0, `npm test` **638+479**; E2E pedidas una corrida (`public` + `editor`) = **24 passed**. Capturas escritorio 1366/1920 y celular revisadas una por una (`s2-home-*.png`): la franja oscura de portada llega de borde a borde y su texto queda dentro de los 1200 alineado con el contenido; las fotos interiores no se estiraron.

**Pendiente:** revisión del PR #290 actualizado (sin mergear ni publicar).

## 2026-12-24 14:16 (-03:00) - Publicación del sitio público sin marca, ancho 1200 y escala Celular (Worker `1a1f4ddf…`) (8.417)

**Contexto:** autorización expresa del responsable en el mismo mensaje para mergear el PR #290 y publicar desde master actualizado, sin migraciones ni escrituras en la base, confirmando antes el Worker vigente y sin correr la suite completa (sin migraciones ni cambios de lógica de login/permisos/cobros/reservas). Solo se verificó mirando, sin enviar solicitudes.

**Hecho comprobado:**
- **Merge:** PR #290 mergeado (`f0c7b29`, CI verde sobre `bc9bf4d`).
- **Puertas sobre master:** typecheck 0, lint 0, `npm test` **638+479**.
- **Pre-chequeos justo antes de publicar:** migraciones — 155 registradas, última `0157`, **0 pendientes** (consulta de solo lectura contra `schema_migrations`; la 0155 sigue solo en el PR #282 y la 0156 en borrador); Worker vigente reconfirmado `bb5f7fd1-fa8e-4155-9f57-35d863d06991` (el último publicado en la Etapa 0), sin deploys ajenos.
- **Deploy:** `npm run deploy:cloudflare` al primer intento (exit 0) desde `f0c7b29`. **Worker nuevo: `1a1f4ddf-d284-4141-a396-2d65ff4dc62b`** (Total Upload 14.883,85 KiB / gzip 3.087,54 KiB; Startup 262 ms). Punto de vuelta: `bb5f7fd1-fa8e-4155-9f57-35d863d06991`.
- **Comprobación posterior (solo lectura, sin enviar solicitudes):** `tuhotel.app/login` carga bien (200, formulario); `lagiraldilla.tuhotel.app` abre (200), **sin pedidos del logo tuhotel** al cargar (0 requests a `tuhotel-carga`) y **sin desplazamiento horizontal** (`scrollWidth == innerWidth`); `lagiraldilla.tuhotel.app/h/lagiraldilla/reservar` abre (200, con el paso de la Etapa 0 intacto); el demo en Reservar se ve como antes (encabezado común, botones «Seleccionar», sin pasos de Galería: no tiene Galería elegida). Capturas `pub-{login,subdominio,subdominio-reservar,demo-reservar}.png` revisadas.

**Pendiente:** merge de este registro. La Etapa 2 de plantillas sigue a la espera de OK (E.276); el PR #282 (0155) sigue abierto sin mergear ni aplicar.

## 2026-12-24 14:44 (-03:00) - Pie sin «datos ficticios» salvo el demo y estado sin habitaciones en Reservar (8.418)

**Contexto:** cambio chico pedido y autorizado por el responsable (mergear si queda en verde y publicar; sin base remota ni migraciones; sin tocar `APP_ENV`, que sigue en staging para pagos y otros chequeos), en rama nueva desde master actualizado.

**Hecho comprobado:**
- **Pie público:** los dos pies del layout del hotel (común y Galería) dicen `{hotel} · © {año}` vía `hotelFooterLine` (`website-model.ts`); el aviso «datos ficticios de demostración» queda solo cuando el slug es `demo-giraldilla`. La vista previa (`preview-client.tsx`, con `hotelSlug` nuevo desde su página) aplica el mismo criterio sumando «vista previa». Sin cambios en el resto del pie (link de privacidad intacto).
- **Reservar sin habitaciones publicadas:** si buscó fechas y el hotel no tiene categorías para mostrar, en lugar del título vacío se ve «Todavía no hay habitaciones para reservar online. Escribinos y te ayudamos.» (`sinHabitaciones` ES/EN) y los contactos cargados del hotel (WhatsApp/teléfono/email, solo los que tiene), con y sin estilo Galería. No se agregaron funciones ni campos nuevos.
- **Pruebas:** unitarias del pie por slug/modo vista previa y del estado vacío (mensaje + solo contactos cargados; sin contactos, solo el mensaje) en `public-site-brand.test.ts`.

**Verificación:** typecheck 0, lint 0, `npm test` **643+479**; E2E `public` una corrida = **8 passed**.

**Pendiente:** merge de este PR si CI queda verde (autorizado en el pedido) y publicación con chequeos previos (0 migraciones pendientes y Worker `1a1f4ddf…` vigente como punto de vuelta; si es otro, frenar).

## 2026-12-24 14:48 (-03:00) - Publicación pie sin datos ficticios y sin habitaciones en Reservar (Worker `58dd76dc…`) (8.419)

**Contexto:** merge y publicación autorizados por el responsable en el mismo mensaje, condicionados a verde total y CI en verde; sin escrituras en la base ni migraciones aplicadas en esta secuencia.

**Hecho comprobado:**
- **Merge:** PR #292 mergeado (`a2fa49b`) con CI verde; puertas en la rama ya verificadas en 8.418 (typecheck/lint 0, `npm test` 643+479, E2E `public` 8 passed).
- **Chequeos previos a publicar:** migraciones — 155 registradas, última `0157`, **0 pendientes** (consulta de solo lectura); Worker vigente reconfirmado `1a1f4ddf-d284-4141-a396-2d65ff4dc62b` sin deploys ajenos.
- **Deploy:** `npm run deploy:cloudflare` al primer intento (exit 0) desde master `a2fa49b`. **Worker nuevo: `58dd76dc-7b97-4932-b5d4-f26299b7be81`** (Total Upload 14.886,25 KiB / gzip 3.088,12 KiB; Startup 235 ms). Punto de vuelta: `1a1f4ddf-d284-4141-a396-2d65ff4dc62b`.
- **Comprobación posterior (solo lectura):** en `lagiraldilla.tuhotel.app` y en su pantalla de Reservar el pie dice «© 2026» **sin** «datos ficticios» (0 coincidencias); en el demo el aviso sigue presente. Salud del sitio: raíz 307, health 200.

**Pendiente:** merge de este registro. El PR #282 (0155) sigue abierto sin mergear ni aplicar; la Etapa 2 de plantillas sigue a la espera de OK (E.276).

## 2026-12-24 15:08 (-03:00) - Pie unificado, página de Términos y textos de aceptación en Reservar; Botón de arrepentimiento solo propuesto (8.420)

**Contexto:** pedido del responsable en dos partes, en rama nueva desde master `49be709`: Parte A programada y verificada; Parte B (Botón de arrepentimiento) solo propuesta, sin implementar. Sin escribir en la base remota, sin aplicar migraciones (la 0158 queda solo como archivo en la rama) y sin publicar. Capturas locales con inyección temporaria revertida antes del commit (pie y estado sin habitaciones en computadora/celular + Términos + apartado en Configuración).

**Hecho comprobado (Parte A):**
- **Pie único** en el layout del sitio (con y sin Galería, mismo `footerInfo`): `{hotel} · © {año}` (aviso de demo solo en `demo-giraldilla`), dirección legal si está cargada, «Consultas y reclamos» con el email legal o de contacto cargado, y enlaces a **Política de privacidad** y **Términos y condiciones** solo cuando la página correspondiente está completa. Sin enlace al Botón de arrepentimiento (Parte B sin implementar: no se muestra un enlace que no funciona).
- **Página `/terminos`** ES/EN (`legal-terms-template.ts`, misma idea que la plantilla de privacidad): datos del hotel (legales), reservas y pago según configuración cargada (solicitud pendiente hasta confirmar, seña %/mínimo si está configurada, horarios de ingreso/salida si están cargados) y los textos del hotel (cancelación, menores, mascotas, normas; cada uno en el idioma pedido o en el otro si falta). **404** si faltan los datos legales completos o la cancelación; lo no cargado no se muestra ni se inventa.
- **Configuración:** apartado «Términos y condiciones» junto a Datos legales, con aviso de qué falta (datos legales + cancelación) y resumen en el índice; guarda vía RPC nueva `set_hotel_terms_texts` (migración **0158 escrita, sin aplicar**), revisada con el mismo permiso que los datos legales (`settings.manage` o admin global, auditada, tope de 4.000 caracteres por texto).
- **Reservar:** el texto de aceptación va antes de enviar (dentro del formulario, con y sin Galería) enlazando a Términos y/o Privacidad solo si esas páginas existen.
- **Pruebas:** unitarias del mínimo de publicación y de las secciones (ES/EN, omisión de lo no cargado, seña/horarios) y de base de la RPC 0158 (guarda + audita, permiso `settings.manage`, largo máximo).

**Parte B (solo propuesta):** `docs/31_PROPUESTA_BOTON_ARREPENTIMIENTO.md` con el marco verificado en el Boletín Oficial (Disposición 954/2025 arts. 1, 2 inc. c, 3 y 5; Disposición 3/2026 art. 1: verificación de identidad razonable permitida), el diseño (sin cuenta, código de reserva + un contacto, respuesta siempre igual sin confirmar existencia, registro con código `ARR-…`, límite de intentos, aviso al hotel, resolución humana sin cancelación ni devolución automáticas) y el **borrador SQL** de la futura 0159. **Sí hace falta migración.** Nada aplicado.

**Verificación:** typecheck 0, lint 0, `npm test` **645 + 482**; E2E de lo tocado una vez (`public` + `settings`) = **9 passed**. Sin solicitudes demo creadas por capturas.

**Pendiente:** revisión del PR con capturas; merge, aplicación de la 0158 y publicación quedan a autorización aparte. El PR #282 (0155) sigue abierto sin mergear ni aplicar; la Etapa 2 de plantillas sigue a la espera de OK (E.276).

## 2026-12-24 15:30 (-03:00) - Correcciones de la Parte A en el PR #294 y capturas de Términos reconfirmadas (8.421)

**Contexto:** correcciones pedidas por el responsable sobre la misma rama, antes de la secuencia autorizada de publicación (respaldo, 0158, merge, deploy).

**Hecho comprobado:**
- **Saltos de línea en Términos:** los párrafos cargados por el hotel se renderizan con `whitespace-pre-line` (se respetan los saltos del textarea sin convertirlos en párrafos nuevos).
- **Enlaces legales en Reservar:** Términos y Privacidad abren en otra pestaña (`target=_blank` + `rel=noopener noreferrer`) para no perder lo escrito en el formulario.
- **Pie:** «Consultas y reclamos · Administración: …» con el email legal/de contacto; sin email, el teléfono cargado (`tel:`) o el WhatsApp cargado (`wa.me`).
- **Capturas nuevas:** las anteriores de `/terminos` daban 404 porque al demo le faltaban los datos legales que exige la página; se recapturó con datos inventados **solo en local** e inyección temporaria ya revertida. Confirmado visualmente: página completa en ES (computadora) y EN (celular), con la cancelación y las normas en líneas separadas y el pie nuevo («Administración» + ambos enlaces legales). Archivos: `p1-terminos-{computadora,celular}.png`, `p1-terminos-en-{computadora,celular}.png`, `p1-pie-{computadora,celular}.png`.

**Verificación:** typecheck 0, lint 0, `npm test` 645+482; E2E `public` + `settings` una vez = 9 passed. Sin textos cargados en ningún hotel y sin reservas demo creadas por capturas.

**Pendiente:** secuencia autorizada en este orden — respaldo nuevo, confirmar que la única pendiente es la 0158, aplicarla, mergear el PR #294, confirmar el Worker `58dd76dc…` vigente y publicar; si algo no coincide, frenar.

## 2026-12-24 15:23 (-03:00) - Publicación Parte A: pie unificado, Términos y aceptación en Reservar (Worker `18f259c5…`) (8.422)

**Contexto:** secuencia autorizada por el responsable en el mismo mensaje, en ese orden y frenando si algo no coincidía: respaldo nuevo → confirmar pendiente única → aplicar solo la 0158 → merge → confirmar Worker vigente → publicar → comprobar solo mirando. Sin cargar textos en ningún hotel.

**Hecho comprobado:**
- **Respaldo:** `npm run db:backup` (exit 0), `tuhotel-20261224-151932.dump` (1,66 MB).
- **Pendientes:** 155 registradas, última `0157`, **única pendiente `0158_set_hotel_terms_texts.sql`** (consulta de solo lectura).
- **Aplicación:** `npm run db:migrate` aplicó solo la 0158, tal cual está en el PR. Ninguna otra migración aplicada en esta secuencia (la 0155 sigue solo en el PR #282 abierto).
- **Merge:** PR #294 mergeado (`e87e24f`) con CI verde sobre `a9a77e2`; puertas en la rama ya verificadas en 8.421.
- **Worker previo reconfirmado:** `58dd76dc-7b97-4932-b5d4-f26299b7be81` (100 %) justo antes de publicar, sin deploys ajenos.
- **Deploy:** `npm run deploy:cloudflare` al primer intento (exit 0) desde `e87e24f`. **Worker nuevo: `18f259c5-7aee-4610-91bc-cdd723454a88`** (Upload 14.913,19 KiB / gzip 3.092,74 KiB; Startup 326 ms). Punto de vuelta: `58dd76dc-7b97-4932-b5d4-f26299b7be81`.
- **Comprobación posterior (solo lectura, GET):** `lagiraldilla.tuhotel.app` y su Reservar responden 200 con el pie «© 2026», **sin** «datos ficticios» y con la línea «Consultas y reclamos · Administración: …» (2 coincidencias en cada página). Salud: raíz 307, health 200. La Giraldilla quedó sin textos de Términos cargados (no se cargó nada en ningún hotel): su página `/terminos` seguirá en 404 y sin enlace hasta que el hotel complete legales + cancelación.

**Pendiente:** merge de este registro. La Parte B (Botón de arrepentimiento) sigue solo como propuesta en el PR #294 (`docs/31_…`) hasta su programación autorizada; el PR #282 (0155) sigue abierto sin mergear ni aplicar.

## 2026-12-24 15:32 (-03:00) - Parte B programada en rama: Botón de arrepentimiento con migración 0159 escrita sin aplicar (8.423)

**Contexto:** programación autorizada por el responsable en otra rama desde master actualizado (`d758939`, ya con la Parte A publicada), con cambios sobre el borrador de `docs/31_…`. **Sin aplicar la 0159, sin mergear y sin publicar.** Sin emails (solo panel) y sin efecto sobre reservas ni dinero.

**Hecho comprobado:**
- **Migración 0159** (`supabase/migrations/0159_boton_arrepentimiento.sql`, solo en esta rama): tablas `withdrawal_requests` y `withdrawal_attempt_counters` con RLS y `revoke` total para public/anon/authenticated/service_role (solo lectura RLS `bookings.view` para el hotel). `submit_withdrawal_request` se otorga **solo a service_role** —la llama el servidor con la IP en HMAC como en 0154—; valida hotel existente, `status='active'` y `published=true`; límite **atómico** estilo `consume_public_attempt` (upsert por clave+ventana, **10/h por IP+hotel**, sin bloquear el código); registra **todo** pedido válido (si no coincide guarda el código escrito); código `ARR-` + 10 hex aleatorios (no correlativo); devuelve **solo** el código (misma respuesta exista o no la reserva); avisos al panel **agrupados** en `notifications` (uno vigente por reserva coincidente y uno «Sin coincidencia» por hotel en 24 h). `resolve_withdrawal_request` (`authenticated`, permiso `bookings.manage` o admin global, con auditoría) solo cambia estado y nota; sin borrado.
- **Página pública** `/h/[slug]/arrepentimiento` ES/EN sin cuenta: código de reserva + un contacto (email o teléfono); confirmación siempre igual con el código ARR y el contacto cargado del hotel; aclara que enviar no cancela solo. Ubicación: **línea fina sobre el encabezado** en todas las pantallas (también celular, aunque falten datos legales) y enlace en el pie.
- **Panel:** sección «Arrepentimientos» (sidebar, `bookings.view`; resuelve con `bookings.manage`) que lista pedidos con código/reserva o «No encontramos la reserva: revisalo», contacto, **cuánto falta para las 24 h del art. 5** y si se pidió con **más o menos de 24 h** de anticipación al ingreso (sin rechazarlo por eso). Grupo «Arrepentimientos» en Avisos. Helpers de plazos en `src/lib/withdrawal.ts`.
- **Pruebas:** de base `withdrawal_requests.test.ts` (14): permisos (anon/authenticated no ejecutan ni insertan; service_role inserta solo vía RPC), aislamiento entre hoteles (lectura y resolución), límite atómico (10/h por IP; otra IP sigue; el código no se bloquea), respuesta uniforme `ARR-…` exista o no la reserva, hotel sin publicar no registra, resolución con auditoría y avisos agrupados. Unitarias de plazos/contacto (5).
- **Capturas locales** (sin aplicar la 0159 en remoto; el panel muestra su estado preparatorio hasta la publicación de base): `p2-inicio-barra-{computadora,celular}.png`, `p2-arrepentimiento-{computadora,celular}.png`, `p2-arrepentimiento-ok-{computadora,celular}.png`, `p2-panel-arrepentimientos.png`. La pantalla de confirmación capturada es la misma ruta de redirect posterior al envío; el envío real recién funcionará al aplicar la 0159. Sin reservas demo creadas.

**Verificación:** typecheck 0, lint 0, `npm test` **650 + 496**. E2E no corrida a propósito: ejercitan el servidor contra la base compartida, y la 0159 no está aplicada ahí (las pruebas de base locales con la 0159 aplicada en la base efímera cubren permisos, aislamiento, límite y respuesta uniforme).

**Pendiente:** revisión del PR con el SQL final y las capturas. Merge, aplicación de la 0159 y publicación quedan a autorización aparte (en ese orden: respaldo, confirmar pendiente única, aplicar, merge, Worker vigente, deploy, chequeo leyendo). El PR #282 (0155) sigue abierto sin mergear ni aplicar.

## 2026-12-24 15:42 (-03:00) - Correcciones de la Parte B en el PR #296 (8.424)

**Contexto:** correcciones pedidas por el responsable sobre la misma rama, antes de la secuencia autorizada de publicación (respaldo → solo 0159 → merge → deploy → chequeos → un pedido de prueba demo).

**Hecho comprobado:**
- **Anticipación con zona del hotel:** `withdrawalAnticipation` calcula el ingreso con `guest_checkin_time` (o 00:00 locales si falta) en la zona horaria del hotel (`zonedWallTimeToUtcMs` con `Intl`, doble pasada por bordes de horario de verano), no con medianoche UTC. Pruebas de borde nuevas: 24 h exactas y 24 h + 1 s, pedido a las 23:00 locales, sin hora configurada y otra zona (Pacific/Auckland).
- **Línea superior:** fondo `var(--site-text)` con letra blanca (se lee con cualquier color principal del hotel, en vez de `--site-primary`).
- **Sin ítem en el menú lateral:** se quitó «Arrepentimientos» del sidebar; el acceso queda como enlace en **Reservas** con la cantidad sin resolver (`(N sin resolver)`), mismos permisos (`bookings.view` para ver; el panel resuelve con `bookings.manage`), y el aviso de **Avisos** enlaza ahí («Ver en Reservas», con `hotel_id` sumado a la consulta de notificaciones). La cuenta en Reservas tolera la tabla ausente (pre-0159 la consulta falla y el enlace se muestra sin conteo; la pantalla funciona igual, verificado por E2E).
- **Panel:** estados de la reserva en español (mismos rótulos que Reservas), fechas en formato argentino (check-in `dd/mm/aaaa`; pedido con fecha/hora locales del hotel) y el plazo de 24 h (art. 5) **solo** en pedidos «Recibido» o «En revisión».
- **SQL (único cambio permitido):** el `grant select` de `withdrawal_requests` pasa a ser por columnas **sin `ip_key`** (un solo hunk contra el commit del PR, verificado por diff antes de aplicar); prueba de base nueva: el hotel lee `registration_code` pero `select ip_key` da 42501.

**Verificación:** typecheck 0, lint 0, `npm test` **654 + 497**; E2E `public` + Reservas (`bookings-tabs`) una vez = **9 passed**.

**Pendiente:** secuencia autorizada — respaldo nuevo, confirmar pendiente única 0159 con el SQL del PR más el grant del punto 5, aplicar solo la 0159, mergear el PR #296, confirmar Worker `18f259c5…` y publicar; comprobar el botón (computadora y celular) y un único pedido de prueba demo (`QA-PRUEBA`), marcado «Resuelto» con nota «Prueba». Si algo falla tras publicar, rollback al Worker anterior.

## 2026-12-24 15:48 (-03:00) - Publicación Parte B: Botón de arrepentimiento (Worker `83f302e1…`) y pedido de prueba demo (8.425)

**Contexto:** secuencia autorizada por el responsable en el mismo mensaje (a–g), frenando si algo no coincidía; si fallaba tras publicar, rollback al Worker anterior. Sin pedidos en La Giraldilla.

**Hecho comprobado:**
- **Respaldo (a):** `npm run db:backup` (exit 0), `tuhotel-20261224-154343.dump`.
- **Pendiente y SQL (b):** 156 registradas, última `0158`; **única pendiente `0159_boton_arrepentimiento.sql`**. Diff del archivo contra el commit original del PR (`ee25a7d`): un solo hunk, el `grant select` por columnas sin `ip_key` del punto 5. Sin otras diferencias.
- **Aplicación (c):** `npm run db:migrate` aplicó **solo la 0159**. Ninguna otra migración en esta secuencia (la 0155 sigue solo en el PR #282 abierto).
- **Merge (d):** PR #296 mergeado (`7074dfb`) con CI verde sobre `db690cf`; puertas en la rama ya verificadas en 8.424.
- **Worker previo y deploy (e):** vigente reconfirmado `18f259c5-7aee-4610-91bc-cdd723454a88` (100 %) justo antes de publicar, sin deploys ajenos. `npm run deploy:cloudflare` al primer intento (exit 0) desde `7074dfb`. **Worker nuevo: `83f302e1-de19-42a0-ad95-3b0bdf892a73`** (Upload 14.965,33 KiB / gzip 3.102,16 KiB; Startup 426 ms). Punto de vuelta: `18f259c5-7aee-4610-91bc-cdd723454a88`.
- **Comprobación en lagiraldilla.tuhotel.app (f, solo lectura):** en computadora (1366) y celular (390) la línea fina superior muestra «Botón de arrepentimiento» (y=4, visible al entrar), hay 2 enlaces en la página (barra + pie) y al hacer clic abre `/arrepentimiento` con el formulario. Capturas `p3-inicio-barra-*`, `p3-pie-*`, `p3-arrepentimiento-*`. Salud: raíz 307, health 200. Sin necesidad de rollback.
- **Pedido de prueba único (g):** en el hotel demo, código inventado `QA-PRUEBA` + `qa@demo.local`, **un solo envío**: devolvió `ARR-B749F008D7`; en el panel apareció como «Código escrito: QA-PRUEBA — No encontramos la reserva: revisalo» (estado Recibido, plazo de 24 h visible) y se marcó **Resuelto** con nota «Prueba» (el plazo dejó de mostrarse al resolverse). Capturas `p3-prueba-confirmacion.png` y `p3-panel-prueba.png`. Ningún pedido en La Giraldilla.

**Pendiente:** merge de este registro. El PR #282 (0155) sigue abierto sin mergear ni aplicar; la Etapa 2 de plantillas sigue a la espera de OK (E.276).

## 2026-12-24 16:05 (-03:00) - Pantalla Inicio del panel en la rama (asistente conservado en ?paso=) (8.426)

**Contexto:** pedido del responsable en rama nueva desde master `45bd228`, sin escribir en la base remota, sin migraciones y sin publicar (la tarea no la autoriza). Sin migración: no hizo falta.

**Hecho comprobado:**
- **Destino e Inicio:** `/dashboard/[hotelId]/inicio` ahora es la pantalla principal; el asistente de 4 pasos se conserva en la misma dirección (`?paso=1..4`, o solo si está pendiente y la persona administra la configuración) y sigue bloqueando publicar/reservar igual que hoy (lo garantiza la base). `inicioDestination` está probado en unitarias. Al entrar (un hotel o eligiendo en la lista) se llega a Inicio en lugar de Calendario, salvo asistente pendiente que sigue como hoy. El cierre del asistente ahora vuelve a Inicio (antes Calendario).
- **Menú:** «Inicio» primero, arriba de los grupos, con icono de casa, en escritorio y en el menú móvil; lo ven todas las personas con acceso al hotel (sin chequeo de módulo). Cambiar de hotel también aterriza en Inicio.
- **Arriba:** «Hola, {nombre}», nombre del hotel y «Sitio publicado/sin publicar».
- **«Dejá tu hotel listo»:** barra y «X de Y» calculados con datos reales, faltantes primero, botón «Ir ›» al lugar exacto —contacto con WhatsApp `+54 9…`, datos legales, habitaciones activas con precio, fotos, términos + cancelación, Mercado Pago conectado (`payment_account_status.has_token`), sitio publicado—. Cada persona ve solo los puntos que su permiso le deja resolver (`settings.manage`, `rooms.edit`, `website.publish`); lo que no se pudo consultar no se muestra ni como listo ni como faltante. Con todo listo, «Tu hotel está listo». «Ocultar» pliega y se recuerda en el navegador (localStorage), con botón para volver a mostrar.
- **Números de hoy** (zona del hotel): llegan/salen/ocupación con los mismos cálculos que Recepción (`classifyReceptionBooking` + `currentLines` + habitaciones activas) y solicitudes pendientes como Reservas (conteo `pending`), cada uno con enlace a su lista filtrada. Sin permiso del bloque, no se consulta ni se muestra; sin importes nuevos.
- **Últimos movimientos:** 8 avisos más recientes del hotel con enlace (solicitud web → Reservas pendientes; arrepentimiento → su panel; limpieza → Limpieza; resto → Avisos); sin movimientos, texto corto.
- **Accesos rápidos por permiso:** nueva reserva (`bookings.create`), calendario (`bookings.view`), ver mi sitio (subdominio del hotel) y editar mi sitio (`website.edit`).
- **Rendimiento/aislamiento:** consultas acotadas y en paralelo (`Promise.all` + límites); cada bloque captura su error y se omite sin afectar al resto. Estilo del panel actual (tokens de Inicio), botones de 44 px en celular.
- **Pruebas:** unitarias del cálculo (orden faltantes-primero, `null` omitido, filtro por permiso, WhatsApp internacional) y del destino conversor/asistente. E2E actualizadas las que esperaban Calendario al entrar (`panel`, `sidebar` —umbrales al desplazamiento real de la columna centrada—, `admin`, `iphone-filas`, `onboarding`).

**Capturas (computadora/celular):** `inicio-faltan-*` (demo real: 3 de 7), `inicio-listo-*` (checklist forzado en local solo para la captura, inyección revertida: «Tu hotel está listo») e `inicio-recepcion-*` (permisos acotados en local solo para la captura, revertido: sin checklist ni accesos de administración; en este entorno no están las credenciales `E2E_RECEPTION_*`, el login real de recepción lo cubre `panel.spec` en CI). Sin reservas ni solicitudes creadas.

**Verificación:** typecheck 0, lint 0, `npm test` **663 + 497**; E2E de lo tocado una vez (`panel`, `sidebar`, `onboarding`, `admin`, `iphone-filas`): **8 passed + 1 skipped** en la primera corrida y, tras ajustar los umbrales del marcador de `sidebar`, **2 passed** en su re-corrida. Suite completa no corrida (no hizo falta).

**Pendiente:** revisión del PR con capturas; merge y publicación a autorización aparte. Anotado para después del editor nuevo (E.282, sin programar). El PR #282 (0155) sigue abierto sin mergear ni aplicar; la Etapa 2 de plantillas sigue a la espera de OK (E.276).

## 2026-12-24 16:34 (-03:00) - Ajustes de Inicio antes de publicar (8.427)

**Contexto:** ajustes pedidos por el responsable sobre la misma rama del PR #298, con merge y publicación autorizados en el mismo mensaje si todo queda en verde y se confirman 0 migraciones pendientes y Worker `83f302e1…` vigente.

**Hecho comprobado:**
- **Precios con error explícito:** nueva `getRoomPricesOrNull` (devuelve `null` si la RPC falla); Inicio la usa y, ante error, el punto de habitaciones con precio no se muestra. `getRoomPrices` conserva su comportamiento histórico (mapa vacío) para las demás pantallas. Prueba: error → `null` en la estricta y mapa vacío en la histórica.
- **«Ocultar» por hotel:** la clave de localStorage incluye el `hotelId` (`tuhotel-inicio-checklist-oculta-{hotelId}`); verificado en capturas (ocultar + recargar sigue oculto en desktop y celular).
- **WhatsApp:** argentinos exigen `+54 9` + 10 dígitos (el `+` es obligatorio); otros países se aceptan en formato internacional (`+` y 8–15 dígitos). Pruebas de ambos casos y rechazos.
- **Textos y verbos:** «Corregí el WhatsApp: tiene que empezar con +54 9» → Corregir (vacío: «Cargá el WhatsApp del hotel» → Cargar); «Completá los datos legales» → Completar; «Cargá habitaciones con precio» → Cargar; «Sumá fotos a las habitaciones» → Sumar; «Escribí la política de cancelación» → Escribir; «Conectá Mercado Pago» → Conectar; «Publicá tu sitio» → Publicar.
- **Orden:** saludo → checklist → números de hoy → accesos rápidos → últimos movimientos. En accesos, solo «Nueva reserva» con fondo lleno; el resto con borde.
- **Movimientos agrupados:** consecutivos del mismo tipo y día en una fila («23 solicitudes de reserva nuevas»), hora «hoy 15:20»/«ayer 18:05»/fecha, máximo 6 filas, sin truncar el texto en celular. Pruebas de agrupación, corte por tipo/día y hora por zona del hotel.
- **«Ver mi sitio»:** solo si el sitio está publicado, con el dominio propio verificado si el hotel lo tiene (`hotel_domains kind=custom`); si no, el subdominio `{slug}.tuhotel.app`.
- **Fondo parejo:** `body:has(.inicio-scope)` pinta el fondo crema en toda la ventana (antes se veía la franja general a los costados del contenedor `max-w-6xl`).

**Capturas:** `inicio2-{computadora,celular}.png` e `inicio2-oculta-*.png` locales revisadas (orden, verbos, agrupación, fondo parejo).

**Verificación:** typecheck 0, lint 0, `npm test` **674 + 497**; E2E `panel` + `onboarding` una vez = **4 passed + 1 skipped** (recepción sin credencial local).

**Pendiente:** confirmar 0 migraciones pendientes y Worker `83f302e1…` vigente; recién entonces mergear el PR #298 y publicar. Si alguna confirmación no coincide, frenar sin mergear.

## 2026-12-24 16:37 (-03:00) - Publicación de Inicio con ajustes (Worker `c56ada4f…`) (8.428)

**Contexto:** merge y publicación autorizados por el responsable en el mensaje de los ajustes, condicionados a confirmar antes 0 migraciones pendientes y Worker `83f302e1…` vigente (si era otro, frenar). Sin migraciones aplicadas en esta secuencia (la rama no trae ninguna nueva).

**Hecho comprobado:**
- **Confirmaciones previas:** migraciones — 157 registradas, última `0159`, **0 pendientes** (lectura del registro contra los archivos de la rama); Worker vigente reconfirmado `83f302e1-de19-42a0-ad95-3b0bdf892a73` (100 %) sin deploys ajenos.
- **Merge:** PR #298 mergeado (`9e45ca5`) con CI verde sobre `781f4d5`; puertas en la rama verificadas en 8.427.
- **Deploy:** `npm run deploy:cloudflare` al primer intento (exit 0) desde `9e45ca5`. **Worker nuevo: `c56ada4f-6d1f-4af2-b102-e1bbf5d91ac0`** (Upload 14.994,57 KiB / gzip 3.109,37 KiB; Startup 365 ms). Punto de vuelta: `83f302e1-de19-42a0-ad95-3b0bdf892a73`.
- **Comprobación posterior (solo mirando, con la cuenta de pruebas):** el login entra directo a `/dashboard/{hotel}/inicio` («Hola, Dueña», checklist con los textos y verbos nuevos, números, accesos con «Nueva reserva» lleno y movimientos agrupados «23 solicitudes de reserva nuevas · hoy 13:05»); Calendario, Reservas y Recepción abren bien con sus títulos. Capturas `p4-inicio.png`, `p4-calendar.png`, `p4-bookings.png`, `p4-reception.png`. Salud: raíz 307, health 200. Sin necesidad de rollback. Sin reservas creadas.

**Pendiente:** merge de este registro. El PR #282 (0155) sigue abierto sin mergear ni aplicar; la Etapa 2 de plantillas sigue a la espera de OK (E.276); E.282 (post editor nuevo) anotado sin programar.
