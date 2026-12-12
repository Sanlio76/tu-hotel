# Paquete 19 — Rediseño del editor del sitio

Decisión del responsable (12/12/2026, D-174): rediseñar el editor según los tableros
«Rediseño 1–4» del lienzo de diseño (editor a pantalla completa, panel de propiedades por tipo,
plantillas y secciones listas, versión celular). Seguir `AGENTS.md` y `CLAUDE.md`.

**Orden:** empezar **después** de cerrar el Paquete 17 (modo Páginas), porque los dos tocan
`editor.tsx`. La vista Páginas con flechas se mantiene: este rediseño es el modo **Editar**
(doble clic en una página) y el marco general del editor. Hacer las fases **en orden, una rama
y un pull request por fase**, con pruebas completas en cada una.

**Regla de oro: ningún botón decorativo.** Cada control del diseño se conecta a la función que
ya existe (tabla de abajo) o se implementa en esta fase. Si algo no se puede hacer en la fase,
no se muestra (no dejar botones que no hacen nada).

## Qué ya existe y qué es nuevo

| Control del diseño | Estado | Dónde está hoy |
|---|---|---|
| Deshacer / rehacer | Existe | `editor-history.ts`, atajos Ctrl+Z / Ctrl+Shift+Z |
| Escritorio / Celular | Existe | selector actual del editor + `site-mobile.ts` |
| Zoom (menú %) | Existe | zoom de `canvas-editor.tsx` (ahora botones − / + / Ancho / Todo) |
| Vista previa | Existe | `/preview/[hotelId]` con `BroadcastChannel` |
| Publicar | Existe | `saveAndPublish` en `actions.ts` |
| Guardado automático | **Nuevo** | hoy es el botón «Guardar borrador» (`saveDraft`) |
| Selector de página en la barra | Existe (moverlo) | `pages-panel.tsx` |
| Riel: Agregar / Capas / Páginas / Estilo / Asistente | Existe (reordenar) | botones de herramientas, lista de capas, panel de páginas, tema, `assistant-panel.tsx` |
| Barra flotante de herramientas | Existe (moverla) | herramientas V/T/I/P/forma de `canvas-editor.tsx` |
| Barrita sobre la selección (fuente, tamaño, negrita, color, enlace) | **Nuevo** (UI) | usa las mismas propiedades del panel y `link-editor.tsx` |
| Estilos de texto Título / Subtítulo / Párrafo / Detalle | **Nuevo** | presets de tamaño/peso por tema |
| Propiedades por tipo con «Más opciones» plegado | Rehacer UI | panel actual de propiedades |
| Secciones listas | **Nuevo** | sumar en `site-templates.ts` |
| Paso 2 de plantilla (datos del hotel) | **Nuevo** | datos de Ajustes (contacto, dirección, logo) |
| Lista «Orden en celular» | Existe la lógica | `mobileOrder` / `mobileHidden` en el modelo |
| Edición desde el teléfono (hoja inferior) | **Nuevo** | — |

## Fase A — Editor a pantalla completa (tablero «Rediseño 1»)

1. El editor abre en una vista propia **sin el menú lateral ni el encabezado del panel**
   (layout aparte, como `(pos)` o el modo Páginas). Barra superior de 56 px: «← Panel», ícono
   tuhotel + nombre del hotel, selector de página, deshacer/rehacer, Escritorio/Celular, zoom,
   estado de guardado, Vista previa y **Publicar** (botón principal).
2. **Guardado automático del borrador**: 1,5 s después del último cambio, con `saveDraft`; nunca
   publica. Estado visible: «Guardando…», «✓ Guardado hace N s», «Sin conexión: se reintenta».
   Antes de salir con cambios sin guardar, avisar. Quitar el botón «Guardar borrador».
   «Despublicar» pasa a un menú «⋯» junto a Publicar.
3. **Riel izquierdo** (64 px) con Agregar, Capas, Páginas, Estilo y Asistente; un panel de
   272 px que cambia según el ícono. «Agregar» muestra los elementos (Texto, Imagen, Botón,
   Carrusel, Forma, Reserva) y, en la Fase C, las secciones.
