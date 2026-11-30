# Etapa 5 · Editor visual fase 2 (Estudio ADMIN) — Plan detallado

> Estado: **PROPUESTA, a aprobar por el responsable antes de escribir código.**
> Fecha: 21/11/2026. Sin código ni migraciones aplicadas todavía.
>
> **Registro histórico:** este plan de bloques se entregó en la Etapa 5, pero fue reemplazado por el
> **lienzo único** (D-076). El estado vigente está en `docs/12_PLAN_ETAPA_8_PILOTO.md` §3.1 y
> `docs/14_CHECKLIST_ETAPA_8_LOCAL.md`.

Leyenda: **[Hecho]** ya construido · **[Propuesta]** diseño listo para implementar ·
**[Supuesto]** decisión tomada para no frenar (se puede cambiar).

---

## 1. Objetivo

Convertir el editor en un **Estudio** visual: bloques que se arrastran libremente, colores
personalizables, vista previa en escritorio y celular, y contenido **en español e inglés**.

---

## 2. Alcance

### Entra (fase 2)

- **Drag & drop libre** de bloques (héroe, texto, servicios, galería, contacto, habitaciones).
- **Personalización libre de colores** (tema con paleta y tipografía editables).
- **Vista previa responsive**: escritorio + celular.
- **Idiomas ES + EN**: contenido y textos de la web en dos idiomas, con selector.
- Publicación **manual** (como hoy) [Decisión 6.4].

### No entra

- Publicación programada.
- Más de dos idiomas.

---

## 3. Modelo de datos [Propuesta]

Se **reestructura** el jsonb de `website_content` (migración del contenido actual). El sitio pasa a
ser **una sola página** [D-037]: los bloques se apilan y se recorren con scroll.

```json
{
  "theme": {
    "primary": "#0f766e",
    "accent": "#d97706",
    "background": "#fafaf9",
    "text": "#1c1917",
    "font": "sans"
  },
  "blocks": [
    { "type": "hero", "content": { "es": { "subtitle": "...", "body": "..." } } },
    { "type": "rooms", "content": {} },
    { "type": "services", "content": { "es": [{ "title": "...", "description": "..." }] } },
    { "type": "gallery", "content": [{ "url": "...", "alt": "..." }] },
    { "type": "contact", "content": { "phone": "...", "email": "...", "address": "..." } }
  ]
}
```

- `blocks`: lista ordenada (el orden define el layout de la página); se pueden agregar/quitar/reordenar.
- Tipos de bloque: `hero`, `rooms` (habitaciones + disponibilidad + reserva), `services`, `gallery`,
  `contact`, `text`.
- Contenido bilingüe en los textos (`es`, y `en` cuando se implemente 5.5); galería y contacto son
  comunes.
- **Migración**: el contenido actual (`tagline`, `description`, `services`, `gallery`, `contact`) se
  convierte a bloques con `es` por defecto.

---

## 4. Temas [Decisión 6.2: personalización libre]

- El `theme` se edita con **selectores de color** y de tipografía.
- La web pública usa **variables CSS** derivadas del tema (se reemplazan los colores fijos de
  Tailwind por variables en las páginas públicas).

---

## 5. Editor Estudio [Decisión 6.1: drag & drop]

- Lienzo de bloques con **arrastrar y soltar** para reordenar, más botones de agregar/quitar.
- Edición de cada bloque (formulario según su tipo).
- Selector de **tema** con colores libres.
- **Vista previa en vivo** con alternador **escritorio / celular**.
- Selector de **idioma** en la vista previa (ver el sitio en ES o EN).

---

## 6. Decisiones tomadas (21/11/2026)

| # | Tema | Decisión del responsable |
|---|---|---|
| 6.1 | Nivel de edición visual | **(b)** drag & drop libre de bloques. |
| 6.2 | Temas | **(b)** personalización libre de colores. |
| 6.3 | Vista previa | **(a)** escritorio + celular. |
| 6.4 | Publicación programada | **(a)** manual. |
| 6.5 | Idiomas | **(b)** español + inglés. |

---

## 7. Migraciones previstas

| Pieza | Contenido |
|---|---|
| `0026_website_blocks.sql` | migración del jsonb actual a `theme` + `blocks` (con `es` por defecto). |

---

## 8. Tareas (granularidad de entrega)

| # | Tarea | Prio | Criterio de cierre |
|---|---|---|---|
| 5.1 | Modelo: theme + blocks + migración | P0 | El contenido actual migra a bloques bilingües |
| 5.2 | Temas con colores libres (variables CSS) | P0 | Cambiar un color se refleja en la web |
| 5.3 | Editor drag & drop de bloques | P0 | Arrastrar/reordenar/agregar bloques desde el panel |
| 5.4 | Bloques: hero, texto, servicios, galería, contacto, habitaciones | P0 | Cada bloque se edita y renderiza |
| 5.5 | Idiomas ES/EN + selector | P0 | La web alterna idioma (contenido y textos) |
| 5.6 | Vista previa responsive | P1 | Alternar escritorio/celular |
| 5.7 | Verificación de aceptación | P0 | `verify:staging` ampliado en verde |

**Condición de salida:** la dueña reordena y edita bloques con drag & drop, personaliza colores, ve
escritorio/celular y alterna ES/EN, y la web lo refleja.

---

## 9. Riesgos y supuestos

- **[Riesgo alto]** i18n (ES/EN) no es solo el contenido: también los textos fijos de la web
  ("Ver habitaciones", "Consultar", etc.) y el panel del editor. Es la parte más grande.
- **[Riesgo]** Migrar a variables CSS toca todas las páginas públicas.
- **[Supuesto]** Contacto y galería son comunes a ambos idiomas; solo los textos se traducen.
- **[Supuesto]** Drag & drop usa una librería estándar (p. ej. `dnd-kit`), sin construir uno propio.

---

## 10. Cómo se entrega

1. Aprobás este plan.
2. Implemento por tareas (5.1 → 5.7), una por vez, con migración + código + pruebas.
3. Cierre con `verify:staging` ampliado y registro actualizado.
