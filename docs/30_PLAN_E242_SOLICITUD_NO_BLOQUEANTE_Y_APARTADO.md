# Plan E.242 — Solicitud pendiente que no bloquea + apartado de 30 minutos al pagar

**Estado: SOLO PLAN. Nada implementado, nada aplicado, nada publicado (23/12/2026).**
Decisiones base: **D-323** (la solicitud pendiente no bloquea hasta pagarse o confirmarla el hotel a mano) y **D-324** (apartado de 30 minutos al tocar «Pagar online»; el link de Mercado Pago vence con ese plazo; sin efectivo; todo pago tardío queda registrado y avisado para devolución). Diagnóstico previo en `WORKLOG_AI.md` 8.353. Esta etapa es **obligatoria antes de activar Mercado Pago real**.
**Actualización 23/12/2026:** el responsable **aceptó las decisiones 1 a 8 tal como fueron recomendadas, con máximo 3 apartados por solicitud** (§6), y pidió corregir el borrador SQL con los puntos de §4 (el borrador pasa a ser la futura **migración 0156**; la 0155 quedó reservada para el cierre urgente de permisos de `confirm_web_payment`, en su propia rama sin aplicar).

Archivos de este plan:

- Este documento: comportamiento, casos borde, visibilidad, pruebas y decisiones.
- `docs/e242/borrador-migracion-0156-e242.sql`: la migración completa en borrador (futura **0156**), **fuera de `supabase/migrations/`** (no la aplica el runner). Al autorizar la implementación se copia a `supabase/migrations/0156_*.sql` tras contrastarla función por función.
- `docs/e242/borrador-rollback-e242.sql`: cómo volver atrás si ya se aplicó.

---

## 1. Cómo se comporta hoy (comprobado) y qué cambia

### Hoy

1. **La solicitud frena todo desde que nace.** En cuanto un huésped web envía el formulario, su solicitud queda `pending` y retiene la habitación en tres capas a la vez:
   - la restricción de exclusión de la base (`booking_rooms_no_overlap`, 0013) trata `pending` como ocupado;
   - la disponibilidad pública por categoría (`category_availability`, 0021) cuenta las `pending` como ocupadas, así que el tipo puede figurar «sin disponibilidad» por una solicitud impaga;
   - la creación web (`create_web_booking_server`, 0127) solo asigna habitaciones sin `pending`/`confirmed` encima: si la pedida tiene una solicitud esperando, directamente no se la ofrece y, si no queda otra, la solicitud ni nace («No hay suficientes habitaciones libres»).
2. **Ese freno dura hasta el vencimiento general**: al crear, la web fija `expires_at = ahora + TTL del hotel` (defecto 24 h, configurable). Un cron cada minuto (`expire_pending_bookings`, 0016/0044) pasa las vencidas a `expired` y libera. Abrir Reservas del hotel también barre las del hotel.
3. **Tocar «Pagar online» hoy no aparta nada**: no queda registro del inicio del pago, la preferencia de Mercado Pago se crea sin expiración propia (`src/lib/payments.ts`) y el link sirve hasta que Mercado Pago decida. Si el huésped abandona en MP, su solicitud sigue reteniendo la habitación hasta 24 h (o lo que dure el TTL).
4. **Al pagar o confirmar no hay re-chequeo de disponibilidad**: `initiateWebPayment`, `confirm_booking` (panel) y `confirm_web_payment` (webhook) confían en la exclusión. Como `pending` ya bloqueaba desde el origen, el conflicto era casi inalcanzable… pero si llegara, el webhook rebotaría 500 y el pago **no quedaría registrado** aunque MP ya cobró (8.353). Peor caso actual: si al llegar el webhook la reserva ya no está `pending`, la ruta responde OK **sin registrar nada**: dinero invisible.
5. **Lo visible ya cambió en el paso anterior (8.354, publicado)**: tras enviar, la pantalla dice «Número de solicitud» y «Pendiente de confirmación», con el botón «Consultar al hotel» (enlaces simples a WhatsApp/teléfono/email, sin envíos automáticos). Eso no se toca.

### Qué cambia con E.242 (en lenguaje simple)

**Para el huésped:**

- Enviar la solicitud **ya no aparta la habitación**. Es un pedido registrado, con su número de solicitud. Dos huéspedes pueden pedir la misma habitación para las mismas fechas: ninguno rebota por el pedido del otro.
- Cuando toca **«Pagar online»**, recién ahí la habitación queda **apartada para esa solicitud por 30 minutos**. Si paga dentro de ese plazo, la reserva se confirma y nadie más la toma.
- El **link de Mercado Pago vence a los 30 minutos** del apartado (sin extenderlo). Si no paga, el apartado se libera solo (máximo **3 apartados por solicitud**), pero la solicitud sigue viva hasta su vencimiento general (24 h por defecto): puede volver a tocar «Pagar online» (ver Decisión 1) o coordinar con el hotel.
- Si el pago llega tarde, **no se pierde ni se confirma en silencio**: queda registrado y el hotel lo ve marcado para devolverlo o coordinar (ver §2, caso «paga después de los 30 minutos»).
- «Consultar al hotel» sigue igual: abre WhatsApp/teléfono/email del hotel, sin envíos automáticos.

