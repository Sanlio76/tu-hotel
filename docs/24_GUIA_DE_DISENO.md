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

## Pulido visual (Paquete 15)

- **Botón principal único**: `brand-800` en todo el sistema (sin botones
  negros sueltos). Deshabilitado = marca apagada (`brand-800/40` en primary,
  `opacity-40` en el resto), definido una sola vez en `ui/button`.
- **Dinero**: usar `formatMoney` de `src/lib/format` — sin decimales cuando el
  monto es entero (`,00` se omite) y el cero sin signo (`$ 0`). Nombres al
  mostrar: `titleCaseName` (Capitalización de Título), sin tocar el dato guardado.
- **Texto «Agregar»** (nunca «Añadir») en toda la interfaz.
- **Venta (POS)**: modo de cobro como selector **segmentado**; por defecto
  **tocar un producto suma 1** al pedido (el modo cantidad+Agregar se conserva
  como opción `pos_add_mode` en Configuración → Cobros). Tarjetas de producto
  ≥120 px de alto con precio destacado; filtros alineados con `Field`.
- **Kiosco**: QR ≥180 px con leyenda ≥18 px; botones ≥56 px del mismo estilo;
  descripción ≥20 px con degradé inferior fuerte y «Ver más» tras 3 líneas;
  logo del organizador ≥72 px; paginación con blancos táctiles ≥16 px y barra
  de progreso fina; tocar pausa el carrusel ~60 s; deslizar cambia de evento.
  Fotos de evento horizontales, mínimo 1920×1080 (guía del portal del editor).
- **Recepción**: encabezado con alturas parejas y buscador con estilo de entrada
  normal; acción principal de la tarjeta arriba a la derecha; «Cuenta» plegada
  con el saldo en el título y «Total $X · Pendiente $Y» en el encabezado;
  indicadores clicables a su pestaña; «En casa» = check-in hecho y estadía que
  incluye hoy (coherente con Ocupación).
- **Calendario**: rango en formato «11 dic – 24 dic 2026»; «Nuevo bloqueo» como
  botón de esquina en el encabezado; filtros automáticos (debounce 300 ms, sin
  botón Filtrar); Confirmada celeste vs En casa verde con ✓ (contraste AA y
  diferencia para daltonismo); líneas finas, zebreado suave y resaltado de
  fila/columna al pasar el mouse; barras que empiezan/terminan a mitad de las
  celdas de entrada/salida.
- **Sidebar**: barra de scroll fina (`scrollbar-width: thin`); grupos plegables
  persistidos cuando el menú crece. Encabezado con tooltips/`aria-label` en
  íconos y notificaciones agrupadas por tipo con contador.

## Plataforma

- Título de pestaña, encabezado del panel, portada, login y metadatos: `tuhotel`.
- Tipografías del sitio público: self-hosted (`src/lib/site-font-google.ts`);
  el panel usa Geist.
