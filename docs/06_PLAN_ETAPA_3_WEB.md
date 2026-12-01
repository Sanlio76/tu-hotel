# Etapa 3 · Web pública y primera demostración — Plan detallado

> Estado: **PROPUESTA, a aprobar por el responsable antes de escribir código.**
> Fecha: 21/11/2026. Sin código ni migraciones aplicadas todavía.
>
> **Registro histórico:** plan que originó la Etapa 3. El sitio público vigente usa el lienzo único
> (D-076), no los bloques pre-armados descritos aquí; ver `docs/12_PLAN_ETAPA_8_PILOTO.md` §3.1 y
> `docs/14_CHECKLIST_ETAPA_8_LOCAL.md`.

Leyenda: **[Hecho]** ya construido · **[Propuesta]** diseño listo para implementar ·
**[Supuesto]** decisión tomada para no frenar (se puede cambiar) · **[Decisión pendiente]** requiere
tu definición · **[Pregunta abierta]** no bloquea.

---

## 1. Objetivo

Que una persona desde la **web pública** vea el hotel, sus habitaciones y disponibilidad, y mande una
**solicitud de reserva** que se convierte en una reserva pendiente visible en el panel, que retiene
inventario, vence sola y libera la habitación.

**Criterio de la demo** (recorrido completo):

```
web pública → ver habitaciones y disponibilidad → solicitar reserva →
reserva pendiente visible en el panel → retiene inventario → vence y libera
```

---

## 2. Alcance

### Entra

- Sitio público por hotel: HOME, habitaciones (con precios), servicios, galería y contacto.
- **Disponibilidad conectada al inventario central** (lo que el panel ya administra).
- **Solicitud de reserva web** → crea una reserva `pending` (nunca `confirmed`) con vencimiento.
- **Protección antiabuso** (honeypot + límite de frecuencia).
- **Imágenes optimizadas (WebP)** vía `next/image` con imágenes ficticias.
- **Notificaciones simuladas** (sin envíos reales).

### No entra (etapas posteriores)

- Editor visual del contenido (Etapa 4).
- Pagos online (Etapa 8 / autorización).
- Envíos reales de email/WhatsApp.
- Dominios propios por hotel (se usa `/h/[slug]` en este entorno).

---

## 3. Arquitectura pública [Propuesta]

### URLs

| Ruta | Contenido |
|---|---|
| `/` | Portada de la plataforma (o redirige al hotel publicado). |
| `/h/[slug]` | HOME pública del hotel. |
| `/h/[slug]/habitaciones` | Habitaciones + disponibilidad + formulario de solicitud. |
| `/h/[slug]/servicios` | Servicios. |
| `/h/[slug]/galeria` | Galería. |
| `/h/[slug]/contacto` | Contacto. |

### Lectura anónima (RLS para `anon`)

Hoy `anon` no tiene privilegios [Hecho, `0007`]. Se agregan **políticas de solo lectura** para `anon`
solo sobre hoteles **publicados y activos**:

- `hotels`: `status = 'active' and published = true`.
- `room_categories`, `rooms`: activas y de un hotel publicado.
- Contenido del sitio (servicios/galería) del hotel publicado.

### Escritura anónima (una sola vía)

- `create_web_booking(...)`: función que **solo** crea reservas `pending` (jamás `confirmed`),
  valida que el hotel esté publicado, aplica antiabuso y deja la reserva con vencimiento.
- `anon` NO puede tocar ninguna tabla directamente (ni `bookings` ni `guests`).

---

## 4. Modelo de datos

| Cambio | Tipo | Notas |
|---|---|---|
| `hotels.published` | columna nueva `boolean default false` | solo los publicados son visibles al público. |
| Contenido del sitio | `hotels.settings` (jsonb) | HOME, servicios, galería, contacto [Decisión §7.1]. |
| `notifications` | tabla nueva | notificaciones simuladas para el hotel [Decisión §7.3]. |

Contenido propuesto en `hotels.settings` (datos ficticios):

```json
{
  "web_booking_ttl_hours": 24,
  "website": {
    "tagline": "...",
    "description": "...",
    "contact": { "phone": "...", "email": "...", "address": "..." },
    "services": [{ "title": "...", "description": "..." }],
    "gallery": [{ "url": "...", "alt": "..." }]
  }
}
```