**Para el hotel:**

- En el **calendario**, una solicitud pendiente se sigue viendo (punteada), pero **no bloquea**: una habitación con una solicitud encima se puede seguir vendiendo. Lo que sí bloquea es una reserva confirmada o un apartado de pago vigente (30 min).
- En **Reservas**, las solicitudes viven en la pestaña **Pendientes** (con contador), con la etiqueta «Solicitud pendiente» y, una vez implementada la pantalla, el detalle de a cuánto le falta para vencer y hasta cuándo dura el apartado si lo tiene (§3).
- **Confirmar a mano** sigue siendo posible (coordinación por WhatsApp/teléfono), pero ahora con red de seguridad: si la habitación ya se confirmó para otra reserva o está apartada por un pago en curso, el sistema frena con un mensaje claro en vez de pisar al otro huésped (§2).
- Si entra un **pago que no puede confirmar** (llegó tarde con la habitación ya ocupada o bloqueada, la solicitud venció, o es un pago nuevo sobre una reserva ya confirmada), queda registrado y marcado «pago a revisar»: el hotel devuelve por Mercado Pago o coordina otro cuarto/fecha. El dinero nunca queda invisible. (El pago acreditado con la habitación todavía libre sí confirma, Decisión 2.)
- **Gana quien confirma/paga primero.** La perdedora no desaparece: sigue pendiente (sin bloquear) hasta su vencimiento general, para que el hotel la coordine o la deje vencer.

---

## 2. Qué pasa si… (casos pedidos)

### a) Dos huéspedes quieren la misma habitación

1. Huésped A envía la solicitud el lunes 10:00 → queda `pending`, **sin bloquear**, habitación asignada como referencia pero libre para otros.
2. Huésped B envía la misma habitación y fechas 10:05 → también queda `pending` (hoy esta segunda solicitud directamente no nacería). Coexisten dos solicitudes sobre la misma habitación.
3. B toca «Pagar online» 10:10 → el servidor intenta el apartado: A no tiene apartado ni confirmación, así que **B aparta** hasta 10:40. Desde ese momento, A ya no puede apartar (recibe «ya no está disponible») pero su solicitud sigue registrada. (Este es el apartado N.º 1 de la solicitud de B: el máximo es **3 por solicitud**, §6.)
4. B paga 10:25 → el webhook confirma la reserva de B. La solicitud de A queda pendiente sin apartado: el hotel puede coordinar otro cuarto o dejarla vencer. Si A ya había tocado «Pagar online» antes que B, los roles se invierten.
5. Carrera exacta (los dos tocan «Pagar online» en el mismo segundo): el primero que graba el apartado gana; el segundo choca contra la restricción de exclusión y recibe el mismo mensaje amable, y su preferencia de MP **ni se crea** (el apartado se toma antes de crear la preferencia).

La habitación sigue guardándose en la solicitud desde el alta (asignada al crear). La alternativa —guardar solo la categoría hasta confirmar— se descartó por ahora: es un cambio mucho mayor (precios por habitación, reglas por cuarto) y no hace falta para cumplir D-323/D-324. Queda como Decisión 8 por si el responsable prefiere revisarlo.

### b) Alguien paga después de los 30 minutos

Tres subcasos, todos con el dinero **registrado** (nunca invisible):

1. **El link venció y el huésped no pudo pagar en MP**: no hay pago. Vencido el apartado, la solicitud vuelve a no bloquear; el huésped puede reintentar (Decisión 1) o coordinar.
2. **Pagó dentro del plazo pero el webhook llega después** (MP tarda en notificar): la solicitud sigue `pending` y, si la habitación sigue libre, **se confirma igual** — pagó en tiempo y de buena fe. Si en el medio otro huésped confirmó esa habitación, entra el caso 3.
3. **Pagó tarde de verdad** (apartado vencido hace rato, con preferencia vieja, o solicitud ya vencida/cancelada):
   - Si la solicitud sigue `pending`, la habitación está libre, sin bloqueo de habitación encima y el monto cubre la seña: el borrador la **confirma** (Decisión 2 aceptada: se confirma, no se devuelve un dinero que el hotel puede quedarse con el huésped adentro). Si la habitación ya está ocupada por otra confirmación, hay un apartado ajeno vigente o el hotel la bloqueó (mantenimiento) en esas fechas: el pago se **registra igual**, la solicitud **queda pendiente** marcada `late_payment_review` y el hotel ve el aviso para devolver por MP o coordinar el cambio. El webhook responde OK (200) para que MP no reintente en loop.
   - Si la solicitud ya no está `pending` (vencida a las 24 h, cancelada): el pago se **registra igual**, la reserva no cambia de estado y queda marcada para revisión/devolución.
   - Si la reserva **ya está confirmada** (p. ej. el huésped paga de nuevo con otra preferencia o un link viejo después de que la primera seña confirmó): ese pago **nuevo también se registra y se marca** `late_payment_review` para revisión — no se ignora ni se confirma dos veces.
   - Reintentos del webhook con el **mismo** pago: no duplican. La comparación es **exacta** contra las notas conocidas que escribe la función —nada de prefijos—: el pago `mp-1` nunca se confunde con `mp-12`.

