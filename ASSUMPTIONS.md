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

## Preguntas que pueden esperar (se cierran sobre la demo)

Cancelaciones y devoluciones · pasarela de pagos · facturación fiscal · registro legal de huéspedes ·
moneda e inflación · cierre de caja y arqueos · idiomas · plantillas de notificación · migración de datos
existentes · precio mensual del servicio · contrato, términos y capacitación · situación del responsable
frente a la Municipalidad.

Ninguna de estas preguntas bloquea la Etapa 1.
