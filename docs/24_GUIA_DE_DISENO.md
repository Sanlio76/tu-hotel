# Guía de diseño — sistema visual de los paneles

Guía operativa del Paquete 4. Los componentes viven en `src/components/ui/`
y se usan en las pantallas del panel administrativo. El sitio público de cada
hotel conserva su propio tema (fuentes/colores del editor); esta guía aplica
al panel.

## Componentes (`src/components/ui/`)

| Componente | Uso |
|---|---|
| `PageHeader` | **Único encabezado del panel**: título en Quicksand 700 color tinta, descripción opcional, breadcrumb y acciones a la derecha. No armar `<h1>` a mano. |
| `PageTemplate` | Pantalla con pestañas: `PageHeader` + acción principal que cambia por pestaña + contenido. Usada en «Alojamiento y tarifas». |
| `Card` | Contenedor `bg-white` + borde `stone-200` + `rounded-2xl` + `p-6`, con título, descripción y pie de botones opcionales. |
| `Field` | Etiqueta siempre visible + control + ayuda + error. Nunca solo placeholder. |
| `Button` | `primary` (brand-800), `secondary` (borde), `ghost`, `danger`; tamaños `sm`/`md`/`lg` (`lg` = acción principal, 44 px); estado `loading` con texto "Guardando…". Para un `<Link>` o un `<button>` armado a mano, `buttonClass(variant, size)`: no copiar clases. |
| `Badge` | `neutral`, `success`, `warning`, `danger`, `info` para estados. |
| `Tabs` | Pestañas por URL (`?tab=`), enlaces reales navegables por teclado. Opcionales: `count` (contador) y `tone="accent"` (subrayado picaporte, 44 px). |
| `SidePanel` + `PanelGroup` | Panel lateral de edición (420 px; pantalla completa en celular), abierto por la URL, con pie fijo de acciones: un solo «Guardar cambios» y la destructiva aparte. |
| `FilterTable` | Tabla con buscador y chips en la URL; filas que abren su panel; en celular se desplaza en horizontal. |
| `ConfirmSubmit` / `ConfirmButton` | **Confirmación única** de toda acción destructiva, en dos pasos y en la misma pantalla (no `window.confirm`). `ConfirmSubmit` envía su formulario; `ConfirmButton` llama a una función. |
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

## Glosario único (Paquete 20, Fase B)

Las mismas palabras en todo el panel. Si una pantalla usa otra, se corrige a esta.

| Decir | No decir | Qué es |
|---|---|---|
| **Alojamiento y tarifas** | Habitaciones / Tarifas (como módulos separados) | La pantalla de habitaciones, tipos, tarifas y promos. |
| **Tipo de habitación** (o «tipo») | Categoría (para habitaciones; sí para productos y eventos) | Grupo de habitaciones iguales (Doble, Suite). |
| **Tarifa** | Precio base, lista de precios | Precio por noche (y de fin de semana) que usa un tipo o una habitación. |
| **Precio propio** | Precio especial, excepción | Precio por noche escrito solo para una habitación; gana sobre la tarifa. |
| **Hoy cobra…** | Precio heredado | Lo que cobra esta noche, con su origen. |
| **Promo** | Oferta, combo (salvo en su descripción) | Paquete o descuento sobre la tarifa normal. |
| **Dar de baja** | Borrar, eliminar (si hay historial) | Baja lógica: se conserva el historial y se puede reactivar. |
| **Eliminar** | — | Solo cuando se borra de verdad (cuentas de usuario), siempre con confirmación. |
| **Plan del servicio** | Tarifa mensual del servicio, abono | Lo que el hotel paga por mes por usar tuhotel. «Tarifa» queda solo para el precio de las habitaciones. |
| **Opciones avanzadas** | Configuración avanzada, extras | Bloque plegado con lo que casi no se toca. |
