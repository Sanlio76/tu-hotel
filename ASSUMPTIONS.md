# Supuestos configurables

Valores **provisionales** para poder construir y demostrar sin esperar definiciones del hotel.
No son políticas aprobadas. Todos deben poder cambiarse por configuración, sin tocar código.

| N.º | Supuesto | Valor de demo | Módulo | Si cambia |
|---|---|---|---|---|
| A-01 | Cantidad y tipo de habitaciones | 8 habitaciones ficticias en 2 categorías | Habitaciones | Cambia el seed y los ejemplos de la demo; no el modelo |
| A-02 | Moneda y precios | ARS, precios inventados | Tarifas / pagos | Cambia la configuración de moneda y el seed |
| A-03 | Vencimiento de reserva pendiente | 30 minutos | Reservas | Parámetro configurable por hotel |
| A-04 | Horarios de check-in / check-out | 14:00 / 10:00 | Recepción | Configuración por hotel |
| A-05 | Estadía mínima | 1 noche, sin restricción de día de ingreso/salida | Reservas | Reglas por fecha o temporada |
| A-06 | DNI del huésped | Opcional | Huéspedes | Pasa a obligatorio u omitido por configuración |
| A-07 | Cantidad de hoteles en staging | 2 ficticios (el segundo solo para probar aislamiento) | Plataforma | Se ajusta el seed |
| A-08 | Pagos | Solo movimientos simulados; sin pasarela | Pagos | Requiere definición de proveedor y autorización |
| A-09 | Idiomas de la web | Español únicamente | Web pública | Agrega capa de traducciones |
| A-10 | Notificaciones | Simuladas / internas; plantillas sin envío real | Notificaciones | Requiere proveedor y autenticación de dominio |
| A-11 | Asignación de habitación | Se permite reservar por categoría y asignar unidad después | Reservas | Cambia el flujo de asignación, no el modelo |
| A-12 | Datos de la propietaria y del personal | No se usan; todo ficticio | Todo | Nada hasta tener autorización y entorno productivo |
| A-13 | Cabecera de IP leída por la base de datos | `x-nf-client-connection-ip` (Netlify, D-060) | Antiabuso / RPC web | Configurar `app.trusted_ip_header` en otra plataforma; sin cabecera se mantiene fail-open. `env:check` solo avisa (D-078); la verificación en plataforma sigue pendiente |
| A-14 | Requerimiento de 2FA | Desactivado en local/staging; TOTP disponible como opción (D-080) | Acceso al panel | Reactivar con `MFA_ENFORCEMENT_ENABLED=true` en producción; no cambia la UI de `/account/security` |
| A-15 | Fotos de las plantillas web | Marcadores ficticios de `picsum.photos` (D-081) | Sitio público / demo | Reemplazar por imágenes propias y autorizadas antes de publicar; no hay fotos reales de hoteles |
| A-16 | Carrusel del sitio | Manual, sin autoplay; 1-12 fotos; JPG/PNG/WebP/GIF admitidos (D-082) | Sitio público / editor | Cambiar cantidad, agregar autoplay o límites por configuración; no requiere migración |
| A-17 | Asistente del sitio | Mock local determinista por defecto; OpenAI opcional con clave en servidor (D-084, D-085) | Editor de sitio | Sin `AI_API_KEY` el editor sigue con el motor local; con clave, el texto viaja al proveedor. Se apaga con `AI_ENABLED=false` |
| A-18 | Modelo y costo de IA real | `gpt-4.1-mini`, timeout 12 s, 20 pedidos cada 5 min por usuario/hotel; sin presupuesto definido | Editor de sitio | Cambia `AI_MODEL`, `AI_TIMEOUT_MS` y el límite; antes de producción hacen falta presupuesto, auditoría de costo y límite compartido. No hay clave cargada ni llamadas reales |
| A-19 | Lienzo en pantallas chicas | Por debajo de 640 px se reacomoda en una columna, orden por `y`, fuente mínima 13 px, formas proporcionales (D-086) | Sitio público | Ajustar el umbral, el orden (p. ej. orden manual) o el mínimo de fuente por configuración; no cambia el lienzo de escritorio |
| A-20 | Tarifa mensual del servicio | Entero en centavos, moneda ARS, en `hotels.settings`; el hotel la define (D-069/D-071/D-088) | Configuración | Cambiar la moneda o sumar facturación exige una tarea aprobada; no habilita cobros |
| A-21 | Hosting Cloudflare | Workers vía `@opennextjs/cloudflare`; PDF desactivado (`REPORT_PDF_ENABLED=false`), solo CSV (D-090) | Despliegue | Si se vuelve a un host Node (Netlify/Vercel) el PDF se reactiva sin cambios; el PDF en Workers queda para un servicio aparte |
| A-22 | Precio por persona y ocupación | Base cubre 1 persona; persona extra = precio de la noche si `extra_guest_cents = 0`, o el valor que cargue el hotel (D-108). Cantidad limitada por `max_occupancy`; vacío = 20. UI del panel implementada (D-109) | Reserva web / Tarifas | Cambia la regla de precio o el tope de personas |
| A-23 | Foto por categoría | `room_categories.photo_url` (http/https, hasta 500 caracteres); `NULL` = placeholder `picsum` por código. Subida al bucket `website` vía `/api/upload` (requiere `website.edit`) o URL pegada (D-109) | Habitaciones / Reserva web | Cambiar el límite de caracteres, el bucket o el placeholder; un rol con solo `rooms.edit` debe pegar la URL |
| A-24 | Check-in web y llegadas | El pase usa `bookings.checkin_token` (uuid) como secreto portador; documento opcional salvo que el hotel lo active; cantidad de personas = adultos + niños (máx. 20) y no se edita desde el check-in; la primera llegada pasa la reserva a `checked_in` (D-111) | Reserva web / Recepción | Cambiar cómo se valida el acceso al pase, el tope de personas o la regla de transición; si el hotel cobra por niño, hoy se cargan como adultos en la reserva |
| A-25 | Firma del webhook y secretos de cobro | Token/clave cifrados en **Supabase Vault** (refs `*_secret_id`); `authenticated` no los lee. Clave **obligatoria fuera de sandbox** (401 sin clave; cobros prod no se activan); en sandbox es opcional y se valida contra la API. Importe ≥ total para confirmar (D-112/D-117) | Pagos / Seguridad | Si se exige clave también en sandbox, las cuentas de prueba sin clave dejarían de confirmar; el texto ficticio del pie público depende de `APP_ENV` |
| A-26 | Dominio raíz de la plataforma | `tuhotel.site` **no es nuestro** (registrado 2022 por un tercero vía DonDominio; verificado por RDAP). Interino: `plataforma-tuhotel.lagiraldilla.workers.dev`. Raíz futura prevista: `tuhotel.app` (`SITE_ROOT_DOMAIN`), libre según RDAP pero **no comprada**; no crear subdominios de hoteles hasta comprarla (D-114) | Infraestructura / Dominios | Si el dominio futuro no se compra/renueva, la URL interina sigue siendo la única pública; al comprarlo en Cloudflare Registrar la zona se activa sin NS manuales |
| A-27 | Identidad visual y portada (Paquete de diseño 1) | Solo estilos/textos/metadatos, sin lógica ni datos: estado de etapas desde `PLATFORM_STATUS` (`src/lib/platform-status.ts`, compartido portada+dashboard); `amber-*` queda solo como semántico (avisos/estados) y como marca pasa a `accent-*`; sidebar uniforme `brand` sin campo `color`; web pública con Fraunces (`--font-serif`) solo si el tema del hotel es `serif` (panel sigue Geist); `robots noindex` salvo `NEXT_PUBLIC_ALLOW_INDEXING=true`; metadatos OG por hotel derivados del contenido; favicon propio pendiente de diseño (D-116) | Diseño / Infraestructura | Si cambia el estado de etapas hay que actualizar solo `PLATFORM_STATUS`; si se activa indexación en producción, setear la env var en el dominio definitivo |
| A-28 | Tipografías y pila celular (Paquete de diseño 3) | Fuentes self-hosted por `next/font` (`preload:false`); las opciones viejas de `SITE_FONTS` conservan sus valores exactos ("Sistema", compatibilidad). En celular ambas ramas del lienzo están en el DOM y alternan por CSS (`sm:`): hay nodos duplicados (el oculto no se ve ni llega a lectores por `display:none`, pero duplica imágenes/DOM). Orden manual (`mobileOrder`) va primero; sin él, orden por `y/x`. Formas solas ocultas salvo `mobileHidden=false` explícito u `mobileOrder` (D-118) | Diseño / Móvil | Si cambia el breakpoint (640 px) hay que tocar `SiteVisual` y los tests E2E; el widget de reserva usa ids únicos por rama (`site-booking-desktop`/`-mobile`) y el botón/scroll inicial buscan el visible (D-119) |
| A-29 | Módulos por hotel | `enabled_modules` + `settings.modules_configured`: sin configurar = todos habilitados (hoteles preexistentes con `'{}'`); al configurar, la lista mandas y lo apagado da 404 + no aparece en sidebar. Solo el admin global cambia módulos (`set_hotel_modules`, auditado). Catálogo cerrado en `src/lib/hotel-modules.ts` (D-122) | Plataforma / Hoteles | Agregar un módulo nuevo exige sumarlo al catálogo, a la RPC y a las pantallas correspondientes |
| A-30 | "Hoy" por zona horaria del hotel | `hotelToday(timezone)` (Intl) en recepción/reportes/calendario/sitio público/reserva; SQL con `(now() at time zone h.timezone)::date`. `date-format.ts` sigue en UTC porque formatea fechas sin hora. `room_occupancy` por rango: máximo 400 días (D-123) | Recepción / Reportes / Calendario | Un hotel en otra zona horaria ve su propio "hoy" en panel y sitio; si su `timezone` está mal cargado, las llegadas/salidas del día se corren |
| A-31 | Cuenta del huésped y Comercio (sin facturación fiscal) | Saldo = alojamiento + `booking_charges` no anulados − pagos (`booking_balance`/`accountSummary`). Comercio apagado por defecto; precios siempre desde `pos_products`; cargo a habitación solo `checked_in` + apellido. `pos_points` sin flag de concesión por ahora. Ticket 80 mm default / 58 mm en Ajustes. N° de comprobante externo opcional en check-out (`invoice_number`). **Sin facturación fiscal**: tuhotel no emite facturas ni integra ARCA/facturadores; cada hotel factura con su propio sistema (D-125) | Comercio / Recepción / Pagos | Si un hotel necesita comprobantes fiscales, debe emitirlos en su sistema y solo anotar el número acá |
| A-32 | Vínculos y vista de páginas del editor | Un destino de página vacío equivale a la página de inicio (la primera), igual que en el sitio público. Las páginas sin `board` se ubican en fila a la derecha de la página guardada que termina más a la derecha, con 80 px de separación. Un vínculo de una página a sí misma no cuenta como entrante. Una página es inalcanzable si no es la de inicio, no está en el menú y no recibe vínculos de otra página (D-173) | Editor del sitio | Si se decide otro criterio de inicio o de ubicación, cambia solo `website-links.ts`/`website-board.ts` y sus pruebas; los datos guardados no se migran |
| A-33 | Marca tuhotel en el panel | El logo (`BrandLogo`) se usa solo en el panel, el login, la portada y el portal de Agenda; los sitios de hotel, `SiteVisual`, los temas del editor y `--site-*` no cambian. El dorado `#C8932F` (acento 600) no pasa AA como texto: para texto se usa el 700 (`#8A6520`) (D-172) | Diseño / Identidad | Si se quiere el dorado como texto chico, hay que usar el 700 o texto ≥ 18,66 px en negrita con contraste 3:1 |
| A-34 | Vista Páginas del editor | El editor abre en «Editar» (como hasta ahora); «Páginas» se elige con el selector. Los nombres de los marcos se dibujan en px de pantalla para que se lean a cualquier zoom. Las posiciones de la vista general no cambian el sitio ni el orden del menú. En las miniaturas el widget de reserva se muestra como un recuadro «Reserva» (D-175) | Editor del sitio | Si se prefiere abrir en «Páginas», es un cambio de valor inicial en `editor.tsx` y de las E2E que asumen «Editar» |
| A-35 | Guardado automático del editor | Espera 1,5 s desde el último cambio y reintenta cada 5 s sin conexión; un error del servidor (no de red) no reintenta solo y se muestra. El riel abre en «Agregar». El estado «Sin publicar/Publicado» sigue a la vista junto al estado del guardado (D-176) | Editor del sitio | Cambiar los tiempos es tocar `AUTOSAVE_DELAY_MS`/`AUTOSAVE_RETRY_MS`; abrir otro panel por defecto es el valor inicial de `railPanel` |
| A-36 | Estilos y descripciones del editor | Tamaños de los estilos de texto: Título 48 negrita, Subtítulo 28 negrita, Párrafo 18, Detalle 13. Esquinas de imagen: 0 / 12 / 32 px. Solo las imágenes sueltas con foto exigen descripción para publicar; las fotos del carrusel no (ya traen «Foto N») (D-177) | Editor del sitio | Cambiar tamaños o radios es tocar `site-object-style.ts`; exigir descripción también al carrusel requiere ampliar `imagesMissingAlt` |
| A-37 | Primer arranque y secciones | El primer arranque aparece solo si ninguna página tiene objetos. La dirección precargada es la dirección legal de Ajustes (`legal_address`), editable en el paso 2. Las fotos de las secciones son marcadores ficticios (picsum) a reemplazar; las redes del pie apuntan a instagram.com / facebook.com genéricos hasta que el hotel ponga las suyas (D-178) | Editor del sitio | Si Ajustes suma una dirección del establecimiento o un logo, conviene precargarlos de ahí |
| A-38 | Editor en el teléfono | El corte es 640 px de ancho (igual que el `sm` de Tailwind). En el teléfono se editan textos, imágenes y botones; carrusel, formas, trazos y reserva se ven como «se edita en la compu». El primer arranque (Fase C) solo se ofrece en la compu (D-180) | Editor del sitio | Cambiar el corte es tocar `PHONE_QUERY` en `editor.tsx` |
| A-39 | Disponibilidad en Nueva reserva | La consulta usa el cliente de servicio filtrado por hotel, tras exigir `bookings.create`: quien crea reservas ve qué está libre aunque no tenga `bookings.view` ni `rooms.view`. El código de la reserva solo se muestra con `bookings.view` y el motivo del bloqueo solo con `rooms.view` (D-181, H16) | Nueva reserva | Si el hotel prefiere ocultar también la ocupación a quien no ve reservas, cambiar a cliente de usuario (RLS) y dejar solo la validación al guardar |
| A-40 | Anti-spam de Agenda | 30 llamadas por minuto por IP; una lista de la agenda cuenta como una llamada. Varios huéspedes detrás de la misma IP (wifi del hotel) comparten ese límite. Sin JavaScript no se cuentan vistas ni aperturas (los robots tampoco). Sin IP confiable (entorno sin `TRUSTED_IP_HEADER`) solo se deduplica por dispositivo (D-183) | Agenda | Cambiar el límite es tocar `v_hits > 30` en una migración nueva; la ventana de 10 min, el intervalo de `agenda_stat_dedup` |
| A-41 | Apellido en cargos a la habitación | El huésped tiene un solo campo de nombre completo. «Cualquier apellido del titular» se toma como cualquier palabra del nombre salvo la primera (nombre de pila), o varias seguidas, sin acentos ni mayúsculas (D-189) | Comercio / recepción | Si se agrega un campo de apellido propio, validar contra ese campo |
| A-42 | Excepción «paga en el hotel» | La marca la pone alguien con permiso de confirmar reservas, queda auditada y habilita el QR sin seña; quitarla vuelve a deshabilitarlo (D-186) | Reservas | Si se quiere un permiso propio (encargado), separarlo en el catálogo de permisos |
| A-43 | Límite de reservas web | 5 solicitudes por IP y hotel en 1 hora, en cualquier estado (antes contaba solo las pendientes). Sin IP, tope de 10 por hotel y hora. Valores fijos en la función `create_web_booking_server` (0104); si el hotel quiere otros, se pasan a la configuración del hotel. El vencimiento sigue en `web_booking_ttl_hours` (24 h por defecto) | Reservas web |
| A-44 | Contraseña temporal y ubicación del alta | La temporal tiene 16 caracteres al azar en 4 grupos, sin 0/O/1/l/I. Se muestra una sola vez en la pantalla del alta, no se guarda ni viaja por la URL. La marca `must_change_password` va en `app_metadata`, que solo escribe el servidor. Mientras está pendiente se permiten el cambio, el login, el sitio público y las APIs públicas; el resto redirige, o responde 403 si es una API. Si no se cargan coordenadas, se buscan con la dirección en Nominatim (igual que la Agenda); si no aparecen, se avisa y se cargan después. Ciudad, dirección y email de contacto son obligatorios en el alta; teléfono y WhatsApp, opcionales | Plataforma / alta de hoteles |
| A-45 | Asistente de primer ingreso | Lo ve y completa quien tiene `settings.manage`; el resto ve el aviso sin botón. Paso 2: alcanza con una habitación activa con precio (propio o de su categoría), que se carga en Habitaciones. Paso 3: vencimiento de 1 a 168 h (24 por defecto) y seña por defecto 30%. Paso 4: PIN marcado por defecto, adulto desmarcado. Al entrar con un solo hotel pendiente se abre el asistente; «Seguir después» lo pausa. Los datos se cambian después en Configuración. Despublicar el sitio siempre se permite | Plataforma / alta de hoteles |
| A-46 | Fuera de servicio por mantenimiento | Lo marca quien puede crear incidencias (`maintenance.create`), solo para una habitación, con «desde» desde hoy y «hasta» estimado de hasta un año. No se edita después: si cambia la estimación, se resuelve y se abre otra. Las reservas que ya estaban en esas fechas no se mueven solas: se avisa su código para reubicarlas. Al resolver, el bloqueo se borra si no empezó o termina hoy si ya empezó. Si la reparación pasa la fecha estimada, el bloqueo vence igual: hay que abrir otra incidencia o un bloqueo manual. Reabrir una incidencia resuelta no vuelve a bloquear | Mantenimiento / calendario |
| A-47 | Pase de check-in (QR) | **Provisorio hasta el módulo de tarifas (D-193):** en reservas sin seña guardada (manuales), alcanza con algún pago. En las web se exige la seña guardada en la reserva (`deposit_cents`). Estados con pase: confirmada y en casa. La excepción por reserva pide el permiso «Autorizar excepciones de reserva» (`bookings.authorize`; hoy el Administrador, no Recepción) y un motivo de 3 a 200 caracteres. La opción del hotel habilita todas las confirmadas sin pago. El email del pase es simulado mientras no haya proveedor (A-10) y la pantalla lo dice. WhatsApp abre `wa.me` con el enlace; los dos envíos se auditan. Recepción no muestra el estado del pase: ve el saldo como antes | Reservas / huésped |
| A-48 | Traslado de huéspedes en casa | Lo hace quien opera Recepción (`reception.operate`), solo con reservas en casa (checked_in) y con motivo de 3 a 300 caracteres. Arranca hoy o después, dentro del tramo. **El total no cambia:** el precio del tramo se reparte proporcional a las noches; si corresponde cobrar o descontar una diferencia, se hace aparte con un cargo. Si llegó hoy, cambia la habitación de toda la línea sin partirla. Si el traslado es hoy, la habitación de origen queda «Por limpiar». El ofrecimiento aparece en la incidencia mientras la habitación tenga huéspedes en casa; no pide motivo si se decide no trasladar | Reservas / recepción |
| A-49 | Cargos a la habitación (D-195) | **Sin umbral por defecto**: mientras el hotel no lo cargue, solo rige que quien cargó no anula lo suyo. El permiso de autorizar lo tiene de entrada solo el Administrador; cada hotel puede dárselo a otro rol. Las ventas cobradas en el momento (no cargadas) no cambian. El aviso al huésped es por email y simulado mientras no haya proveedor (A-10); sin email en la reserva no se avisa y la pantalla lo dice. El PIN pendiente de ver se guarda en claro solo hasta que el huésped lo mira (no lo lee el personal) y se reemplaza si se reemite de nuevo | Cargos / huésped |
| A-50 | No-show y daños (D-196) | **Plazo de cargos posteriores: 7 días** desde el check-out, configurable de 0 a 60. Deshacer un no-show solo mientras la salida no pasó y las habitaciones siguen libres. La incidencia debe ser de una habitación de esa reserva. No se piden fotos (cuando las incidencias tengan fotos) ni aprobación del huésped (H12). El no-show de un clic (`mark_no_show(uuid)`) se retiró después de publicar este paso (0114, E.126): la función queda sin permiso de ejecución | Recepción / Cargos |
| A-51 | Portal de Agenda (D-197) | El guardado automático espera 1,5 s después del último cambio (como el editor del sitio) y **no geocodifica**: la ubicación exacta se calcula una vez al enviar a revisión o publicar, y al guardar a mano un publicado (Nominatim admite pocos pedidos). La foto no es obligatoria para enviar (se marca como recomendada). Los borradores pueden quedar incompletos en la base; nunca se muestran al público | Agenda |
| A-52 | Contraseñas (D-198) | Hasta tener emails (E.62) no hay «Olvidé mi contraseña»: quien la olvida pide a un administrador que la reinicie, y el reinicio obliga a cambiarla al entrar. Al cambiarla se cierran las demás sesiones, no la actual. Un reinicio hecho por un administrador marca el cambio obligatorio pero no cierra las sesiones abiertas de esa persona (lo hace ella al elegir la nueva). También las altas con contraseña elegida por un administrador (Equipo, Usuarios, editores de Agenda) quedan con cambio obligatorio | Cuentas |
| A-53 | Tarifas (D-199) | Valores por defecto mientras el hotel no elija: **estadía mixta**, cada noche con su precio; **fechas de promo**, por las fechas de la estadía; **noches de más sobre un paquete**, paquete + noches extra a tarifa normal; **tipo de promo**, precio fijo; **fin de semana**, viernes y sábado | Tarifas |
| A-54 | Calendario en pestaña nueva (D-200) | Refresco cada 60 s; si al volver a la pestaña pasó más de un minuto, se refresca al momento. Con un formulario abierto o un arrastre en curso el refresco espera a que termine (también con un campo en uso, el panel de una reserva abierto o una confirmación pendiente; se reintenta cada 5 s). Muestra 30 días desde la fecha elegida, sin modo Mes ni vista por habitación, y no gestiona bloqueos (se ven en la grilla; se crean y borran desde el panel). Crear una reserva desde una celda libre la abre en otra pestaña, para no perder la pantalla completa | Calendario |
| A-55 | Tarifas, etapa 1 (D-201) | «Grupo de habitaciones» = la misma tarifa asignada a varias habitaciones, sin grupos con nombre. La persona extra sigue como hoy: las reservas del panel no la cobran y las web sí (unificarlo es una decisión aparte). **Actualizado en el Paquete 23 (D-228):** desde la 0127 el Panel también cobra por personas en reservas de una habitación; las reservas anteriores conservan su regla. La tarifa automática de una categoría se crea con el nombre «Tarifa {categoría}» y su creación no se audita aparte (es parte del alta de la categoría); los cambios de precio sí. El precio de la categoría se edita en Habitaciones solo mientras usa su tarifa automática | Tarifas |
| A-56 | Fin de semana (E.130) | La noche cuenta como de fin de semana según el día en que empieza. El precio propio de una habitación (excepción) vale para todas las noches. Las estimaciones del panel y la web usan una copia en TypeScript de la regla de la base (`src/lib/stay-price.ts`); el monto que se cobra lo calcula siempre la base. «Toda a semana» o «toda a fin de semana» solo aplican si la estadía mezcla los dos tipos de noche | Tarifas |
| A-57 | Promos y estadía mínima (E.131) | El aviso de vencimiento aparece 7 días antes. El precio de un paquete es por habitación y la persona extra se cobra aparte, noche por noche. Una habitación con precio propio solo recibe promos para todas las tarifas. La estadía mínima de fechas especiales vale si alguna noche cae en el rango; entre categoría, hotel, tarifa y fechas especiales rige la mayor. Al mover una reserva, las promos por día de reserva usan el día en que se hizo la reserva. La web muestra la estimación de la habitación más barata de la categoría. La vista previa al mover en el Calendario no incluye promos (el precio final lo calcula la base) | Tarifas |
| A-58 | Aviso por dólar (E.132) | Por defecto: dólar oficial, valor de venta, margen 10 %. Se compara solo la noche entre semana con la referencia; el sugerido se redondea a $100. Se usa la cotización más nueva entre DolarApi y la cargada a mano. La sección aparece solo en hoteles con moneda ARS. DolarApi se consulta como mucho una vez por hora al abrir Tarifas (5 s máximo); si está caída se reintenta en cada apertura | Tarifas |
| A-59 | Alojamiento y tarifas (Paquete 20, D-209) | La habitación nueva se crea con código, piso y tipo y cobra el precio de su tipo; la tarifa propia o el precio propio se eligen después en su panel. Sin foto de habitación hasta tener la columna (migración). Sin «Cargar varias a la vez». «Personas desde / hasta» guarda la ocupación habitual y el máximo de siempre; la persona extra se sigue cobrando desde la segunda. Si el usuario no tiene permiso para cambiar el modo de precio actual (tarifa sin tarifas.ver o precio propio sin tarifas.editar), las opciones quedan bloqueadas. El estado de las promos es Vigente, Próxima o Vencida (no hay pausa). Las columnas de Tarifas se nombran con las noches del hotel; si cambia el fin de semana, cambian los títulos. Las tarifas automáticas conservan su nombre «Tarifa {tipo}»; ya no se muestra «Automática de…». | Alojamiento y tarifas |
| A-60 | Componentes y glosario únicos (Paquete 20, Fase B, D-210) | El mensaje de la base «La tarifa mensual no puede ser negativa» (mig. 0039) no se cambia: cambiarlo pide una migración, y la pantalla ya valida antes con el texto nuevo. El dato sigue guardado como `monthly_fee_cents` (sin cambios). «Categoría» sigue valiendo para productos y eventos; para habitaciones se dice «tipo». Confirmar en la misma pantalla reemplaza a la ventana del navegador; quien usaba Enter para aceptar ahora hace clic en «Sí, …». | Panel |
| A-61 | Equipo en pestañas (Paquete 20, Fase C, D-211) | El panel de una persona conserva un guardado por bloque (roles, puntos de venta, contraseña), porque son acciones distintas y auditadas por separado. La pestaña Roles muestra los permisos tal como están en la base; si se agrega un permiso nuevo sin grupo conocido, no se muestra en la lista hasta sumarlo al catálogo de grupos de la pantalla. | Equipo |
| A-62 | Pestañas de Reservas (Paquete 20, Fase C, D-212) | «Todas» es la pestaña inicial, como la lista de antes. Vencidas y no show van dentro de «Canceladas» porque no ocupan habitación. Después de una acción (confirmar, cancelar, check-in…) la pantalla vuelve a «Todas» con el aviso, porque las acciones de servidor no cambian. Si se prefiere volver a la pestaña de origen, es un ajuste chico en las acciones. | Reservas |
| A-63 | Qué va en «Opciones avanzadas» de Configuración (Paquete 20, Fase C, D-213) | Se plegó lo que se configura una vez y casi no se vuelve a tocar: reglas por tipo de habitación; consumos a la habitación, check-out y cargos posteriores, anulación de cargos y ticket. Mercado Pago, seña y pago en el hotel quedan a la vista. Si el responsable prefiere otro reparto, es mover bloques sin tocar reglas. Al guardar algo plegado, la pantalla vuelve a la pestaña con el aviso, pero el bloque vuelve cerrado. | Configuración |
| A-64 | Cifra de ocupación de Reportes (Paquete 20, Fase C, D-214) | La ocupación se calcula en la app desde la serie por día de `owner_metrics` (cada habitación cuenta una vez por noche). «Mismo período año anterior» todavía sale de `owner_metrics.occupancy_pct`, que suma noches por línea de reserva; solo difieren si hay estadías superpuestas en la misma habitación. **Hallazgo (corregido por la migración 0124, aplicada; D-217):** `owner_metrics` suma noches por línea, así que «Noches vendidas», «Tarifa promedio por noche ocupada» e «Ingreso por habitación disponible» pueden contar dos veces una habitación y noche si hay líneas superpuestas ya liberadas (en el demo: 12 noches contra 10 reales en 8–14/12, por reservas de prueba finalizadas en la misma habitación). | Reportes |
| A-65 | Quién se queda con una noche superpuesta (0124, D-217) | Cuando una línea liberada y una venta nueva reclaman la misma habitación y noche, la noche es de la venta activa (y, si no, de la que empezó más tarde). Afecta solo a qué origen se le atribuye la noche; el total es el mismo con cualquier criterio. Una reserva sin líneas de habitación (hay reservas de prueba así en el demo) suma ingreso pero no noches. | Reportes |
| A-66 | Restos de prueba con pago en el demo (D-218) | Quedan RG-000589 (prueba manual E.61, cancelada, con su pago de $500 del 14/12) y 77 reservas «QA-POS-…» finalizadas con pago (≈ $338.800) y 53 «MOV-…» con pago: 27 confirmadas (sin habitación, más de un mes adelante) y 26 canceladas. Las finalizadas y las confirmadas suman en Ingresos y Cobros de Reportes del demo. No se tocan mientras el responsable no decida otra cosa; desde 8.184 las pruebas no agregan más que cuenten. | Reportes del demo |
| A-67 | Forma de la carga de varias habitaciones (E.137, D-219) | La especificación solo nombra la función. Supuestos: rango numérico (no códigos con letras como «A1–A5»), hasta 50 por vez, los ceros a la izquierda de «Desde» se respetan («08» a «11»), piso y tipo iguales para todas. Cambiar el máximo es una constante (`MAX_ROOMS_PER_RANGE`); aceptar prefijos de letras pide ampliar `roomCodeRange`. | Alojamiento |
| A-68 | Uso de la foto de habitación (E.136, D-220; actualizado en E.154, D-226) | Desde E.154 las fotos de las habitaciones se ven en «Reservar», junto a la del tipo, con la aclaración de que la habitación asignada puede ser otra. No se muestran en el sitio armado con el editor ni en «Mi estadía». Mostrar la habitación asignada en «Mi estadía» pediría cambiar `guest_portal_info` (migración): queda como propuesta. | Alojamiento |