### c) El hotel confirma a mano una solicitud cuya habitación ya se ocupó

- Antes de confirmar, el panel re-chequea (nuevo en la migración): si otra reserva confirmó la habitación en esas fechas, o hay un apartado de pago vigente, la confirmación **frena con un mensaje claro** («La habitación ya está ocupada en esas fechas por otra reserva o por un pago en curso. Coordiná con el huésped antes de confirmar esta solicitud.»). La solicitud queda pendiente, sin cambios.
- Los **bloqueos de habitación** (`room_blocks`, p. ej. fuera de servicio por mantenimiento) frenan igual: si el hotel bloqueó el cuarto en esas fechas, la confirmación manual no pasa («La habitación está bloqueada en esas fechas…») hasta liberar el bloqueo. Lo mismo vale para la confirmación por pago (§2.b): el pago se registra, pero no confirma sobre un cuarto bloqueado.
- Qué puede hacer el hotel: coordinar otra habitación y mover la solicitud (`move_booking_room` ya admite mover líneas pendientes), coordinar otra fecha, o cancelar la solicitud. Si la habitación se libera (la otra se cancela/vence), la confirmación pasa.
- La carrera de dos confirmaciones a la vez la sigue cortando la restricción de exclusión; el mensaje de ese choque puntual lo muestra la capa de acciones como hasta hoy.

### d) Vence el apartado (30 minutos sin pagar)

- A los 30 minutos el apartado **se libera solo**: el barrido que ya corre cada minuto (`expire_pending_bookings`) limpia el apartado en cabecera y líneas. La **solicitud no vence**: sigue `pending` hasta su vencimiento general (TTL web, 24 h por defecto).
- Desde ese momento la habitación vuelve a estar libre para cualquiera (otra solicitud puede apartarla, el hotel puede venderla por teléfono).
- El link de MP de ese intento vence junto con el apartado (Decisión 4), así que el huésped no puede pagar «por el link viejo» a los 45 minutos; si quiere pagar, toca «Pagar online» de nuevo (Decisión 1): **máximo 3 apartados por solicitud** — el cuarto intento se rechaza con el mensaje de coordinar con el hotel, y el hotel siempre puede confirmar a mano si coordinó.

### e) Solicitudes pendientes al momento de migrar

- **No se rompe nada ni se pierde ninguna.** La migración no toca las solicitudes existentes: conservan su `expires_at` (reloj de 24 h) y nacen, a partir de la migración, **sin apartado** (`held_until` NULL).
- Al momento del corte, por la regla vieja, ninguna habitación puede tener dos solicitudes solapadas, así que no hay conflictos que resolver al migrar: la restricción nueva es *más permisiva* (el predicado se achica), no exige limpiar datos.
- Desde la migración, esas solicitudes pendientes dejan de bloquear disponibilidad (el cambio de comportamiento empieza ahí, aunque la app nueva se despliegue minutos después — ver «orden de despliegue» en §5).
- Las que ya estén vencidas sin barrer las limpia el cron de cada minuto, como hoy.

---

## 3. Cómo se ve una solicitud pendiente (que no bloquea) para no perderla de vista

Hoy el panel ya distingue lo pendiente, pero con la regla nueva hay que ajustar textos y datos (solo presentación + traer `expires_at`/apartado en las consultas):

**Calendario (`calendar-view.tsx`, compartido panel y pantalla completa).** Ya existe el lenguaje visual: línea **punteada dorada con patrón diagonal** + leyenda «Pendiente». Con E.242:

