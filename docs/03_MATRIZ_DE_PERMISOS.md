# Matriz de permisos — propuesta inicial

> **Estado: propuesta.** El plan indica que la matriz definitiva se valida con la propietaria y con
> cada función operativa antes de implementarse. Esta matriz es un punto de partida técnico, no una
> política aprobada por el hotel.

## Acciones

`view` · `create` · `edit` · `cancel` · `authorize` · `manage` · `operate` · `publish` · `export` · `read`

`manage` implica todas las acciones del mismo módulo.

## Módulos

`rooms` · `bookings` · `guests` · `reception` · `payments` · `housekeeping` · `maintenance` ·
`website` · `staff` · `reports` · `audit` · `settings`

## Matriz por rol

| Módulo | Dueño/admin | Recepción | Contenido | Consulta | Limpieza | Mantenimiento |
|---|---|---|---|---|---|---|
| Habitaciones | manage | view | view | view | view | view |
| Reservas | manage | view, create, edit, cancel | — | view | — | — |
| Huéspedes | manage | view, create, edit | — | — | — | — |
| Recepción | manage | view, operate | — | — | — | — |
| Pagos | manage | view, create | — | — | — | — |
| Limpieza | manage | view | — | — | view, operate | — |
| Mantenimiento | manage | — | — | — | — | view, create |
| Sitio web | manage | — | view, edit, publish | — | — | — |
| Personal | manage | — | — | — | — | — |
| Reportes | manage | view | — | view, export | — | — |
| Auditoría | manage | — | — | — | — | — |
| Configuración | manage | — | — | — | — | — |

## Preguntas para cerrar con el hotel

1. ¿Recepción puede cancelar reservas sin autorización del administrador?
2. ¿Quién autoriza devoluciones y ajustes de pago?
3. ¿Limpieza puede ver datos de huéspedes o solo el estado de la habitación?
4. ¿Contenido puede publicar sin revisión, o requiere aprobación?
5. ¿Un empleado puede tener más de un rol a la vez? (hoy: uno por membresía)
6. ¿El administrador del hotel puede crear roles nuevos o solo usar los del sistema?

## Cómo se hace cumplir

1. **Base de datos:** políticas RLS + `has_permission()`.
2. **Servidor:** `requirePermission(hotelId, module, action)` antes de cada operación.
3. **Interfaz:** oculta acciones no permitidas (conveniencia, no seguridad).
