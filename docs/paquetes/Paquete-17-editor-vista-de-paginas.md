# Paquete 17 — Corrección de acentos + editor del sitio con vista de páginas (tipo Figma)

> **Estado al 12/12/2026:** Parte 0 **hecha** (D-170). De la Parte A ya existen, por el trabajo
> de OpenCode (D-169): panel de páginas con reordenar arrastrando, renombrar en el lugar y
> duplicar (`pages-panel.tsx`), menú editable (`nav`), enlaces en cualquier objeto
> (`link-editor.tsx`, `link` en el modelo) y lienzo con pan/zoom tipo Figma. **Falta:** la vista
> general de páginas (A1–A4: lienzo infinito con miniaturas, flechas de vínculos y crear vínculos
> arrastrando), la revisión de vínculos (A6, `website-links.ts`) y `board` en el modelo (A7).
> Al implementar, reutilizar lo existente: los vínculos ahora pueden salir de **cualquier objeto
> con `link`**, no solo de botones.
>
> **Paso 1 hecho (D-173, 8.104):** A7 (`board` en modelo y esquema) y la lógica pura de A6
> (`website-links.ts`) más la fila automática (`website-board.ts`), con pruebas. Faltan A1–A5,
> la interfaz de A6 y las E2E de A8.
>
> **Paso 2 hecho (D-175, 8.108):** A1–A2 (selector Páginas/Editar y lienzo de páginas con
> miniaturas, pan/zoom y mover marcos). Faltan A3–A5, la interfaz de A6 y el resto de A8.
>
> **Paso 3 hecho (D-206, 8.164):** A3 (flechas y botón «Vínculos») y A4 (crear vínculos arrastrando
> el punto azul, con deshacer), con su E2E. Faltan A5, la interfaz de A6 y el resto de A8.
>
> **Paso 4 hecho (D-207, 8.165):** A5 (conteo «N →», renombrar con doble clic) y A6 en la interfaz
> («Revisar vínculos», borrar con vínculos entrantes, aviso al publicar), con su E2E. Falta la revisión final de A8.
>
> **Paquete cerrado (D-208, 8.166):** A8 revisado contra las pruebas; todo cubierto.

Repo: `tu-hotel`. Seguir AGENTS.md (DECISIONS/BACKLOG/WORKLOG al cerrar). Sin cambios de permisos ni de base salvo lo indicado. La identidad visual (logo/paleta) va en el Paquete 18, cuando el responsable elija la dirección.

---

## Parte 0 — Acentos rotos en el admin global (urgente, 5 min)

En producción se ven «AuditorÃ­a» y «ElegÃ­ un hotelâ€¦». El texto está **guardado roto en el código fuente** (doble codificación UTF-8), no es un problema del navegador.

Archivo: `src/app/(platform)/platform-nav.tsx`
- Línea 13: `AuditorÃ­a` → `Auditoría`
- Líneas 35 y 66 (`aria-label`): `AdministraciÃ³n global` → `Administración global`
- Línea 51: `ElegÃ­ un hotelâ€¦` → `Elegí un hotel…`

Además:
1. Buscar en todo `src` y `supabase` los patrones `Ã`, `â€`, `Â` y corregir lo que aparezca (hoy solo está en ese archivo).
2. Agregar un test unitario `tests/unit/no-mojibake.test.ts` que recorra `src/**/*.{ts,tsx}` y falle si encuentra `Ã[\u0080-¿]` o `â€`. Así no vuelve a pasar.
3. Revisar que el editor/agente guarde los archivos en UTF-8 sin BOM (en Windows, configurar `files.encoding: utf8` si se usa VS Code).

Criterio: `/admin/agenda` muestra «Auditoría» y «Elegí un hotel…»; el test nuevo pasa.

---

## Parte A — Vista de páginas (lienzo infinito)

Hoy el editor muestra **una página por vez** y se cambia de página desde una lista. Se suma una segunda vista, como Figma, donde todas las páginas del sitio se ven juntas.

### A1. Dos modos en el editor
- Selector en la barra superior: **Páginas** (vista general) y **Editar** (la vista actual, una página grande).
- En sitios de **una sola página** (`siteType: "single"`) la vista Páginas no aparece; se ofrece el botón «Convertir en varias páginas» (ya existe la lógica en `editor.tsx`).
- Doble clic en una página (o Enter con la página seleccionada) → entra al modo Editar de esa página. `Esc` en modo Editar sin nada seleccionado → vuelve a Páginas.