- La leyenda/panel de detalle pasa a decir **«Solicitud»** para la pendiente sin apartado, y **«Apartada»** (o «Solicitud apartada») cuando tiene apartado vigente, manteniendo el punteado para ambas (es *la* señal de «todavía no es una reserva»). Lo confirmado sigue sólido verde. Coincide con lo que Huéspedes ya llama «Solicitud pendiente» y con la web («Pendiente de confirmación»).
- El panel de detalle del calendario agrega la línea de vencimiento: «Vence …» (vencimiento general) y, si está apartada, «Apartada hasta las HH:MM». Hoy `expires_at` no se trae en ninguna pantalla del panel: hay que sumarlo a los `select` (sin migración, el dato ya existe).
- **Solape visible:** si una solicitud y una confirmada conviven en la misma habitación/fechas, hoy la celda muestra solo la primera que cubre (`bookingOn` devuelve una). Con la regla nueva esto va a pasar de verdad: la implementación debe apilar/mostrar ambas (confirmada sólida encima, solicitud punteada visible) o al menos derivar al detalle. Es un trabajo de presentación a incluir en la implementación, no un detalle menor.
- El filtro «Solo disponibles en este rango» hoy cuenta la pendiente como ocupación: con la regla nueva debe contar solo confirmadas y apartados vigentes.

**Reservas (lista y detalle).**

- La pestaña **Pendientes** (ya existe, con contador) es la cola natural de trabajo del hotel. La etiqueta pasa de «Pendiente» a **«Solicitud pendiente»** (tono warning ya existente) y debajo del origen/saldo se muestra «Vence en …» / «Apartada hasta las HH:MM» según corresponda.
- En «Todas» la solicitud sigue mezclada por fecha de creación (como hoy); el contador de Pendientes es el aviso.
- El detalle de cuenta usa hoy un chip verde uniforme para todos los estados: para `pending` pasa al badge warning «Solicitud pendiente» con la línea «Vence …» bajo la cabecera. Confirmar/Cancelar siguen viviendo en la lista y en el calendario, como hoy.
- Si entra un **pago a revisar** (`late_payment_review`), la fila y el detalle muestran un aviso destacado («Pago recibido a revisar: la habitación se ocupó / llegó tarde — devolver o coordinar») enlazando a la cuenta, donde el pago ya quedó registrado como movimiento más. La marca también debe verse si la solicitud terminó vencida/cancelada después (pestaña Canceladas aclara «Vencidas» hoy).

**Recepción («Hoy»).** Hoy las pendientes no aparecen en las listas de Recepción (solo Confirmadas/En casa); solo se ven buscándolas. Cambio mínimo propuesto: un chip con contador «Solicitudes pendientes» que enlaza a Reservas→Pendientes. Incluirlas en «Llegan hoy» sería un cambio de lógica aparte (no se propone acá).

**Web pública.** Sin cambios respecto de 8.354, salvo el fin del apartado cuando el huésped toca «Pagar online» (dato nuevo del servidor): mientras dure, la pantalla puede decir «Tu habitación está apartada hasta las HH:MM mientras completás el pago».

---

## 4. Migración: qué toca y cómo se vuelve atrás

### El borrador (`docs/e242/borrador-migracion-0156-e242.sql`, futura 0156)

Todo en una transacción, reescribiendo las definiciones vigentes (no parches sueltos):

1. **Columnas**: `bookings.hold_started_at`, `hold_expires_at`, `hold_attempts` (máx. 3 apartados por solicitud), `late_payment_review`; `booking_rooms.held_until` (copia por línea para que la exclusión pueda ver el apartado). Sin backfill.
2. **Restricción de exclusión**: de `pending|confirmed` a `confirmed OR (pending AND held_until NOT NULL)`. Corrección del 23/12: **ninguna línea que no esté `pending` puede bloquear por `held_until`** — el predicado lo exige, así un `held_until` residual en una línea cancelada/vencida/confirmada jamás retiene (y además cancelar y vencer lo limpian, puntos 6 bis y 9). Detalle honesto: el predicado no puede usar `now()`, así que un apartado *pendiente* recién vencido bloquea en la exclusión hasta que barre el cron (≤1 min); las funciones de disponibilidad sí comparan contra `now()` y lo liberan antes. Nunca sobrevende.
3. **Disponibilidad y cotización web** (`category_availability` 0021, `public_category_quotes` 0122, `public_category_quote` 0137): «ocupada/libre» = confirmada o apartado vigente.
4. **Alta web** (`create_web_booking_server` 0127): la elección de habitación libre deja de excluir pendientes sin apartado (por eso dos solicitudes pueden nacer sobre la misma habitación).
5. **Alta desde el panel** (`create_booking` 0127), **mover de habitación** (`move_booking_room` 0127) y **traslado dentro de la estadía** (`transfer_booking_room` 0110, §8 bis del borrador): el chequeo de solape frena solo ante confirmada ajena o apartado vigente ajeno.
6. **Confirmación manual** (`confirm_booking` 0018): re-chequeo con mensaje claro (confirmada ajena, apartado vigente **o bloqueo de habitación**) + limpieza del apartado al confirmar.
6 bis. **Cancelación** (`cancel_booking` 0018): mismo cuerpo, pero limpia el apartado en cabecera y líneas al cancelar (una solicitud apartada liberada al instante no deja `held_until` cargado).
7. **Nueva `start_web_payment_hold`**: toma el apartado de 30 min (idempotente si ya está vigente y **no cuenta como intento**; tope = vencimiento general; **máximo 3 intentos por solicitud**; frena si la habitación se ocupó o está bloqueada, con mensaje para el huésped). Solo `service_role`: la llama el servidor antes de crear la preferencia de MP.
8. **`confirm_web_payment` reescrita** (0136): devuelve `confirmed | late_registered | already_processed`; registra **todo** pago aprobado nuevo —el que confirma, el tardío **y el que llega sobre una reserva ya confirmada**— marcando `late_payment_review` cuando no confirma; el mismo pago no se duplica comparando la nota de forma **exacta** (sin prefijos); los **bloqueos de habitación** frenan la confirmación pero no el registro. **Sin EXECUTE para `authenticated`** (solo `service_role`, con revoke explícito a PUBLIC/anon/authenticated al recrearla: los default privileges no deben reabrirla — mismo cierre que la 0155).
9. **Barrido** (`expire_pending_bookings` + `..._for_hotel`): dos relojes — libera el apartado vencido sin vencer la solicitud, y vence la solicitud completa limpiando `held_until` de sus líneas. El cron de cada minuto ya existente lo corre.