## Preguntas que pueden esperar (se cierran sobre la demo)

Cancelaciones y devoluciones · pasarela de pagos · facturación fiscal · registro legal de huéspedes ·
moneda e inflación · cierre de caja y arqueos · idiomas · plantillas de notificación · migración de datos
existentes · precio mensual del servicio · contrato, términos y capacitación · situación del responsable
frente a la Municipalidad.

Ninguna de estas preguntas bloquea la Etapa 1.

## A-69 — Firma del aviso de Mercado Pago con OAuth (E.148)

- **Supuesto:** con «Conectar con Mercado Pago», el aviso de pago de un hotel conectado llega firmado con la clave secreta de la **aplicación de la plataforma**, según la documentación de Mercado Pago. No se pudo verificar en la Fase 2b (8.197).
- **Supuesto:** el pago de prueba falló porque la aplicación es de una cuenta real y el vendedor y el comprador son de prueba.
- **Impacto si cambia:** si la firma no valida con esa clave, el webhook OAuth valida el pago consultándolo a la API de Mercado Pago, como ya hace hoy en sandbox, y la firma pasa a ser un control adicional. Se revisa en la Fase 3.

## A-70 — Paneles del Paquete 22: tamaños y aviso de cambios

- **Supuesto:** solo la promo usa la ventana ancha. Habitación, tipo, tarifa, usuario y carga de varias habitaciones entran bien en el lateral de 480 px (comprobado en 1440, 1024 y 390 px para habitación y tipo). Si un formulario crece, se le pasa `size="wide"`; no hay que tocar el componente.
- **Supuesto:** «hay cambios sin guardar» = se escribió o cambió algún campo del panel, aunque después se haya vuelto al valor original. Es más simple y nunca pierde datos; como mucho pregunta de más.
- **Supuesto:** en la promo, los campos del tipo no elegido quedan ocultos pero se siguen enviando, como antes (el servidor ya ignora los que no corresponden). Así no cambian las validaciones.
- **Supuesto:** sin JavaScript, el panel se sigue abriendo y cerrando por la URL, pero no hay aviso de cambios, ni `Esc`, ni foco atrapado.
- **Regla (8.211):** los estilos del menú lateral apuntan solo a `aside[data-app-sidebar]`. Otro `aside` de la página no hereda su ancho.
- **Impacto si cambia:** si se quiere el aviso solo con cambios reales, hay que comparar con los valores iniciales de cada formulario.

