# Modelo de datos — Etapa 1

Estado: implementado y verificado con pruebas automáticas sobre PostgreSQL real.

## Tablas

| Tabla | Propósito | Aislamiento |
|---|---|---|
| `auth.users` | Identidad (Supabase Auth). No se modifica desde la aplicación. | — |
| `profiles` | Datos de aplicación del usuario + `is_platform_admin`. | Por `id` |
| `hotels` | Tenant raíz: slug, nombre, estado, zona horaria, moneda, módulos. | `id` |
| `roles` | Roles por hotel. `hotel_id NULL` = plantilla de plataforma. | `hotel_id` |
| `permissions` | Catálogo `módulo × acción`. Solo lectura para hoteles. | Catálogo global |
| `role_permissions` | Permisos asignados a cada rol. | Vía `roles.hotel_id` |
| `memberships` | Usuario ↔ hotel ↔ rol, con `status`. | `hotel_id` |
| `audit_log` | Registro inmutable de acciones sensibles. | `hotel_id` |
| `booking_room_holds` | Prototipo de exclusión por fechas (se reemplaza en Etapa 2). | `hotel_id` |

## Reglas aplicadas

- **Baja lógica:** `status` en hoteles, membresías y usuarios. No se borran entidades con historial.
- **Dinero:** todavía no hay tablas económicas. Cuando existan, importes en centavos + moneda.
- **Fechas:** `timestamptz` en base; noches de estadía como `date`.
- **Identidad:** `profiles.id` referencia `auth.users(id)` con `on delete cascade`.
- **Auditoría:** sin `UPDATE` ni `DELETE`, ni siquiera para el propietario de la tabla.

## Funciones de autorización

| Función | Devuelve | Uso |
|---|---|---|
| `is_platform_admin()` | boolean | ADMIN global |
| `is_hotel_member(hotel_id)` | boolean | Aislamiento: membresía activa + hotel activo |
| `has_permission(hotel_id, módulo, acción)` | boolean | Permisos; `manage` implica todo el módulo |
| `log_audit(...)` | void | Escritura de auditoría desde funciones `SECURITY DEFINER` |
| `create_hotel(slug, nombre, ...)` | uuid | Alta atómica con copia de roles |
| `set_hotel_status(hotel_id, estado)` | void | Suspender / reactivar |

Todas son `SECURITY DEFINER` con `search_path` fijo, para leer `memberships` sin recursión de RLS.

## Políticas RLS

| Tabla | SELECT | Escritura |
|---|---|---|
| `profiles` | propio perfil o ADMIN global | Sin política (etapa posterior) |
| `hotels` | miembro o ADMIN global | Solo ADMIN global |
| `roles` | miembro o plantillas | `staff.manage` o ADMIN global |
| `permissions` | todo usuario autenticado | Sin política |
| `role_permissions` | miembro del hotel del rol | `staff.manage` |
| `memberships` | propia, del hotel o ADMIN global | `staff.manage` |
| `audit_log` | ADMIN global o `audit.read` del hotel | Sin política (solo funciones) |
| `booking_room_holds` | `bookings.view` | `bookings.create` |

## Prevención de sobreventa

```sql
constraint booking_room_holds_no_overlap
  exclude using gist (
    hotel_id with =,
    room_ref with =,
    stay with &&
  ) where (status in ('pending', 'confirmed'))
```

Probado: rechaza solapamientos (`23P01`), acepta estadías contiguas, permite la misma
habitación en otro hotel y libera el inventario cuando la retención se cancela.

## Verificación

`npm test` levanta un PostgreSQL efímero (sin Docker), aplica las seis migraciones y ejecuta
26 pruebas: aislamiento entre hoteles, permisos, inmutabilidad de auditoría y concurrencia
de fechas.