**Inventario completo de «pending como ocupado» (búsqueda en todas las migraciones y en `src/`, 23/12/2026) — disposición de cada lugar:**

| Lugar | Situación | Disposición en el borrador |
|---|---|---|
| `category_availability` (0021) | Cuenta pending como ocupada | Reescrita (§3): confirmada o apartado vigente |
| `public_category_quotes` (0122) y `public_category_quote` (0137) | «Libre» excluye pending | Reescritas (§4/§5) con el predicado nuevo |
| `create_web_booking_server` (0127) | No asigna habitaciones con pending | Reescrita (§7) |
| `create_booking` panel (0127) | Frenaba por pending ajena | Reescrita (§6) |
| `move_booking_room` (0127) | Frenaba por pending ajena en destino | Reescrita (§8) |
| `transfer_booking_room` (0110) | Frenaba el traslado por pending en destino | Reescrita (§8 bis) |
| `maintenance_ticket_conflicts` (0108) | Avisaba a reubicar también por pending | Reescrita (§8 bis): solo confirmadas/apartadas |
| `cancel_booking` (0018) | Al cancelar dejaba el apartado cargado (con la regla vieja del borrador habría seguido bloqueando) | Reescrita (§6 bis): limpia apartado |
| Barridos `expire_*` (0016/0037) | Al vencer la solicitud dejaba `held_until` en líneas canceladas | Corregidos (§9): limpian al vencer |
| Resto de caminos de estado (check-in/out, no-show, undo, confirmaciones) | Llegan a `cancelled`/`confirmed` con el apartado ya limpio; y con el predicado nuevo (§2) un residual no bloquea | Sin cambio, documentado en el borrador (§12) |
| `room_occupancy` (0059) | Devuelve filas pending/confirmed con su estado para *mostrar* | Sin cambio SQL; la app (§3) pinta pending punteada, también en la rama sin `bookings.view` |
| `booking_guests_quote` / `set_booking_guests` (0127) | Cuentan y seleccionan líneas **propias** pending/confirmed para recalcular precio | Sin cambio (no es bloqueo entre reservas) |
| `panel_booking_quote` (0137), `hotel_room_prices` (0127), `public_category_occupancy` (0127) | Solo precios; sin chequeo de reservas | Sin cambio |
| `validate_booking_rules` (0119) | Reglas de estadía, sin solapes | Sin cambio |
| Calendario «Solo disponibles» + solape en celda (`calendar-view.tsx`) | La app cuenta pending como ocupación y muestra una sola reserva por celda | Cambio de app (§3), sin SQL |
| Web pública (`getAvailability` y cotizaciones) | Consume las RPC de arriba | Sin cambio de app (hereda la regla nueva) |
| Recepción | No lista pendientes (solo confirmadas/en casa) | Sin cambio de lógica; chip contador propuesto (§3) |

**Cambios de app que acompañan (no están en el SQL, van en la misma implementación):**