## A-71 — Aviso de uso de disco de Supabase (E.153)

- **Supuesto:** el aviso del 14/12 lo causó la carga de las pruebas E2E contra la base compartida con producción, no el uso real de la app (la base es chica y lee todo desde la memoria).
- **Regla (D-223):** no se crea otro entorno; las E2E se corren solo cuando son muy necesarias (ver `CLAUDE.md`).
- **Supuesto (D-224):** «publicación grande» = con migración; o que toque login, permisos, cobros o reservas; o componentes compartidos; o que junte varios paquetes. Criterio del asistente, ajustable por el responsable.
- **Impacto si cambia:** si el gráfico de Disk IO muestra picos fuera de las horas de prueba, hay que buscar la causa en Supabase (archivos temporales, copias de seguridad) o subir el tamaño de la instancia, que tiene costo y necesita autorización.

## A-72 — Pantalla de carga (Paquete 21)

- **Salida omitida:** cuando llega la página, Next.js reemplaza el `loading.tsx` al instante. Reproducir la salida obligaría a demorar el contenido, así que no se usa; `tuhotel-carga-salida.webp` y `salidaMs` quedan disponibles.
- **Entrada desde cero cada vez:** la animación no se repite y el navegador recuerda que ya se reprodujo. Por eso se muestra una copia en memoria con una dirección nueva (`blob:`), sin volver a descargarla. Si la copia no llegó, se usa el archivo directo y puede verse el logo ya quieto.
- **Precarga:** la entrada se descarga en todas las páginas con prioridad baja (61 KB). El logo quieto (18 KB) se precarga solo con «reducir movimiento».
- **Barra fina:** aparece solo al tocar enlaces internos que cambian de página. No aparece en navegaciones hechas por código (cerrar un panel, redirecciones después de guardar). Se oculta sola a los 15 s.
- **Impacto si cambia:** si se quiere la barra también en esas navegaciones, hay que avisarle desde cada lugar que navega por código.

## A-73 — Filas clicables: nada de enlace estirado sobre `<tr>`

- **Regla:** no usar `position: relative` en un `<tr>` con un enlace estirado (`after:absolute after:inset-0` o equivalente). En Safari/iPhone la fila no lo contiene y el área clicable termina cubriendo la pantalla (tocar la pestaña «Tarifas» abría una habitación).
- **Forma correcta en `FilterTable`:** cada celda lleva su propio enlace en bloque con el mismo `href`; solo la primera celda es alcanzable por teclado y lleva el nombre accesible, y las demás llevan `tabIndex={-1}` y `aria-hidden`.
- **Límite:** el contenido de una celda de una fila clicable no puede tener enlaces ni botones propios, porque quedaría anidado dentro del enlace de la celda. Hoy ningún consumidor de `FilterTable` lo hace.
- **Impacto si cambia:** si una pantalla necesita una acción distinta dentro de la fila, hay que decidir un control separado fuera del enlace o aceptar que esa fila no sea clicable entera.
## A-74 — Menores por edad (Paquete 23, D-228)

