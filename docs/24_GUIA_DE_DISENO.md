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
| `SearchSelect` | Combobox buscable accesible (filtra sin acentos, teclado, input oculto con el valor para formularios); modo local (hasta ~1000 opciones, máx. 50 visibles) o remoto (servidor, debounce 250 ms, mínimo 2 caracteres). |
| `ListToolbar` | Barra de listados: búsqueda + filtros + contador + limpiar + paginación; estado en la URL (`?q=&status=&category=&from=&to=&page=`). |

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

## Búsqueda, filtros y paginación (obligatorio en pantallas nuevas)

- **Desplegable con más de 10 opciones posibles → `SearchSelect`**. Nunca un
  `<select>` nativo para datos que crecen (habitaciones, huéspedes, reservas,
  productos, categorías, usuarios, hoteles, puntos de venta). El componente
  filtra por etiqueta y palabras clave (código + nombre + categoría, sin
  acentos), soporta línea secundaria y `Badge`, opción «Ninguno» cuando el
  campo no es obligatorio, y viaja como `<input type="hidden">` para que las
  server actions actuales no cambien. Listas grandes (huéspedes) van en **modo
  remoto** contra el servidor.
- **Lista que puede superar 20 filas → `ListToolbar` + paginación en el
  servidor** (búsqueda/filtros en la consulta, nunca filtrar todo en el
  navegador). El estado vive en la URL para persistir al recargar y compartir
  enlaces.
- `<select>` simple solo para opciones **fijas y cortas**: idioma, estado,
  medio de pago, tipo de documento, prioridad, método de cobro/seña, ancho de
  ticket, tipografías y demás controles del editor con entre 2 y 10 opciones.

## Plataforma

- Título de pestaña, encabezado del panel, portada, login y metadatos: `tuhotel`.
- Tipografías del sitio público: self-hosted (`src/lib/site-font-google.ts`);
  el panel usa Geist.