- `initiateWebPayment`: después de validar, llamar `start_web_payment_hold`; si frena, mostrar el mensaje y **no** crear la preferencia. Al crearla, fijar su expiración = fin del apartado y excluir medios en efectivo (verificar contra la doc de MP al implementar; hoy `createPaymentPreference` no manda expiración).
- Webhook: si la reserva no está `pending`, ya no ignorar el pago en silencio — pasa por `confirm_web_payment` igual; tratar `late_registered` como 200 (registrado y avisado) y errores reales como 500. La consulta previa del webhook debe traer también vencidas/canceladas para este camino.
- Pantallas del §3 (etiquetas, vencimientos, solape en calendario, aviso de pago a revisar).
- `room_occupancy` y `validate_booking_rules` **no cambian** (revisadas: la primera devuelve el estado para *mostrar* —la app decide el dibujo—; la segunda es de reglas de estadía, sin solapes). El resto de lugares revisados está en la tabla de inventario de arriba.

### Orden de despliegue (cuando se autorice)

1. Migración primero (con respaldo verificado): la base pasa a la regla nueva; la app vieja sigue funcionando (ignora columnas nuevas; el webhook viejo tolera el retorno texto). Hay una ventana de minutos donde las solicitudes no bloquean y todavía no hay apartados: aceptable, es solo despliegue. Nota de numeración: la **0155** (cierre de `confirm_web_payment`, rama urgente aparte) debería aplicarse antes o junto con esta 0156; como la 0156 recrea esa función, su revoke a `service_role` queda incluido igual, pero el orden limpio es 0155 → 0156.
2. Despliegue de la app enseguida: apartados, link con vencimiento, webhook nuevo y pantallas.
3. Al publicar: cambio de reservas+cobros con migración = **publicación grande (D-224)**: exige suite E2E completa antes (avisando y esperando OK, D-336) además de las pruebas de §5.

### Cómo volver atrás (`docs/e242/borrador-rollback-e242.sql`)

1. Desplegar primero el **código anterior** (deja de pedirse apartados y el webhook vuelve a la función `void`).
2. Exportar la lista de reservas con apartado vigente o `late_payment_review` (al revertir se pierden esas columnas).
3. Pre-chequeo: si desde la migración nacieron solicitudes pendientes solapadas sobre la misma habitación (legales con la regla nueva, ilegales con la vieja), el rollback **aborta a propósito** con el listado: hay que resolverlas a mano (cancelar la perdedora con su función, o moverla de habitación coordinando con el huésped) y reintentar. Nunca se borra en silencio.
4. Aplicar el rollback en transacción (restaura las 13 funciones vigentes tocadas, la exclusión de 0013 y borra las columnas), con respaldo fresco previo, en horario de poco movimiento.
5. Verificar: la restricción vuelve a validar (si `ADD CONSTRAINT` pasa, no quedan solapes), `start_web_payment_hold` ya no existe, y correr las pruebas de reservas/pagos contra el esquema revertido.

---

## 5. Qué pruebas harían falta (criterios de aceptación)

**Base de datos (tests DB de `npm test`, sobre las funciones del borrador):**

1. Exclusión: dos líneas `pending` sin apartado se solapan en la misma habitación sin error; una `confirmed` sí frena a otra `confirmed`; una línea con `held_until` vigente frena a una `confirmed` nueva y, liberado el apartado (`held_until` NULL o vencido barrido), ya no.
2. `category_availability`, `public_category_quotes` y `public_category_quote`: con una `pending` sin apartado figuran libres; con apartado vigente figuran ocupadas; vencido el apartado (simulando el reloj), vuelven a figurar libres sin tocar la solicitud.
3. `create_web_booking_server`: dos solicitudes web sobre la misma y única habitación de la categoría nacen las dos; la tercera también (mientras no haya apartado ni confirmada); sigue rechazando si hay confirmada o bloqueo.
4. `start_web_payment_hold`: aparta 30 min y copia `held_until` a las líneas; segundo toque dentro de la ventana devuelve el mismo fin sin extender **y sin contar como intento**; frena con mensaje si hay confirmada ajena, apartado ajeno vigente o bloqueo; no pasa el vencimiento general; rechaza solicitud no pendiente/vencida; crea auditoría `hold_start`; **el cuarto apartado de la misma solicitud se rechaza** («máximo de 3 apartados») y cada apartado nuevo tras un vencimiento suma uno (`hold_attempts`).
5. `confirm_web_payment`: pago en plazo confirma y limpia apartado (sin duplicar al reintentar); pago con habitación ya confirmada por otra → registra el pago, marca `late_payment_review`, la solicitud sigue `pending`, devuelve `late_registered`; pago sobre solicitud vencida/cancelada → registra y marca sin cambiar el estado; monto menor a la seña en solicitud viva sigue rechazando como hoy. **Y** (correcciones 23/12): pago **nuevo** sobre reserva **ya confirmada** → se registra y se marca (sin cambiar el estado); el mismo pago no se duplica comparando **exacto** (un id `mp-1` no se confunde con `mp-12`); con **bloqueo de habitación** vigente en esas fechas → registra y marca, no confirma; un usuario `authenticated` recibe **42501** al invocarla y solo `service_role` puede (ACL efectivo tras recrearla, como en la 0155).
6. `confirm_booking`: confirma una solicitud con otra pendiente sin apartado encima (la otra queda); frena con el mensaje nuevo si hay confirmada ajena o apartado vigente **o bloqueo de habitación en esas fechas**; limpia su propio apartado.
7. Barrido: apartado vencido libera solo el apartado (solicitud sigue `pending` con su `expires_at`); solicitud vencida → `expired` y líneas `cancelled` **con `held_until` en null** (asertar el valor, no solo el estado); versión por hotel espeja a la global.
8. `create_booking` (panel) y `move_booking_room`: cargar/mover una confirmada sobre una pendiente sin apartado pasa; sobre una confirmada o apartada ajena frena con el mensaje de siempre.
9. **Línea no-pending con `held_until` cargado no bloquea** (corrección central): una línea `cancelled` (y una `confirmed`) con `held_until` seteado a mano no frena la exclusión ni figura ocupada en disponibilidad/cotización; `cancel_booking` sobre una solicitud apartada deja cabecera (`hold_*` null) y líneas (`held_until` null) limpias; el barrido por vencimiento general también.
10. `transfer_booking_room`: trasladar un huésped en casa a una habitación con una solicitud pendiente sin apartado pasa; con confirmada o apartado ajeno en destino frena.
11. `maintenance_ticket_conflicts`: con fuera de servicio, lista la confirmada y la apartada vigente solapadas, y **no** lista la pendiente sin apartado en la misma habitación/fechas.
12. Inventario §4 cerrado: `room_occupancy` sigue devolviendo el `status` (la app pinta); `booking_guests_quote`/`set_booking_guests` siguen contando solo líneas propias; ninguna función del inventario vuelve a tratar una pending sin apartado como ocupada (releer la tabla contra el código al implementar).

