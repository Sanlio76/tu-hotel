# Paquete 20 — Orden visual del panel: Fase A «Alojamiento y tarifas»

Origen: decisión del responsable, 14/12/2026 (diseño aprobado en el lienzo, artboard «Alojamiento y tarifas — con tabs», página «Panel del hotel»). Relevamiento de base: `tuhotel/Relevamiento-orden-visual-14-12-2026.md` (Proyecto «WEB HOTELES»).

## Reglas de trabajo (AGENTS.md y CLAUDE.md, sin excepciones)
- Una rama nueva por fase, pull request, y verificar: `npm run typecheck`, `npm run lint`, `npm test` y las E2E de lo tocado. La suite E2E completa se corre una vez, sobre `master` actualizado, antes de publicar.
- **No publicar ni desplegar.** Solo cuando el responsable lo pida.
- **Solo interfaz.** Sin migraciones, sin cambiar reglas de precio, permisos ni acciones del servidor. Si hace falta una migración, detenerse y avisar.
- Antes de escribir código de Next.js, leer la guía correspondiente en `node_modules/next/dist/docs/`.
- Datos ficticios. Sin secretos en repo, docs ni capturas.
- Al terminar, registrar en `WORKLOG_AI.md`, `DECISIONS.md`, `ASSUMPTIONS.md` y `BACKLOG.md`.
- Un paso por vez: esta entrega es **solo la Fase A**. No adelantar B ni C.

## Qué se cambia (hecho comprobado en el panel actual)
Hoy Habitaciones y Tarifas son dos módulos con acordeones chicos («▸ Nuevo tipo», «▸ Editar tipo», «▸ Editar habitación»), un Guardar por bloque, dos precios que se pisan en el tipo (campo Tarifa y «Precio del tipo por noche»), «Ocupación»/«Máximo» sin explicar, el texto «Hoy cobra… heredada del tipo» repetido en cada fila, y «Dar de baja» lejos del nombre.

## Qué se construye
Una sola pantalla **«Alojamiento y tarifas»** con 4 tabs: **Habitaciones · Tipos · Tarifas · Promos**.