---

## 5. Flujo de reserva web [Propuesta]

1. El visitante elige fechas y habitación(es) en `/h/[slug]/habitaciones`.
2. Envía nombre, email, teléfono (honeypot oculto).
3. `create_web_booking` valida: hotel publicado, fechas válidas, disponibilidad, reglas de estadía,
   antiabuso. Crea huésped + reserva `pending` con `expires_at` corto.
4. La reserva aparece en el panel (ya lo hace [Hecho]) y retiene inventario [Hecho].
5. Vence sola [Hecho, `expire_pending_bookings`] y libera la habitación.
6. El hotel la confirma desde el panel [Hecho, `confirm_booking`].

---

## 6. Antiabuso [Propuesta]

- **Honeypot**: campo oculto; si viene lleno, se descarta.
- **Límite de frecuencia**: rechazar si el mismo email ya tiene una solicitud `pending` reciente
  (p. ej. en los últimos 10 minutos) o si una misma IP supera N solicitudes por hora.
- Todo dentro de `create_web_booking` (defensa en la base, no solo en la interfaz).

---

## 7. Decisiones tomadas (21/11/2026)

| # | Tema | Decisión del responsable |
|---|---|---|
| 7.1 | Contenido del sitio | **(a)** jsonb en `hotels.settings` ahora; tablas propias en la Etapa 4. |
| 7.2 | Vencimiento de la solicitud web | **(c)** configurable por hotel (`settings.web_booking_ttl_hours`, defecto 24 h). |
| 7.3 | Notificaciones simuladas | **(a)** tabla `notifications` + aviso en el panel. |
| 7.4 | Imágenes | **(b)** banco de stock externo (placeholder sin clave; reemplazable por fotos reales). |

---

## 8. Migraciones previstas

| Archivo | Contenido |
|---|---|
| `0019_hotel_publish.sql` | `hotels.published` + políticas `anon` de lectura pública. |
| `0020_notifications.sql` | tabla `notifications` + RLS (si se aprueba 7.3a). |
| `0021_web_booking.sql` | `create_web_booking` (solo `pending`, publicada, antiabuso) + grant a `anon`. |

---

## 9. Tareas (granularidad de entrega)

| # | Tarea | Prio | Criterio de cierre |
|---|---|---|---|
| 3.1 | Publicación y lectura pública (RLS `anon`) | P0 | Un hotel publicado se lee sin login; uno no publicado, no. |
| 3.2 | HOME, habitaciones, servicios, galería, contacto (contenido ficticio) | P0 | Las páginas públicas renderizan el hotel correcto por `slug`. |
| 3.3 | Disponibilidad conectada al inventario | P0 | La web muestra las fechas ocupadas según reservas y bloqueos. |
| 3.4 | Solicitud de reserva web (pending + antiabuso) | P0 | La solicitud crea una pendiente visible en el panel. |
| 3.5 | Notificaciones simuladas | P1 | Una solicitud web deja una notificación en el panel. |
| 3.6 | Imágenes optimizadas (WebP) | P2 | Galería y hero con `next/image` y placeholders. |
| 3.7 | Verificación de aceptación (demo end-to-end) | P0 | `verify:staging` ampliado: recorrido web completo en verde. |

**Condición de salida:** el recorrido de la demo funciona en staging con datos ficticios, sin envíos
reales, y las comprobaciones automáticas están en verde.

---

## 10. Riesgos y supuestos

- **[Supuesto]** El contenido se sirve desde `hotels.settings` (jsonb) hasta que el editor de la
  Etapa 4 defina el modelo definitivo.
- **[Supuesto]** Una IP por solicitud se limita de forma simple (sin infraestructura externa de
  rate-limiting).
- **[Riesgo]** Exponer `anon` exige que cada política nueva sea de **solo lectura** y solo sobre
  hoteles publicados; se revisa con cuidado para no filtrar datos entre hoteles.
- **[Riesgo]** `create_web_booking` debe validar todo en la base (no confiar en el formulario).

---

## 11. Cómo se entrega

1. Aprobás este plan y respondés las decisiones §7.
2. Implemento por tareas (3.1 → 3.7), una por vez, con migración + código + pruebas.
3. Cierre con `verify:staging` ampliado y registro actualizado.