4. **Barra flotante** abajo al centro: Mover (V), Mano (H), Texto (T), Imagen (I), Forma (R),
   Pluma (P) y Rejilla, con `aria-label` y atajo en el tooltip.
5. **Barrita negra sobre la selección**: fuente, tamaño, negrita, color y enlace para textos;
   cambiar foto y enlace para imágenes; texto y acción para botones. Se ubica arriba del
   objeto (o abajo si no entra) y no tapa la selección.
6. El zoom inicial ajusta el sitio al ancho disponible (objetivo: ~60 % en 1440 px).
7. Quitar el cartel de ayuda fijo: la ayuda de primer uso pasa a un «?» en la barra.

## Fase B — Panel de propiedades por tipo (tablero «Rediseño 2»)

- **Texto**: estilos Título / Subtítulo / Párrafo / Detalle (presets del tema), colores del
  tema a un toque + selector libre, enlace. Plegado: fuente y tamaño a mano, posición/tamaño
  exactos, celular.
- **Imagen**: vista previa con «Cambiar foto», recorte Llenar / Entera, esquinas Rectas /
  Suaves / Redondas, descripción (alt) obligatoria al publicar. Plegado: enlace, posición, celular.
- **Botón**: texto, «Al tocarlo…» (reserva, WhatsApp, otra página, llamar, web) con el campo
  que corresponda, aspecto Lleno / Borde / Texto. Plegado: posición, celular.
- Lienzo sin selección: Estilo del sitio (colores, tipografía, combinaciones) — lo que hoy está
  bajo «Tema».

## Fase C — Plantillas y secciones listas (tablero «Rediseño 3»)

- Primer arranque (sitio vacío): pantalla «¿Cómo querés que arranque tu sitio?» con las 4
  plantillas actuales + «Empezar en blanco» y el selector Una página / Varias páginas.
- **Paso 2**: nombre, WhatsApp, dirección y logo, precargados desde Ajustes si existen; se
  vuelcan en los textos/botones de la plantilla. No guardar datos nuevos fuera de Ajustes sin
  confirmación.
- **Secciones listas** (8): Portada con foto, Habitaciones con precio, Servicios con íconos,
  Galería, Ubicación y contacto, Reserva destacada, Opiniones de huéspedes (texto que carga el
  hotel; **no** inventar reseñas), Pie con redes. Se agregan al final o donde se sueltan,
  desplazando lo de abajo, y toman colores/tipografía del tema. Son grupos de objetos
  existentes (sin tipos nuevos en el esquema salvo que sea imprescindible).

## Fase D — Versión celular (tablero «Rediseño 4»)

- En modo Celular, panel «Orden en celular» con arrastrar para ordenar (`mobileOrder`) y ojo
  para ocultar solo en celular (`mobileHidden`).
- **Editor en el teléfono** (< 640 px): vista simplificada; tocar un texto/foto/botón abre una
  hoja inferior para cambiar texto, foto, color o enlace. Sin mover ni redimensionar objetos
  (eso queda para la compu); con aviso «El diseño fino se hace en la compu».

## Pruebas y cierre de cada fase

- Unitarias de la lógica nueva (guardado automático con temporizador falso, presets de texto,
  inserción de secciones, orden móvil).
- E2E: actualizar `e2e/editor.spec.ts` a la nueva interfaz y sumar casos por fase (Fase A:
  guardado automático y publicar; B: estilos de texto y acción de botón; C: primer arranque y
  agregar sección; D: reordenar en celular y editar desde viewport 390 px).
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e` en verde.
- Registrar en DECISIONS/BACKLOG/WORKLOG y actualizar `docs/28_TRASPASO_ESTADO_ACTUAL.md`.
- Publicar solo cuando el responsable lo pida.

Referencia visual: lienzo «tuhotel — identidad visual y editor del sitio», tableros
«Rediseño 1 · Editor a pantalla completa», «Rediseño 2 · Panel de propiedades»,
«Rediseño 3 · Plantillas y secciones» y «Rediseño 4 · Versión celular».