- **Supuesto configurable, sin confirmar por el hotel:** no se precargan tramos ni montos.
- **Sin tramos:** los menores no cambian el precio, como siempre, y el Panel lo avisa al cargar edades.
- **Con tramos:**
  - tienen que cubrir de 0 a 17 años; 18 o más es adulto;
  - cada tramo es gratis, un monto fijo por noche (el mismo entre semana y fin de semana) o cuenta como adulto.
- **En un paquete de promo:** el monto de los menores se cobra aparte, como la persona extra.
- **Impacto si cambia:** un monto distinto en fin de semana o por tarifa pide otra columna en `child_age_bands` y ajustar `room_stay_quote_people`.

## A-75 — Reservas del Panel con varias habitaciones (Paquete 23)

- **Supuesto:** con dos o más habitaciones en una reserva, el precio no suma personas: cada habitación cobra la noche o el primer tramo, y la pantalla lo avisa. Para cobrar por personas se hace una reserva por habitación.
- **Impacto si cambia:** repartir personas entre habitaciones pide decidir cómo se cargan (personas por habitación) y cambiar `create_booking`.

## A-76 — Detalles del cobro por personas (Paquete 23)

- **Precio propio:** una habitación con precio propio cobra siempre noche + persona extra, aunque su tipo use tramos.
- **Noche de la tarifa:** con tramos, queda igual al primer tramo, para «desde» y los listados.
- **Paquete de promo:** la habitación vale el primer tramo y la diferencia hasta el tramo de la cantidad de personas se cobra aparte.
- **Volver a persona extra:** los tramos quedan guardados, sin usarse, por si se vuelve al modo por personas.
- **Guardado en dos pasos:** al crear o editar se guardan primero el nombre y los precios y después el modo y los tramos. Si el segundo paso falla, la pantalla lo dice.
- **Impacto si cambia:** cualquiera de estos criterios se ajusta en `room_stay_quote_people` y `set_rate_pricing`.

## A-77 — Raíz siempre al login, sin salto automático con sesión abierta

- **Regla actual:** `/` redirige siempre a `/login`, haya sesión o no. La página `/login` no detecta una sesión ya abierta: muestra el formulario. Al enviarlo, `signIn` lleva al panel según el tipo de cuenta, sin bucle (`/` → `/login` se queda en `/login`).
- **Impacto si cambia:** si se quiere que una persona con sesión entre directo al panel desde `/`, hay que decidir dónde se detecta la sesión (raíz o `/login`) como cambio nuevo; hoy no ocurre.

## A-78 — Contenido de «Mi estadía»: texto simple, inglés con fallback y migración sin aplicar

- **Supuesto:** la información para huéspedes y las reglas cortas son texto simple con saltos de línea (sin formato ni lista de ítems con título): es lo más simple del punto 3.3 del Paquete 24. Límites: 4000 caracteres la información, 2000 las reglas, horarios `HH:MM` de 24 h.
- **Supuesto:** el inglés es opcional con fallback en ambos sentidos (si falta en el idioma del huésped, se muestra el otro texto). Si una sección no tiene contenido en ningún idioma, no se muestra; los horarios aparecen junto a las fechas solo si están cargados.
- **Estado de la migración:** la 0129 está preparada y probada en la base efímera local, pero **no aplicada en ningún entorno remoto** por pedido del responsable. Hasta aplicarla (con aviso/autorización), «Guardar información para huéspedes» falla en staging/producción; el portal ya puede mostrar el contenido si las claves están en `hotels.settings`.
- **Impacto si cambia:** si el hotel necesita formato (títulos, listas) o un texto por idioma obligatorio, hay que ampliar el campo y la pantalla; alcanza con tocar la sección de Configuración y el render del portal, sin tocar la reserva ni el token.

## A-79 — PDF de reglas: subida segura y migración 0130 sin aplicar

- **Regla:** el PDF de reglas solo se sube por `/api/upload` tipo `pdf` al bucket `website`, carpeta `{hotelId}/reglas/`, con `settings.manage` verificado en servidor antes de validar el archivo. Se exige `application/pdf`, extensión `.pdf`, firma `%PDF-` y máximo 10 MB; el contenido no se ejecuta ni se procesa. Los metadatos (`url`, `path`, `name`, `size`, `updated_at`) se guardan por idioma en `hotels.settings` con auditoría de quién sube, reemplaza o quita (sin contenido).
- **Estado de las migraciones:** la 0129 (Paso 1) y la 0130 (este paso) están preparadas y probadas en la base efímera local, pero **ninguna está aplicada en remoto** por pedido del responsable. Hasta aplicarlas (con aviso/autorización), el guardado de ambas secciones falla en staging/producción; la subida del archivo a storage sí funciona, y el portal ya muestra el botón si los metadatos están en `settings`.
- **Impacto si cambia:** si se quiere aceptar otros formatos (o un límite distinto de 10 MB), hay que tocar `validatePdf`, el límite del proxy en `next.config.ts` y la validación SQL a la vez; la firma por bytes no se relaja.

## A-80 — PIN pendiente 48 horas, una sola vista (Paquete 24, Paso 2)

- **Supuesto:** el PIN de cargo (inicial y reemitido) queda pendiente de ver en «Mi estadía» por **48 horas** desde su emisión; el huésped lo ve **una sola vez** con botón (mostrarlo lo borra). Si vence o ya se mostró, el portal explica que recepción lo reemite con motivo (ya existía y está auditado). Nunca se guarda en claro de forma permanente: el hash + bloqueo por intentos siguen siendo la verificación.
- **Estado de las migraciones:** 0129, 0130 y 0131 están preparadas y probadas en la base efímera local, pero **ninguna está aplicada en remoto** por pedido del responsable. Hasta aplicar la 0131, el PIN inicial no queda pendiente en staging/producción (solo la reemisión, como hasta hoy).
- **Impacto si cambia:** si el responsable prefiere ver el PIN varias veces, hace falta guardarlo cifrado (no solo con hash) y reabrir la decisión de seguridad del punto 3.1 del paquete; si prefiere otro vencimiento, se ajusta el intervalo en `stay_pin_pending`/`reveal_stay_pin`.

## A-81 — Actividades en el portal: hasta 5 próximos, con el criterio de la agenda pública

- **Supuesto:** la sección «Actividades» del portal muestra como máximo los 5 próximos eventos ya ordenados por la agenda pública (destacado pago → destacado del hotel → próxima fecha), en lista compacta con fecha y lugar, y enlaza cada uno a su página pública. Sin módulo Agenda activo, sin ciudad o sin próximos eventos no se muestra nada (ni título vacío).
- **Impacto si cambia:** si se quieren más eventos o tarjetas con foto, alcanza con ajustar el corte y reusar `EventPreviewCard` como en la agenda pública; el criterio de visibilidad (módulo + próximos) no cambia.

## A-82 — La ruta vieja de check-in redirige al portal; el QR no cambia

- **Supuesto:** `/h/{slug}/checkin/{token}` redirige (conservando `ok`/`error`/`pago`) a la sección «Check-in» de `/h/{slug}/mi-estadia/{token}`. Los QR ya entregados no se tocan: codifican la ruta de recepción (`receptionBookingPath`), y los enlaces viejos (incluidos los retornos de pago) siguen llegando por la redirección. El QR nuevo dentro del portal codifica lo mismo de siempre.
- **Impacto si cambia:** si algún día se quiere que el QR codifique la URL del portal, hay que verificar antes que el escáner de recepción lea el token desde esa ruta; hoy no hace falta tocarlo.

## A-83 — Giro en celular solo si el objeto girado cabe

- **Supuesto:** en la pila celular, un objeto conserva su giro solo si, girado, su ancho (w·|cos| + h·|sin|, en unidades del lienzo) cabe en el ancho del lienzo; si no cabe, se muestra **sin girar** en celular (en escritorio y vista previa de escritorio siempre se dibuja girado). El criterio se decide por objeto (`mobileRotation`).
- **Impacto si cambia:** si se prefiere achicar el objeto girado para que entre en vez de quitarle el giro, hay que tocar la pila celular (`buildMobileStack`/render móvil) y su criterio de ajuste, no el modelo.

## A-84 — Video: solo se guarda el identificador; portada de Vimeo sin miniatura

- **Supuesto:** del enlace pegado solo se guarda `{videoProvider, videoId}` ya validados; el reproductor se arma siempre en `youtube-nocookie.com`/`player.vimeo.com` (los dominios que la CSP ya permitía en `frame-src`, sin ampliarla). La portada es click-to-load: en YouTube se usa su miniatura determinista (`i.ytimg.com`); en Vimeo no hay miniatura sin llamar a su API oEmbed, así que la fachada va con fondo oscuro y botón de reproducir. El texto alternativo (editable) es el `alt` de la portada y el `title` del reproductor.
- **Impacto si cambia:** si se quiere la miniatura real de Vimeo, hay que resolverla en servidor (oEmbed) al guardar o al mostrar, con su propio criterio de privacidad; el modelo (proveedor+id) no cambia.
## A-85 — Sin encabezado se pierde el selector de idioma (por ahora)

- **Supuesto:** con «Mostrar el encabezado del sitio» apagado, las páginas del hotel quedan sin selector de idioma ES/EN (solo lo mantienen las páginas del sistema). El hotel puede armar su navegación con botones en el lienzo, pero hoy no hay forma de ofrecer el cambio de idioma dentro de esas páginas.
- **Regla:** `showHeader` ausente o `true` = encabezado visible (los sitios existentes no cambian, incluido el idioma). El pie del sitio y la política de privacidad se mantienen siempre.
- **Impacto si cambia:** si un hotel apagado necesita atender en dos idiomas, hay que decidir una vía propia (por ejemplo un objeto/botón de idioma en el lienzo o mantener el selector en otro lugar): es un cambio nuevo, no esta opción.
## A-86 — Puntos de anclaje al seleccionar y trazos guardados solo con `d`

- **Regla:** un trazo (`path`) seleccionado solo con la herramienta de selección muestra sus círculos; las manijas aparecen solo en el punto elegido. Al terminar de dibujarlo con la pluma entra directo al modo nodos con el último punto elegido. El botón «Editar puntos» de la barra de selección entra al modo nodos sin doble clic; se sale con «Listo», Esc o clic fuera.
- **Trazos solo con `d`:** `pointsFromPathData` recupera los puntos para mostrarlos (M, L, H, V, C, Q, Z absolutos y relativos) sin modificar lo guardado; los `pts` se escriben recién al arrastrar un punto o una manija, con un `d` equivalente. Arcos (A), S/T y subrutas múltiples no se pueden representar como `pts`: esos trazos se siguen mostrando igual, pero sin puntos editables.
- **Nota:** hoy «Vector / SVG» del editor sube el archivo como **imagen**, no como trazo; el parser aplica a objetos `path` ya guardados solo con `d`.
- **Impacto si cambia:** si se quiere editar arcos o subrutas, o importar un SVG como trazo editable (no como imagen), hace falta ampliar el parser o convertir el archivo a puntos: es un cambio nuevo, no un ajuste de esta tarea.

## A-87 — Plantillas por carpeta: índice generado y fotos como marcadores

- **Supuesto:** agregar una plantilla es crear `src/plantillas-sitio/<id>/plantilla.json`, correr `npm run plantilla:indice` (regenera el `index.ts` estático) y `npm run plantilla:validar`. Las fotos de plantilla nunca llevan URL (ni picsum): van como `placeholder: true` con el `alt` descriptivo, y el hotel las reemplaza al crear su sitio. El ancho habitual es 1200 (la `minimal` heredada conserva 1100 para no cambiar cómo se ve).
- **Impacto si cambia:** si algún día se quiere empaquetar plantillas con fotos reales incluidas, hay que decidir dónde viven esos binarios (repo vs. storage) y cómo los referencia el JSON; el cargador y la validación ya separan «marcador sin url» de «foto cargada» por el campo `placeholder`.