**E2E (áreas tocadas, una corrida cada una según D-336; suite completa solo al publicar, §4):**

13. Web pública (`public`): dos solicitudes sobre la única habitación de un tipo nacen ambas; el tipo no figura agotado por la primera; tocar «Pagar online» aparta y el link lleva la expiración; vencer el apartado libera y la solicitud sigue visible como pendiente de confirmación; al cuarto toque de pago (tras tres vencidos) el mensaje es coordinar con el hotel.
14. Pagos web / webhook (specs actuales de pago web): pago en plazo confirma una sola vez; pago tardío simulado queda registrado con aviso visible en el panel y la reserva **no** confirmada; pago nuevo sobre reserva ya confirmada queda registrado con aviso; preferencia con medio en efectivo excluido (Decisión 4 aceptada).
15. Panel (`bookings`, `calendar`, `reception`): la solicitud se ve punteada en el calendario con su vencimiento; conviviendo con una confirmada en la misma celda se ven ambas; confirmar a mano sobre ocupada o bloqueada muestra el mensaje nuevo; la pestaña Pendientes con su contador y «vence en…»; «Solo disponibles» del calendario no cuenta pendientes sin apartado como ocupación.

*(Los ítems 9 a 15 reemplazan/amplían a los anteriores 9–11 de la versión inicial del plan; la lista completa vigente es 1–15.)*

Cada prueba nueva debe dejar la base demo como la encontró (fixtures QA con limpieza), como hacen las specs actuales.

---

## 6. Decisiones (aceptadas el 23/12/2026)

> **Estado: las 8 decisiones fueron aceptadas por el responsable el 23/12/2026 tal como fueron recomendadas, con el agregado de máximo 3 apartados por solicitud** (ya incorporado al borrador y a las pruebas). Se conservan redactadas con su recomendación original como constancia.

1. **[DECISIÓN 1 — ACEPTADA con tope] ¿Se puede volver a tocar «Pagar online» después de que venció el apartado?**
   *Aceptado: SÍ, con máximo 3 apartados por solicitud.* Si la solicitud sigue viva (no venció su plazo general) y la habitación está libre, se toma un apartado nuevo de 30 min; el cuarto intento se rechaza con el mensaje de coordinar con el hotel. (Recomendación original: sí, sin tope numérico; el tope de 3 lo fijó el responsable al aceptar.)
2. **[DECISIÓN 2] Pagó tarde (apartado vencido) pero la habitación sigue libre y la solicitud viva: ¿confirmamos o devolvemos siempre?**
   *Recomendado: confirmar* (el borrador lo hace solo si no hay conflicto). El hotel se queda con una venta buena y el huésped no pierde su compra por minutos; en la práctica el link vencido a los 30 min hace que este caso sea raro (llegaría por demoras de MP). La devolución queda para cuando la habitación ya se ocupó o la solicitud venció.
