# Etapa 4 · Editor visual fase 1 — Plan detallado

> Estado: **PROPUESTA, a aprobar por el responsable antes de escribir código.**
> Fecha: 21/11/2026. Sin código ni migraciones aplicadas todavía.
>
> **Registro histórico:** este plan de editor por formularios fue la base de la Etapa 4. El editor
> vigente es el lienzo único, que reemplazó después a los bloques de la Etapa 5 (D-076). Ver
> `docs/12_PLAN_ETAPA_8_PILOTO.md` §3.1 y `docs/14_CHECKLIST_ETAPA_8_LOCAL.md`.

Leyenda: **[Hecho]** ya construido · **[Propuesta]** diseño listo para implementar ·
**[Supuesto]** decisión tomada para no frenar (se puede cambiar) · **[Decisión pendiente]** requiere
tu definición.

---

## 1. Objetivo

Que el hotel **edite el contenido de su sitio público** (textos, servicios, galería y contacto) desde
el panel, con **vista previa en vivo**, **borrador + publicación** y **subida de imágenes**, y
controle si su sitio está publicado.

---

## 2. Alcance

### Entra (fase 1)

- Modelo de contenido con **borrador y versión publicada**.
- Editor con **formularios + vista previa en vivo** (lado a lado).
- Alta/edición/eliminación de **servicios** y **galería**.
- **Subida de imágenes** a Supabase Storage (bucket público).
- Botón **Publicar / Despublicar**.
- La web pública lee la **versión publicada**.

### No entra (fase 2 · Etapa 5)

- Editor drag & drop, plantillas o temas.
- Roles/colaboradores avanzados sobre el contenido.
- Publicación programada / múltiples idiomas.

---

## 3. Modelo de datos [Propuesta]

Una tabla `website_content` con **una fila por hotel** y dos columnas jsonb:

| Columna | Contenido |
|---|---|
| `published` | Lo que ve el público (versión en vivo). |
| `draft` | Lo que edita el hotel (borrador). |

Cada jsonb tiene esta forma:

```json
{
  "tagline": "...",
  "description": "...",
  "contact": { "phone": "...", "email": "...", "address": "..." },
  "services": [{ "title": "...", "description": "..." }],
  "gallery": [{ "url": "...", "alt": "..." }]
}
```

- **Publicar** = copiar `draft` → `published` (la web solo lee `published`).
- **Migración de datos**: la migración copia el `settings.website` actual al `published` y al `draft`
  de cada hotel, y deja de usarse `settings.website`.
- **RLS**: `authenticated` con `website.edit` edita el `draft`; `anon` lee solo `published` de hoteles
  publicados y activos. Se revoca `anon` explícitamente (lección de `0020`).

---

## 4. Imágenes (Supabase Storage) [Decisión 7.1]

- Bucket **`website`** público.
- Las imágenes se suben a `{hotel_id}/{archivo}` y se guarda la URL pública en la galería.
- Políticas de Storage:
  - **Lectura**: pública (bucket público).
  - **Subida**: solo usuarios autenticados que sean miembros del hotel (el `hotel_id` se deriva de la
    carpeta de la ruta).
- El editor sube el archivo, obtiene la URL pública y la agrega a la galería del borrador.

---

## 5. Permisos [Hecho el catálogo, se aplica ahora]

| Acción | Permiso |
|---|---|
| Ver la sección Sitio web | `website.view` |
| Editar borrador (textos, servicios, galería) | `website.edit` |
| Publicar / despublicar | `website.publish` |

El rol `content` tiene `view/edit/publish`; `hotel_admin` tiene `manage`. Recepción no accede.

---

## 6. Decisiones tomadas (21/11/2026)

| # | Tema | Decisión del responsable |
|---|---|---|
| 7.1 | Imágenes | **(b)** subir archivos a Supabase Storage. |
| 7.2 | Publicación | **(b)** borrador + botón publicar. |
| 7.3 | Editor | **(b)** formularios + vista previa en vivo. |

---

## 7. Migraciones e infraestructura previstas

| Pieza | Contenido |
|---|---|
| `0024_website_content.sql` | tabla `website_content` + migración de datos + RLS (authenticated y anon) + revocación de `anon`. |
| `0025_storage_policies.sql` | políticas RLS sobre `storage.objects` para subida por miembro del hotel. |
| `scripts/setup-storage.ts` | crea el bucket `website` (público) vía API de admin. |

---

## 8. Tareas (granularidad de entrega)

| # | Tarea | Prio | Criterio de cierre |
|---|---|---|---|
| 4.1 | Modelo de contenido + migración + RLS | P0 | La tabla existe, el contenido actual se migra, anon lee solo publicado |
| 4.2 | Storage: bucket + políticas de subida | P0 | La dueña sube una imagen y obtiene URL pública |
| 4.3 | Web pública lee la versión publicada | P0 | `/h/[slug]` muestra lo publicado desde `website_content` |
| 4.4 | Editor: textos, servicios y galería + vista previa en vivo | P0 | Editar el borrador y ver el cambio en la vista previa al instante |
| 4.5 | Publicar / despublicar | P0 | Publicar copia borrador → publicado; despublicar oculta el sitio |
| 4.6 | Verificación de aceptación | P0 | `verify:staging` ampliado en verde |

**Condición de salida:** la dueña edita el borrador con vista previa en vivo, publica y la web cambia;
un usuario de otro hotel no puede tocar el contenido ajeno ni subir imágenes a otro hotel.

---

## 9. Riesgos y supuestos

- **[Supuesto]** La vista previa en vivo se implementa del lado del cliente (el borrador se renderiza
  en la misma pantalla, sin persistir en cada tecla).
- **[Riesgo]** Storage RLS por carpeta de hotel es la parte más delicada: hay que probar que un
  usuario no sube a la carpeta de otro hotel.
- **[Riesgo]** La migración de `settings.website` debe ser idempotente.

---

## 10. Cómo se entrega

1. Aprobás este plan.
2. Implemento por tareas (4.1 → 4.6), una por vez, con migración + código + pruebas.
3. Cierre con `verify:staging` ampliado y registro actualizado.