### Estructura común de la página
- Título, una frase («Qué habitaciones tiene el hotel y cuánto cobra cada una. Las reservas ya hechas conservan su precio.») y botón principal arriba a la derecha que cambia por tab: «+ Nueva habitación», «+ Nuevo tipo», «+ Nueva tarifa», «+ Nueva promo».
- Tabs con contador (ej. «Habitaciones 6»), la activa con subrayado picaporte (#C8932F). El tab activo va en la URL (`?tab=habitaciones|tipos|tarifas|promos`), igual que Configuración.
- **Menú lateral: no se toca** (el responsable lo aprobó como está). Un solo ítem «Alojamiento y tarifas» reemplaza a «Habitaciones» y «Tarifas». Sin ocultar ni fijar el menú.

### Tab Habitaciones
- Buscador por código o piso + chips de filtro por tipo (Todas, Doble, Triple, Suite…).
- Tabla: Habitación · Tipo · Piso · Precio por noche (con «del tipo» o «precio propio» en gris chico) · Estado.
- Al tocar una fila se abre un **panel lateral** (derecha, ~420 px, con botón cerrar) con tres grupos:
  1. **Datos:** Código o nombre, Piso (opcional), Tipo de habitación.
  2. **Cuánto cobra por noche**, tres opciones excluyentes: «El precio de su tipo» (por defecto), «Otra tarifa» (elige de las tarifas creadas) y «Un precio propio» (muestra Precio por noche y Persona extra). Debajo: «Hoy cobra $ X…».
  3. **Foto (opcional):** vista previa si existe; subir archivo o pegar enlace.
- Pie fijo del panel: un solo **Guardar cambios** y, separado, **Dar de baja esta habitación** (rojo, con confirmación; baja lógica como hoy).
- Debajo de la tabla, el texto del diseño sobre «Cargar varias a la vez». **Esa carga masiva queda fuera de la Fase A**: dejar el texto sin enlace o no mostrarlo, y registrarla como pendiente en BACKLOG.

### Tab Tipos
- Tarjetas (foto o «Sin foto», nombre, «1–2 personas · 3 habitaciones», precio por noche).
- Panel lateral: Nombre; **«Personas, desde / hasta»** (reemplaza «Ocupación» y «Máximo»); Tarifa (un tipo siempre tiene tarifa); «Hoy cobra…»; Foto; Guardar.
- Eliminar el campo «Precio del tipo por noche» como entrada separada **solo en la presentación**: el monto se ve y se cambia en la tab Tarifas. Mantener la regla vigente (E.134 / `set_category_own_price`); si el comportamiento actual no permite quitarlo sin cambiar lógica, conservarlo y registrar la diferencia como supuesto.

### Tab Tarifas
- Tabla: Tarifa · Lun a jue · Vie y sáb · Se aplica a («Tipo Doble · 3 habitaciones»).
- Bloque «Qué días cuentan como fin de semana» con «Cambiar» (una sola vez por hotel, como hoy).
- Aviso de dólar como **una sola** opción avanzada para todo el hotel, no una por tarifa y sin un Guardar por fila.
- Nombre de la tarifa sin repetir el del tipo (hoy: «Tarifa Habitación Doble · Automática de Habitación Doble»).

### Tab Promos
- Lista de promos (nombre, qué es, estado Vigente/Pausada). Reutiliza lo que hoy vive en `rates/promos` y «estadía mínima», sin cambiar reglas.

### Compatibilidad
- Las rutas actuales de Habitaciones, Tarifas y Promos redirigen a la nueva pantalla con el tab correcto; no deben dar 404 ni romper enlaces guardados.
- Reutilizar las acciones de servidor, validaciones, permisos por módulo/acción y auditoría que ya existen. Dinero en centavos y moneda, como hoy.

### Estilo
Marca vigente: Quicksand 700 para títulos, laguna #134E48, picaporte #C8932F, arena #F6F3EC, tinta #1C2624. Botón principal laguna; destructivo rojo y siempre con confirmación. Objetivos táctiles de al menos 44 px. Debe verse bien también en el ancho de un celular (tabla con scroll horizontal, panel a pantalla completa).

## Componentes compartidos
Crearlos en esta fase, con nombres genéricos, **para reutilizarlos en las fases siguientes**: plantilla de página (título + frase + acción principal), tabs, panel lateral de edición (con pie de acciones), tabla con filtros. No duplicar estilos dentro de la pantalla.

## Criterios de aceptación (evidencia obligatoria)
1. Las 4 tabs se abren desde el menú y por URL; el tab activo sobrevive a recargar.
2. Se crea, edita y da de baja una habitación desde el panel con un solo Guardar; los tres modos de precio se guardan y «Hoy cobra…» coincide con la regla de precio vigente (habitación propia → tarifa de la habitación → tarifa del tipo).
3. Caso ficticio: Doble $100.000 en semana / $130.000 en fin de semana, habitación 102 con precio propio; los precios de las reservas existentes no cambian.
4. Las rutas viejas redirigen bien.
5. Aislamiento por hotel y permisos intactos (un usuario sin permiso de módulo no ve la pantalla).
6. `typecheck`, `lint`, `npm test` y E2E de lo tocado en verde (actualizar los specs que apuntaban a las pantallas viejas). Capturas de las 4 tabs y del panel abierto, en escritorio y celular.

## Qué NO hacer
- No tocar el menú lateral, ni Calendario, Reservas, Equipo, Configuración, Reportes u otros módulos.
- No cambiar reglas de precio, promos, estadía mínima ni permisos.
- No publicar.

## Fases siguientes (no empezar sin pedido del responsable)
- **B:** consolidar los componentes compartidos y el glosario único («tarifa mensual del servicio» → «Plan del servicio»).
- **C, una rama por módulo:** Equipo (tabs Personas · Roles, filas en lugar de tarjetas), Reservas (tabs por estado), Configuración (títulos y «Opciones avanzadas»), Reportes (una sola cifra de ocupación), y ajustes menores en Calendario y Recepción.

## Entrega esperada
Resumen en el formato de AGENTS.md: archivos, decisiones, evidencia, estado y próximo paso, separando hecho comprobado, decisión del responsable, propuesta, supuesto y pregunta abierta.
