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
## A-143 - Solicitud pendiente sin bloqueo: gana quien confirma/paga primero (decisión D-323, propuesta sin implementar)

- **Supuesto:** con la decisión D-323, dos solicitudes `pending` pueden coexistir para la misma habitación y fechas; la primera en confirmarse (pago acreditado por webhook o confirmación manual del hotel) se queda la habitación y la otra sigue pendiente hasta vencer por su TTL (default 24 h, vencimiento automático cada minuto) o hasta que el hotel la cancele/contacte. Iniciar el pago (preferencia creada) no reserva nada: el momento que cuenta es la confirmación.
- **Propuesta asociada:** textos «solicitud» mientras `pending`, botón «Prefiero coordinar con el hotel» con enlaces simples (WhatsApp/email/teléfono de `hotels.contact`) gateado por una política del hotel, y si hace falta migración para que `pending` deje de contar en exclusión/disponibilidad con re-chequeos en pago y confirmación (ver diagnóstico 8.353).
- **Preguntas abierta:** ¿se reutiliza `settings.pay_at_hotel_allowed` (hoy: pagar al llegar con QR habilitado) como interruptor del botón de coordinación o se crea una clave propia? ¿La solicitud pending sigue guardando habitación concreta asignada o pasa a ser por categoría hasta confirmarse? ¿Qué se muestra/pasa si al pagar ya la habitación está tomada (mensaje claro sin crear la preferencia, y procedimiento si el dinero ya entró por MP)?
- **Impacto si cambia:** si el TTL de pendientes bajara mucho, la ventana de coordinación manual se achica; si la política de coordinación quedara encendida por defecto, más huéspedes elegirían el contacto manual en vez del pago online; si el re-chequeo previo al pago no se implementa, crece el riesgo de cobrar una habitación ya tomada (dinero en MP sin pago registrado hasta reconciliar).
## A-144 - Base de diseño de Recepción acotada por scope y tarjetas por descriptores de acción

- **Supuesto:** los tokens `--rec-*` viven solo bajo `.reception-scope` y los componentes nuevos (`accentOutline`/`touch`, `Tabs display`, `RoomNumber`, `BottomSheet`, `ActionBar`) caen a los valores de marca actuales fuera de ese ámbito, así Recepción puede evolucionar sin arrastrar al resto del panel; y las acciones de una reserva se declaran como descriptores (link, desplegar detalle, desplegar PIN) separados del dibujo de la tarjeta, para sumar acciones sin rehacer la pantalla.
- **Impacto si cambia:** si los tokens se globalizaran a `:root`, el resto de los módulos adoptaría radios/altos/tipografía de Recepción de golpe; si las acciones volvieran a dibujarse dentro de la tarjeta, cada pantalla nueva (check-in/check-out/traslado propios) obligaría a reescribirla en vez de reutilizarla.
## A-145 - El menú nuevo reemplaza la barra verde y el riel contraíble en toda la plataforma

- **Supuesto:** el shell compartido (`(app)/layout` + `sidebar.tsx`) aplica el menú nuevo a todos los módulos del panel: en computadora el lateral va siempre abierto (260 px, sin estado contraído ni expansión por hover) y en celular no hay barra verde ni fila de módulos —franja blanca fina con botón de menú (punto si hay avisos) fuera de Recepción, botón junto al título dentro de «El día»— con el menú a pantalla completa. Las pantallas con encabezado propio (venta/POS, editor de sitio, portal de agenda, administración global y sitio público) no usan esta barra y no cambian.
- **Impacto si cambia:** si un módulo futuro necesitara el riel contraído o la fila de módulos en celular, habría que reintroducirlos como variante del shell; si una pantalla propia pasara a montar el `Sidebar`, heredaría el menú nuevo sin pedirlo (hoy ningún layout propio lo hace, verificado por código).
## A-146 - Menú y «El día» publicados: el lateral colapsable convive con el diseño nuevo

- **Supuesto:** el menú publicado combina el diseño aprobado del 22/12/2026 (D-327) con el colapsable restaurado el mismo día: en computadora el lateral arranca contraído (íconos, se abre al pasar el mouse o recibir foco, botón para fijarlo) recordando la elección por cookie/localStorage, y el estado sin fijar de una sesión nueva es el contraído; en celular el menú a pantalla completa se cierra solo al navegar.
- **Impacto si cambia:** si se volviera al lateral siempre abierto, habría que retirar el estado persistido y la prueba de contraer/expandir; si el recordado por cookie dejara de leerse en el servidor, la página saltaría al recargar (por eso el layout lee la cookie al renderizar).
## A-147 - La pantalla propia de check-in es solo para reservas confirmadas y la primera llegada pasa a «En casa» (D-329)

- **Supuesto:** la pantalla propia de check-in (etapa 2) solo se renderiza para `confirmed`; marcar la primera llegada con la RPC actual pasa la reserva a `checked_in`, por lo que al guardar personas después de marcarla la pantalla rebota a la lista preservando el aviso (`ok`/`error`/`pin`) y la edición continúa en el detalle de la tarjeta. El PIN emitido por esa primera llegada se muestra en el cliente sin navegar, para no perder lo tipeado sin guardar.
- **Impacto si cambia:** si la RPC de llegada dejara de cambiar el estado, la pantalla seguiría visible tras guardar (habría que reverificar el rebote y su E2E); si el PIN de llegada pasara a mostrarse por redirect clásico, lo tipeado sin guardar se perdería al marcar —justo lo que la decisión del responsable pidió evitar— y habría que rehacer las filas como formulario completo.
## A-148 - La pantalla propia de check-out es solo para estadías «En casa» y su «Pagado» es el neto total (D-330)

- **Supuesto:** la pantalla propia de check-out (etapa 3) solo se renderiza para `checked_in` (al cerrar, la reserva pasa a finalizada y se rebota a la lista preservando el aviso). La línea «Pagado» de su cuenta agregada es el neto de **todos** los pagos (`accountSummary`, espejo de `booking_balance`: anulaciones y compensatorios ya restados), no solo la seña, para coincidir con la Cuenta; «Consumos» son los cargos no anulados netos.
- **Impacto si cambia:** si «Pagado» mostrara solo la seña, la pantalla no cuadraría con la Cuenta cuando hay pagos posteriores o reversos; si la pantalla se abriera para otros estados, el cierre y el registro de pago apuntarían a acciones que la base rechaza (habría que reverificar rebote y errores).
## A-149 - Los tiles del traslado filtran en cliente la lista del servidor calculada desde «hoy» (D-331)

- **Supuesto:** los tiles de habitaciones libres se filtran solo en el cliente (número/categoría) sobre la lista que el servidor calcula una vez desde la noche por defecto; si la recepción cambia la fecha «desde la noche del», la lista visible no se recalcula y manda la revalidación de la RPC al guardar (comportamiento actual, con su texto de ayuda en pantalla). La hoja de código nuevo solo abre por el toque en «Código» y no se reabre tras los redirects.
- **Impacto si cambia:** si la lista se recalculara al cambiar la fecha, habría que sumar una consulta por fecha elegida (hoy no existe) o aceptar tiles de habitaciones que la base puede rechazar al guardar; si la hoja se reabriera sola tras reemitir, taparía el aviso de éxito y el envío por WhatsApp existentes.
## A-150 - El visor siempre dibuja su marco y la cámara se abre con un toque; el estado de pago móvil es calculado (D-332)

- **Supuesto:** el marco del visor (de las láminas) se dibuja siempre, también con la cámara apagada (fondo oscuro), y el video sigue montado aunque invisible; la cámara no auto-arranca al montar la pantalla porque los navegadores exigen un gesto para el permiso, así que el botón de escaneo se conserva debajo del visor. El «Pagado»/«Debe» de la vista «Llegada» se calcula en lectura con `accountSummary` (el `SELECT` móvil sumó total/pagos/cargos), nunca fijo.
- **Impacto si cambia:** si el video se desmontara al ocultar el visor, el botón de inicio perdería el `ref` y la cámara no arrancaría (habría que reabrir el stream en cada montaje); si el estado de pago se escribiera fijo, mentiría con saldos o pagos posteriores (por eso sale del mismo resumen que la Cuenta).
## A-151 - El lateral de computadora se abre por hover y por foco, simétricos (D-333)