## A-88 — Login bilingüe con la cookie `lang` existente

- **Supuesto:** el selector ES/EN del login reutiliza el mecanismo de idioma ya existente del proyecto: la cookie `lang` (la misma que usa el sitio público), leída en el servidor con `parseLang` (sin cookie = español). Los textos viven en un diccionario es/en dentro de `src/app/login/page.tsx`, no en el diccionario general de traducciones.
- **Impacto si cambia:** si el login necesitara su propio idioma separado del sitio público, hay que decidir otra cookie; hoy el idioma elegido en el login queda para todo el sitio en ese navegador.

## A-89 — Layout de bloques del portal: default equivalente y PIN forzado visible

- **Supuesto:** sin layout guardado, el portal genera en memoria el layout por defecto (una página «Mi estadía»: horarios, pin, checkin, reglas, info, agenda) y muestra solo bloques con contenido, sin cambiar cómo se ve hoy (los horarios pasan de adentro del resumen a su propio bloque). El bloque PIN **nunca se oculta**: el servidor fuerza `visible: true` y `for_companions: false` aunque el layout guardado diga otra cosa; el bloque check-in queda `for_companions: true` (pensado solo para el pase QR, paso M6). La sección wifi fija actual convive con un eventual bloque `wifi` del layout (la pantalla de edición, en pasos siguientes, decidirá cómo se combinan).
- **Estado de la migración:** la 0132 se aplicó en el entorno compartido junto con la 0133 (autorizado por el responsable para la E2E del paso M6); el portal lee el layout de `settings` (o el RPC) y cae al default ante cualquier dato inválido.
- **Impacto si cambia:** si el PIN debiera poder ocultarse por hotel, hay que reabrir la regla del punto 4 de este paso (hoy es forzado en el servidor, no solo en la UI).

## A-90 — Enlaces de acompañante: rol por token, vencimiento y tope por reserva

- **Supuesto:** el rol (titular/acompañante) lo decide el servidor según el token (UUID del titular vs. token hex de acompañante) y las RPC correspondientes; el acompañante nunca recibe PIN, datos personales del check-in (nombres/documentos) ni cuenta/cargos, y solo ve bloques `for_companions=true` distintos de `pin` (filtrado en la RPC y de nuevo en la página). El check-in del acompañante es solo el pase QR (sin formulario editable). Cada enlace vence 3 días después del check-out, se revoca al instante y el tope activo por reserva es configurable (0–10, por defecto 6; 0 apaga la función).
- **Impacto si cambia:** si el hotel necesita que el acompañante vea el PIN o edite datos, hay que reabrir estas reglas de producto (decididas en el pedido de M6) y endurecer las RPC en consecuencia; no alcanza con tocar la UI.

## A-91 — Editor por bloques (M2): primera página, vista previa con datos actuales y arrastre opcional

- **Supuesto:** el editor trabaja sobre la **primera página** del layout (la única que hoy renderiza el portal); las demás páginas guardadas se conservan intactas al guardar. La vista previa usa el contenido actual del hotel y la reserva visible más reciente como referencia (si no hay, fechas de ejemplo), y para PIN/check-in muestra muestras con el mismo estilo porque son interactivos y dependen del token del huésped. El asa de arrastre es visual: reordenar se hace con los botones Subir/Bajar (el arrastre quedó opcional según el pedido). El interruptor «Visible para acompañantes» no aparece en el bloque check-in (su pase QR siempre se comparte, decisión de M1/M6) y los bloques foto/PDF ya guardados se pueden ver y borrar, pero no se agregan desde el menú hasta M3.
- **Impacto si cambia:** si el portal pasa a renderizar varias páginas, el editor necesita navegación de páginas; si se quiere arrastre real, se suma sobre la misma lista sin tocar el guardado.

## A-92 — Foto/PDF del portal (M3): subida inmediata, publicación al guardar el diseño

- **Supuesto:** al subir un archivo en el editor (foto o PDF) este queda en `{hotelId}/portal/` del bucket `website` aunque el diseño todavía no se guarde; el bloque lo referencia recién al Guardar (pueden quedar archivos sin referenciar si se abandona la edición, igual que en otros editores — no se borran solos). Quitar el bloque no borra el archivo. El nombre/tamaño del PDF se precargan del archivo subido (`name`/`size` opcionales en el bloque); un PDF pegado por URL externa no los tiene y el botón muestra solo su texto. La imagen conserva el campo de dirección para enlaces externos https://.
- **Impacto si cambia:** si se quiere publicación inmediata de la subida, hay que desacoplar foto/pdf del guardado del diseño (otro registro, como el PDF de reglas) y revisar el aviso de «cambios sin guardar».

## A-93 — Plantillas del portal (M5): multipágina guardada, portal en primera página

- **Supuesto:** aplicar una plantilla reemplaza el layout completo (todas las páginas) conservando wifi (red/clave) y pdf (archivo) ya cargados por orden entre bloques del mismo tipo; los bloques propios anteriores se pierden al guardar (hay Deshacer hasta guardar). El editor sigue editando solo la primera página y la vista previa muestra esa página; las páginas 2–3 quedan guardadas tal cual (el portal hoy renderiza la primera). Las direcciones de las plantillas son marcadores `https://[tu-hotel]/…` y los textos van entre [corchetes]: nada de eso es usable sin que el hotel lo reemplace.
- **Impacto si cambia:** cuando el portal navegue varias páginas (M4 o el paso que corresponda), el editor va a necesitar selector de página y la vista previa por página; el guardado y el merge ya soportan el layout completo.

## A-94 — Códigos de un solo uso (M7): alcance y bloqueo compartido

- **Supuesto:** el código vale solo con la estadía en curso (`checked_in`), para un único cargo de esa reserva y ese hotel, hasta su vencimiento o anulación; el tope y el vencimiento son una foto al crear el código (cambiar la configuración no afecta a los ya creados). Comparten el contador de bloqueo con el PIN real (5 fallos bloquean ambos hasta reemitir el PIN): es deliberado (anti-adivinación de un espacio de 10.000), aunque un acompañante que prueba códigos puede bloquear la habitación. Si el hotel no exige PIN pero tiene los códigos encendidos, el campo aparece en Recepción/Comercio: sin código el cargo sigue como hoy; con un código inválido, el cargo se rechaza igual que un PIN incorrecto. Superar el tope rechaza el cargo sin gastar el código ni contar intento. Anular el cargo después no rehabilita el código.
- **Impacto si cambia:** si el hotel quiere códigos antes del check-in o bloqueo separado del PIN, hay que reabrir estas reglas y las RPC de cargos en consecuencia.

## A-95 — Páginas múltiples (M4): ids estables, secciones del titular fuera de las páginas

- **Supuesto:** el `id` de una página se crea una vez (`pagina-n`) y no cambia al renombrarla, para que los enlaces `?p=id` ya compartidos sigan sirviendo; el nombre visible es `name_es`/`name_en` con fallback. Borrar una página vuelca sus bloques al final de la primera (se niega si no entran en 30 o si ambas tienen PIN). Las secciones «Compartir con mi grupo» y «Autorizar un pedido» no son bloques de página: quedan debajo de los bloques de cualquier página activa, solo para el titular. La vista previa del editor muestra la página activa.
- **Impacto si cambia:** si se quiere que esas secciones vivan dentro de una página o que el renombre regenere el `id`, hay que reabrirlo con cuidado de los enlaces ya compartidos.

## A-96 — Correcciones Fase B: último administrador y sincronización de roles

- **Supuesto:** un hotel nunca queda sin Administrador del hotel activo por una baja/demote desde el panel (el admin global también está atado por la misma guarda en la base; su vía de recuperación es asignar otro admin antes o reactivar). Cambiar el rol primario por la vía de rol único (`hotel_set_staff_membership`) reemplaza las filas de `membership_roles` por el nuevo primario: esa vía equivale ahora a una asignación de un solo rol (para multi-rol está `set_membership_roles`).
- **Impacto si cambia:** si algún día se permite explícitamente dejar un hotel sin admin del hotel (p. ej. traspaso total al admin global), hay que relajar la guarda de la 0136 en ambas RPC.

## A-97 — Accesibilidad: aria-labels con traducciones existentes y contraste lateral

- **Supuesto:** los nombres accesibles se toman de las claves `t.*` ya traducidas ES/EN (sin strings nuevos); el pie del sitio público no se fuerza a un gris fijo porque hereda el tema de cada hotel (un tema oscuro lo rompería): ese contraste se revisa por tema cuando se tematicen los sitios demo/reales.
- **Impacto si cambia:** si Lighthouse vuelve a marcar contraste en el pie con un tema concreto, la corrección es por tema (variable `--site-text` del hotel), no global.

## A-98 — «Abrir reserva» desde el Calendario: ficha directa en vez de ancla en la lista

- **Supuesto:** desde el Calendario, «abrir una reserva» significa ir a su ficha/cuenta, no a buscarla en la lista paginada. El panel rápido al hacer clic en la barra se mantiene (resumen + acciones), y su botón decide el destino directo. El ancla `#booking-{código}` de la lista sigue existiendo para los enlaces que ya la usan por otros caminos.
- **Impacto si cambia:** si se quiere volver a la lista como destino, hay que resolver antes la paginación (tab+page correctos) o el ancla seguirá fallando fuera de la primera página.

## A-99 — Editor del portal: módulo propio, teléfono clicable y arrastre

- **Supuesto:** la edición visual del portal es clic-en-el-teléfono para seleccionar + arrastre HTML5 para reordenar (lista y teléfono), manteniendo los botones ↑/↓ como vía con teclado; no se clonó el lienzo libre del editor de sitio web porque los bloques del portal son una pila vertical, no objetos sobre un canvas. La vista previa de plantillas muestra una página por vez (chips), no todas juntas.
- **Impacto si cambia:** si se quiere edición sobre lienzo libre (posiciones, tamaños), eso es otro modelo de layout y excede el esquema de bloques actual.

## A-100 — Aviso por dólar: referencia derivable desde el precio actual

- **Supuesto:** derivar la referencia congela el precio del momento como equivalente en dólares al dólar entero más cercano usando la cotización vigente del hotel; a partir de ahí el aviso compara contra esa foto (si el hotel quiere otra referencia objetivo, la carga a mano como hasta hoy). La derivación nunca modifica el precio en pesos.
- **Impacto si cambia:** si se quiere referencia viva (precio en US$ fijo y precio en pesos derivado), es otro modelo de precios (cotización automática de tarifas) y excede el aviso actual.

## A-101 — Paquete 27 paso 1: conflicto por tarifa efectiva en habitaciones

- **Supuesto:** «ya usa otra tarifa» en una habitación es su tarifa EFECTIVA (la propia o la heredada del tipo, vía `hotel_room_prices`): asignarle una tarifa propia distinta cambia lo que cobra esa habitación y por eso confirma, aunque su `rate_id` directo esté vacío. Las habitaciones con precio propio (`base_price_cents`) quedan fuera del conflicto (asignarles tarifa no cambia su precio). El aviso suave de nombre («semana»/«fin de») se muestra solo en el alta, no al editar.
- **Impacto si cambia:** si se quiere conflicto solo cuando la habitación/tipo tiene tarifa DIRECTA cargada, basta pasar `rooms.rate_id` en vez de la efectiva en `rates-tab.tsx` (`roomItems`); el diálogo y las unitarias no cambian.

## A-102 — M1: el respaldo cubre `public`; `auth` y Storage van aparte

- **Supuesto:** recuperar el sistema desde este volcado significa: proyecto/base destino con sus esquemas administrados por Supabase, usuarios de `auth` recreados con los mismos UUID (las FK de `public` los referencian), `pg_restore` del esquema `public`, y restauración separada de los archivos del Storage. El archivo `.dump` es confidencial (datos personales completos) aunque no incluye hashes de contraseñas.
- **Impacto si cambia:** si se quiere un único artefacto de desastre total (incluidos usuarios `auth`), hay que sumar un volcado aparte del esquema `auth` con su procedimiento de restauración sobre el `auth` de Supabase destino (los roles y objetos son de Supabase: no restaura tal cual en un PostgreSQL pelado) y el respaldo de buckets.

