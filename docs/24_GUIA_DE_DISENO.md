# Guía de diseño — sistema visual de los paneles

Guía operativa del Paquete 4. Los componentes viven en `src/components/ui/`
y se usan en las pantallas del panel administrativo. El sitio público de cada
hotel conserva su propio tema (fuentes/colores del editor); esta guía aplica
al panel.

## Componentes (`src/components/ui/`)

| Componente | Uso |
|---|---|
| `PageHeader` | Título, descripción opcional, breadcrumb y acciones a la derecha. |
| `Card` | Contenedor `bg-white` + borde `stone-200` + `rounded-2xl` + `p-6`, con título, descripción y pie de botones opcionales. |
| `Field` | Etiqueta siempre visible + control + ayuda + error. Nunca solo placeholder. |
| `Button` | `primary` (brand-800), `secondary` (borde), `ghost`, `danger`; tamaños `sm`/`md`; estado `loading` con texto "Guardando…". |
| `Badge` | `neutral`, `success`, `warning`, `danger`, `info` para estados. |
| `Tabs` | Pestañas por URL (`?tab=`), enlaces reales navegables por teclado. |
| `EmptyState` | Ícono, título, texto y acción para listas vacías. |
| `DataTable` | Tabla en escritorio y tarjetas apiladas en celular desde las mismas columnas. |
| `Alert` | Mensajes `ok`/`error`/`warning`/`info` (reemplaza los `<p>` armados a mano). |
| `StatCard` | Número grande + etiqueta (Recepción, Reportes). |

## Espaciado y formularios

- Entre secciones de una página: `space-y-8`. Dentro de una `Card`: `space-y-4`.
- Formularios: una columna en celular, máximo dos en escritorio.
- Ancho máximo de formularios: `max-w-2xl`. Las tablas usan el ancho completo.
- Una sola acción primaria por bloque; las destructivas separadas y en `danger`.
- Formularios de alta detrás de un botón "Nuevo …" (desplegable), no siempre abiertos.
- Títulos de sección: `text-base font-semibold text-stone-900` (no mayúsculas grises).

## Fechas visibles

Siempre legibles en español (`src/lib/date-format.ts`), nunca ISO:
`5 ene → 6 ene 2028 · 1 noche` (`formatStayRange`), `5 ene 2028` (`formatDateEsAr`).

## Color

- Marca: `brand-*` (acción primaria) y `accent-*` (detalles). Paleta sin cambios por ahora.
- `amber-*` queda solo con función semántica (avisos y estados de advertencia).
- Nombre de plataforma en la interfaz: **tuhotel**. Los datos del hotel
  ("La Giraldilla" y su sitio público) no se renombran.

## Plataforma

- Título de pestaña, encabezado del panel, portada, login y metadatos: `tuhotel`.
- Tipografías del sitio público: self-hosted (`src/lib/site-font-google.ts`);
  el panel usa Geist.