3. **[DECISIÓN 3] ¿El apartado vigente frena también al propio hotel (alta manual confirmada, confirmación a mano, mover una reserva encima)?**
   *Recomendado: SÍ, uniforme*: apartado y confirmación frenan para todos, web y panel. Son 30 minutos y hay dinero en camino; si el hotel quiere vender esa habitación sí o sí, primero cancela la solicitud (queda auditoría y el huésped lo sabe si lo contacta). Alternativa: el panel puede pisar apartados (más flexible para el mostrador, pero puede dejar pagando a un huésped por un cuarto que recepción ya vendió).
4. **[DECISIÓN 4] Link de Mercado Pago: expiración exacta y medios.**
   *Recomendado*: la preferencia vence exactamente al fin del apartado (`hold_expires_at`) y se excluyen los medios en efectivo (D-324 ya lo decidió: sin efectivo). Al implementar hay que confirmar los parámetros exactos de la API de Checkout Pro (expiración de la preferencia y exclusiones) con la documentación vigente de MP; si la API no permitiera atar la expiración al minuto exacto, se usa el campo de expiración más cercano y se documenta.
5. **[DECISIÓN 5] Textos en el panel.**
   *Recomendado*: «Solicitud pendiente» (sin apartado) y «Apartada hasta las HH:MM» (con apartado) en Reservas y calendario, en vez del actual «Pendiente»/«Pendiente de pago». Alinea panel, Huéspedes («Solicitud pendiente» ya existe ahí) y web («Pendiente de confirmación»).
6. **[DECISIÓN 6] Pago tardío sobre solicitud ya vencida/cancelada.**
   *Recomendado*: el aviso «Pago a revisar» se sigue viendo en la cuenta aunque la solicitud esté en Canceladas/Vencidas (no desaparece con el estado). El hotel devuelve desde MP; el registro en tuhotel no se borra (los movimientos no se editan: la devolución, si se carga, es un movimiento compensatorio como siempre).
7. **[DECISIÓN 7] Orden de publicación.** *Recomendado*: migración + app en la misma publicación grande (migración primero, app enseguida, §4), con suite completa previa (D-224/D-336). Nada nuevo que decidir: es lo que ya mandan D-224 y D-336; se marca porque este cambio **no** puede publicarse como rediseño chico.
8. **[DECISIÓN 8] La solicitud guarda habitación concreta desde el alta.**
   *Recomendado*: mantenerla (así está el borrador). Dos solicitudes pueden quedar asignadas a la misma habitación y el hotel coordina a la perdedora (otro cuarto con `move_booking_room` o cancelación). Guardar solo categoría hasta confirmar sería más limpio a futuro pero toca precios, reglas por habitación y pantallas: otra etapa, si se pide.

**Ya decidido (no se vuelve a preguntar):** D-323 (pendiente no bloquea; textos «solicitud»; «Consultar al hotel» sin envíos automáticos — esto último ya está publicado), D-324 (apartado 30 min al tocar pagar; link vence con el plazo; sin efectivo; pago tardío registrado y avisado), y «obligatoria antes de activar Mercado Pago real» (E.242).

---

## 7. Riesgos y límites honestos de este plan

- El borrador SQL **no está aplicado ni ejecutado** contra ninguna base todavía: es un texto revisado contra las definiciones vigentes, a validar en la implementación (base local de tests + staging) antes de tocar la remota. La primera corrida real puede mostrar ajustes finos (nombres, grants, bordes de la copia de funciones grandes).
- Ventana de apartados «recién vencidos» en la exclusión (≤1 min por el cron): nunca sobrevende, pero dos huéspedes pueden ver un «ya no está disponible» transitorio en el minuto del vencimiento. Mitigación posible a futuro: barrido al leer para el hotel dueño (ya existe `expire_pending_bookings_for_hotel` al abrir Reservas).
- El pago tardío queda registrado, pero **devolverlo es un procedimiento manual del hotel en Mercado Pago**: tuhotel avisa y deja el registro; no devuelve solo. El aviso debe ser imposible de pasar por alto (Decisión 6).
- Una solicitud con varias habitaciones: el apartado cubre todas sus líneas; si una sola habitación se ocupó, el pago tardío no confirma *ninguna* línea (va a revisión completo). Coordinar caso por caso queda del lado del hotel.
- Bloqueos de habitación (`room_blocks`): el borrador los chequea al *tomar* el apartado, al crear, al mover/trasladar, al confirmar a mano y al confirmar por pago (en este último, el pago se registra igual y va a revisión). Si el hotel bloquea una habitación con un apartado en curso y el huésped paga en tiempo, el dinero queda registrado y marcado para coordinar devolución o cambio — nunca confirmado en silencio.