- **Supuesto:** en computadora la barra contraída se expande temporalmente igual por hover que por foco dentro de ella (mouse o teclado), y en ambos casos muestra los mismos nombres/contenedores; el ancho fijado (260px) lo gobierna `globals.css` vía `aside[data-app-sidebar]` cuando el shell está `expanded`. El contenido solo se corre con el padding del shell en estado fijado, nunca con la expansión temporal.
- **Impacto si cambia:** si el foco dejara de ensanchar, habría que quitar también `group-focus-within` (y la prueba de teclado perdería sentido); si el atributo del aside volviera a perderse en un rediseño del shell, «Expandir» rompería en silencio otra vez —la E2E de ancho sin hover/foco es la guarda.
## A-152 - La publicación del lote Recepción se apoyó en dos suites completas y una focal, no en una sola verde (D-334)

- **Supuesto:** la evidencia E2E del lote publicado (master `90695d8`) es la combinación de dos corridas completas (119 passed cada una, con fallos distintos ya explicados: spec desactualizada corregida en #249 y flake de `iphone-filas` aceptado por el responsable en D-334) más las focales verdes de ambas specs; no hubo una tercera corrida completa verde única. `npm run test:e2e` compila el build antes de correr.
- **Impacto si cambia:** si `iphone-filas` volviera a fallar en una suite futura sin la doble evidencia (pase en la corrida previa + pase sola + árbol sin cambios en el área), no debe asumirse flake: corresponde estabilizarla (E.246) o frenar la publicación según D-224. Si el tap WebKit resultara un defecto real de las filas en Safari, la estabilización debe reemplazar el gesto de la prueba, no solo reintentar.
## A-153 - Las flechas del Calendario avanzan por el rango visible y el desplegable de fecha cuenta como «en uso» (D-335)

- **Supuesto:** las flechas de navegación avanzan/retroceden un rango visible completo (7/14/30 días, o un mes en modo Mes y en vista por habitación), igual que los antiguos Anterior/Siguiente; el botón de fecha despliega «Ir a fecha» en un `<details>`, y mientras está abierto el auto-refresh de pantalla completa lo considera «en uso» (misma semántica que ya regía para cualquier `<details>` abierto, como el de bloqueos): no refresca hasta cerrarlo y soltar el foco.
- **Impacto si cambia:** si las flechas pasaran a saltos de 1 día, la navegación de la pantalla completa perdería la velocidad actual y las E2E de rango deberían reescribirse; si el desplegable dejara de contar como «en uso», el refresco automático podría recargar mientras se elige una fecha (y la guarda `calBusy*` perdería parte de su sentido).
## A-154 - La publicación del Calendario se apoyó en la suite previa con dos fallos por demora + focales verdes (D-337)

- **Supuesto:** los dos fallos de la suite completa previa sobre `7197945` fueron por demora y no del rediseño: `comercio` no completó la navegación a «Vender» en 10 s bajo la carga de la corrida, y `panel` agotó su timeout total de 30 s llegando casi al final del recorrido (en «Configuración»); ambas specs pasaron al correrlas solas sin cambiarlas, y el árbol de producto entre corridas no cambió. Con la regla nueva D-336, ese patrón (fallo por demora → focal una vez → si pasa, seguir y anotar) es el procedimiento estándar.
- **Impacto si cambia:** si en una suite futura una de esas pruebas vuelve a fallar también sola, ya no es demora: corresponde frenar, diagnosticar la causa real (p. ej. el tap/navegación en WebKit o el timeout del recorrido) y estabilizarla sin bajar lo que verifica (como se hizo con `iphone-filas`, E.246) antes de publicar.
## A-155 - Desde Reservas el check-in vuelve a Recepción y la lista conserva solo el resumen de cuenta (D-338)

- **Supuesto:** el enlace «Check-in»/«Hacer check-in» de Reservas lleva a la pantalla propia de Recepción sin parámetro de retorno (esa pantalla no consume ninguno de entrada): al volver, el usuario queda en Recepción, igual que si hubiera entrado desde allí. La lista muestra total y saldo resumen por fila pero ya no el desglose ítem por ítem; el detalle completo (cargos con su ticket POS) sigue en la cuenta. Las secciones de cuenta cerradas conservan formularios y gates actuales.
- **Impacto si cambia:** si en el futuro se quisiera volver a Reservas tras el check-in, habría que agregar un parámetro de retorno que la pantalla de Recepción acepte (toca ese módulo); si el desglose hiciera falta en la lista para auditar sin abrir la cuenta, el lugar natural es la cuenta misma (ya enlazada por fila vía la hoja de acciones), no reponer la columna.
## A-157 - En Huéspedes la ficha se abre tocando la fila y en escritorio Datos y Estadías conviven (D-340)

- **Supuesto:** tocar un huésped en la lista abre su ficha (`?guest=&tab=datos`) sin botones «Expediente»/«Editar» (la edición rápida por `?edit=` sigue existiendo como enlace directo); en computadora la ficha muestra Datos y Estadías en la misma pantalla sin importar `tab`, y en celular mandan las pestañas segmentadas según `tab`. La fusión se confirma en hoja inferior antes de ejecutar la misma acción/RPC de siempre.
- **Impacto si cambia:** si la fila volviera a botones explícitos, habría que reponerlos sin perder el toque en la fila (doble entrada confusa); si Datos/Estadías volvieran a ser pestañas exclusivas también en escritorio, el parámetro `tab` recuperaría el control total y la vista de historial desde el buscador global se vería igual que hoy en celular.
## A-158 - En Novedades las secciones separan por estado pero la paginación sigue siendo global (D-341)

- **Supuesto:** «Pendientes · N» y «Resueltas · N» cuentan el conjunto filtrado completo (búsqueda/fechas), pero las tarjetas visibles siguen siendo el corte de página actual (25, pendientes primero): en una página intermedia puede verse una sección vacía de hecho aunque su conteo sea mayor que cero (sus notas están en otra página). El alta en celular es la misma página con `?nueva=1` (sin ruta nueva): ese parámetro solo muestra el formulario y oculta la lista en pantallas chicas.
- **Impacto si cambia:** si la paginación pasara a ser por sección, el orden global y los enlaces `?page=` compartidos con el buscador cambiarían; si el alta celular fuera ruta propia, habría que migrar el parámetro y los enlaces que hoy apunten a la lista con filtros activos.
## A-159 - En Limpieza el orden global es por estado antes de paginar y las cantidades ignoran el filtro de estado (D-342)

- **Supuesto:** «primero lo que falta limpiar» es un orden de lectura global (sucias antes que limpias, luego por código) aplicado antes del corte de página, no solo dentro de la página visible; las cantidades de las pestañas y de las secciones cuentan el conjunto filtrado por búsqueda (`q`) ignorando el filtro de estado activo. Con más de 25 habitaciones, una página puede mostrar una sola sección aunque la otra tenga conteo mayor que cero.
- **Impacto si cambia:** si el orden volviera a ser solo por código, las sucias quedarían intercaladas y la promesa de la lámina se perdería en hoteles con muchas habitaciones; si las cantidades contaran solo la página visible, las pestañas mentirían al paginar (por eso salen de consultas de conteo aparte).
## A-160 - En Mantenimiento las cantidades ignoran el filtro de estado y el aviso de reubicación es persistente por lectura (D-343)

- **Supuesto:** las cantidades de las cinco pestañas cuentan el conjunto filtrado por búsqueda (`q`) ignorando el `status` activo, igual que en Limpieza; el aviso ámbar de reservas a reubicar se calcula en cada carga leyendo `maintenance_ticket_conflicts` para las incidencias abiertas fuera de servicio de la página visible (misma RPC del alta, sin escribir nada). Las resueltas no ofrecen acción de estado (la reapertura sigue sin existir en la UI, como hasta hoy).
- **Impacto si cambia:** si las cantidades contaran solo la página visible, mentirían con paginación; si el aviso volviera a ser solo el mensaje efímero del alta, una habitación bloqueada con reservas pasaría inadvertida al recargar (por eso la lectura persistente, acotada a la página visible para no multiplicar llamadas).
## A-161 - El lote de cuatro módulos se publicó con la evidencia E2E por módulo de sus ramas, sin suite completa (D-344)

- **Supuesto:** la evidencia de publicación del lote (master `3e78c1c`) es la suma de las corridas por módulo en sus ramas (cada uno con las E2E de las pantallas que tocó, incluidas las de otras áreas) más las puertas siempre presentes (typecheck/lint/`npm test`), conforme a la regla D-336; ninguna corrida completa se ejecutó para este lote porque ninguno de los cuatro módulos incluyó migración ni cambios de lógica en login/permisos/cobros/reservas.
- **Impacto si cambia:** si un módulo futuro mezcla rediseño con cambios de lógica sensible, la evidencia por pantalla ya no alcanza y corresponde la suite completa (avisando y esperando el OK, como manda D-336); tampoco debe extrapolarse que «las focales verdes» reemplacen a la suite cuando el diff toca componentes compartidos por varias pantallas fuera del área declarada.
## A-162 - En Habitaciones la cabecera nueva va solo en su pestaña y la foto «panel» es opt-in (D-345)

- **Supuesto:** las cuatro pestañas comparten `rooms/page.tsx`; la cabecera/tabs nuevas se activan solo con `tab=habitaciones` (las demás conservan el render anterior hasta sus etapas), y la presentación nueva de la foto es una variante opt-in de `RoomPhotoInput` (`layout="panel"`) para no alterar Tipos antes de su turno. En celular el CTA «+ Nueva habitación» vive en la barra inferior y el de cabecera se oculta por tamaño (uno solo accesible por viewport).
- **Impacto si cambia:** si la cabecera nueva se aplicara a las cuatro pestañas en esta etapa, Tipos/Tarifas/Promos cambiarían sin su verificación propia; si ambos CTA quedaran visibles, los selectores por rol darían duplicado. Al llegar Tipos conviene absorber la variante de foto como aspecto único y retirar el opt-in.
## A-163 - La variante de foto «panel» ya es el aspecto único de Habitaciones y Tipos; la cabecera condicional creció a dos pestañas (D-346)

- **Supuesto:** con Tipos rediseñado, `layout="panel"` de `RoomPhotoInput` se usa en los dos únicos paneles de foto de la pantalla (habitación y tipo) y el bloque de cabecera nueva de `rooms/page.tsx` cubre `tab=habitaciones|tipos` con el mismo render parametrizado por pestaña. Tarifas/Promos conservan `PageTemplate`/`accent` hasta sus etapas.
- **Impacto si cambia:** si la cabecera de esas dos pestañas divergiera en el futuro, conviene separarla en un componente por pestaña en vez de seguir parametrizando una sola; si un tercer panel de foto apareciera fuera del scope, el `layout="panel"` (caja punteada/botón ancho) debería evaluarse antes de reutilizarlo tal cual.
## A-164 - «Para todo el hotel» de Tarifas reutiliza `?cambiar=` como paneles y no se apila con el panel de tarifa (D-347)

- **Supuesto:** fin de semana y menores conservan sus parámetros `?cambiar=finde|menores` (pasan de expansión inline a `SidePanel` con el mismo botón de guardado) y el aviso por dólar suma `?cambiar=dolar` con sus formularios inline dentro del panel (son dos, así que no hay botón único de pie). Si hay un panel de tarifa abierto (`edit`/`nuevo`), los paneles «para todo el hotel» no se renderizan: un solo diálogo a la vez. La igualdad de cotización se evidenció con la reserva de prueba sobre `stayPrice` (espejo TS de la regla de la base) más las E2E con montos exactos, sin escribir nada en la base a mano.
- **Impacto si cambia:** si en el futuro se quisieran encadenar paneles (p. ej. cambiar el fin de semana desde adentro del alta de tarifa), habría que revisar la precedencia y el foco atrapado de `SidePanel`; si la regla de precio se moviera solo en la base sin actualizar el espejo TS, la comprobación con `stayPrice` debería hacerse contra la RPC de cotización en lectura.
## A-165 - Promos deja la ventana ancha por el lateral de 480 px y la igualdad de cotización se apoya en que la promo la calcula la base (D-348)

- **Supuesto:** el panel de promo pasa de `wide` (760 px centrado, Paquete 22) a `medium` (480 px lateral) como el resto de Alojamiento, con el formulario en una columna; los campos del tipo no elegido siguen viajando ocultos y el servidor los anula por tipo, así que la cotización no cambia por la presentación. La evidencia de igualdad es triple: diff sin archivos de regla, reserva de prueba con `stayPrice` idéntica antes/después, y `tests/db/promos` (cotización real en DB) en verde dentro de `npm test`.
- **Impacto si cambia:** si un formulario futuro necesitara el ancho de la ventana centrada, el `size="wide"` sigue disponible en `SidePanel` y habría que revertir solo esa prop y sus aserciones de tamaño; si la promo pasara a calcularse también en TS, la reserva de prueba debería incluir el descuento/paquete en el espejo.
## A-166 - El lote Alojamiento se publicó con la evidencia E2E por módulo y la cotización de prueba repetida, sin suite completa (D-349)

- **Supuesto:** la evidencia de publicación del lote (master `2d8fd1b`) es la suma de las corridas por módulo en sus ramas (cada uno con las E2E de las pantallas que tocó, incluidas las de otras áreas y las de cotización con montos exactos) más la reserva de prueba de `stayPrice` repetida antes/después en Tarifas y Promos, conforme a la regla D-336; ninguna corrida completa se ejecutó porque ninguno de los cuatro módulos incluyó migración ni cambios de lógica de precios/permisos (el diff de cada uno excluye actions y libs de pricing).
- **Impacto si cambia:** el Startup Time reportado subió a 630 ms en este deploy (286 ms en el anterior, límite 1 s): si la tendencia siguiera, habría que retomar la medición de 8.372 (perfilar arranque, carga bajo demanda de módulos pesados) antes de sumar más superficie; y si un módulo futuro mezclara rediseño con lógica de precios, la evidencia por pantalla no alcanza y corresponde suite completa avisando y esperando el OK.
## A-167 - En Comercio el pedido móvil es una vista del mismo formulario y «Ventas del día» nace como pestaña (D-350)

- **Supuesto:** la pantalla aparte de pedido/cobro en celular es estado cliente dentro del único `<form>` de `SellPanel` (el carrito vive en `useState`; una ruta nueva perdería el pedido), y `?tab=ventas` reutiliza `q`/`page` como antes los compartía la sección dentro de Vender. Sin `pos.sell`, el aterrizaje por defecto sigue mostrando las ventas (ahora en su pestaña). Los totales pueden aparecer duplicados en el DOM (panel + barra móvil/banner), ocultos por tamaño: un solo control accesible por viewport.
- **Impacto si cambia:** si el pedido pasara a ruta propia, habría que persistir el carrito (URL/estado del servidor) y revalidar el cobro; si `q`/`page` se separaran por pestaña, el buscador de ventas y el de productos dejarían de interferir al cambiar de pestaña (hoy compartirlos es el comportamiento heredado).
## A-168 - En Agenda las estadísticas pasan a pestaña propia y las categorías son enlaces por URL (D-351)

- **Supuesto:** la pestaña se resuelve por `?tab=` (`eventos` por defecto, `estadisticas` aparte) y las píldoras de categoría son enlaces que conservan `q` y resetean `page`, porque el mecanismo de filtros de `ListToolbar` solo reacciona a `change` de controles con `name` (botones no dispararían el buscador). El «Limpiar» de la toolbar sigue retirando `category` por URL. La foto móvil reutiliza la primera imagen ya resuelta por `eventImageUrl` (sin consultas nuevas).
- **Impacto si cambia:** si en el futuro la pestaña de estadísticas debiera convivir con filtros, hay que decidir si `q/category` la afectan (hoy no: muestra todos los eventos con visitas del hotel); si un evento sin próxima ocurrencia llegara a la lista (hoy `fetchCityAgenda` los filtra), el tile muestra «—».
## A-169 - En Reportes «Este mes» es del 1° a hoy, el CSV sigue siendo global y los presets no agregan parámetros (D-352)

- **Supuesto:** «Este mes» = primer día del mes actual hasta hoy (TZ del hotel) y «Mes pasado» = mes calendario anterior completo; son enlaces que fijan `from/to` (y conservan pestaña/arqueo), sin parámetros nuevos. El CSV continúa siendo el archivo global único del período efectivo (la pestaña activa no lo altera) y sus importes salen en pesos con 2 decimales y punto, sin quoting nuevo (el escaping inexistente queda como estaba, fuera del cambio autorizado).
- **Impacto si cambia:** si «Este mes» debiera ser el mes completo (incluidos días futuros), solo cambian los enlaces de preset — las cifras del resto del mes aparecerían recién al llegar; si el CSV pasara a separador `;` o con comillas, habría que revisar `toReportCSV` y su prueba (los montos con punto decimal son parseables en ambos esquemas si no llevan comas de miles).
## A-170 - El lote Comercio+Agenda+Reportes se publicó con la evidencia por módulo (incl. prueba del CSV), sin suite completa (D-353)

- **Supuesto:** la evidencia de publicación del lote (master `639b1bf`) es la suma de las corridas por módulo en sus ramas (cada uno con las E2E de las pantallas que tocó, incluidas las de otras áreas) más las puertas siempre presentes y la prueba unitaria del CSV, conforme a la regla D-336; ninguna corrida completa se ejecutó porque ninguno de los tres módulos incluyó migración ni cambios de lógica de cobros/permisos/reservas (el único cambio de lógica fue el formato de importes del CSV, fuera de las cifras de pantalla).
- **Impacto si cambia:** si un módulo futuro mezcla rediseño con cambios de cobros o de cifras, la evidencia por pantalla ya no alcanza y corresponde la suite completa (avisando y esperando el OK, como manda D-336); el Startup Time volvió a 293 ms en este deploy tras los 630 ms del anterior, así que la oscilación observada no amerita por sí sola una optimización nueva.
## A-176 - El asistente ya guardaba por paso: la barra segmentada y el resumen son solo presentación (D-359)

- **Supuesto:** «un paso por pantalla con barra de avance» no exigió partir ninguna acción (cada paso ya era su form con su action y el salto entre pasos era libre por `?paso=`); los segmentos móviles son los mismos enlaces del stepper. El resumen «¡Listo!» aparece solo cuando el asistente está completo y no hay `?paso=` explícito: entrar con `?paso=N` sigue mostrando ese form para re-editar, como hoy.
- **Impacto si cambia:** si en el futuro se quisiera bloquear el salto a pasos no alcanzados, habría que tocar la lógica de navegación (hoy libre a propósito) y las specs de onboarding; el banner global de faltantes no se tocó.
## A-171 - El scope del editor de sitio web cubre también el lienzo por estar en la misma raíz, pero no lo estila (D-354)

- **Supuesto:** `.sitio-scope` envuelve todo el editor (incluidos lienzo y `SiteVisual` interna) porque ambos retornos del cliente cuelgan de esa raíz; por eso el CSS del módulo **no** usa selectores genéricos (elementos o `*`) y solo define variables: todo el restyling va en clases explícitas del chrome (`bg-[var(--sit-*)]`). Los estilos de los objetos del sitio salen del borrador (inline) y no dependen del scope.
- **Impacto si cambia:** si en el futuro se quisiera estilar por CSS el chrome sin tocar JSX, habría que acotar por un contenedor exclusivo del chrome (nunca por `header`/`aside`/`button` a secas, porque la preview/site pública comparte esos elementos); y cualquier cambio de geometría del lienzo (padding/reglas) obligaría a revisar los clics por coordenadas de `editor.spec.ts`.
## A-172 - En el Portal la edición móvil es una vista del mismo estado y el formulario envuelve todo el editor (D-355)

- **Supuesto:** la pantalla completa de edición/página en celular y las pestañas Bloques/Vista previa son estado visual del mismo cliente (`mobileEditorOpen`, `pageEditing`, `mobileTab`), sin parámetros URL nuevos; el `<form>` de guardado envuelve ahora todo el editor (antes solo el pie) para poder ofrecer Guardar arriba (escritorio) y fijo abajo (celular) con los mismos hidden y submit. Los campos por tipo conservan labels/ids, incluidos Título ES/EN en foto.
- **Impacto si cambia:** si la edición móvil pasara a ruta propia, habría que persistir el borrador en curso; si el formulario volviera a envolver solo el pie, las barras de guardado duplicadas (una visible por viewport) deberían volver a un único botón.
## A-179 - En el estudio del organizador la pantalla-por-sección móvil es visibilidad CSS, nunca desmontaje (D-362)

- **Supuesto:** el índice y las pantallas de sección en celular muestran/ocultan por clase los mismos `<details>` ya montados (forzando `open` en la sección activa), porque el autosave captura `FormData(formRef)` completo y desmontar una sección grabaría sus campos vacíos. En escritorio las secciones conservan su toggle nativo y su estado previo.
- **Impacto si cambia:** si en el futuro cada sección tuviera ruta o form propio, habría que rediseñar el guardado (hoy es un único form principal con `form=` en todos los campos) y revalidar el flush previo a fechas/fotos/kiosco y las specs del editor.
## A-180 - El lote Inicio+Acceso+Administración+Organizadores se publicó con la evidencia por módulo, sin suite completa (D-363)

- **Supuesto:** la evidencia de publicación del lote (master `d15df01`) es la suma de las corridas por módulo en sus ramas (cada uno con las E2E de las pantallas que tocó) más las puertas siempre presentes, conforme a la regla D-336; ninguna corrida completa se ejecutó porque ninguno de los cuatro módulos incluyó migración ni cambios de lógica de permisos/cobros/reservas/publicación, y lo que ven visitantes y huéspedes (web publicada y portal) quedó fuera del diff.
- **Impacto si cambia:** si un módulo futuro mezclara rediseño del panel con cambios en la vista pública, en permisos/roles, en cobros/reservas o en el login, la evidencia por pantalla ya no alcanza y corresponde la suite completa (avisando y esperando el OK, como manda D-336).

## A-181 - Una prueba que falla en la suite conjunta y pasa sola en la misma build se clasifica demora por carga (D-364)

- **Supuesto:** la clasificación de una falla de suite completa usa la re-corrida sola sobre la misma build como evidencia: si pasa, la causa fue demora por carga de la corrida conjunta (el servidor local lleva decenas de pruebas secuenciales encima y algunas aserciones con presupuestos cortos vencen); si también falla sola, recién ahí se separa prueba desactualizada de falla real revisando si el texto/flujo que busca sigue vigente en el código.
- **Impacto si cambia:** si la suite pasara a paralela o el servidor de prueba fuera remoto, la demora sería de otro origen y esta regla habría que revisarla; el arreglo propuesto en E.271 (presupuestos explícitos por aserción) reduciría estos falsos positivos sin importar el origen.

## A-182 - Los presupuestos de espera de una spec larga viven en la spec, no en el timeout global (D-365)

- **Supuesto:** cada espera interna de una prueba E2E debe entrar holgadamente dentro del timeout propio de esa prueba; cuando el `expect.poll`/heading declara 30 s y el timeout global también es 30 s, el margen real es cero y la prueba depende de que todo lo anterior haya sido instantáneo (así falló la vista mensual en la suite de 8.400 y pasó sola).
- **Impacto si cambia:** si el timeout global subiera, estos presupuestos propios seguirían siendo válidos (son cotas por aserción); si una pantalla se vuelve aún más lenta, el síntoma será otra vez una falla que pasa sola, y corresponderá subir el presupuesto de la aserción puntual, no el global.

## A-183 - El borrador SQL de E.242 asume las recomendaciones de las 8 decisiones marcadas (D-366)

- **Supuesto:** el modelo del borrador (apartado bloqueante por línea con `held_until`, re-chequeo al confirmar, pago tardío registrado con `late_payment_review` que confirma solo si la habitación sigue libre, re-apartado permitido con tope en el vencimiento general y habitación concreta desde el alta) refleja las recomendaciones del plan; si el responsable elige otra opción en alguna decisión, el SQL y el plan se ajustan en esa sección antes de implementar, sin cambiar el resto.
- **Impacto si cambia:** la Decisión 2 (confirmar o devolver el pago tardío con habitación libre) cambia solo el tramo final de `confirm_web_payment`; la 1 (re-apartado) solo `start_web_payment_hold`; la 8 (habitación concreta vs. categoría) es la única que obligaría a rehacer el modelo de alta si se eligiera lo contrario.

## A-185 - En E.242 el apartado solo existe sobre líneas pending y tiene tope de 3 por solicitud (D-368)

- **Supuesto:** el modelo corregido deja el apartado atado al estado `pending` en las tres capas (exclusión, disponibilidad y confirmaciones): un `held_until` residual en una línea de otro estado es inerte por construcción del predicado, y `cancel_booking`/el vencimiento general lo limpian además para no dejar estado sucio. El tope de 3 cuenta apartados *nuevos* (`hold_attempts`), no re-toques dentro de la ventana.
- **Impacto si cambia:** si en el futuro apareciera un nuevo camino que pase líneas a `cancelled`/`confirmed` sin limpiar, el predicado sigue protegiendo (no bloquea), pero las lecturas de `held_until` podrían mostrar apartados fantasmas: por eso todo camino nuevo de estado debe nacer limpiando el apartado o justificando por qué no.

## A-186 - Todo update por id que anuncia éxito debe poder fallar si afectó 0 filas (D-369)

- **Supuesto:** en esta codebase un UPDATE por PK/hotel_id sin control de filas miente en silencio cuando la fila no existe (filas singleton creadas a medias como `website_content`, ids de formulario ya borrados, o RLS que filtra la fila). La regla para código nuevo: updates directos `.update()` que reportan éxito exigen conteo exacto = 1 (patrón `{ count: "exact" }` o `.select()` con longitud controlada, como ya hacía el update de rol de platform-admin). Quedan fuera las marcas idempotentes en masa (notificaciones leídas/borradas), las compensaciones sobre filas recién creadas en el mismo flujo y los best-effort post-creación, donde 0 filas es un estado válido y no se le promete nada al usuario.
- **Impacto si cambia:** si un update futuro toca filas por criterios no únicos (bulk legítimo), el chequeo debe ser sobre el criterio esperado (≥1 o el conteo exacto del lote), nunca omitirse sin dejar el motivo escrito en el código.

## A-187 - Las aserciones de totales exactos del cierre de Comercio dependen del día del hotel demo (D-370)

- **Supuesto:** el cierre del día (`#cierre-imprimible`) suma **todas** las ventas del día del hotel demo, así que una aserción de total exacto como la de `comercio.spec.ts:305` ($ 1.400) solo vale si ninguna otra prueba ni uso manual dejó ventas ese día en el mismo hotel. El 23/12 una venta N.º 18 de $ 20.250 (18:43, ajena a la corrida de la noche) hizo imposible la aserción exacta tanto en la suite como en la re-corrida sola, sin que el código del cierre hubiera cambiado.
- **Impacto si cambia:** si en el futuro el cierre se acota por contexto (periodo/sucursal de la prueba) o la aserción pasa a ser sobre la línea propia y no el total del día, este supuesto cae; mientras tanto, una falla de ese tipo debe leerse primero como contaminación del día antes que como regresión, verificando el detalle de ventas en la captura de la propia prueba.

## A-188 - La evidencia E2E de la publicación 0157 es la suite sobre c2ed542 mas el diff solo-docs verificado (D-371)

- **Supuesto:** el árbol publicado (`edbc07b`) difiere del árbol de la suite completa (`c2ed542`) solo en los 4 archivos de registro, verificado por diff antes de publicar; por eso la evidencia de la suite (119 passed, 1 falla aceptada por dato del día ajeno al cambio, 3 skipped condicionales) cubre el código publicado sin re-correrla. La aceptación fue explícita del responsable conociendo la causa (cargo propio de $ 20.250 sumando al cierre).
- **Impacto si cambia:** si entre una suite y su publicación hubiera cualquier cambio de código, esta equivalencia ya no vale y corresponde re-correr lo de las pantallas tocadas (o la completa si fue migración, D-336); nunca publicar «con la suite de otro árbol» sin el diff verificado.

## A-189 - Las rutas /h/{slug}/… son válidas también dentro del subdominio propio (D-372)

- **Supuesto:** la app genera enlaces y redirecciones siempre con el prefijo completo `/h/{slug}/…` (encabezado, post-envío de solicitud, links de pago) y eso es válido tanto en el apex como dentro del subdominio del hotel: el Worker solo debe anteponer el prefijo cuando la ruta entrante todavía no lo trae para ese slug. Un slug distinto en la ruta no se trata como propio (se antepone igual, comportamiento histórico).
- **Impacto si cambia:** si algún día los enlaces del sitio pasaran a emitirse relativos a la raíz del dominio (`/reservar`), esta guarda sigue siendo correcta (antepone cuando falta); si una ruta legítima del sitio empezara con el segmento `/h/{slug}` sin ser del slug del dominio, habría que revisar el criterio.

## A-190 - Propuesta Etapa 1: el estilo de pantallas del huésped viaja dentro del JSON del sitio (D-372/D-373)

- **Supuesto (propuesta presentada al responsable, en espera de OK):** el estilo elegido por pantalla y la posición de cada parte se guardan como una clave opcional nueva (`guestScreens`) validada en `websiteContentSchema`, dentro del mismo JSON de `website_content.draft` que al publicar pasa entero a `published` (con propose/approve igual) — sin migración y heredando permisos, autosave y publicación actuales. Ausencia de la clave = pantallas actuales sin cambios. Cada pantalla guarda su estilo y su lista ordenada de partes (`id` + visibilidad solo para opcionales); la edición libre de la Etapa 3 sumaría campos opcionales de posición sobre las mismas entradas, sin romper lo guardado por la básica.
- **Impacto si cambia:** si el responsable prefiere otro soporte (p. ej. tabla propia), la propuesta se detiene antes de programar; el validador del servidor (catálogo cerrado de partes y obligatorias no ocultables) es parte de la propuesta en cualquier soporte.

## A-191 - En la Etapa 1 las pantallas son secciones de una sola página, no un wizard (D-374)

- **Supuesto:** «pantallas» (Elegir, Datos, Pago, Confirmación) son las secciones lógicas del flujo actual de una sola página en `/reservar` (buscador → categorías → formulario con su tramo de pago → caja post-envío), no pasos navegables nuevos: reordenarlas a wizard rompería el flujo y los E2E que llenan el formulario apenas carga. Las partes se resuelven por pantalla y se renderizan en el orden guardado dentro de ese flujo; en Mi estadía las partes son el chrome alrededor de los bloques configurados (cuyo orden/páginas/configuración no cambian).
- **Impacto si cambia:** si en etapas siguientes se quisiera un wizard real por pasos, es un cambio de experiencia/flujo aparte (URL, estados, E2E) y no sale de esta clave de datos: la clave ya guarda estilo y partes por pantalla, así que el trabajo sería de presentación/navegación, no de guardado.

## A-192 - La barra de 4 pasos de Galería refleja la sección visible, no un estado del flujo (D-375)

- **Supuesto:** como Reservar es hoy una sola página (sin wizard), el paso activo se deriva de la sección en pantalla (`data-guest-screen` + parámetros `code`/`category` de la URL) con un scroll-spy de solo presentación; en Mi estadía la barra va sin pasos activos (como en la lámina). Cambiar el paso nunca navega, filtra ni guarda nada.
- **Impacto si cambia:** si algún día Reservar pasara a wizard por pasos con URL propia, la barra debería leer el paso de la ruta en vez de la intersección; el dato guardado (estilo/partes) no se ve afectado.

## A-193 - En Confirmación Galería el buscador se oculta y queda «Hacer otra reserva» (D-376)

- **Supuesto:** con `code` presente (post-envío) y estilo Galería, la pantalla ya cumplió su cometido: se ocultan el título «Reservar» y el buscador de fechas, y queda solo el enlace para hacer otra reserva. Sin Galería, la página conserva título y buscador como hoy (la solicitud recién creada convive con la búsqueda), porque el cambio es de piel, no de flujo.
- **Impacto si cambia:** si en el futuro la confirmación pasara a pantalla propia con ruta separada, este ocultamiento debería moverse a esa ruta y la barra de pasos leería el paso de la URL, sin tocar el guardado.

## A-194 - Las portadas Galería van fuera del contenedor acotado, no con bleed por translate (D-377)

- **Supuesto:** una portada a todo el ancho se logra sacándola del contenedor `max-w-*` (hermana anterior, `w-full`) y alineando su título con un contenedor interno del mismo ancho que el contenido; el truco de `left-1/2 w-screen -translate-x-1/2` dentro de un ancestro con `overflow-x-clip` recorta el título contra el borde de la ventana (visto en las capturas de escritorio: «u lugar», saludo invisible).
- **Impacto si cambia:** si en el futuro el layout ganara un ancestro con transform/filter que cree containing block, el bleed centrado fallaría de nuevo; la estructura fuera-del-contenedor es inmune a eso y debe conservarse al mover portadas entre pantallas.

## A-195 - La Wi-Fi heredada de Mi estadía es una parte propia entre llegada y cuenta (D-378)

- **Supuesto:** la sección Wi-Fi legacy (siempre presente fuera de los bloques configurables) se modela como parte `wifi` del catálogo de Mi estadía, ubicada entre `llegada` y `cuenta` por defecto: así el orden sin estilo vuelve a ser exactamente el de master y la edición básica (Etapa 2) podrá mostrarla/ocultarla o moverla como cualquier parte opcional, sin confundirla con el bloque `wifi` configurable por el hotel (conviven como hoy).
- **Impacto si cambia:** si en el futuro la Wi-Fi heredada se retirara en favor del bloque configurable, la parte `wifi` sale del catálogo y el orden de las demás partes queda igual.

## A-196 - «Página pública de hotel» se decide por ruta /h o por host, y el ancho de escritorio nace del lienzo (D-379)

- **Supuesto:** sin marca al cargar aplica a todo lo servido como sitio de hotel: ruta `/h/…` en cualquier host, o host que no es plataforma (ni raíz, ni `plataforma.*`, ni `*.workers.dev`, ni localhost) — subdominio propio y dominio personalizado incluidos. El ancho de escritorio es `min(1200, ancho del lienzo)`: un lienzo de 1000 px se ve a 1000 (como en el editor) y uno de 1600 se ve a 1200 centrado con el fondo del lienzo extendido a todo el ancho, con las letras `cqw` del contenedor acotado.
- **Impacto si cambia:** si un hotel sirviera su sitio desde un host de plataforma nuevo no contemplado, la detección por host habría que ampliarla (la de ruta `/h` seguiría cubriendo); si el ancho máximo cambiara, es una sola constante (`SITE_DESKTOP_MAX_WIDTH`) compartida por sitio y preview.

## A-197 - El bleed de escritorio se mide desde el contenedor real, no desde la ventana CSS (D-380)

- **Supuesto:** la extensión a los bordes se calcula en píxeles de pantalla desde el ancho medido del contenedor (`boxWidth` vía `ResizeObserver`, que excluye la barra vertical) y se aplica sobre el wrapper absoluto del objeto (`left`/`width` en `calc()` px), con el recorte anti-desborde en el contenedor externo de ancho completo. Así no aparece barra horizontal ni se deforma el `fit` de las imágenes, y antes de la primera medición (ancho 0) simplemente no hay extensión.
- **Impacto si cambia:** si el contenedor externo dejara de ser de ancho completo (p. ej. con márgenes de página), la extensión llegaría al borde de ese contenedor y no al de la ventana; habría que recalcular contra el ancho del ancestro recortado, no contra `boxWidth`.

## A-198 - La evidencia de esta publicación es la suite previa del PR más el diff solo-docs y las puertas en master (D-381)

- **Supuesto:** el árbol publicado (`f0c7b29`) es el del PR #290 ya verificado (suite `public`+`editor` 24 passed y `npm test` completos en su rama, más typecheck/lint/`npm test` re-corridos en master tras el merge); entre la suite de la rama y el deploy solo median commits de registro. Por eso no correspondía suite completa nueva según D-336 (sin migraciones ni lógica de login/permisos/cobros/reservas).
- **Impacto si cambia:** si el merge trajera código no cubierto por la suite de la rama, la evidencia ya no alcanza y habría que re-correr al menos las E2E de las pantallas tocadas antes de publicar.

## A-199 - El aviso de datos ficticios se decide por slug del hotel, no por entorno (D-382)

- **Supuesto:** lo ficticio de un sitio se reconoce por ser el hotel demo (`demo-giraldilla`: datos inventados para mostrar el producto en cualquier entorno), mientras que `APP_ENV` sigue decidiendo pagos y otros chequeos — por eso el pie ya no lo consulta. Los textos de contenido que un hotel haya elegido en su lienzo (p. ej. pies armados como objetos de plantilla) no se tocan: esto gobierna solo el pie del sistema.
- **Impacto si cambia:** si apareciera otro hotel de demostración con datos inventados, habría que sumarlo a la regla por slug (o pasar la decisión al contenido); con el criterio actual quedaría sin aviso.

## A-200 - La evidencia de esta publicación es la verificación de la rama más los chequeos previos en verde (D-383)

- **Supuesto:** el árbol publicado (`a2fa49b`) es el del PR #292 ya verificado en su rama (puertas y E2E `public` en verde, CI verde), sin cambios de código entre el merge y el deploy; por eso no correspondía re-correr la suite ni aplicar migración alguna (0 pendientes confirmado por lectura del registro antes de publicar).
- **Impacto si cambia:** si entre el merge y el deploy apareciera un commit de código ajeno en master, la evidencia deja de cubrir lo publicado y habría que frenar y re-verificar antes de desplegar.

## A-201 - Los Términos se publican con legales + cancelación; el resto de apartados es opcional por idioma (D-384)

- **Supuesto:** el mínimo publicable es datos legales completos (mismo criterio que Privacidad) más la política de cancelación cargada en algún idioma; menores/mascotas/normas son opcionales y, si un apartado tiene texto en un solo idioma, la página en el otro lo muestra en ese idioma en vez de ocultarlo. La sección «Reservas y pago» describe la mecánica ya vigente (solicitud pendiente hasta confirmar, seña configurada, horarios cargados) sin prometer reembolsos: las devoluciones las fija el texto de cancelación de cada hotel y la normativa.
- **Impacto si cambia:** si un hotel solo quiere términos en un idioma, habría que endurecer el mínimo por idioma (404 en el otro); si la seña cambiara de mecánica (p. ej. sin anticipo), el párrafo fijo debería ajustarse para no afirmar algo que el flujo no hace.

## A-202 - La 0158 se aplicó antes del merge/publicación sin efecto visible hasta el deploy (D-386)

- **Supuesto:** aplicar la 0158 antes de mergear y publicar es seguro porque la RPC nueva no es invocada por el código vigente (el Worker `58dd76dc…` no la conoce) y el árbol publicado (`e87e24f`) es el del PR #294 ya verificado; la evidencia de la rama (8.421) cubre lo desplegado sin re-correr puertas entre el merge y el deploy, como en publicaciones anteriores.
- **Impacto si cambia:** si entre la aplicación y el deploy hubiera un rollback de código, la RPC quedaría instalada sin uso (inofensiva: solo `authenticated` con permiso `settings.manage` la ejecuta); si apareciera un deploy ajeno, el punto de vuelta confirmado dejaría de valer y habría que frenar antes de publicar.

## A-203 - Sin IP confiable el límite por IP cae a un balde compartido por hotel (D-387)

- **Supuesto:** en producción la IP del borde llega firmada (`getClientIp`) y la clave del límite es `hotel:HMAC(IP)` como en 0154; si no hay IP ni secreto y el entorno no exige IP confiable, la acción usa la clave `hotel:sin-ip` (10/h compartidos por hotel), aceptando ese degradado solo fuera de producción estricta. Si `TRUSTED_IP_REQUIRED` está activo, sin IP se responde el error genérico sin registrar (fail-closed, igual que el pago web).
- **Impacto si cambia:** si en producción dejara de llegar la IP confiable, el balde compartido podría frenar a huéspedes legítimos de un hotel (10/h entre todos los sin-IP); habría que declarar el entorno fail-closed o firmar la IP en el borde antes de publicar.

## A-204 - La anticipación se mide contra el ingreso local (hora configurada o 00:00), sin cama temporal entre zonas (D-388)

- **Supuesto:** el «ingreso» del art. 2 inc. c es el momento en que empieza el servicio en la zona del hotel: su `guest_checkin_time` si está cargado y, en su defecto, el inicio local del día de check-in. `zonedWallTimeToUtcMs` resuelve el desvío con `Intl` en dos pasadas (borde de horario de verano incluido en la segunda); una zona inválida cae a UTC.
- **Impacto si cambia:** si un hotel carga una hora de ingreso pero en la práctica recibe antes, la marca «más/menos de 24 h» puede correrse en esas horas; es solo informativa para el hotel y nunca rechaza el pedido, así que el impacto es de lectura, no de derecho.

## A-205 - La fila de prueba demo queda como evidencia visible del flujo completo (D-389)

- **Supuesto:** el pedido `QA-PRUEBA` resuelto (nota «Prueba») se conserva en el panel del demo como evidencia de punta a punta (formulario público → código ARR → bandeja → resolución), igual que las solicitudes demo de capturas anteriores que vencen solas; no se borra porque el hotel no tiene borrado de estos pedidos por diseño (0159).
- **Impacto si cambia:** si el demo se usa en una evaluación con terceros, la fila puede confundirse con un pedido real; lleva código y nota inconfundibles («QA-PRUEBA»/«Prueba») y ningún dato personal (contacto `qa@demo.local`).

## A-206 - La ocupación de Inicio sale del cálculo de Recepción; el conteo de habitaciones con precio exige todas las activas (D-390)

- **Supuesto:** «habitaciones activas con precio» y «con foto» se consideran listos solo si **todas** las habitaciones activas tienen precio (y foto en su categoría): es el criterio más útil como lista de pendientes, alineado con el paso 2 del asistente («al menos una» era su mínimo para avanzar, no para estar listo). La ocupación reutiliza el método de Recepción (líneas vigentes de reservas en casa sobre habitaciones activas) en vez del reporte histórico.
- **Impacto si cambia:** si basta una habitación lista para dar el punto por hecho, el checklist mostraría listo antes de tiempo; si Reportes midiera ocupación con otro criterio (p. ej. por noches vendidas), Inicio y Reportes podrían diferir en % y habría que unificar la fuente.

## A-207 - El fondo parejo de Inicio se logra pintando el `body` solo en páginas con `.inicio-scope` (D-391)

- **Supuesto:** la franja lateral venía del contenedor `max-w-6xl` centrado del layout del panel; en vez de forzar anchos de viewport (con riesgo de scroll horizontal), las pantallas con `.inicio-scope` pintan el `body` con el mismo crema (`body:has(.inicio-scope)`), así el fondo se ve parejo sin tocar el layout ni otras pantallas.
- **Impacto si cambia:** un navegador sin `:has()` vería la franja anterior (solo cosmético); si otra pantalla del panel adoptara `.inicio-scope` sin querer el fondo crema, heredaría también el fondo parejo.

## A-208 - La evidencia de esta publicación es la verificación de la rama más las confirmaciones previas (D-392)

- **Supuesto:** el árbol publicado (`9e45ca5`) es el del PR #298 ya verificado en su rama (puertas y E2E tocadas en verde, CI verde), sin cambios de código entre el merge y el deploy; la comprobación posterior fue solo de lectura con la cuenta de pruebas (entrar y abrir pantallas), sin crear reservas ni aplicar migración alguna (0 pendientes confirmado por lectura antes de publicar).
- **Impacto si cambia:** si entre el merge y el deploy apareciera un commit de código ajeno en master, la evidencia dejaría de cubrir lo publicado y habría que frenar y re-verificar antes de desplegar.

## A-209 - En la previa del editor, el marco celular fuerza el apilado y omite el resumen lateral (D-393)

- **Supuesto:** las media queries de Tailwind responden al ancho del navegador, no al marco de 390 px de la vista previa; por eso en el marco celular la previa apila buscador y tarjetas (con `forceMobile`) y no dibuja el resumen lateral (que en el celular real también va oculto: `hidden lg:block`). La foto de zona (arriba/centro/abajo) se aplica con `objectPosition`/`backgroundPosition` sobre la foto elegida o la del sitio.
- **Impacto si cambia:** si el editor rediseñado previsualizara con ancho real de dispositivo (iframe), el resumen y las grillas `sm:`/`lg:` se comportarían solos y habría que sacar el forzado; mientras tanto, una pantalla renderizada en marco celular puede diferir en esos detalles de la misma pantalla a ancho de navegador intermedio.

## A-210 - La previa en iframe reemplaza al marco con media queries del navegador (D-394, suple a A-209)

- **Supuesto:** al renderizar la pantalla real dentro de un iframe de 1280/390 px, las media queries responden al ancho del marco, así que la previa coincide con la web sin forzados por prop (`forceMobile` eliminado) y el resumen lateral aparece solo en la vista de computadora, como en el celular real va oculto. La ruta interna exige `website.edit` en el servidor y el canal editor↔marco valida `event.origin` del mismo origen en ambos sentidos, con handshake para no perder el primer borrador.
- **Impacto si cambia:** si la política de emmarcado volviera a `'none'` en esa ruta, la previa quedaría en blanco (la E2E nueva lo detecta); si el editor rediseñado previsualizara sin iframe, habría que reponer los forzados de marco.
- **Actualización (D-395):** superado el forzado de marco celular de A-209 —con el iframe de 1280/390 px las media queries responden al marco y no hace falta `forceMobile`; el resumen lateral aparece solo en la vista de computadora, como en la web.

## A-211 - Restaurar un borrador que una E2E tocó exige cerrar el editor antes (D-396)

- **Supuesto:** el guardado automático del editor (debounce) puede escribir el borrador después de que la prueba lo restaura por fuera, dejando residuos (pasó con el título de la E2E de pantallas del huésped); por eso esa E2E ahora cierra la página del editor y espera antes de restaurar el `draft` original capturado al inicio.
- **Impacto si cambia:** si el editor guardara también al cerrar/desmontar, el residuo podría reaparecer aun cerrando primero; habría que restaurar después de confirmar que no quedan guardados en vuelo (o guardar el estado final desde el propio editor).

## A-212 - La cuenta de pruebas enroló MFA en producción: las verificaciones con editor van en local/staging (D-397)

- **Supuesto:** al entrar con la cuenta de pruebas a producción quedó enrolado un factor TOTP (la pantalla de seguridad lo activó en ese ingreso) y el helper de la suite no conserva su secreto, así que un login fresco en producción se frena en el desafío `/mfa`; en local/staging la exigencia sigue desactivada (D-080) y el editor funciona igual contra la misma base. La limpieza del borrador del demo y la E2E se corrieron por eso desde el editor en local.
- **Impacto si cambia:** si se exige MFA también en staging, esas verificaciones con la cuenta de pruebas van a necesitar el secreto guardado por la suite (o un ingreso por sesión ya enrolada) en vez de asumir el bypass local.

## A-213 - Las pestañas de propiedades solo existen con una sola selección; en múltiple el panel queda como estaba (D-398)

- **Supuesto:** Contenido/Diseño/Posición + la grilla X/Y/Giro/Ancho/Alto aplican al panel de **una** selección; con varios elegidos el panel conserva su estructura actual (alinear, selección, acciones). La pestaña Diseño solo aparece en texto/imagen/botón, que son los tipos con secciones de diseño propias; la barra flotante de alineación con selector Entre ellos/Al lienzo llega en la Fase 2B, no ahora.
- **Impacto si cambia:** si con selección múltiple también se pidieran pestañas, habría que repartir sus secciones (alinear/selección) entre Diseño y Posición sin perder funciones, y la grilla permanente no tendría un solo X/Y para mostrar.

## A-214 - El panel del riel se superpone por debajo de 1280 px y la grilla de posición confirma al salir (D-399)

- **Supuesto:** abrir el panel del riel superpuesto (desde los 88 px, con X para cerrar) por debajo de 1280 px no achica el lienzo y alcanza para que a 640–1200 px no se pierda ancho de trabajo; la grilla X/Y/Giro/Ancho/Alto aplica con Enter o al salir del campo (vacío/inválido vuelve al anterior, Esc cancela) en vez de en cada tecla, con remontaje por campo solo cuando cambia su propio valor para no perder el foco al tabular.
- **Impacto si cambia:** si en vez de superponer se pidiera achicar el lienzo también en ese rango, la zona de trabajo volvería a perder ancho; si la grilla aplicara en cada tecla, un solo deshacer podría no revertir un número tipeado completo.

## A-215 - La pestaña «Posición» pasa a llamarse «Disposición» conservando su identificador (D-400)

- **Supuesto:** solo cambia el nombre visible de la pestaña; el identificador interno `posicion` y el valor recordado en el navegador (`tuhotel.editor.propsTab`) siguen valiendo, porque su contenido restante (Alinear al lienzo, Celular y Capa) ya no es la grilla X/Y —permanente arriba— sino la disposición del objeto en el lienzo, en la pila del teléfono y en las capas. Las pruebas del campo de la grilla corren montadas con jsdom/Testing Library solo en desarrollo (sin peso en producción) y el E2E no corrió en esta publicación por pedido expreso.
- **Impacto si cambia:** si se pidiera otro nombre, alcanza con el texto del botón; si cambiara el identificador, habría que migrar el valor recordado o quien tuviera esa pestaña guardada volvería a Contenido.

## A-216 - Ocultar en Capas es global (también quita el objeto del editor) y el pliegue de grupo es solo de vista (D-401)

- **Supuesto:** el ojo de Capas aplica a todo lo que se ve del sitio: el objeto oculto tampoco se dibuja en el lienzo del editor (ni lo agarran el clic, el marco ni las guías), porque «oculto» significa fuera de la página; en Capas queda atenuado y se vuelve a mostrar desde ahí. El estado abierto/cerrado de cada grupo vive solo en la pantalla (no se guarda en el contenido): al recargar, todo grupo viene abierto. Un grupo se ancla en su miembro de encima y al moverlo sus objetos quedan juntos en ese orden.
- **Impacto si cambia:** si en el editor se quisiera ver el objeto oculto como fantasma, habría que dibujarlo atenuado sin contar para alto/enlaces/avisos; si el pliegue debiera recordarse, haría falta guardarlo por navegador o en el contenido.

## A-217 - Arrastrar define el lugar por dirección (abajo = debajo del destino) y sacar del grupo disuelve al que queda solo (D-402)

- **Supuesto:** al soltar, la dirección del arrastre en el panel manda: hacia abajo la capa queda debajo de la fila destino y hacia arriba, encima (con la línea en ese borde); vale también soltando sobre el primer y el último lugar. Arrastrar un miembro sobre otra capa o grupo lo saca de su grupo en el mismo paso, y si el grupo queda con un solo objeto, ese pierde el grupo (no quedan grupos de uno). Los botones de fila van superpuestos a la derecha y la caja clickeable de la fila elegida se achica en ese ancho.
- **Impacto si cambia:** si la dirección no debiera importar, alcanzaría con fijar siempre «encima del destino»; si un grupo de uno debiera conservarse, habría que dejar de disolverlo al sacar a su compañero.

## A-218 - Debajo de un grupo manda el tramo contiguo del de más arriba (D-403)

- **Supuesto:** «debajo del grupo» significa antes del primer objeto del tramo contiguo que contiene al miembro de encima; los objetos sueltos intercalados en un grupo no contiguo conservan su lugar entre miembros. Soltar un miembro sobre la cabecera de su propio grupo lo saca siempre por encima, y la caja de acciones de fila solo ocupa y pinta fondo cuando muestra algún botón.
- **Impacto si cambia:** si debajo debiera ser antes del miembro de más arriba siempre, el bloque caería adentro del tramo; si la caja debiera reservar siempre su ancho, los nombres largos volverían a cortarse en reposo.

## A-219 - Estirar varios escala la letra con la media geométrica y el marco ignora a bloqueados/ocultos (D-404)

- **Supuesto:** al estirar varios, cada objeto conserva su proporción respecto del marco y su letra se escala con la media geométrica entre la escala horizontal y la vertical (recortada a 8–2000), redondeada al entero; cada objeto mantiene un mínimo de 24 px. El marco de la selección se calcula solo con elegibles (no bloqueados ni ocultos), así que un grupo elegido desde Capas con miembros así se estira/gira por los demás sin que aquellos agranden el marco. Ctrl+A elige también bloqueados y ocultos (quedan fuera del marco y de la transformación, pero visibles como elegidos en Capas).
- **Impacto si cambia:** si la letra no debiera escalar al estirar, habría que dejarla fija como hoy con un objeto; si Ctrl+A debiera saltar ocultos/bloqueados, cambia quién aparece elegido aunque el resultado de transformar sería el mismo.

## A-220 - El gesto entero es un paso de deshacer y el freno de escala es del conjunto (D-405)

- **Supuesto:** desde que se aprieta el puntero hasta que se suelta (o se cancela), mover, estirar, girar o editar nodos de uno o varios objetos forma un solo paso de deshacer, sin importar pausas; Ctrl+A excluye bloqueados y ocultos; el doble clic dentro de un grupo aísla sin sacar al objeto del grupo y Esc puede volver al grupo; esquinas proporcionales siempre, lados sin tocar la letra y solo esquinas si hay algún girado; al tocar un mínimo (24 px o letra en su límite) se frena toda la escala; la barra de alinear muestra lo que entra y el resto en «Más», siempre dentro del lienzo visible.
- **Impacto si cambia:** si un gesto debiera partirse por pausas, vuelve la ventana de 400 ms; si el freno fuera por objeto, el conjunto se deformaría al llegar al mínimo; si el marco ignorara el giro, quedaría chico frente a los objetos girados.

## A-221 - El freno de escala es uno solo y por eje en los lados (D-406)

- **Supuesto:** en las esquinas todos los objetos comparten una sola escala (horizontal = vertical) recortada por el límite más exigente entre los mínimos de 24 px de las medidas que ya los cumplían, el piso de 1 px del resto y, si la letra acompaña, su mínimo/máximo; en los lados solo se recorta el eje estirado y la letra no cambia. El ancla (borde opuesto o centro con Alt) se mantiene también al frenar. Las barras flotantes se achican y desbordan a «Más» según el ancho visible del lienzo (con el panel superpuesto abierto, solo cuenta lo visible).
- **Impacto si cambia:** si cada eje frenara por separado en esquinas, el conjunto se deformaría al tocar un límite; si una medida chica forzara 24 px, una línea de 4 px saltaría de golpe al estirar apenas.

## A-173 - En Configuración el índice móvil es solo navegación visual sobre los `?tab=` existentes (D-356)

- **Supuesto:** el índice de temas en celular enlaza a las seis pestañas de siempre con anclas de sección nuevas (`?tab=…#apartado`); sin `?tab=` explícito el índice reemplaza el contenido solo en celular (`lg:block` restaura General en escritorio, como hoy). Los resúmenes del índice se derivan de los mismos datos ya cargados (plan, email, dominio, legal, wifi, PDF, estado MP) sin consultas nuevas.
- **Impacto si cambia:** si en el futuro cada apartado fino tuviera parámetro propio, el índice debería apuntar ahí y las anclas actuales quedarían como compatibilidad; el hallazgo de dominio (E.263) no se ve afectado por la presentación: alinear el permiso exigido o reflejar el vigente en la UI es una decisión de regla aparte.
## A-174 - En Equipo el detalle sigue siendo el `SidePanel` por URL y el restablecer queda dentro del panel (D-357)

- **Supuesto:** «cada acción en pantalla propia» en celular se cumple con el panel lateral a pantalla completa que el `SidePanel` ya da en <640px (Roles/POS/Clave como grupos en tarjeta dentro de ese panel), sin rutas ni parámetros nuevos: se conservan el `role="dialog"`, los nombres accesibles y los flujos que asumen las specs. La lista pasa a tarjetas `<li>` con el mismo enlace «Persona {nombre}» (la spec cambió `row` por `listitem` en la misma rama).
- **Impacto si cambia:** si en el futuro la clave debiera ser pantalla separada también en escritorio, habría que mover el `<details>` de restablecer a una vista propia reutilizando el mismo form y actualizar `own-password.spec` (que lo busca dentro del panel).
## A-177 - En Acceso el `?error=` del login se mapea a textos conocidos y el resto cae al genérico (D-360)

- **Supuesto:** la página de login ya no imprime el parámetro `error` crudo: reconoce los dos textos que emite su propia action («Completá correo y contraseña» y el genérico de credenciales) y ante cualquier otro valor muestra el genérico en el idioma vigente. Así un enlace armado no puede inyectar texto arbitrario, y el parámetro se conserva porque una spec aserta su presencia tras un login fallido.
- **Impacto si cambia:** si en el futuro la action emitiera errores nuevos (p. ej. cuenta no confirmada con texto propio), habría que agregarlos al mapa de la página; los textos de MFA/Seguridad salen de mapeos locales del cliente (sin tocar los regex de clasificación sobre mensajes del proveedor, que son lógica encubierta).
## A-178 - En Administración la ficha de usuario sigue inline por persona y el alta de evento no se acorta (D-361)

- **Supuesto:** la «ficha de usuario aparte» de las láminas se resuelve reagrupando visualmente lo que hoy vive inline en cada `<li>` de `/admin/usuarios` (membresías, roles, contraseña y el grupo «Acciones delicadas»), sin subruta ni panel nuevo, porque las specs de administración buscan esos controles dentro del ítem del usuario. El alta de evento conserva los 15 grupos de campos actuales: acortarla a organizador+título exigiría crear el evento en borrador casi vacío y completarlo en el estudio (lógica nueva), anotado en E.268.
- **Impacto si cambia:** si en el futuro la ficha pasara a ruta propia (`/admin/usuarios/[id]`), habría que migrar las confirmaciones y actualizar `admin.spec`; el menú móvil nuevo no altera destinos ni el selector de hotel (mismo `onValueChange` a `/dashboard/{id}/calendar`).
## A-175 - El lote Sitio+Portal+Configuración+Equipo se publicó con la evidencia por módulo, sin suite completa (D-358)

- **Supuesto:** la evidencia de publicación del lote (master `7c1e3a7`) es la suma de las corridas por módulo en sus ramas (cada uno con las E2E de las pantallas del panel que tocó, incluidas las que verifican la salida pública sin cambiarla) más las puertas siempre presentes, conforme a la regla D-336; ninguna corrida completa se ejecutó porque ninguno de los cuatro módulos incluyó migración ni cambios de permisos/roles/cobros/dominios/contraseñas, y las vistas de visitantes y huéspedes quedaron byte a byte fuera del diff.
- **Impacto si cambia:** si un módulo futuro mezclara rediseño del panel con cambios en la vista pública o en el manejo de permisos/contraseñas, la evidencia por pantalla ya no alcanza y corresponde la suite completa (avisando y esperando el OK, como manda D-336).
## A-156 - La publicación de Reservas se apoyó en las E2E del área de su rama, sin suite completa (D-339)

- **Supuesto:** con la regla nueva D-336, publicar un cambio de diseño con las E2E de las pantallas tocadas verdes en su rama (Reservas: 28 passed / 1 skipped, incluidas las de otras áreas) y las puertas typecheck/lint/`npm test` alcanza como evidencia, sin correr la suite completa; la suite completa queda para migraciones o cambios de lógica en login/permisos/cobros/reservas, avisando antes.
- **Impacto si cambia:** si una publicación de diseño tocara de hecho lógica sensible sin declararlo, la suite completa omitida dejaría de ser una simplificación segura: el criterio es el alcance real del diff (rutas/acciones/RPC tocadas), no el rótulo «diseño».
