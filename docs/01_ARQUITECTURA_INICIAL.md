# Arquitectura inicial (propuesta)

Estado: **propuesta a aprobar** antes de la Etapa 1. Ninguna tecnología es irrevocable.

---

## 1. Comparación de opciones

| | Stack | Ventajas | Límites | Reversibilidad |
|---|---|---|---|---|
| **A** | Next.js + TS + Tailwind + shadcn/ui · Supabase (Postgres, Auth, Storage, RLS) · Vercel | RLS y `EXCLUDE` nativos; staging gratuito; menos plomería; alineado al plan | Dependencia de proveedor; plan gratuito se pausa por inactividad; Vercel Hobby no admite uso comercial | Alta |
| **B** | Next.js + Postgres gestionado (Neon) + Auth.js + almacenamiento S3-compatible | Control total, sin lock-in de Auth | Más trabajo inicial: auth, storage y RLS a mano | Alta |
| **C** | Laravel o Django + Postgres | Backend maduro y productivo | El editor visual exige mucho trabajo de cliente; menos alineado al plan | Media |
| **D** | WordPress / Odoo low-code | Rápido para publicar la web | No resuelve bien aislamiento multi-hotel ni reglas transaccionales | Baja |

**Recomendación: A.** El plan ya nombra Next.js, Tailwind, shadcn/ui, PostgreSQL y Supabase como candidatos, y
los requisitos duros (RLS, restricción de exclusión, storage por hotel) están cubiertos sin desarrollo propio.

> **Estado verificado el 30/11/2026:** la plataforma usa Next.js, TypeScript y Tailwind. **shadcn/ui no
> quedó instalado** (no hay `components.json` ni dependencias de Radix); la interfaz usa componentes
> propios sobre Tailwind. P-001 sigue siendo una propuesta: incorporar shadcn/ui requeriría una tarea
> aprobada separada. `AGENTS.md` lo lista como convención propuesta, no confirmada.

### Decisiones que mantienen la reversibilidad

1. **PostgreSQL estándar**: sin extensiones propietarias en el modelo de negocio.
2. **Storage por API S3-compatible**: migrable a otro proveedor sin cambiar el código de aplicación.
3. **Capa fina de autenticación**: los módulos no conocen al proveedor de identidad.
4. **Despliegue portable**: contenedor reproducible; no depender de funciones exclusivas de una plataforma.

## 2. Componentes

```
┌──────────────────────────────────────────────────────────────┐
│  Web pública (SSR/ISR)          Panel hotelero        ADMIN  │
│  Next.js App Router · TypeScript · Tailwind · shadcn/ui      │
└───────────────────────────┬──────────────────────────────────┘
                            │  server actions / route handlers
┌───────────────────────────▼──────────────────────────────────┐
│  Capa de dominio (servidor)                                  │
│  · autorización por módulo × acción                          │
│  · validación de entrada (esquemas)                          │
│  · servicios: reservas, inventario, contenido, pagos         │
│  · trabajos programados: vencimiento de reservas             │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│  PostgreSQL                                                  │
│  · hotel_id + RLS en toda tabla de hotel                     │
│  · EXCLUDE (room_id, daterange) para estadías superpuestas   │
│  · audit_log · migraciones versionadas                       │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│  Storage por hotel (bucket + prefijo) · Email simulado       │
└──────────────────────────────────────────────────────────────┘
```

Servicios desacoplados previstos: reservas, agenda turística, notificaciones e integraciones externas. No se
convierten en aplicaciones separadas; se mantienen como módulos con límites claros.

## 3. Modelo de datos inicial (Etapa 1)

| Tabla | Campos clave |
|---|---|
| `hotels` | `id`, `slug`, `name`, `status`, `timezone`, `currency`, `created_at` |
| `users` | `id`, `email`, `full_name`, `status`, `last_login_at` |
| `memberships` | `id`, `hotel_id`, `user_id`, `role_id`, `status` |
| `roles` | `id`, `hotel_id` (o `null` para roles de plataforma), `code`, `name` |
| `permissions` | `id`, `module`, `action` |
| `role_permissions` | `role_id`, `permission_id` |
| `audit_log` | `id`, `hotel_id`, `actor_user_id`, `action`, `entity`, `entity_id`, `payload`, `created_at` |

