# Cómo cambiar el diseño de Recepción (etapa 1)

La pantalla «El día» (y la pestaña «En casa») se dibujan con tokens y
componentes compartidos. Los tokens nuevos solo aplican dentro de
`.reception-scope`: ningún otro módulo cambia de aspecto.

## Dónde se cambia cada cosa

| Qué | Dónde |
|---|---|
| Colores, tipografías, radios y alturas | `src/app/(app)/dashboard/[hotelId]/reception/reception-tokens.css` (variables `--rec-*` bajo `.reception-scope`) |
| Fuentes (Bricolage Grotesque 800 + Inter) | Constantes `bricolage`/`inter` en `reception/page.tsx` (variables `--font-bricolage`/`--font-inter`) |
| Botones (variantes y tamaños táctiles) | `src/components/ui/button.tsx` (`accentOutline`, tamaño `touch`; `buttonClass()` para enlaces) |
| Tarjeta de reserva (dibujo, detalle colapsado, zona de PIN) | `src/app/(app)/dashboard/[hotelId]/reception/booking-card.tsx` (se abre tocando la fila —botón del encabezado, sin flecha—; abierto tras cada acción vía `sessionStorage` por reserva; búsqueda/escaneo con una sola reserva la abre de entrada con `defaultOpen`) |
| Acciones de una tarjeta | Lista `BookingCardAction[]` en `page.tsx` (función interna del armado de tarjetas): link, desplegar detalle o desplegar PIN. Agregar una acción no toca el dibujo |
| Pestañas con contador grande | `tone="display"` en `src/components/ui/tabs.tsx`; etiquetas/cortas y conteos en el arreglo de pestañas de `page.tsx` |
| Insignias y avisos | `src/components/ui/badge.tsx` y `alert.tsx`; la franja de novedades vive en `page.tsx` |
| Número de habitación | `src/components/ui/room-number.tsx` |
| Campos de formulario | `src/components/ui/field.tsx` (`Field`/`inputClass`); los formularios actuales conservan sus clases |
| Ventana inferior (búsqueda en celular) | `src/components/ui/bottom-sheet.tsx` + `MobileReceptionSearchButton` en `reception/search-form.tsx` |
| Barra inferior de acción (escanear en celular) | `src/components/ui/action-bar.tsx`, usada al final de `page.tsx` |

## Formularios de las etapas siguientes (no rediseñados todavía)

Check-in (`checkin-form.tsx`), check-out compartido
(`src/components/checkout-form.tsx`), registro de pago, escaneo
(`scan-session.tsx` y la pantalla móvil) y cambio de habitación
(`traslado/`) conservan su lógica y su aspecto actual: en esta etapa
solo se despliegan desde la tarjeta.

## Menú y shell del panel (22/12/2026)

| Qué | Dónde |
|---|---|
| Lateral de escritorio, franja de celular y menú a pantalla completa | `src/app/(app)/sidebar.tsx` (grupos e ítems en `GROUPS`; el estado abrir/cerrar vive en `AppMenuProvider` del mismo archivo) |
| Botón de menú junto al título (solo «El día») | `MobileMenuButton` en `sidebar.tsx`, usado en el encabezado de `reception/page.tsx` |
| Buscador general (disparadores escritorio/celular) | `triggerClassName`/`triggerContent` en `src/app/(app)/global-search.tsx`; el overlay y Ctrl+K no cambian |
| Ancho del contenido en escritorio | `lg:pl-[260px]` en `src/app/(app)/layout.tsx` (debe coincidir con el `w-[260px]` del lateral) |
| Buscador de Recepción (un solo campo, Enter) | `reception/search-form.tsx` (`ReceptionSearchForm`) |