## A-103 — M2: pending del panel lateral y destino sin `required` en buscadores

- **Supuesto:** el botón del pie del `SidePanel` no puede usar `useFormStatus` porque vive fuera del `<form>` que envía (asociado por `form="…"`): el panel sigue el envío con `onSubmitCapture` y rehabilita el botón al cambiar la ruta o a los 15 s como red de seguridad si una acción volviera sin redirigir. En el traslado, el `SearchSelect` de destino no lleva `required` (un `required` sobre el input oculto bloquea la validación del navegador sin foco posible): si no se elige destino, el servidor ya respondía «Elegí la habitación destino.» y se conserva ese camino.
- **Impacto si cambia:** si algún formulario del panel dejara de redirigir al terminar (ok/error por estado), el botón quedaría deshabilitado hasta el timeout de 15 s; y si se quiere validación en el cliente para el destino, hay que hacerla sobre el input visible del `SearchSelect`, no sobre el oculto.

## A-104 — M3: «check-in» del huésped es la sección de `mi-estadia` (ruta `checkin`)

- **Supuesto:** las páginas de huésped con encabezado reducido son los segmentos reales `mi-estadia` y `checkin` (esta última es la ruta vieja que redirige a `mi-estadia#checkin`); la lista histórica del gate decía «check-in», segmento que nunca existió como ruta, así que la página de redirección seguía la configuración del sitio en vez de forzarse. El pie del layout (nombre del hotel + línea legal/demostración) se conserva en todas las páginas: la duplicación señalada era solo entre encabezado y breadcrumb superior del portal.
- **Impacto si cambia:** si algún día nace una ruta `/check-in/…` propia, hay que sumarla a `GUEST_SEGMENTS`; si el pie también debe reducirse en el portal, es otro cambio de layout fuera de este paso.

## A-105 — M4: conteos de «está en uso» (tipos directos, habitaciones efectivas)

- **Supuesto:** N son los tipos con esa tarifa asignada directamente (`room_categories.rate_id`) y M las habitaciones que hoy cobran esa tarifa (propia o heredada, sin precio propio; el mismo conteo que la columna «Se aplica a» y que bloquea `archive_rate`). La explicación singulariza («1 tipo», «1 habitación») sobre la plantilla del plan.
- **Impacto si cambia:** si M contara solo habitaciones con tarifa propia (sin heredar), el texto podría decir 0 con la tarifa igualmente en uso vía un tipo; la fuente de verdad sigue siendo `archive_rate` en la base.

## A-106 — M1b: alcance mínimo de `auth` (usuarios e identidades, sin sesiones ni MFA)

- **Supuesto:** para que `public` restaure con sus FK y las cuentas conserven sus ids alcanza con los datos de `auth.users` y `auth.identities`; sesiones/refresh tokens no viajan (todos vuelven a entrar) y los factores MFA quedan fuera a propósito (tras restaurar, quien usaba doble factor lo re-inscribe). Que las credenciales restauradas sirvan depende de que el destino corra la misma configuración de `auth` (GoTrue) que el origen; si no, habrá reseteo de claves.
- **Impacto si cambia:** si en el futuro se quiere restaurar también el segundo factor sin re-inscripción, hay que sumar las tablas `auth.mfa_*` que correspondan al volcado y su orden de restauración (después de `auth.users`, antes de `public`).

## A-107 — Huérfanas en `bookings` con la FK validada: los huéspedes se borraron eludiendo la FK

- **Supuesto:** `bookings_guest_id_fkey` está validada (`convalidated=true`) y aun así hay 14 reservas canceladas del demo cuyo `guest_id` no existe: esos huéspedes se eliminaron después de la validación con la FK no enforced (triggers deshabilitados o `session_replication_role=replica` en alguna limpieza/dedup). El mecanismo exacto no se comprobó (solo lectura) y no bloquea la decisión de corrección.
- **Impacto si cambia:** si la causa fuera otra (p. ej. restauraciones previas con la FK ausente que luego se validó mal), las opciones de corrección son las mismas (borrar/recrear/reapuntar/aceptar), pero convendría revisar cómo se borran huéspedes referenciados para que no se repita.

## A-108 — Las huérfanas `MOV-DBG` nacieron de una sesión SQL ad-hoc con la FK deshabilitada

- **Supuesto:** las 14 reservas `MOV-DBG1/2` (12/12/2026, sin líneas ni pagos, de a pares por `guest_id`) se insertaron —o quedaron al borrar huéspedes— mediante SQL directo con `session_replication_role=replica` o triggers deshabilitados, fuera del repo (no hay rastro de `MOV-DBG` en código ni historial). No se puede distinguir entre «insertar con ids inventados» y «borrar huéspedes después» con los datos actuales; a efectos de corrección da lo mismo.
- **Impacto si cambia:** si apareciera evidencia de otra vía (p. ej. un script ya borrado), habría que revisar esa vía; con lo que hay en el repo, ninguna vía de la app puede producirlas en un hotel real.

## A-109 — Correcciones de datos autorizadas: respaldo + ids exactos + transacción única verificada

- **Supuesto:** una corrección de datos acotada (D-261) es segura si cumple la secuencia aplicada el 16/12/2026: respaldo completo previo con manifiestos, re-verificación de solo lectura fila por fila (estado, hotel, huérfana, dependientes en 0), borrado por ids exactos en una transacción con conteo de filas verificado antes del commit, y control posterior (huérfanas en 0, totales esperados). Ningún filtro amplio ni escritura fuera de ese alcance.
- **Impacto si cambia:** si el volumen creciera (miles de filas), el mismo patrón sigue aplicando pero con ventana de mantenimiento y una corrida de prueba previa sobre el subconjunto; y cualquier duda en la verificación previa detiene la corrección (como se instruyó en esta tarea).

## A-110 — Tests DB: el perfil `is_platform_admin` es estado global entre archivos

- **Supuesto:** en la suite DB (una sola base embebida por corrida), el `id` de usuario define también el perfil: si un archivo deja `is_platform_admin=true` y otro reutiliza el UUID con inserción `on conflict do nothing`, el segundo hereda el privilegio (flake de E.190). Los UUID compartidos que quedan son seguros solo porque sus plantillas hacen upsert del flag correcto en cada `beforeAll` o porque ningún archivo los pone `true`.
- **Impacto si cambia:** al copiar una plantilla `createUser` a un archivo nuevo, hay que usar UUID propios (o el patrón con upsert del flag) y borrar en el `afterAll` todos los perfiles creados **dentro de los tests**, no solo los del `beforeAll` — el olvido de `PLATFORM2`/`ADMIN2` fue la causa raíz del flake.

## A-115 — M9 paso 1: «pares en riesgo» sin filtro de solapamiento (no cambia el resultado)

- **Supuesto:** al contar pares que pierden distinción o cambian de ganador al clampear a 0–10 no se filtró por solapamiento de fechas, mínimo de noches ni restricción por tarifa (eso depende de cada estadía cotizada). Es el corte más conservador (cuenta todo par del mismo hotel).
- **Impacto si cambia:** ninguno hoy (hay una sola promo activa en toda la base, prioridad 0); si en el futuro hubiera promos fuera de rango, el conteo fino debería hacerse por estadía cotizada, no por par de promos.

## A-116 — Los fallos de `calendar`/`team` de la suite completa fueron de contexto, no del código

- **Supuesto:** al re-correr aislados (una vez cada uno, 16/12/2026) **pasaron** el test de clic/arrastre del Calendario y el de pestañas de Equipo, que habían fallado en la suite completa previa (105/4/3). Se asumen flakes de contexto/timing de la corrida serial completa (hidratación y lentitud acumulada), no defectos determinísticos del producto: el spec de Calendario ya documentaba su propia carrera de hidratación (reintentos E.150) y en el de equipo la foto del fallo lo muestra todavía en «Eliminando.».
- **Impacto si cambia:** si en la próxima corrida completa autorizada volvieran a fallar, dejan de ser supuesto y pasan a investigación con la revisión en base que esta tarea ya no necesitó (membresía del usuario de prueba) y la lectura del flujo de eliminación.
- **Ejecución (16/12/2026):** con todas las prioridades reales en 0–10 (57 en 0 y 1 archivada en 10), el pre-chequeo de la 0138 pasó sin tocar datos y el `CHECK` quedó activo también sobre archivadas: ninguna promo futura puede cargarse fuera de rango por ninguna vía (RPC, insert directo o update).

## A-112 — M6: la vista previa del arrastre depende de poder leer `rate_extras`

- **Supuesto:** la vista previa del Calendario suma los extras de la tarifa destino leyendo `rate_extras` con la sesión del usuario (RLS `rates.view`). Un rol sin `rates.view` (p. ej. recepción acotada) ve la vista previa sin extras, aunque el precio cobrado al confirmar —que calcula la base— sí los incluye. En la web, la lista usa la cotización singular por tipo (equivalente a la plural con adultos = 0/1 en la base) para tener los extras del renglón más barato.
- **Impacto si cambia:** si se exige que la vista previa nunca difiera del cobro para ningún rol, hay que exponer los agregados por tarifa desde una función security definer con permiso de lectura (decisión de permisos nueva, fuera de este paso).

## A-113 — M7: el detalle nocturno es el espejo TS; con menores manda la base sin líneas

- **Supuesto:** las líneas por noche se calculan con `stayPrice` (mismo espejo que ya usaba la web y el arrastre) y el total mostrado sigue siendo el de la base; si ambas difirieran, manda la base. Con menores por edad cargados no se muestran las líneas locales (evitaría un detalle que no suma el total), pero sí los extras y el descuento de la cotización exacta.
- **Impacto si cambia:** si se quiere el detalle también con menores, la base debería devolver las líneas por noche (función nueva o columnas en la cotización, con migración) en vez de recalcularlas en el cliente.

## A-111 — M5: extras planos por habitación, sin descuento de promos

- **Supuesto:** los extras se cobran planos por habitación (la bandeja una vez por estadía, la limpieza por noche) sin importar personas, y las promos no los descuentan (el descuento/paquete aplica solo al precio nocturno, que sigue en `normal_cents`). La moneda es la de la tarifa al crear el extra (las tarifas no cambian de moneda después).
- **Impacto si cambia:** si un hotel quiere extras por persona o que la promo alcance también a los extras, hay que sumar una dimensión por-persona o mover los extras dentro de `normal_cents` (con la consiguiente revisión de cómo se muestra el detalle en M6/M7).

## A-114 — M8: el precio mostrado en automático es una foto; ante una carrera puede cambiar la habitación

- **Supuesto:** la cotización en vivo del modo automático resuelve la habitación al momento de cotizar y avisa su código; si entre esa foto y la creación otra reserva toma esa habitación, la creación reintenta con la siguiente más barata y el total cobrado es el de la habitación finalmente asignada (puede diferir del mostrado solo en ese caso de concurrencia real).
- **Impacto si cambia:** para que lo mostrado sea siempre lo cobrado incluso bajo carrera haría falta reservar la habitación al cotizar (no deseable) o resolver y crear en una sola operación de base: una función SQL de alta automática requeriría migración nueva con aviso previo, como todo cambio de base.
- **Ejecución (16/12/2026):** la 0137 quedó aplicada en remoto (02:51 -03:00) con el `EXECUTE` de `room_stay_extras_quote` revocado para `anon`/`authenticated` (verificado `false` en ambas): el detalle por renglón hoy solo llega vía las cotizaciones definer; si M6/M7 necesitan leerlo desde el cliente, habrá que re-otorgarlo con decisión propia.

## A-117 — M10: la cuarta plantilla reemplaza a la más antigua, sin papelera