### A2. El lienzo de páginas
- Fondo con puntitos, **pan** con barra espaciadora + arrastrar o con el botón del medio/rueda del mouse; **zoom** con Ctrl+rueda y botones `− / Ajustar / +` (10 % a 100 %).
- Cada página se dibuja como un **marco con su nombre arriba**, renderizando su lienzo real en miniatura con el mismo `SiteVisual` del sitio público (modo solo lectura, `pointer-events: none`, escalado con `transform`). No hacer capturas ni imágenes.
- Las páginas se pueden **mover** arrastrando el nombre. La posición en la vista general se guarda en `WebsitePage.board = { x, y }` (opcional). Sin `board`, se ubican en fila automática con 80 px de separación.
- La página de inicio lleva el ícono ⌂. Seleccionar una página la marca con contorno de marca.
- Rendimiento: con más de 8 páginas, renderizar en miniatura solo las que están en pantalla (IntersectionObserver o cálculo por viewport); el resto muestra un rectángulo con el nombre.

### A3. Vínculos visibles (flechas)
- Para cada objeto `button` con `action: "page"` y `target` = slug de otra página, dibujar una **flecha** desde la posición del botón dentro de su marco hasta el borde del marco destino.
- Flechas en una capa SVG por encima de los marcos, con ruta en ángulo recto (estilo Figma). Gris punteado en reposo; **azul y continua** cuando la página o el botón de origen están seleccionados.
- Botón **Vínculos** en la barra para mostrar/ocultar todas las flechas.

### A4. Crear vínculos arrastrando
- En la vista Páginas, al pasar el mouse sobre un botón dentro de una miniatura se muestra un **punto azul** a su derecha. Arrastrar ese punto y soltar sobre otra página asigna `action: "page"` y `target: <slug>` a ese botón.
- Soltar en el vacío no cambia nada. Cada vínculo creado o quitado es **un paso de deshacer** (usar `editor-history.ts`).
- En el modo Editar, el panel Propiedades del botón sigue teniendo «Acción → Ir a otra página» con el `SearchSelect`/select actual: los dos caminos editan el mismo dato.

### A5. Panel izquierdo «Páginas»
- Lista de páginas con el número de vínculos que salen de cada una («3 →»). Reordenar arrastrando (reemplaza las flechas ↑↓ actuales); el orden sigue definiendo el **menú del sitio**.
- Renombrar con doble clic (reemplazar el `window.prompt` actual por edición en el lugar). El slug **no** cambia al renombrar, para no romper vínculos.
- `+ Página` crea la página nueva a la derecha de la última en el lienzo y la selecciona.

### A6. Revisión de vínculos (avisos)
Bloque «Revisar vínculos» en el panel izquierdo, calculado en vivo (función pura nueva `src/lib/website-links.ts`, con tests):
- Botón que apunta a una página **que ya no existe** → aviso con botón «Ir al botón».
- Página **a la que no llega ningún vínculo** ni está en el menú (en sitios multi, todas están en el menú, así que esto solo aplica si después se agrega «ocultar del menú»; dejar la función preparada).
- Al **borrar una página** con vínculos entrantes: confirmación que dice cuántos botones quedan sin destino y ofrece pasarlos a «Inicio».
- Al publicar con vínculos rotos: aviso no bloqueante («Hay 1 botón sin destino. ¿Publicar igual?»).

### A7. Esquema y compatibilidad
- `website-model.ts`: `WebsitePage` suma `board?: { x: number; y: number }`.
- `website-schema.ts` (Zod): `board` opcional, números finitos entre −20000 y 20000. Contenido viejo sin `board` sigue siendo válido.
- El sitio público y el preview **ignoran** `board`. No hay migración de base: vive dentro del JSON del contenido.

### A8. Pruebas
- Unitarias: `website-links.ts` (vínculos salientes, rotos, entrantes al borrar), auto-layout sin `board`, esquema con y sin `board`.
- E2E (Playwright, extender el del editor): abrir vista Páginas en el sitio demo multipágina, ver la flecha Inicio → Habitaciones, crear un vínculo arrastrando el punto del botón a otra página, deshacer, doble clic para entrar a Editar y `Esc` para volver, publicar y verificar que el botón del sitio público navega a la página correcta.
- `tsc`, lint, `npm test` y E2E en verde. Mantener el umbral de cobertura del editor (sumar `website-links.ts` al umbral).

### Fuera de este paquete
- Transiciones animadas entre páginas, edición de varias páginas a la vez y comentarios sobre el lienzo.
- Identidad visual tuhotel (logo, favicon, íconos PWA, paleta del panel): Paquete 18.

Registrar como D-169 (Parte 0) y D-170 (vista de páginas). Referencia visual: el lienzo «tuhotel — identidad visual y editor del sitio», tablero «Editor del sitio».