Reglas: `hotel_id` obligatorio en toda tabla de hotel; `status` con baja lógica; `created_at`/`updated_at`
con zona horaria; borrado físico restringido a tablas sin historial.

Tablas de negocio (Etapa 2+), ya previstas en el diseño:

`room_categories`, `rooms`, `room_blocks`, `bookings`, `booking_rooms`, `guests`, `booking_guests`,
`rate_plans`, `payments`, `housekeeping_tasks`, `maintenance_issues`, `site_content_versions`.

## 4. Aislamiento multi-hotel

Doble barrera:

1. **RLS** en PostgreSQL: toda política filtra por pertenencia activa del usuario al hotel de la fila.
2. **Verificación en servidor**: cada caso de uso recibe el `hotel_id` del contexto autenticado y lo aplica en
   la consulta; nunca se toma el `hotel_id` del cuerpo de la petición.

```sql
-- patrón de política (borrador, se ajusta en Etapa 1)
create policy tenant_isolation on bookings
  using (
    exists (
      select 1 from memberships m
      where m.user_id = auth.uid()
        and m.hotel_id = bookings.hotel_id
        and m.status = 'active'
    )
  );
```

Pruebas obligatorias: un usuario del hotel A intentando leer, actualizar y borrar filas del hotel B debe fallar
en los tres casos, tanto por API como por acceso directo a la base con su sesión.

## 5. Prevención de sobreventa

```sql
create extension if not exists btree_gist;

alter table booking_rooms
  add constraint booking_rooms_no_overlap
  exclude using gist (
    room_id with =,
    daterange(check_in, check_out, '[)') with &&
  ) where (status in ('pending', 'confirmed', 'checked_in'));
```

La base rechaza dos estadías superpuestas aunque se pidan en el mismo instante. La aplicación traduce el error a
"disponibilidad actualizada". El vencimiento de reservas pendientes se ejecuta de forma idempotente y vuelve a
verificar disponibilidad antes de confirmar.

## 6. Entornos

| Entorno | Uso | Reglas |
|---|---|---|
| Local | Construcción y pruebas | Secretos locales, datos ficticios, servicios externos simulados |
| Staging | Revisión con la propietaria y el personal | Base separada, datos ficticios, acceso protegido, email y pagos desactivados |
| Producción | Servicio real | Solo tras la Etapa 8 y autorización explícita |

## 7. Costos (orden de magnitud — verificar antes de contratar)

| Concepto | Desarrollo / staging | Producción |
|---|---|---|
| Base de datos + auth + storage | Plan gratuito | ~USD 25/mes (plan pago con backups) |
| Hosting de la aplicación | Plan gratuito o local | ~USD 20/mes o VPS ~USD 5–12/mes |
| Dominio | — | ~USD 12–15/año |
| Email transaccional | Simulado | Free tier suficiente al inicio; ~USD 20/mes al escalar |
| Monitoreo de errores | Free tier | Free tier suficiente al inicio |

**Total estimado de producción: ~USD 45–60/mes** al inicio, a confirmar con precios vigentes. No se contrata
nada sin autorización.

## 8. Riesgos técnicos específicos

| Riesgo | Mitigación |
|---|---|
| Política RLS mal escrita deja pasar datos | Pruebas automáticas de aislamiento en CI, revisión obligatoria |
| `EXCLUDE` no cubre categorías sin unidad asignada | Retención de capacidad por categoría con contador transaccional y prueba de concurrencia |
| Zona horaria mal aplicada en vencimientos | Fechas en UTC en base + conversión con `timezone` del hotel |
| Proyecto gratuito pausado antes de una demo | Rutina de "despertar" el entorno antes de cada presentación |
| Migraciones destructivas | Migraciones versionadas, revisión y plan de reversión por etapa |