- **Supuesto:** guardar la cuarta plantilla elimina la más antigua en la misma operación (la pantalla lo avisa antes de guardar) y no hay papelera ni deshacer para una plantilla borrada: el deshacer del editor cubre restaurar sobre el borrador, no la recuperación de una plantilla eliminada. El contenido se valida al guardar (servidor, `websiteContentSchema`) y al leer (las filas malformadas se descartan en la página en vez de llegar al editor); se asumen tamaños normales de borrador (el tope de 3 por hotel acota el total).
- **Impacto si cambia:** si se quiere historial o papelera de plantillas, hace falta decisión propia y una migración nueva (p. ej. baja lógica con restauración); si aparecieran borradores enormes, agregar un tope de tamaño del JSON en la RPC/`CHECK` de la tabla.

## A-118 — M11: el respaldo excluye auditoría, equipo y logs operativos

- **Supuesto:** el respaldo exporta los datos operativos y de configuración del hotel; quedan fuera `audit_log`, membresías/roles (la configuración de acceso vive en la plataforma y enlaza usuarios globales), `notifications`, escaneos de recepción, intentos de acompañantes del portal, estados OAuth transitorios y todo lo de Agenda. La wifi del hotel (`settings`) viaja tal cual —la ve quien administra el hotel y es dueña de este respaldo— pero tokens y clave de Mercado Pago, PINs, hashes, tokens de check-in/portal e IPs salen redactados.
- **Impacto si cambia:** si se quiere un respaldo forense completo (auditoría con posibles nombres de huéspedes en el detalle, membresías con emails vía `profiles`) hace falta decisión propia y revisar la redacción; si un hotel necesitara llevarse su equipo/membresías al cambiar de plataforma, eso se exportaría aparte y con su propio permiso.

## A-119 — M11: el conteo de subconsultas del peor caso es un modelo proporcional

- **Supuesto:** el cálculo de subconsultas de la auditoría del 16/12/2026 toma como dados 5.000 reservas, 10.000 huéspedes y 200 archivos, y estima el resto en proporción (6.000 líneas de reserva, 10.000 huéspedes de check-in, 7.500 pagos, 5.000 cargos, 2.000 códigos de cargo, 1.500 acompañantes, POS con 2.000 ventas y 5.000 ítems, listados de archivos en raíz + subcarpetas ≈ 3, y 5 subconsultas de sesión/auditoría/consulta del hotel por descarga). Supone además que cada página de PostgREST y cada listado de Storage es 1 subconsulta y que el plan desplegado es Workers Paid sin `limits.subrequests` seteado (default vigente: 10.000 por invocación).
- **Impacto si cambia:** un hotel real con mucho más fan-out por reserva (p. ej. decenas de cargos por estadía) sube el total linealmente; aun así el margen hasta 10.000 es de ~100× sobre el modelo (~93). Solo un hotel con millones de filas en conjunto obligaría a la contingencia anotada (subir `limits.subrequests` o generar el archivo con un job previo a Storage).

## A-120 — M12: registrar o no un pago no cambia el estado de la reserva (supuesto configurable)

- **Supuesto:** registrar una seña o el total al tomar la reserva (o un pago desde la cuenta) **no** confirma ni altera el estado de la reserva: una reserva por teléfono queda `confirmed`/`pending` según lo que elija el personal, con independencia de si se anota un pago. Una reserva **cancelada**, **vencida** (`expired`) o con **no-show** no admite pagos (la base rechaza); una finalizada (`checked_out`) con saldo sí puede cobrarse. La moneda del pago sale de `hotels.currency` (no del default fijo `ARS`); los pagos ya existentes de Recepción/webhook siguen en `ARS` fijo (default de la columna). El panel formatea todo en ARS hoy.
- **Impacto si cambia:** si se quisiera que un pago «total» confirme automáticamente una reserva `pending` (como hace el webhook de Mercado Pago), habría que decidirlo y ajustar la RPC; y la presentación sigue formateando todo en ARS, así que un hotel con moneda propia vería el monto correcto en la columna pero mal formateado en pantalla — pendiente como cambio aparte.

## A-121 — M13: la anulación es contable, no una devolución de dinero real

- **Supuesto:** anular un pago inserta un movimiento compensatorio (fila `reversal` de importe opuesto) que corrige el saldo y los reportes, pero **no** genera una devolución de dinero real ni toca Mercado Pago/POS: si el cobro fue real, la devolución sigue siendo un proceso aparte. La anulación solo la hace quien tiene `payments.authorize` (administración), con motivo, y el pago original permanece visible; una vez anulado no se puede volver a anular ni anular la propia anulación (lo garantiza la base).
- **Impacto si cambia:** si se quisiera registrar una devolución real (p. ej. contra el webhook de Mercado Pago), habría que decidir un flujo aparte que no pise el saldo ya corregido por el reversal.

## A-122 — Una anulación resta del cobrado del día en que se hace

- **Supuesto:** la anulación es un movimiento nuevo con su propia fecha, así que resta de lo cobrado del día en que se anula, no del día del pago original. Los reportes de días anteriores no cambian; un día puede dar neto negativo.
- **Impacto si cambia:** habría que fechar la anulación con el día del pago original (o agregar una fecha contable) y eso reescribiría cierres de días ya vistos.

## A-123 — Notificaciones: la lista muestra las últimas 50; el total exacto va en el encabezado

- **Supuesto:** la página de Notificaciones carga las 50 más recientes (para responder rápido) y los contadores por grupo se calculan sobre esa lista; el total «sin leer» del encabezado y el botón de marcar todas usan el conteo exacto de la base. Con más de 50 sin leer, la suma de los grupos visibles puede no coincidir con el total.
- **Impacto si cambia:** si se quiere paginar/buscar el historial completo, hay que agregar paginación a la consulta y a la pantalla (tarea propia); mientras tanto el total exacto ya no subestima.

## A-124 — Aprobación de publicación: el admin publica directo; cuatro ojos es entre personas distintas

- **Supuesto:** la regla de cuatro ojos aplica entre cuentas: quien propone (personal con `website.edit` sin rol `hotel_admin`) no puede aprobarse a sí mismo; un administrador del hotel (o el global) distinto aprueba o rechaza. Los `hotel_admin` que editan conservan la publicación directa (son la autoridad que aprueba), así un hotel de un solo administrador no queda bloqueado. En hoteles con un único admin y editores, hace falta ese segundo admin para aprobar.
- **Impacto si cambia:** si se quiere aprobación incluso para lo que edita el propio admin (exigiendo segunda persona siempre), hay que cambiar la acción/rpc para que todo pase por propuesta y prever el caso del hotel de un solo admin (p. ej. admin global como aprobador).

## A-125 — Mi Estadía: la bienvenida lleva el primer nombre solo si el check-in ya se cargó

- **Supuesto:** la franja verde de bienvenida del portal muestra «Hola, {primer nombre}» únicamente cuando los datos de check-in web ya están cargados para esa reserva (se lee de `web_checkin_info`, la misma lectura del pase QR, solo para el titular); si todavía no están, muestra «Mi estadía» con hotel, habitación y fechas cortas. El acompañante nunca dispara esa lectura. No se agregó el nombre a las RPC del portal (sin migración).
- **Impacto si cambia:** mostrar el nombre siempre (incluso antes del check-in) exigiría sumar el titular a `guest_portal_info` con una migración nueva y autorización específica; el costo es una lectura extra por visita del titular (hoy ya se hace para el pase QR).

## A-126 — Notificaciones: borrar es baja lógica sin papelera; «leídas» es en masa por hotel

- **Supuesto:** «borrar» una notificación pone `deleted_at` (0147): no se ve en la lista ni cuenta como no leída, pero la fila permanece en la base y no hay pantalla para restaurarla (solo SQL/dato). «Borrar leídas» aplica la baja a todas las leídas de los hoteles del usuario (también las que no entran en las últimas 50 visibles), por RLS de miembro; las no leídas solo salen una por una, con confirmación en dos pasos. No se agregó permiso nuevo: vale el mismo criterio que marcar leída.
- **Impacto si cambia:** si se quiere papelera/restaurar desde la UI o borrado físico definitivo, hay que sumar pantalla/acción y decidir retención; si «borrar leídas» debiera limitarse a lo visible, alcanza con ajustar la acción (hoy es en masa a propósito, para limpiar el historial lejos de la vista).
## A-127 — Portal sin encabezado del sitio: el idioma vive en la franja de bienvenida

- **Supuesto:** en `mi-estadia`/`checkin` no hay encabezado del sitio en ningún caso (aunque el hotel lo tenga encendido en el editor): la primera vista es la franja verde, que lleva el nombre del hotel en chico y el selector ES/EN arriba a la derecha. El pie del layout del sitio (`/h/[slug]`) sigue apareciendo al final de la página, igual que antes. Las páginas del sistema (`reservar`, `agenda`, `privacidad`) conservan el encabezado completo. En el celular la franja va al ras de los bordes superior y laterales (sin margen de fondo, esquinas redondeadas solo abajo); en escritorio queda como tarjeta centrada redondeada.
- **Impacto si cambia:** si un hotel quisiera volver al encabezado reducido (nombre como enlace al sitio + idioma), hay que restaurar `reducedHeader` en el gate/layout; perder el enlace al sitio desde el portal es deliberado (el huésped nunca necesita salir de su estadía).

## A-128 — Restaurar en local necesita la estructura de auth del origen (solo lectura) y extensiones locales

- **Supuesto:** la prueba de restauración local recrea `auth.users`/`auth.identities` con un `pg_dump --schema-only` de solo lectura desde el origen (el dump de auth del respaldo es solo-datos) y crea las extensiones (`pgcrypto`, `citext`, `btree_gist`, `pg_trgm`, `uuid-ossp`) en `public` local. Por eso el conteo comparable de funciones es el de objetos **propios** (sin `pg_depend.deptype='e'`): en Supabase las extensiones viven en otro esquema y en local quedan en `public`. En un proyecto Supabase **nuevo** este paso no hace falta (auth ya existe): la diferencia es de destino, no del respaldo.
- **Impacto si cambia:** si el binario embebido pierde alguna extensión, la restauración de `public` va a fallar en los objetos que la usan (índices/funciones) y hay que crearla en el procedimiento o usar otro PostgreSQL local con contrib completo; el respaldo en sí no depende de esto.
## A-133 — Respaldo diario: la PC solo puede cifrar (privada fuera de la PC); el dedupe vive en un marcador local

- **Supuesto:** la clave privada de age nunca está en esta PC: el script solo tiene la pública (`config.json`) y por eso no puede descifrar (restaurar exige la privada desde el gestor del responsable). El dedupe de 20 h y la alerta de 36 h se apoyan en `automatico\ultimo-ok.txt`: si ese marcador se borra o se corrompe, el script vuelve a respaldar ese día (inofensivo: la copia a Drive por marca ya existe se omite) y no puede detectar el atraso hasta que haya un OK nuevo registrado.
- **Impacto si cambia:** si algún día la privada quedara en la PC (script firmado, carpeta restringida), la copia cifrada en Drive dejaría de ser la única barrera ante una filtración de la copia en Drive; y si se quisiera un dedupe/alerta a prueba de borrado del marcador, habría que guardar el último OK también dentro de la carpeta exportada o en un servicio externo (no implementado).

## A-129 — M15: la reemisión de recepción reinicia también el cooldown de renovación

- **Supuesto:** al reemitir recepción (`reissue_charge_pin` en 0148), el contador vuelve a 0 **y** `guest_pin_last_renewed_at` a null, así que el cooldown de 60 s también se limpia: el huésped que revela el PIN reemitido puede renovarlo enseguida. El cooldown entre renovaciones del huésped se mide contra esa columna (fila bloqueada), no contra la auditoría.
- **Impacto si cambia:** si se quisiera cooldown también tras reemitir, habría que conservar la última fecha de renovación del huésped en un campo separado del contador (o volver a mirar la auditoría); el contador/hora visibles en el badge son los de la tanda actual desde la última reemisión.
## A-131 — Check-in con seña en Recepción exige también `payments.create` (además de `reception.operate`)

- **Supuesto:** cobrar la seña al hacer check-in desde Recepción requiere permiso `payments.create` además de `reception.operate`: lo valida la librería `registerPaymentForBooking` y la RPC 0141 antes de llamar a `check_in_booking`. Sin ese permiso, el check-in con importe se rechaza en línea y no se hace; sin importe, el check-in sigue andando solo con `reception.operate`. La pantalla móvil de recepción no pide seña (sin cambios).
- **Impacto si cambia:** si en algún hotel el rol de recepción operara check-in sin `payments.create`, habría que decidir si la seña la carga otro rol (y el check-in espera) o bajar la exigencia de la RPC; hoy el error en línea lo muestra sin hacer el check-in.
## A-132 — Recepción: las atrasadas quedan visibles sin vencimiento automático

- **Supuesto:** una llegada atrasada permanece en Llegadas (y una salida vencida en Salidas) hasta que recepción la procese (check-in/check-out) o se le dé el destino que corresponda en Reservas (p. ej. no-show desde «Ver en Reservas»); no hay vencimiento ni purga automática por días. Los anticipados aparecen en En casa desde que se les hace check-in anticipado, pero no suman a la ocupación de hoy (se filtran por líneas vigentes).
- **Impacto si cambia:** si en algún hotel las atrasadas estorbaran, se podría acotar la ventana visible (p. ej. últimos 3 días) en el helper; hoy la regla es «nunca perderlas de vista».
## A-134 - El pago web ya no inicia con el solo código de reserva

- **Supuesto:** todo flujo legítimo de «Pagar online» llega con código **y** `checkin_token` (la alta web redirige a `/reservar?code=…&t=…` y ambos formularios —`/reservar` y el widget del sitio— lo pasan en campo oculto). Un enlace viejo con solo el código recibe el mensaje genérico y no inicia el pago; el huésped puede volver a empezar la solicitud o pedir el enlace nuevo al hotel.
- **Impacto si cambia:** si algún canal (email/WhatsApp) entregara solo el código para pagar, habría que sumarle el token en ese envío; hoy ningún flujo legítimo depende del código solo.
## A-135 — Guardar personas en Recepción solo en reservas confirmadas o en casa

- **Supuesto:** completar nombres/documentos desde Recepción solo tiene sentido en `confirmed`/`checked_in`; en `pending` (web sin confirmar), `cancelled`, `expired`, `no_show` o `checked_out` la RPC 0149 rechaza con mensaje claro (la acción anterior los aceptaba). El check-in web por token (`submit_web_checkin`) conserva sus propios estados.
- **Impacto si cambia:** si el negocio pidiera precargar personas en una pendiente web, habría que admitir `pending` en la RPC (riesgo: trabajar sobre una reserva que puede vencer sin pago). Ojo (8.330): la búsqueda de Recepción (`reception/page.tsx:596`) hoy sí muestra el formulario de personas para `pending` encontradas con más de una persona; con la RPC tal cual, ese envío sería rechazado. Decisión pendiente del responsable.
## A-136 — En `pending` no se precargan personas desde Recepción (decisión cerrada)

- **Supuesto:** resuelto por la opción (b) del responsable (8.331): una reserva `pending` encontrada por búsqueda no muestra el formulario de personas y la RPC 0149 la rechaza igual si se invoca directo. Quien necesite datos de una pendiente usa el check-in web por token (`submit_web_checkin`, que sí admite `pending`).
- **Impacto si cambia:** si recepción necesitara precargar nombres antes de confirmar el pago, habría que admitir `pending` en la RPC y revertir el gate de UI; hoy el límite es deliberado (no cargar datos personales sobre reservas que pueden vencer sin pago).
## A-137 — «El día» de un cobro es el día del hotel en su zona configurada

- **Supuesto:** todo corte diario de cobros (arqueo, cobros de Informes, totales de Comercio y etiquetas de la Cuenta) usa `hotels.timezone` (default `America/Argentina/Buenos_Aires`), igual que `hotelToday` en TS: un pago a las 23:30 locales pertenece a ese día aunque en UTC ya sea el siguiente. La migración 0150 (aplicada el 20/12/2026, ver 8.334) lleva `revenue_report` a esa regla; las fechas de estadía (`check_in`/`check_out`) no se ven afectadas porque son fechas sin hora.
- **Impacto si cambia:** si un hotel operara con otra zona, el arreglo sigue al hotel configurado (probado con Kiritimati UTC+14); si se quisiera corte UTC para todos, habría que revertir 0143/0150 y `hotelDayBounds`.
## A-138 — Cerrar EXECUTE a anon no rompe triggers ni políticas (verificado en local)

- **Supuesto:** revocar EXECUTE de `anon`/`PUBLIC` en las funciones internas (0151, escrita sin aplicar) no afecta triggers (se ejecutan sin chequeo de EXECUTE del usuario que dispara) ni a las políticas RLS de anon (relevadas: solo usan `agenda_city_has_published_hotel`, pública). La suite DB completa (450) pasa con la migración aplicada en la base efímera local, incluidos los flujos vendidos como anon.
- **Impacto si cambia:** si en el remoto alguna política o default futuro referenciara una función cerrada vía anon, esa lectura fallaría con permiso denegado; el guard test de allowlist (anon_execute_allowlist) detecta el conjunto EXECUTE-anon en cada corrida DB. Ajuste 8.341: si el borrado de factores se corta a mitad, quedan los ya borrados (no hay rollback posible de un factor) pero la auditoría final parcial + el mensaje con conteos lo dejan explícitos; y la regla de no-quedar-sin-factor propia es solo de UI (docs/29). Verificado además (8.336): las 9 políticas anon leen igual tras la 0151 en la base local, ningún caller anon de `src/` invoca funciones cerradas, y con defaults sin `anon` ni `PUBLIC` las funciones futuras de `postgres` nacen sin EXECUTE para ambos roles (grant explícito requerido, también para `authenticated` si la migración no lo declara).
## A-139 — El comprobante del check-out es opcional pero atómico; la seña de check-in no es obligatoria por pantalla

- **Supuesto:** el hotel sigue pudiendo cerrar sin N° de comprobante (no hay setting que lo exija; la factura se emite en el sistema propio del hotel): si se carga, la 0152 lo guarda en la misma transacción que el check-out o no hay check-out. La seña al hacer check-in es opcional en todas las pantallas que ahora comparten núcleo; la marcación de llegadas («Llegaron todos») sigue haciendo el check-in sin pasar por la seña.
- **Impacto si cambia:** si algún hotel exigiera comprobante siempre o seña siempre, haría falta un setting por hotel + validación en la RPC (saldo/comprobante) y en el camino de llegadas; hoy ninguna de las dos exigencias existe en la base.
## A-140 — Quitar factores ajenos cierra sesiones solo si había verificados

- **Supuesto:** al quitar un factor **verificado** ajeno, GoTrue cierra todas las sesiones de ese usuario (documentado en el SDK instalado); si solo había no verificados, no se revocan sesiones porque el usuario nunca llegó a aal2 con ellas. No hay API de sesiones por usuario en esta versión de auth-js (el `signOut` admin toma un JWT puntual).
- **Impacto si cambia:** si una versión futura de auth-js expusiera revocación por usuario, convendría invocarla igual tras el borrado de no verificados; hasta entonces, el caso «factor perdido» es siempre un verificado (el no verificado no bloquea aal2 de otros factores ni exige desafío).
## A-141 - Encender la exigencia 2FA solo deriva a enrolar/desafiar a los roles admin

- **Supuesto:** con `MFA_ENFORCEMENT_ENABLED="true"` (comparación exacta `=== "true"` en `mfa-policy.ts`), solo los administradores de plataforma y los `hotel_admin` sin factor verificado quedan derivados a `/account/security?requerido=1` hasta enrolar un TOTP; quien ya tiene factor verificado debe completar el desafío aal2 en `/mfa` en cada sesión. El personal sin rol admin y sin factor entra igual que hoy; las rutas públicas (portal del huésped, reserva web, webhooks, sitio) no pasan por la exigencia. Punto de vuelta de la publicación: Worker `03b37c61-fe15-486b-9a58-0bac88cf8ba8` (o poner la variable en `"false"` y redesplegar). Recuperación de factor perdido: `docs/29_MFA_RECUPERACION.md` (segundo global por `/admin/usuarios`, panel de Supabase, o apagar la exigencia temporalmente).
- **Puerta previa (no es un supuesto, es condición de publicación):** antes de autorizar el merge/deploy debe haber ≥2 administradores globales con factor sano y verificado (prevención de docs/29); al 21/12 06:33 solo 1 de los 2 globales reales lo tenía (D-317), así que ese chequeo se repite justo antes de publicar.
- **Impacto si cambia:** si se quisiera exigir 2FA a todo el personal (no solo roles admin), haría falta cambiar `isAdminSession` en la política y enrolar a todas las cuentas antes de encender la variable; si la variable volviera a `"false"`/ausente, la exigencia se apaga sin migración ni pérdida de factores enrolados.
## A-142 - Límite de intentos del pago web: topes, fail-closed y secreto de hash de IP (propuesta 0154 sin aplicar)

- **Supuesto:** un huésped legítimo no supera 5 intentos por código ni 20 por IP y hotel en 15 minutos (tope por IP con hotel incluido para no castigar NATs compartidas entre hoteles); el ingreso al Worker es solo por Cloudflare, así que `cf-connecting-ip` es confiable; y los flujos públicos por token URL (UUID de alta entropía) son prioridad menor que el pago web, cuyo código es secuencial.
- **Propuesta asociada:** contador atómico solo service_role (0154) con HMAC-SHA256 de la IP y secreto fuera del repo, respuesta genérica única ante inválido o bloqueado, limpieza oportunista + prune, y **fail-closed** ante fallo del contador.
- **Preguntas abiertas (decide el responsable antes de implementar):** ¿los topes 5/20/900 s son los adecuados con NAT de hotel muy compartida? ¿Se acepta fail-closed o se prefiere degradar a solo-código ante una avería? ¿Quién carga `IP_HASH_SECRET` en el Worker y cuándo (debe existir antes del deploy que conecte el helper)? ¿Entran después los flujos por token URL como nuevos `check_kind`? ¿El prune corre desde el cron interno diario o queda solo oportunista?
- **Revisión 21/12/2026 (8.350):** el orden quedó IP → código (IP bloqueada no incrementa ni crea el contador del código; orden de locks fijo documentado); la tabla no concede permiso directo ni a `service_role` (solo las RPC definer); el helper ya está conectado en `initiateWebPayment` en la rama de diseño, con el mismo mensaje genérico ante bloqueo que ante código/token inválido. El secreto se llama **`IP_HASH_SECRET`** (valor nunca en el repo): en producción manda cargarlo antes del deploy del cableado (sin él, y con IP presente, el pago web corta fail-closed); en desarrollo sin IP de confianza consume solo por código, y los tests pasan un secreto ficticio explícito. El Worker ya tiene cron diario (`scheduled()` → ruta interna con secreto): la propuesta es sumar ahí `prune_public_attempt_counters` vía una ruta interna espejo con el mismo secreto del cron, sin implementar todavía; sin ese enganche solo corre la limpieza oportunista por clave y las filas vencidas abandonadas quedan sin afectar topes.
- **Estado al 21/12/2026 (8.351):** la 0154 ya está **aplicada** en la base remota (154/0) y el cableado mergeado en master (#235), pero **sin publicar**: el Worker vigente todavía no trae el contador. La publicación del código queda pendiente de cargar `IP_HASH_SECRET` en el Worker (con IP presente vía Cloudflare, sin el secreto el helper corta fail-closed); en la suite E2E local no hizo falta porque el servidor local no expone IP de borde y consumió solo por código.
- **Impacto si cambia:** con NAT muy compartida y tope de IP bajo, huéspedes legítimos del mismo hotel podrían ver el mensaje genérico hasta la próxima ventana (se recuperan solos a los 15 min); con fail-open, una caída del contador reabre la enumeración de códigos; sin el secreto cargado, el helper fail-closed dejaría el pago web caído (por eso es paso previo del rollout, no un detalle posterior).
