# Backlog

Prioridades: **P0** = bloquea la etapa · **P1** = necesario para cerrarla · **P2** = deseable.

## Recorrido demostrable objetivo (primera demo)

```
habitación / inventario  →  calendario central  →  reserva pendiente (con vencimiento)  →  reserva web
```

Criterio de la demo: una solicitud desde la web crea una reserva pendiente visible en el panel, que retiene
inventario, vence sola y libera la habitación.

---

## Etapa 1 · Fundación

| # | Tarea | Prio | Criterio de cierre | Estado |
|---|---|---|---|---|
| 1.1 | Repositorio Git + `.gitignore` + reglas (`AGENTS.md`) + estructura | P0 | Repo creado, rama principal protegida, reglas versionadas | Hecho (rama principal a definir en remoto) |
| 1.2 | Entorno local reproducible + `.env.example` + manejo de secretos | P0 | Un colaborador nuevo levanta el proyecto siguiendo el README | Hecho |
| 1.3 | Esquema base: `hotels`, `users`, `memberships`, `roles`, `permissions`, `role_permissions`, `audit_log` | P0 | Migración versionada aplicada y reversible | Hecho |
| 1.4 | RLS por hotel + pruebas automáticas de aislamiento | P0 | Usuario del hotel A no lee ni escribe datos del hotel B (API y DB) | Hecho y verificado |
| 1.5 | Autenticación: usuarios individuales, sesiones, baja inmediata, 2FA para administradores | P0 | Desactivar un usuario cierra sus sesiones al instante | Hecho: 2FA opcional; requerimiento desactivado en local (D-080), se reactiva en producción |
| 1.6 | ADMIN global mínimo | P0 | Crear, suspender y reactivar un hotel ficticio; activar módulos; usuarios globales | Hecho (activación de módulos pendiente) |
| 1.7 | Auditoría de acciones sensibles | P0 | Toda acción sensible deja registro inmutable con actor, fecha y detalle | Hecho y verificado |
| 1.8 | Staging con datos ficticios (seed) y servicios externos apagados | P0 | URL protegida, datos 100 % ficticios, sin envíos ni pagos | Hecho y verificado |
| 1.9 | CI: lint + typecheck + tests | P1 | Pipeline verde obligatorio para integrar | Hecho (sin primera ejecución remota) |
| 1.10 | Monitoreo de errores y logs | P1 | Error de prueba genera alerta visible | Pendiente: no se conectó proveedor externo |
| 1.11 | Documentación: arquitectura, modelo de datos, matriz de permisos inicial | P1 | Documentos en repo; matriz marcada como "a validar con el hotel" | Hecho |
| 1.12 | Prototipo de restricción de exclusión por fechas/habitación | P1 | La base rechaza dos estadías superpuestas en una prueba | Hecho y verificado |

**Condición de salida de la Etapa 1:** se demuestra aislamiento entre hoteles, permisos verificados en servidor,
secretos fuera del repositorio y staging operativo con datos ficticios.

---

## Etapa 2 · Núcleo de reservas (plan aprobado, ver `docs/05_PLAN_ETAPA_2_RESERVAS.md`)

Habitaciones físicas y categorías comerciales · calendario central · bloqueos · reservas manuales con origen ·
reservas con varias habitaciones · estados y transiciones (incluye check-in/out) · reserva pendiente con vencimiento ·
estadía mínima/máxima y restricciones de ingreso/salida **por categoría** · prevención de sobreventa bajo concurrencia ·
trazabilidad de creación y edición.

Tareas: 2.1 categorías+habitaciones · 2.2 calendario+bloqueos · 2.3 reserva manual multi-habitación ·
2.4 reserva pendiente con vencimiento · 2.5 reglas de estadía · 2.6 anti-sobreventa · 2.7 trazabilidad ·
2.8 verificación en staging.

| # | Tarea | Prio | Criterio de cierre | Estado |
|---|---|---|---|---|
| 2.1 | Categorías y habitaciones (modelo, RLS, CRUD) | P0 | Crear categoría y habitación; único por hotel; RLS verificado | **Hecho y verificado** |
| 2.2 | Calendario central + bloqueos | P0 | Ver disponibilidad por día; bloquear habitación; bloqueo choca con reserva | **Hecho** (choque con reserva se completa en 2.3) |
| 2.3 | Reserva manual con origen y multi-habitación | P0 | Crear reserva confirmada con N habitaciones; total en centavos correcto | **Hecho y verificado** |
| 2.4 | Reserva pendiente con vencimiento | P0 | Crear pendiente, retiene, vence sola y libera | **Hecho y verificado** |
| 2.5 | Reglas de estadía (min/max, ingreso/salida) | P1 | La base rechaza una reserva que viola una regla | **Hecho y verificado** |
| 2.6 | Anti-sobreventa bajo concurrencia | P0 | Dos reservas superpuestas: una se rechaza | **Hecho y verificado** |
| 2.7 | Trazabilidad y transiciones completas | P1 | Toda creación/edición deja registro de auditoría | **Hecho y verificado** |
| 2.8 | Verificación de aceptación en staging | P0 | `verify:staging` ampliado en verde | **Hecho: 18/18 comprobaciones** |

## Etapa 3 · Web pública y primera demostración (plan aprobado, ver `docs/06_PLAN_ETAPA_3_WEB.md`)

Sitio público por hotel (`/h/[slug]`): HOME, habitaciones, servicios, galería y contacto ·
disponibilidad conectada al inventario central · solicitud de reserva `pending` (nunca `confirmed`)
con antiabuso · lectura anónima solo de hoteles publicados · imágenes de stock · notificaciones
simuladas.

Tareas: 3.1 publicación+lectura anónima · 3.2 páginas públicas · 3.3 disponibilidad ·
3.4 solicitud web · 3.5 notificaciones · 3.6 imágenes · 3.7 verificación de aceptación.

| # | Tarea | Prio | Criterio de cierre | Estado |
|---|---|---|---|---|
| 3.1 | Publicación y lectura pública (RLS `anon`) | P0 | Un hotel publicado se lee sin login; uno no publicado, no | **Hecho y verificado** |
| 3.2 | HOME, habitaciones, servicios, galería, contacto | P0 | Las páginas públicas renderizan el hotel correcto por `slug` | **Hecho y verificado** |
| 3.3 | Disponibilidad conectada al inventario | P0 | La web muestra fechas ocupadas según reservas y bloqueos | **Hecho y verificado** |
| 3.4 | Solicitud de reserva web (pending + antiabuso) | P0 | La solicitud crea una pendiente visible en el panel | **Hecho y verificado** |
| 3.5 | Notificaciones simuladas | P1 | Una solicitud web deja una notificación en el panel | **Hecho y verificado** |
| 3.6 | Imágenes optimizadas (WebP) | P2 | Galería y hero con `next/image` y placeholders | **Hecho y verificado** |
| 3.7 | Verificación de aceptación (demo end-to-end) | P0 | `verify:staging` ampliado: recorrido web completo en verde | **Hecho: 25/25 comprobaciones** |

## Etapa 4 · Editor visual fase 1 (plan aprobado, ver `docs/07_PLAN_ETAPA_4_EDITOR.md`)

Editor del contenido del sitio desde el panel: textos/contacto, servicios y galería, con borrador +
publicación, subida de imágenes a Supabase Storage y vista previa en vivo. La web lee la versión
publicada.

Tareas: 4.1 modelo+migración+RLS · 4.2 Storage · 4.3 web lee publicado · 4.4 editor con preview ·
4.5 publicar/despublicar · 4.6 verificación.

| # | Tarea | Prio | Criterio de cierre | Estado |
|---|---|---|---|---|
| 4.1 | Modelo de contenido + migración + RLS | P0 | La tabla existe, el contenido actual se migra, anon lee solo publicado | **Hecho y verificado** |
| 4.2 | Storage: bucket + políticas de subida | P0 | La dueña sube una imagen y obtiene URL pública | **Hecho y verificado** |
| 4.3 | Web pública lee la versión publicada | P0 | `/h/[slug]` muestra lo publicado desde `website_content` | **Hecho y verificado** |
| 4.4 | Editor: textos, servicios y galería + vista previa en vivo | P0 | Editar el borrador y ver el cambio en la vista previa al instante | **Hecho y verificado** |
| 4.5 | Publicar / despublicar | P0 | Publicar copia borrador → publicado; despublicar oculta el sitio | **Hecho y verificado** |
| 4.6 | Verificación de aceptación | P0 | `verify:staging` ampliado en verde | **Hecho: 29/29 comprobaciones** |

## Etapa 5 · Editor visual fase 2 · Estudio ADMIN (plan aprobado, ver `docs/08_PLAN_ETAPA_5_ESTUDIO.md`)

> **Reemplazado por el lienzo único (D-076).** Lo de esta etapa se entregó y verificó en su momento;
> hoy el editor vigente es el de `Editor del sitio · lienzo único`, más abajo. El plan queda como
> registro histórico.

Editor visual con drag & drop libre de bloques, personalización libre de colores, vista previa
escritorio/celular y contenido en español e inglés. Publicación manual.

Tareas: 5.1 modelo theme+blocks+migración · 5.2 temas con colores libres · 5.3 drag & drop ·
5.4 bloques · 5.5 idiomas ES/EN · 5.6 vista previa responsive · 5.7 verificación.

| # | Tarea | Prio | Criterio de cierre | Estado |
|---|---|---|---|---|
| 5.1 | Modelo: theme + blocks + migración | P0 | El contenido actual migra a bloques; sitio de una sola página | **Hecho y verificado** |
| 5.2 | Temas con colores libres (variables CSS) | P0 | Cambiar un color se refleja en la web | **Hecho y verificado** |
| 5.3 | Editor drag & drop de bloques | P0 | Arrastrar/reordenar/agregar bloques desde el panel | **Hecho y verificado** |
| 5.4 | Bloques: hero, texto, servicios, galería, contacto, habitaciones | P0 | Cada bloque se edita y renderiza | **Hecho** (cubierto en 5.1) |
| 5.6 | Vista previa responsive | P1 | Alternar escritorio/celular | **Hecho y verificado** |
| 5.5 | Idiomas ES/EN + selector | P0 | La web alterna idioma (contenido y textos) | **Hecho y verificado** |
| 5.7 | Verificación de aceptación | P0 | `verify:staging` ampliado en verde | **Hecho: 31/31 comprobaciones** |

## Etapa 6 · Operación diaria (plan aprobado, ver `docs/09_PLAN_ETAPA_6_OPERACION.md`)

Recepción (check-in/out con cobros), pagos inmutables, limpieza por habitación, mantenimiento con
incidencias y ficha ampliada de huéspedes.

Tareas: 6.1 pagos · 6.2 recepción (panel hoy + check-in/out con cobro) · 6.3 limpieza ·
6.4 mantenimiento · 6.5 huéspedes · 6.6 verificación.

| # | Tarea | Prio | Criterio de cierre | Estado |
|---|---|---|---|---|
| 6.1 | Pagos (modelo + RLS + inmutabilidad) | P0 | Registrar un cobro; saldo correcto; no se puede editar/borrar | **Hecho y verificado** |
| 6.2 | Recepción: panel "Hoy" + check-in/out con cobro | P0 | Check-in con seña, check-out con saldo | **Hecho y verificado** |
| 6.3 | Limpieza: estado por habitación + pizarra | P0 | Marcar limpia/sucia y ver el estado | **Hecho y verificado** |
| 6.4 | Mantenimiento: incidencias | P1 | Crear y cerrar una incidencia | **Hecho y verificado** |
| 6.5 | Huéspedes: ficha ampliada | P1 | Editar documento, notas y preferencias | **Hecho y verificado** |
| 6.6 | Verificación de aceptación | P0 | `verify:staging` ampliado en verde | **Hecho: 38/38 comprobaciones** |

## Etapa 7 · Reportes, iCal y QR (plan aprobado, ver `docs/10_PLAN_ETAPA_7_REPORTES.md`)

Reportes (ocupación, ingresos, llegadas/salidas, ADR) con export CSV/PDF, iCal (reservas `.ics` +
feed de disponibilidad) y QR de check-in por reserva.

Tareas: 7.1 funciones SQL · 7.2 pantalla + export · 7.3 iCal · 7.4 QR · 7.5 verificación.

| # | Tarea | Prio | Criterio de cierre | Estado |
|---|---|---|---|---|
| 7.1 | Reportes: funciones SQL de métricas | P0 | La base calcula ocupación, ingresos, llegadas/salidas y ADR | **Hecho y verificado** |
| 7.2 | Pantalla de reportes + export CSV/PDF | P0 | Ver y descargar en CSV y PDF | **Hecho y verificado** |
| 7.3 | iCal: exportar reservas + feed de disponibilidad | P1 | Descargar `.ics` de reservas y suscribirse a disponibilidad | **Hecho y verificado** |
| 7.4 | QR de check-in por reserva | P1 | Generar y mostrar el QR | **Hecho y verificado** |
| 7.5 | Verificación de aceptación | P0 | `verify:staging` ampliado en verde | **Hecho: 42/42 comprobaciones** |

## Editor del sitio · lienzo único (posterior a la Etapa 7)

Reemplaza los bloques pre-armados por un lienzo libre estilo Illustrator. Detalle en
`WORKLOG_AI.md` (21/11/2026 y 23/11/2026).

| # | Tarea | Prio | Criterio de cierre | Estado |
|---|---|---|---|---|
| E.1 | Lienzo único con texto, imagen y widget de reserva | P0 | Mover, redimensionar, ordenar y publicar | **Hecho y verificado** |
| E.2 | Zoom, 4 plantillas y panel de propiedades estilo Figma | P0 | Plantillas aplicables; X/Y/ancho/alto; tipografía | **Hecho y verificado**; plantillas ampliadas a página completa (D-081) |
| E.3 | Alinear al lienzo con íconos estilo Illustrator | P1 | 6 alineaciones aplican al objeto seleccionado | **Hecho y verificado** |
| E.4 | Tipografía por objeto (fuentes del sistema) | P1 | Cambiar fuente se ve en editor y web pública | **Hecho y verificado** |
| E.5 | Crear objetos colocándolos con clic/arrastre | P1 | El objeto nace donde se hace clic o se arrastra | **Hecho y verificado** |
| E.6 | Formas (rectángulo, elipse, línea) y cajas de texto | P1 | Crear, mover, redimensionar y editar relleno/borde | **Hecho y verificado** |
| E.7 | Pluma / trazo bézier | P1 | Crear trazo con curvas, cerrar, terminar y estilizar | **Hecho y verificado** |
| E.8 | Editar nodos de un trazo existente | P2 | Mover, agregar y quitar anclas | **Hecho y verificado** |
| E.11 | Guías manuales arrastrando desde las reglas | P2 | Crear guías, ajustar objetos a ellas y quitarlas | **Hecho y verificado** |
| E.13 | Deshacer / rehacer en el lienzo | P1 | Ctrl+Z y Ctrl+Shift+Z revierten y rehacen los cambios | **Hecho y verificado** |
| E.14 | Selección múltiple | P1 | Shift+clic suma objetos; se mueven y alinean en grupo | **Hecho y verificado** |
| E.15 | Duplicar, copiar y pegar | P1 | Ctrl+D duplica; Ctrl+C / Ctrl+V copian y pegan con desplazamiento | **Hecho y verificado** |
| E.16 | Bloquear objetos | P1 | Candado por capa; el objeto bloqueado no se agarra, mueve ni borra | **Hecho y verificado** |
| E.17 | Atajos de precisión | P1 | Flechas (1 px / 10 px), Alt+arrastrar duplica, Ctrl+G agrupa | **Hecho y verificado** |
| E.18 | Reglas con posición y unidades | P1 | Marca del puntero en las reglas; guías y reglas en px o cm | **Hecho y verificado** |
| E.19 | Alinear entre objetos y distribuir | P1 | Alinear contra el objeto de referencia (último seleccionado) y distribuir centros | **Hecho y verificado** |
| E.20 | Editor de nodos ampliado | P1 | Insertar nodo en curvas sin deformarlas; convertir esquina ↔ curva; manijas arrastrables | **Hecho y verificado** |
| E.21 | Equivalente en cm en Propiedades | P2 | X/Y/Ancho/Alto y tamaño del lienzo muestran cm junto a px | **Hecho y verificado** |
| E.22 | Doble clic en nodo | P2 | Doble clic alterna curva ↔ esquina sin salir del modo nodos | **Hecho y verificado** |
| E.23 | Atajos de alineación y referencia manual | P2 | Ctrl+Shift+1…8; selector de objeto de referencia | **Hecho y verificado** |
| E.24 | Revisión de seguridad local 8.6 | P1 | Sin hallazgos críticos; 2 medios y 4 bajos documentados | **Hecho (solo lectura)** |
| E.25 | Corrección de M-01 y M-02 | P1 | Whitelist de imágenes en upload; esquema Zod del lienzo y fallback seguro | **Hecho y verificado** |
| E.26 | Cabeceras de seguridad HTTP | P2 | CSP, nosniff, DENY de framing, referrer y permisos en todas las rutas | **Hecho y verificado** |
| E.27 | Nombre seguro de exportación | P2 | Fechas ISO validadas en `/api/reports/export`; 400 si son inválidas | **Hecho y verificado** |
| E.28 | Estudio de confianza del proxy | P2 | Cabecera garantizada por plataforma, validación IP y opciones documentadas | **Hecho (estudio, sin cambio de código)** |
| E.29 | IP antiabuso de confianza | P2 | `TRUSTED_IP_HEADER` + `net.isIP`; XFF ignorado; fail-open monitorizado | **Hecho y verificado** |
| E.30 | Cobertura y E2E del editor | P1 | Cobertura medida de módulos puros; E2E de guardar/publicar, undo/redo, bloqueo, nodos y render público | **Hecho y verificado** (P1.1, D-075) |
| E.31 | Registro del alcance bloques → lienzo | P1 | Decisión formal e impacto documentado; checklist local sin cifras viejas | **Hecho** (P1.3, D-076) |
| E.32 | Aviso por email desde el lienzo | P1 | El destinatario sale del email visible en el lienzo; no usa el bloque `contact` legado | **Hecho y verificado** (8.24, D-077) |
| E.33 | Carrusel opcional y GIF | P2 | Objeto de 1–12 fotos con flechas y puntos; GIF como imagen; validación y E2E | **Hecho y verificado** (8.29, D-082) |
| E.34 | Vista previa en pestaña y estilos de carrusel | P2 | Abrir el borrador sin guardar; actualización en vivo; Fundido, Deslizamiento y Miniaturas | **Hecho y verificado** (8.30, D-083) |
| E.35 | Asistente de contenido y diseño (mock local) | P2 | Propuesta revisable de texto y diseño; aplicar y deshacer; sin red, claves ni costos | **Hecho y verificado** (8.31, D-084) |
| E.36 | IA real en staging (OpenAI) | P2 | Adaptador OpenAI server-side, ruta protegida, límite de pedidos y fallback local; sin clave cargada ni llamadas reales | **Hecho y verificado en local** (8.32, D-085); prueba real pendiente de clave y autorización |
| E.37 | Tarifa mensual por hotel | P2 | `set_hotel_billing` (settings.manage + auditoría) y sección Facturación en Configuración; centavos ARS | **Hecho y verificado** (8.33, D-088) |
| E.38 | 2FA reactivable por configuración | P2 | `MFA_ENFORCEMENT_ENABLED` ahora se lee de entorno; en producción basta `=true` | **Hecho y verificado** (8.33) |
| E.39 | Auditoría de costo de IA | P2 | Uso registrado en `audit_log` (`ai_assist`) sin el texto; límite compartido pendiente de producción | **Hecho y verificado** (8.33, D-089) |
| E.40 | IP de confianza con HMAC + fail-closed | P2 | Firma HMAC-SHA256 opcional y `TRUSTED_IP_REQUIRED`; rate-limit en borde externo | **Hecho y verificado** (8.33, D-087) |
| E.41 | Mobile del lienzo (columna) | P2 | Reacomodo en una columna <640 px, fuente mínima legible, orden por `y` | **Hecho y verificado** (8.33, D-086) |
| E.42 | Migración a Cloudflare Workers | P2 | Adapter OpenNext, IP sin `node:net`, PDF gated (import dinámico), Cache Components off; build con saneado de secretos (`build:cloudflare`/`check:cloudflare`), runtime y bundle 2,18 MiB | **Hecho en local y desplegado** (8.34–8.40, D-090/D-093): `https://la-giraldilla-plataforma.lagiraldilla.workers.dev`, E2E 7/7 contra producción |
| E.43 | Configurar Auth del piloto al desplegar | P2 | *Redirect/Site URLs* de Supabase Auth | **No aplica por ahora** (8.40): el login es `signInWithPassword` + redirect interno; solo hará falta si se agregan OAuth, magic link, recuperación o alta con confirmación (D-093) |
| E.44 | Checklist del piloto con la propietaria | P2 | Preparación de seguridad, recorrido por módulo, límites, decisiones y criterios de aceptación | **Hecho** (8.41, `docs/21`): pendiente que el responsable decida acceso público/restringido y dominio |
| E.45 | Gestión de usuarios y contraseñas del admin global | P2 | Crear usuario con hotel+rol, restablecer contraseña, cambiar rol y activar/desactivar acceso desde `/admin` | **Hecho** (8.42, D-094): migración `0040`, funciones `SECURITY DEFINER` con auditoría, pantalla `/admin` y E2E/`verify:staging` adaptados. Baja definitiva agregada en 8.44 (D-096). Pendiente: E2E dedicado de `/admin` en el repo |
| E.46 | Equipo por hotel: el admin de un hotel gestiona solo los de su hotel | P2 | Pantalla `Equipo` (`/dashboard/{hotelId}/team`) para crear usuarios, cambiar rol, restablecer contraseña y activar/desactivar acceso, limitada al propio hotel | **Hecho** (8.43, D-095; baja definitiva 8.44/D-096): migraciones `0041`+`0042` con verificación en la base (`staff.manage`), pantalla `Equipo`, `verify:hotel-staff` y smoke contra producción OK. Pendiente: E2E dedicado de `Equipo` en el repo |
| E.47 | **Botón** en el editor del sitio | P1 | Bloque "Botón" con texto y estilo editables y acción configurable: bajar al formulario de reserva, WhatsApp, llamar (`tel:`), enlace externo (URL) e ir a otra página del hotel (requiere E.48) | **Hecho (Fase A, 8.45)**: bloque `button` con acciones `reserve`/`whatsapp`/`phone`/`url` (la acción "ir a otra página" queda para E.48). Pendiente: Fase B (multi-página) |
| E.48 | **Varias páginas** por sitio del hotel | P1 | El hotel puede tener más de una página y navegarlas (menú) y enlazarlas desde botones. Cambia el modelo de datos (`website_content`: hoy una sola página borrador/publicada) | **Hecho (Fase B, 8.46)**: "Tipo de sitio" seleccionable (una página / varias páginas con menú); modelo aditivo `siteType`+`pages` (módulo puro `website-model`); menú de navegación y botones "ir a otra página"; ruta `/h/{slug}/{pagina}`. Pendiente: Fase C (dominios) |
| E.49 | **Dominios por hotel** (subdominio nuestro o dominio propio) | P1 | Que el hotel decida: usar un subdominio que brindamos (ej. `hotel.tuhotel.site`) o apuntar su propio dominio. Implica ruteo por `Host`, DNS/custom domains en Cloudflare y compra del dominio raíz | **Código listo (8.48, D-099)**: migración `0043`, ruteo por `Host` en `worker.ts`, enlaces host-aware y UI de subdominio. Dominio raíz comprado: **`tuhotel.app`** (zona Cloudflare + ruta comodín + DNS wildcard `* AAAA 100::`; verificado con el demo en `demo-giraldilla.tuhotel.app`) — ver E.60/D-168 |
| E.50 | **Reserva online con elección de pago** | P1 | Botón "Reservar" con opción de **pagar online** (Mercado Pago, cuenta de cada hotel) o **contactarse por WhatsApp/email**; pago online → formulario de datos → **QR/número** para check-in en recepción | **En progreso (D-100)**: página dedicada `/h/{slug}/reservar` en 3 pasos (fechas, habitaciones con foto/disponibilidad/total, datos con personas y precio); cuenta Mercado Pago por hotel (`0047`) con webhook (`0048`); contacto del hotel (`0045`); ocupación/precio por persona (`0050`/`0051`, D-108); confirmación con número de reserva, "Pagar online" y WhatsApp/email. **Pago sandbox verificado (8.52)**: redirige a `sandbox.mercadopago.com.ar`. **Check-in web completo (8.53, D-111)**: después del pago el huésped completa las personas, obtiene su QR y recepción registra llegadas parciales. **Webhook firmado (8.54, D-112)**: firma `x-signature` y pago que debe cubrir el total. Pendiente: pago sandbox completo hasta el retorno |
| E.51 | **Política de privacidad y términos** | P1 | Redactar la política de privacidad y los términos del servicio (borrador en `docs/17`) | **Hecho (borrador)**: términos en `docs/17` y política de privacidad en `docs/23`; ambos pendientes de revisión legal y de datos del responsable |
| E.52 | **OTAs / Channel Manager** | P2 | Integración con Booking/OTAs y channel manager | **En alcance (D-104)**. Diseño e integración posterior; no se ejecuta todavía |
| E.53 | **Sentry + CI GitHub + IA real** | P2 | Monitoreo de errores, pipeline remoto e IA OpenAI real en el asistente | **Hecho (D-105)**: CI `.github/workflows/ci.yml` (lint + typecheck + unitarios) en GitHub; Sentry con `@sentry/cloudflare` y `withSentry` en `worker.ts` (activado por `SENTRY_DSN`); OpenAI real con `AI_PROVIDER=openai` + `AI_API_KEY` como secret. Pendiente: prueba de error controlado en Sentry |
| E.54 | **pg_cron + Preview URLs** | P2 | Vencimiento automático de pendientes y desactivar preview URLs de Cloudflare | **Hecho (D-106)**: `pg_cron` cada minuto (migración `0044`) y `preview_urls:false` desplegado |
| E.55 | **Plantillas mejorables (UX/UI)** | P2 | Plantillas más profesionales; diseño UX/UI posterior | **Posterior (D-107)**. Se aborda en una fase de diseño |
| E.56 | **Foto y precio extra por categoría en el panel** | P1 | Cada hotel carga la foto de su habitación/categoría y define el precio por persona extra | **Hecho (8.50, D-109; subida real verificada 8.57)**: migración `0052` (`photo_url`); formulario de alta/edición en Habitaciones con URL o subida (`/api/upload`), miniatura y precio extra (0 = igual a la noche); la reserva usa la foto del hotel o el placeholder. La subida de archivo real se probó end-to-end contra producción (200, imagen pública y guardado en base) |
| E.57 | **Botón "Ir a la web" en el editor del sitio** | P2 | Abrir la página publicada (no el borrador) desde la barra del editor | **Hecho (8.51, D-110)**: junto a "Vista previa", abre `/h/{slug}` en pestaña nueva; deshabilitado con aviso si el sitio está despublicado. Verificado en producción |
| E.58 | **Check-in web con huéspedes y QR** | P1 | Tras el pago, el huésped completa las personas de la reserva, obtiene un QR y recepción registra quién llegó y quién falta | **Hecho (8.53, D-111)**: migración `0053` (`checkin_token`, `booking_guests`); página `/h/{slug}/checkin/{token}` con nombre y documento configurable; retorno de Mercado Pago al formulario; QR que abre la reserva en recepción; buscador por código y llegada por persona ("X de Y"). Verificado con RPC y Playwright en producción. Pendiente: envío del pase por email |
| E.59 | **Firma del webhook de Mercado Pago** | P1 | Verificar que las notificaciones de pago vengan de Mercado Pago y que el importe cubra el total | **Hecho (8.54, D-112)**: migración `0054` (`webhook_secret`); validación HMAC-SHA256 de `x-signature`; 401 si no coincide; importe parcial no confirma; campo en Ajustes → Cobros y badge "firma verificada". Verificado contra producción (401 sin firma, 401 con firma incorrecta, pago parcial rechazado). Pendiente: prueba de pago real sandbox |
| E.60 | **URL pública propia (`plataforma.tuhotel.app`)** | P1 | La app se abre en dominio propio y cada hotel en `{slug}.tuhotel.app` | **Hecho (8.101, D-168)**: el responsable compró `tuhotel.app` en Cloudflare Registrar (2026-12-12). Decisiones al conectar: la plataforma vive en el apex **`tuhotel.app`** (sin subdominio «plataforma»; ese host redirige 301 al apex) y cada hotel en `{slug}.tuhotel.app`. Rutas: custom domain en el apex + ruta de zona comodín `*.tuhotel.app/*` con DNS `* AAAA 100::` proxiuado (los custom domains no admiten comodín); subdominio del demo registrado y verificado en vivo. La URL `workers.dev` sigue activa en transición. Queda histórico: `tuhotel.site` era de un tercero (D-114/D-115) y la interina fue `plataforma-tuhotel.lagiraldilla.workers.dev` |
| E.61 | **Pago sandbox completo hasta el retorno** | P1 | Pagar de verdad en sandbox: webhook confirma la reserva y el retorno lleva al formulario de check-in | **Programado (diferido 2026-12-10 por decisión del responsable)**. Bloqueado por: usuario de prueba de Mercado Pago (lo crea el responsable en el panel de devs). Ya verificado: preferencia creada, redirección a sandbox (8.52) y firma del webhook (8.54) |
| E.62 | **Pase de check-in por email (Resend)** | P1 | Al completar los datos, el huésped recibe el pase/QR por email | **Programado (diferido 2026-12-10)**. Bloqueado por: API key de Resend; puede arrancar con el remitente de prueba `onboarding@resend.dev` (solo envía al email de la cuenta) y pasar al dominio propio al comprar `tuhotel.app` |
| E.63 | **Prueba de error controlado en Sentry** | P2 | Confirmar que un error real del Worker nuevo llega al panel de Sentry | **Hecho en lo técnico (8.60, D-117)**: botón en `/admin` verificado contra producción (evento `1072ebcb…` enviado). Pendiente solo la confirmación visual del responsable en su panel de Sentry |
| E.64 | **PDF de reportes en Cloudflare Workers** | P2 | Exportar reportes en PDF además de CSV en el hosting actual | **Programado (diferido)**. Hoy: `REPORT_PDF_ENABLED=false` y PDF responde 501 en Workers (A-21); requiere servicio/runtime aparte o volver a un host Node |
| E.65 | **Paquete de diseño 1 — identidad visual y portada** | P2 | Portada con estado real, acento unificado, sidebar uniforme, Fraunces en web pública y metadatos seguros | **Hecho (8.59, D-116/A-27)**: `PLATFORM_STATUS` compartido portada+dashboard; entorno movido al admin global; footer con versión; `amber` solo semántico y marca en `accent`; sidebar `brand` sin campo `color`; Fraunces solo con tema `serif`; `robots noindex` salvo env; OG por hotel. Verificado en producción. Pendiente: favicon/logo propio |
| E.66 | **Paquete 2 — seguridad y robustez pre-producción** | P1 | Secretos cifrados, firma obligatoria en producción, errores/carga, chequeos de deploy y limpieza CSP/paquete | **Hecho (8.60, D-117)**: migraciones `0055`/`0056` (Vault + RPCs, prueba DB 9 tests); webhook 401 en prod sin clave; pie por entorno; páginas de error/carga con reporte a Sentry; chequeos MFA/Sentry en `worker-env` y `check-env`; `picsum` solo no-prod; CSP sin `unsafe-eval`; paquete `tuhotel-plataforma`; E2E `/admin` y `team` nuevos. Verificado: 199 unitarias + 137 DB + E2E 8/1skip, y contra producción. Manual: confirmar evento en Sentry; al salir a producción, MFA+Sentry obligatorios |
| E.67 | **Paquete 3 — tipografías self-hosted y versión celular** | P2 | Fuentes alojadas reales en Android + lienzo celular sin salto, con orden/ocultamiento por objeto y grupos texto-sobre-fondo | **Hecho (8.61, D-118/A-28)**: 8 familias `next/font` (`preload:false`) en módulo compartido aplicado a público/editor/preview; `SITE_FONTS` con `var(--font-*)` y "Sistema" legacy intacto; combos en el editor; `buildMobileStack` (orden manual/auto, `mobileHidden`, overlays, formas ocultas por defecto); render dual por CSS sin estado; controles Celular y modal "Vista celular" en el editor. Verificado: 207 unitarias + E2E editor/público 6 passed (incl. viewport 390 px) y contra producción. Corrección ancla (8.62, D-119): ids únicos por rama + `SiteReserveButton` cliente + scroll con `#site-booking`; E2E clic real escritorio/celular |
| E.68 | **Paquete 6 — calendario: reservas visibles y vista por habitación** | P1 | El calendario muestra reservas online y de panel; timeline general + mensual por habitación; bloqueos tras botón | **Hecho (8.63, D-120)**: migración `0057` (`room_occupancy` sin datos de huésped para `rooms.view`, prueba DB); timeline con barras continuas/colores/leyenda/sticky/rangos/filtro por categoría; mensual lun-dom con franjas y lista; celular por defecto mensual; "Nuevo bloqueo" desplegable. Verificado: 207 unitarias, DB 4/4, E2E calendar y contra producción. Estilos provisorios hasta el paquete 4 |
| E.69 | **Paquete 4 — sistema visual de los paneles** | P2 | Componentes base `ui/`, guía de diseño, Ajustes en tabs, pantallas con PageHeader/Alert/EmptyState/Badge/DataTable, Recepción con Salidas+Stats, sidebar expandible, renombre a tuhotel | **Hecho (8.64, D-121)**: 10 componentes nuevos + `docs/24_GUIA_DE_DISENO.md` + `date-format`; Ajustes por tabs sin cambiar acciones; Habitaciones/Equipo/Reservas/Huéspedes/Limpieza/Mantenimiento/Reportes reordenados; calendario con Tabs; Recepción con Salidas de hoy, 4 StatCards, buscador en encabezado, Badge de pago y alerta sin datos con copiar enlace; sidebar persistido e IdCard; textos de plataforma a tuhotel. Verificado: 212 unitarias, E2E 13 passed/1 skipped y contra producción |
| E.70 | **Paquete 5 — panel del administrador global** | P1 | Panel `(platform)` separado con Resumen, Hoteles/detalle por tabs, Usuarios, Auditoría y Sistema; acceso solo platform-admin (404 al resto); módulos por hotel (tarea 1.6) | **Hecho (8.65, D-122)**: layout propio oscuro + selector de hotel; migración `0058` (gate en sesión/`requirePermission`/sidebar, compatible: sin configurar = todo); secciones completas con componentes del paquete 4; acciones viejas movidas sin borrar; `/admin` = Resumen. Verificado: DB módulos 5/5, typecheck/lint, 212 unitarias, E2E admin/equipo/panel y producción (404 a hotel-admin y módulo apagado 404+sin ítem) |
| E.71 | **Corrección 7 — guardas admin global y "hoy" por timezone** | P1 | Guarda 404 por página en `(platform)`, `hotelToday(timezone)` en app+SQL, rango máx. 400 días en `room_occupancy` | **Hecho (8.66, D-123)**: `requirePlatformAdminPage` en las 6 páginas + layout (antes de clientes); `hotelToday` aplicado en recepción/reportes/calendario/sitio público/reserva y `timezone` en sesión/`PublicHotel`; migración `0059` (`(now() at time zone …)::date` y tope de rango). Verificado: 215 unitarias, `npm test` DB 149, E2E admin loop 404 y producción (4 rutas 404) |
| E.72 | **Corrección — menú lateral expandido no tapa contenido** | P2 | Fijado expandido corre `<main>` a `lg:pl-64` con transición; hover temporal superpuesto con sombra; persistencia por cookie sin salto al recargar | **Hecho (8.67, D-124)**: cookie `sidebar-expanded` leída en el layout (`data-sidebar` en `.app-shell`), padding/ancho resueltos por CSS en `globals.css` solo `lg+`. E2E `sidebar.spec` a 1440 px + verificación en producción (expandir/recargar/contraer) |
| E.73 | **Paquete 8 — cuenta del huésped y Comercio (POS), sin facturación fiscal** | P1 | Consumos por reserva con saldo central; POS completo (vender/cargar, productos, ventas, cierre, ticket 58/80 mm); check-out con saldo+motivo y N° de comprobante; reportes de Comercio | **Hecho (8.68, D-125/A-31)**: migraciones `0060`–`0063` (tablas, permisos `pos.*`/`charges.*`, rol Cafetería, RPCs atómicas auditadas, `booking_balance` con consumos); módulo Comercio apagado por defecto; pantallas Comercio/ticket/detalle de cuenta; Cuenta en Recepción y Reservas; check-out con motivo auditado. Sin ARCA/facturadores ni CSV fiscal (decisión registrada). Verificado: 215 unitarias, DB 156, E2E completo 16 passed y producción (apagado por defecto) |
| E.74 | **Paquete 9 — términos y privacidad (borradores legales) + política publicada por hotel** | P1 | docs/17 y docs/23 reescritos sin datos inventados; docs/25 (encargo) y docs/26 (plantilla hotel); sistema publica `/privacidad` solo con datos legales completos | **Hecho (8.69, D-126)**: términos con módulos actuales, roles responsable/encargado, cobros sin intermediación, texto fiscal completo, IA, titularidad (Leonel López) y Anexo A con pendientes (incl. facturación del hotel fuera de alcance); política tuhotel (cuentas del panel) con proveedores y cookies; encargo art. 25 y plantilla por hotel con minimización. Sistema: mig. `0064`, Ajustes → Datos legales con alerta, ruta `/h/{slug}/privacidad` ES/EN (404 si faltan), links en pie/reserva/check-in, avisos fiscales. Verificado: 215 unitarias, DB 159, E2E 18 passed y producción. Pendientes legales reales: revisión de abogado y todos los [pendiente: …] del Anexo A |
| E.75 | **Categorías predefinidas de Comercio + filtro de venta** | P2 | Categorías administrables por hotel (no texto libre), selector al cargar productos y filtro por categoría al vender; ayuda visible del campo Orden | **Hecho (8.70, D-127)**: migración `0065` (`pos_categories` con siembra), gestión en Productos (alta/baja con guarda de uso), selector en el alta y filtro en la pantalla de venta. Verificado: DB 3/3, typecheck/lint, E2E Comercio y producción |
| E.76 | **Comercio en pestañas Vender / Productos** | P2 | Venta separada de la gestión: tab Vender solo opera (vender, ventas del día, cierre); tab Productos carga productos, puntos y categorías | **Hecho (8.71, D-128)**: tabs por URL `?tab=vender|productos` con el componente del paquete 4. Verificado: E2E Comercio (navegación entre tabs en el flujo) y producción. Solo con `pos.manage`: la pestaña Productos no se muestra a quien no lo tiene y RLS/servidor lo bloquean (8.72, D-129, prueba DB Cafetería) |
| E.77 | **Membresías multi-rol** | P1 | Un usuario puede tener varios roles por hotel (p. ej. Recepción + Cafetería), asignados por el admin del hotel | **Hecho (8.73, D-130)**: migración `0066` (`membership_roles`, permisos por unión en `has_permission`/sesión, RPC auditada), alta con varios roles y edición por checkboxes en Equipo y en Usuarios global. Verificado: DB 5/5, E2E admin/equipo/panel y producción (segundo rol asignado, persistido y retirado). Rol maestro: tildar Administrador marca y bloquea todos los demás en la asignación (8.74, D-131) |
| E.78 | **Huéspedes: sin duplicados por email + expediente con historial** | P1 | Un huésped por email y hotel (las reservas reutilizan la ficha); cada ficha abre su expediente con pestañas Datos / Historial de estadías | **Hecho (8.75, D-132)**: migración `0067` (fusión de duplicados existentes, índice único por email normalizado, reuso en `create_web_booking` sin pisar datos y en `create_booking` completando teléfono, RPC `merge_guests` auditada), expediente con tabs y conteo de visitas en la lista. Verificado: DB dedup 6/6 + suites completas (174 DB, 215 unitarias), E2E `guests.spec.ts` y producción (las 7 fichas "Leonel Lopez" del demo quedaron en 1 con sus 6 reservas) |
| E.79 | **Pop-up de posible duplicado (mismo nombre/teléfono, otro email)** | P1 | Al crear reserva de panel o huésped manual, si el nombre/teléfono coincide con una ficha de otro email, avisar antes de duplicar y preguntar si cambió los datos | **Hecho (8.76, D-133)**: detector `guest-duplicate` (nombre sin acentos/mayúsculas, teléfono por dígitos), pop-up `DuplicateGuestDialog` con la ficha detectada; opciones usar la existente (con actualización de email/teléfono en reservas) o crear nueva conservando lo cargado; sin aviso en la web pública. Verificado: unitarias 222 (7 nuevas del detector), E2E `guests.spec.ts` (alta y reserva) y producción (Leonel Lopez con email distinto dispara el aviso, sin crear nada) |
| E.80 | **Workers Paid: subsanar el Error 1102 (límite de CPU del plan gratuito)** | P1 | Pasar la cuenta a Workers Paid (USD 5/mes) y aplicar `limits.cpu_ms=60000` para que las requests SSR normales no superen el techo | **Hecho (8.79, D-134)**: suscripción contratada por el responsable (2026-12-11); desplegado con `cpu_ms=60000` (Version ID `3d78d46e-…`) y verificado: login/sitio demo/portada en 200 sostenido, `wrangler tail` sin `Exceeded CPU Limit` (rutas en Ok) y login real + panel Habitaciones OK en navegador. El 1102 por CPU quedó subsanado; el límite por request no se acumula con el tráfico |
| E.81 | **Cargos a habitación con confirmación de adulto (configurable por hotel)** | P1 | Que un menor no pueda pedir solo a la habitación: el hotel elige si exige que un adulto responsable autorice cada cargo | **Hecho (8.80, D-135)**: migración `0068` (`pos_charge_requires_adult` + `set_hotel_pos_config`; `create_pos_sale`/`add_booking_charge` exigen `p_adult_confirmed` si está activa, auditado), Ajustes → Cobros para activarla, checkbox en Comercio y en Recepción. Default apagado (comportamiento actual). Verificado: DB POS ampliada, typecheck/lint, E2E Comercio y producción (activada solo para la prueba, checkbox visible, y restaurada) |
| E.82 | **Buscador de huésped en casa en Comercio (por habitación)** | P1 | En hoteles con muchas habitaciones, encontrar el huésped en el desplegable al cargar a la habitación es lento: poder escribir el número | **Hecho (8.81, D-136)**: el desplegable pasa a buscador con lista (filtra por habitación/nombre/código, sin acentos; habitación primero; hasta 8 opciones) y escribir invalida la selección hasta elegir una fila. Verificado: typecheck/lint/build, E2E Comercio escribiendo el n.º de habitación, y producción (buscador presente con su placeholder; demo restaurado) |
| E.83 | **Búsqueda de productos en la venta del POS** | P1 | Con muchos consumibles, encontrar un producto en la grilla es lento: agregar búsqueda por nombre combinada con punto de venta y categoría | **Hecho (8.82, D-137)**: campo «Buscar producto» en `SellPanel` (nombre o categoría, sin acentos/mayúsculas), conteo de coincidencias, botón de limpiar y aviso sin resultados. Verificado: typecheck/lint/build, E2E Comercio (filtra medialuna y limpia) y producción (buscador presente, aviso sin coincidencias, limpiar OK; demo restaurado) |
| E.84 | **Ticket con habitación + buscador en Ventas del día** | P1 | El ticket de un cargo no decía la habitación (rol solo-Comercio no lee la reserva por RLS) y encontrar un ticket viejo para anularlo en la lista del día era recorriendo todo | **Hecho (8.83, D-138)**: migración `0069` guarda en la venta código/ambiente/apellido (con backfill) y el ticket los muestra siempre; lista con buscador por apellido/habitación/código sobre las ventas de hoy (badge con habitación y apellido; cierre sin filtrar). Verificado: DB POS 9/9 (foto en la venta), typecheck/lint, E2E Comercio (ticket con habitación y búsqueda por apellido) y producción (buscador presente; demo restaurado) |
| E.85 | **Cierre del día: impresión limpia, columna y suma por medios seleccionados** | P1 | «Imprimir cierre» imprimía toda la página del navegador; los medios de pago iban uno al lado del otro y no se podía sumar un subconjunto (ej. tarjeta + QR + cargado) | **Hecho (8.84, D-139)**: componente `CierreDia` cliente con filas en columna y checkboxes por medio, presets Todos/Tarjetas/Cargados, total en vivo de lo seleccionado, anulaciones informativas aparte, y CSS de impresión que deja solo el resumen (encabezado, fecha, filas, total y firma). Verificado: typecheck/lint/build, E2E Comercio (destildar/recuperar total y la vista print oculta el resto) y producción (misma comprobación) |
| E.86 | **Botón «Abrir venta»: pestaña solo para vender a pantalla completa** | P1 | Vender desde el panel completo (menú, ventas del día, cierre) distrae: poder abrir una pestaña limpia, solo para vender, y ponerla en pantalla completa | **Hecho (8.85, D-140)**: botón «Abrir venta» en Comercio → Vender que abre `/comercio/vender` en pestaña nueva (grupo `(pos)` sin menú lateral), solo con la pantalla de venta (`SellPanel`), botón de pantalla completa del navegador y vuelta a Comercio; mismos permisos/módulo y misma venta/ticket de siempre. Verificado: typecheck/lint/build, E2E Comercio (popup sin menú, buscador visible, botón de pantalla completa) y producción (misma comprobación; demo restaurado). Ajuste 8.88: más margen en la vista a pantalla completa (padding del contenedor a 40 px arriba y 56 px a los lados en pantallas grandes; medido en producción a 1920×1080: título a 216 px del borde izquierdo y 40 px del superior) |
| E.87 | **Cantidad borrador + «Añadir» y lista del pedido editable** | P1 | Con −/+ directo todo se sumaba al instante y un toque de más/de menos pasaba a la venta: fijar la cantidad en la tarjeta, agregar con «Añadir» y corregir/quitar desde la lista | **Hecho (8.86, D-141)**: en `SellPanel`, −/+ eligen cantidad borrador por tarjeta, «Añadir» (deshabilitado en 0, suma si ya estaba, aviso «En el pedido: N») crea la lista, y cada línea del pedido se ajusta con −/+ o se elimina con × antes de confirmar. Verificado: typecheck/lint/build, E2E Comercio (agregar, eliminar línea y re-agregar) y producción en la pantalla solo-venta (agregar y eliminar sin confirmar; demo restaurado). Ajuste 8.87: «Añadir» dejó de ocupar todo el ancho de la tarjeta; va en la fila de −/cantidad/+ con el ancho de su texto (76 px medido en producción sobre tarjeta de 280 px), manteniendo 44 px de alto táctil y la misma visibilidad de controles |
| E.88 | **PIN de cargo por estadía para cargar a la habitación (antifraude telefónico)** | P1 | Con solo el apellido, cualquiera que lo supiera (ej. la habitación de al lado) podía cargar consumos por teléfono a nombre de otra habitación | **Hecho (8.89, D-142)**: migración `0070` (PIN de 6 dígitos hasheado al check-in por ambas vías, `issue_charge_pin` con reemisión, `pos_charge_requires_pin` en Ajustes→Cobros, verificación en `create_pos_sale` y `add_booking_charge`), campo PIN en Comercio/solo-venta y en el cargo manual de Recepción, tarjeta imprimible al check-in/reemisión. Verificado: DB POS+reservas 31/31, typecheck/lint, E2E Comercio/panel y producción punta a punta (emitir → UI con campo → sin PIN rechazado → con PIN carga y se anula; demo restaurado) |
| E.89 | **Recepción con refresco automático y «Llegaron todos»** | P1 | La página de Recepción no se enteraba sola de una llegada/check-in nuevo (había que recargar) y marcar a cada declarado era de a uno | **Hecho (8.90, D-143)**: `AutoRefresh` cada 15 s (visible y sin foco en inputs) y acción `markAllGuestsArrived` con botón por reserva declarada (emite el PIN en la primera llegada, como el individual). Verificado: typecheck/lint/build, E2E nuevo `reception.spec.ts` (marca 3/3 con tarjeta de código y segunda reserva aparece sola) y producción (misma comprobación punta a punta; datos de prueba eliminados) |
| E.90 | **Recepción en pestañas (Llegadas / Salidas / En casa) y PIN también desde Reservas** | P1 | Las tres listas seguidas obligaban a scrollear mucho en recepción; además, un check-in hecho desde Reservas no mostraba el PIN de cargos | **Hecho (8.91, D-144)**: pestañas por URL con conteos (una lista por vez, búsqueda siempre visible, pestaña conservada tras las acciones: check-in→En casa, check-out→Salidas) y `checkInBooking` de Reservas capturando el PIN y redirigiendo a Recepción con la tarjeta. Verificado: typecheck/lint/build, E2E `reception.spec.ts` ampliado (pestañas + check-in desde Reservas con tarjeta) y producción (tab salidas sin sección de llegadas; check-in desde Reservas con tarjeta en tab en-casa; datos de prueba eliminados) |
| E.91 | **Escaneo del pase con la cámara del celular, sin abrir el panel en el teléfono** | P1 | Recepción trabaja en PC: escanear el QR del huésped debería abrir su reserva en la PC usando solo la cámara del celular, sin cargar todo el sistema en el teléfono/tablet | **Hecho (8.92, D-145)**: migración `0071` (tabla de sesiones de 5 min con RLS por hotel/operación + RPC token→código), botón «Escanear con celular» en Recepción con QR de sesión y consulta cada 2 s, página liviana de cámara en el celular (`jsQR`, resolviendo pase/código en servidor) que envía el código a la PC. Verificado: unitarias del parser 4/4, DB `scan_sessions` 2/2, typecheck/lint/build, E2E Recepción (QR de sesión en la PC) y producción punta a punta con dos contextos (PC crea sesión → celular abre solo la cámara sin menú → código enviado → la PC abre la reserva sola; datos de prueba eliminados) |
| E.92 | **Recepción móvil: escaneo y check-in rápido desde el celular** | P1 | Para hoteles que atienden con el celular: validar una llegada sin abrir el panel de escritorio en el teléfono | **Hecho (8.93, D-146)**: ruta liviana `/reception/movil` (grupo `(pos)` sin menú) con escáner directo (pase/código, `resolveScannedBookingCode`), búsqueda manual, tarjeta de reserva con personas declaradas, «Llegaron todos»/individual, check-in sin declarados y tarjeta del PIN en la misma pantalla; las acciones de Recepción vuelven a la vista móvil si el formulario trae `returnTo=movil`. Entrada desde Recepción de escritorio («Recepción móvil», pestaña nueva). El puente PC↔celular de D-145 queda como está. Verificado: typecheck/lint/build, E2E Recepción ampliado (flujo móvil completo con PIN) y producción con viewport de teléfono (misma comprobación; datos de prueba eliminados) |
| E.93 | **Corrección 10: PIN endurecido, check-out con saldo en la base y rol Administrador protegido** | P0 | (1) El hash del PIN era legible por quien tuviera SELECT en bookings y no había límite de intentos; (2) el control de saldo al hacer check-out vivía solo en la acción de Recepción; (3) cualquier staff.manage podía asignar/quitar el rol Administrador del hotel | **Hecho (8.94, D-147)**: migraciones `0072`+`0073` —`gen_random_bytes`, SELECT por columnas sin `charge_pin_hash` (y lista de Reservas sin `*`), contadores/bloqueo a los 5 fallos con auditoría y centinelas, badge «Código bloqueado», `check_out_booking(p_balance_reason)` con auditoría única en la base, guarda en `set_membership_roles` (+ casilla deshabilitada en Equipo y guarda en el alta)— y acción de Recepción delegando el motivo a la RPC. Verificado: suites completas (226 unitarias, 182 DB), typecheck/lint/build, E2E Comercio/Recepción/Equipo/Admin y producción punta a punta (hash ilegible, 5 fallos→bloqueo→badge→reemisión→cargo OK; check-out sin motivo rechazado y con motivo OK; demo restaurado) |
| E.94 | **Paquete 10 — Comodidad para el personal** | P1 | Calendario sin atajos para crear reservas, sin buscador global, sin atajo al huésped recurrente, sin canal entre turnos y sin PWA instalable | **Hecho (8.95, D-148)**: clic/arrastre en celdas libres del calendario que precargan la reserva nueva (solo con `bookings.create`); buscador global (lupa + Ctrl/Cmd+K, servidor, por permisos, teclado) de reservas/huéspedes/habitaciones; sugerencia de huésped recurrente por email/documento al crear la reserva (completa y vincula la ficha; el documento nuevo se guarda en la ficha) y badge «Recurrente» en Recepción y Reservas; libro de novedades `shift_notes` (mig. 0074, permisos `notes.*` a recepción/administración, pantalla con pendientes primero y filtro por día, alerta en Recepción y campana en vivo); PWA (manifest tuhotel standalone, íconos provisorios, SW solo estáticos + `/offline`, CSP `worker-src`/`manifest-src 'self'` y cámara `(self)`). Verificado: unitarias 227, DB `shift_notes` 4/4 dentro de la suite, typecheck/lint/build, E2E Calendario/Recepción/Huéspedes/Panel y producción (clic en calendario, sugerencia, Ctrl+K, novedad→alerta→resuelta, manifest/SW/CSP) |
| E.96 | **Paquete 11 — Huésped y dueño** | P1 | Sin portal del huésped, sin pedido de reseña, sin indicadores para el dueño y sin seña online configurable | **Hecho (8.96, D-149)**: migraciones `0075`+`0076` —portal por token con wifi solo en estadía, vencimiento a los 7 días y consumos/saldo sin documentos; reseña por WhatsApp registrada una sola vez con `do_not_contact` y email preparado/apagado (`pending_review_email_bookings`); `owner_metrics` en SQL con comparación anual, tarjetas/gráficos en Reportes y CSV—; seña web con foto en la reserva, cobro y validación contra la seña, desglose visible antes de pagar. Verificado: suites completas (227 unitarias, 190 DB), typecheck/lint/build, E2E público/panel/huéspedes y producción (portal con wifi/consumo, vencido no encontrado, indicadores, seña 30% = 30.000 de 100.000 y reseña registrada; demo restaurado) |
| E.98 | **Paquete 13 — Módulo Agenda con portal de editores aislado** | P1 | Sin agenda de eventos de la ciudad visible en los sitios de los hoteles ni forma de publicar destacando pagos | **Hecho (8.98, D-151…D-155)**: A) tipos de cuenta con exclusión en la base, portal `(editor)` y 404 cruzados (mig. 0077). B) Modelo de eventos/ocurrencias/fotos, flujo municipal directo y privado con revisión, portal completo y `/admin/agenda` (mig. 0078). C) Público por secciones, detalle, kiosco con QR y reset de 60 s, panel con destacados/QR/stats y PWA solo-agenda (mig. 0079). D) Pagos de anunciantes con cuenta MP de plataforma separada: precios versionados, órdenes 48 h, webhook con firma obligatoria y confirmación idempotente, comprobante no fiscal (mig. 0080–0083). E) Estadísticas del editor sin hoteles (RPC sin `hotel_id`, mig. 0084), documentos `docs/17` §20, `docs/23` §3 bis y `docs/27` nuevo. Verificado: unitarias 232, DB **222**, E2E agenda completo (editor, flujos, público/kiosco, pagos 401, estadísticas) y producción (Version `5a2ec617-…`: login de editor, 404 cruzados, agenda apagada 404). **Pendiente operativo**: cargar `PLATFORM_MP_*` del titular como secrets del Worker y el sandbox completo de punta a punta (como E.61); precios de venta `[pendiente]` en `docs/27` |
| E.97 | **Paquete 12 — Búsqueda y filtros en todo el sistema** | P1 | Desplegables nativos y listados sin filtro/paginación obligaban a scrollear y escribir en formularios viejos | **Hecho (8.97, D-150)**: componentes `SearchSelect` (local/remoto, accesible, input oculto) y `ListToolbar` (URL + debounce + paginación) con regla obligatoria en la guía; calendario con clic/arrastre en celdas libres, buscador de filas y «solo disponibles» (borde de reserva diferido en E.95); selects de datos crecientes migrados (tabla en D-150) y listados con toolbar/servidor en Reservas, Huéspedes, Habitaciones, Mantenimiento, Limpieza, Ventas del día, Productos, Novedades, Auditoría, Hoteles y Usuarios. Verificado: unitarias 227 (filtro/teclado/oculto), typecheck/lint/build, E2E Calendario con 80 habitaciones (la «47» en calendario y reserva nueva), Recepción (Ctrl+K y filtros persistentes), Comercio y Huéspedes, y producción (Ctrl+K, persistencia, buscador de habitación, novedades) |
| E.95 | **Arrastrar el borde de una reserva para extenderla** | P2 | En el calendario, arrastrar el borde de una reserva existente para extenderla sin pasar por la reserva nueva | **Hecho (Paquete 16, D-167)**: RPC `move_booking_room` (mig. 0101) reutilizando reglas de estadía y precio efectivo vigentes, con guarda de confirmación si hay pagos y cambia el precio, restricción de no superposición como validación final y auditoría antes/después. Arrastrar la barra mueve fecha/habitación y los bordes cambian entrada/salida (verde/rojo durante el arrastre, confirmación con diferencia de precio, toast con Deshacer 10 s y formulario en el panel para celular). Verificado: `tests/db/move_booking` (superposición, precio con pagos, permiso denegado, auditoría) y E2E `calendar-move` (mover a otra habitación con confirmación extra por pago, soltar en ocupada no hace nada, deshacer restaura) |
| E.99 | **Paquete 16 — Calendario mensual por defecto y detalle rápido** | P1 | La grilla abría en 14 días y cada ajuste de una reserva obligaba a abrir la ficha | **Hecho (8.100, D-167)**: modo Mes predeterminado al abrir (día 1 a fin de mes, título tipo «Diciembre 2026», Mes anterior/Hoy/Mes siguiente), pestañas «Todas las habitaciones»/«Una habitación», encabezado de dos líneas (inicial + número) con hoy resaltado, fines de semana sombreados, separación entre semanas, celdas compactas ≥32 px, grilla a todo el ancho con scroll horizontal y fila «Ocupadas» por día; clic en una barra abre el detalle rápido lateral sin navegar, con acciones según permisos. Verificado: E2E `calendar-move` (mes completo por defecto con las columnas del mes, navegación de meses, pestañas y ocupadas) |
| E.100 | **Editor: enlaces en objetos, menú editable y lienzo tipo Figma** | P1 | Solo los botones enlazaban; el menú mostraba todas las páginas sin control; mover/zoom/redimensionar poco ágil | **Hecho y publicado (D-169)**: tsc, lint, 259 unitarias y E2E completos OK; PR #1 mergeado (`6a29e01`) y publicado (versión `e2b5205e`, 8.103). La vista de páginas con flechas sigue en E.102 |
| E.101 | **Acentos rotos en el admin global** | P1 | «AuditorÃ­a» y «ElegÃ­ un hotelâ€¦» en el menú lateral | **Hecho (D-170)**: texto corregido + test anti-mojibake |
| E.102 | **Paquete 17 — Vista general de páginas del editor** | P1 | El editor muestra una página por vez; no se ven los vínculos entre páginas ni se avisa de vínculos rotos | **En curso**. Paso 1 hecho en rama `paquete-17-board-vinculos` (8.104, D-173): `board` en modelo/esquema, `website-links.ts` y `website-board.ts` con pruebas (281 unitarias). Paso 2 (A1–A2, D-175, 8.108) mergeado en `master` (PR #8, junto con la Fase A del Paquete 19): modo Páginas con miniaturas, pan/zoom y mover marcos. Faltan: paso 3 flechas y crear vínculos arrastrando (A3–A4); paso 4 «Revisar vínculos», borrar página con vínculos entrantes y aviso al publicar (A6 en la interfaz, A5); paso 5 E2E (A8) |
| E.103 | **Paquete 18 — Identidad visual tuhotel aplicada** | P1 | El panel mostraba «tuhotel» como texto suelto, con íconos PWA y favicon provisorios | **Hecho en rama `paquete-18-identidad` (8.105, D-172)**: `BrandLogo` (Quicksand 700) en portada, login, barras del panel/admin/Agenda; favicon `.ico` (16/32/48) + `icon.svg`; íconos 192/512, apple-touch y maskable con `scripts/brand-icons.ts`; manifest arena/laguna; acento 600 `#C8932F`, 700 `#8A6520` (AA); badge admin dorado claro con tinta. Verificado: tsc, lint, 264 unitarias (5 nuevas de `BrandLogo`). E2E en staging 38 OK / 1 omitida (recepción, sin credenciales de ese rol), incluidas la nueva de identidad y la de Agenda con el logo. Mergeado (PR #6) y **publicado** (versión `b6dd70d0`, 8.107) |
| E.104 | **Paquete 19 — Rediseño del editor** | P1 | El editor convivía con el menú del panel, tenía una barra cargada, guardado manual y un cartel fijo de ayuda | **Hecho (4 fases en `master`)**. Fase A (8.109, D-176): pantalla completa, barra superior, guardado automático, riel, barra flotante y barrita; PR #11, **publicada** (versión `22182e83`, 8.110). Fase B (8.111, D-177): panel por tipo, recorte/esquinas, aspecto de botón y descripción obligatoria; PR #13. Fase C (8.112, D-178): primer arranque y 8 secciones listas; PR #18. Fase D (8.116, D-180): orden y ocultar en celular, editor en el teléfono; PR #19. Las Fases B, C y D quedaron **publicadas** el 12/12/2026 (versión `856b91f8`, 8.126). Seguimiento nocturno del 12/12 (D-181): B1 E2E de punta a punta (E.108, PR #20), B5 color de letra (E.109, PR #21), B6 primario en el lienzo (E.110). Pendientes con decisión del responsable: B2 (descripción obligatoria en carruseles), B4 («Rectas» en celular) y B3 (relevar borradores sin descripción antes de publicar la Fase B). |
| E.105 | **Widget público: rótulo de cantidad de habitaciones** | P2 | El `<select name="rooms">` (1/2/3) no tenía etiqueta visible ni `aria-label`; podía confundirse con cantidad de personas | **Hecho en rama `muse-rotulo-habitaciones` (8.113)**: etiqueta visible «Habitaciones» + `aria-label="Cantidad de habitaciones"` en `site-block.tsx`. typecheck/lint/test (317+250) OK. Pendiente revisión de PR; no publicado ni desplegado; E2E antes de merge según `CLAUDE.md` |
| E.106 | **Búsqueda ILIKE: guion bajo literal** | P2 | `sanitizeIlike` eliminaba `_`, por lo que `pos_sale` buscaba `possale` y devolvía 0 en Auditoría | **Hecho en rama `muse-busqueda-guion-bajo` (8.114)**: `_` conservado escapado (`\_`), `%`/`\` neutralizados y pruebas unitarias. typecheck/lint/test (319+250) OK. Pendiente revisión de PR; no publicado ni desplegado; E2E antes de merge según `CLAUDE.md` |
| E.107 | **Portal del huésped visible desde el panel** | P2 | `/mi-estadia/{token}` existía pero no había ningún botón en el panel que llevara a él | **Hecho en rama `muse-enlaces-mi-estadia` (8.115)**: “Copiar enlace de Mi estadía” y “Ver como huésped” junto al check-in en Recepción y en el detalle de cuenta (solo con token), más línea explicativa en Configuración. typecheck/lint/test (319+250) OK. Pendiente revisión de PR; no publicado ni desplegado; E2E antes de merge según `CLAUDE.md` |
| E.108 | **B1 — E2E de punta a punta de la Fase B** | P2 | La E2E de la Fase B no cubría recorte, esquinas, aspectos Lleno/Texto ni su efecto en el sitio público (`DATOS_PARA_CLAUDE_v2` B1) | **Hecho en rama `noche-b1-e2e-fase-b`** (8.117): E2E nueva con sitio de prueba fijo. |
| E.109 | **B5 — «Color de la letra» en botones Borde/Texto** | P3 | En Borde/Texto la letra usa el color del botón (`buttonPaint`) y el campo «Color de la letra» no tenía efecto (`DATOS_PARA_CLAUDE_v2` B5) | **Hecho en rama `noche-b5-color-letra`** (8.118): el campo solo aparece con «Lleno»; en Borde/Texto se aclara qué color manda. |
| E.110 | **B6 — Lienzo con el color principal del tema** | P3 | En el lienzo los botones sin color propio usaban un verde fijo (`#134e48`) y en el sitio público el color principal del tema (`DATOS_PARA_CLAUDE_v2` B6) | **Hecho en rama `noche-b6-primario-lienzo`** (8.119): `CanvasEditor` recibe `primaryColor`; los botones nuevos ya no fijan color y siguen el tema. |
| E.111 | **B7 — Registros con el estado real** | P3 | BACKLOG E.104 y el traspaso no reflejaban qué estaba mergeado y publicado (`DATOS_PARA_CLAUDE_v2` B7) | **Hecho en rama `noche-b7-registros`** (8.120). |
| E.112 | **H3 — Mensajes de create_booking con código de habitación y UTF-8** | P2 | Al rechazar una reserva por bloqueo o superposición, el mensaje mostraba el UUID de la habitación y acentos rotos (`DATOS_PARA_CLAUDE_v2` H3) | **Hecho en rama `noche-h3-mensajes-reserva`** (8.121): migración nueva `0102_create_booking_messages.sql`, probada solo en la base local efímera. **Aplicada el 12/12/2026** en la base compartida por staging y producción, por pedido del responsable (8.125). |
| E.113 | **H16 — Nueva reserva: habitaciones ocupadas o bloqueadas** | P1 | Con fechas elegidas, las habitaciones ocupadas o bloqueadas seguían seleccionables y el rechazo llegaba recién al guardar (`DATOS_PARA_CLAUDE_v2` H16) | **Hecho en rama `noche-h16-disponibilidad`** (8.122): se deshabilitan con el motivo, se destildan al cambiar las fechas; la base sigue validando al guardar. Mantenimiento fuera de servicio (H14) queda para cuando exista. |
| E.114 | **H22 — Código a mano en la pantalla de escaneo** | P2 | La sesión de escaneo PC↔celular solo ofrecía la cámara; si fallaba no había respaldo en esa pantalla (`DATOS_PARA_CLAUDE_v2` H22) | **Hecho en rama `noche-h22-codigo-manual`** (8.123): formulario «¿No anda la cámara? Escribí el código de la reserva» que envía el código a la PC por la misma sesión. |
| E.115 | **Anti-spam de estadísticas de Agenda** | P1 | En producción el límite en memoria no se compartía entre instancias (200 visitas en paralelo de un dispositivo sumaron 32 vistas) y `record_agenda_stat` aceptaba llamadas directas con la clave pública, sin límite. La IP salía de `x-forwarded-for` | **Hecho y publicado** (8.127, D-183, PR #30): migración 0103 aplicada en la base compartida, endpoint nuevo y E2E 48 OK. |
| E.116 | **Plan 12/12, paso 0 — Limpieza de datos E2E/QA** | P2 | Restos de pruebas ensucian Agenda pública, Recepción, Reportes y Mantenimiento (H8, H14, H15, C3) | Pendiente: listar → OK del responsable → cancelar/dar de baja; las pruebas limpian siempre lo suyo (D-192). |
| E.117 | **Plan 12/12, paso 1 — Editor y CSP** | P2 | B2, B4, radio de botones viejos, C4 | Pendiente (D-184). |
| E.118 | **Plan 12/12, paso 2 — Pendientes web: vencimiento y límite** | P1 | Pendientes sin seña retienen habitaciones; formulario público sin freno (I2.1) | Pendiente (D-185). |
| E.119 | **Plan 12/12, paso 3 — Alta de hotel y primer ingreso del dueño** | P1 | El alta no pide ubicación ni contacto y el dueño entra a un panel vacío | Pendiente (D-191). Posición en el orden propuesta, a confirmar. |
| E.120 | **Plan 12/12, paso 4 — Mantenimiento fuera de servicio** | P1 | H14 | Pendiente (D-187). |
| E.121 | **Plan 12/12, paso 5 — Pase de check-in con QR, PDF y envío** | P1 | C1, D, H1, H6 | Pendiente (D-186). Email real bloqueado por E.62. |
| E.122 | **Plan 12/12, paso 6 — Traslado por tramos** | P1 | H18, H21 | Pendiente (D-188). |
| E.123 | **Plan 12/12, paso 7 — Cargos primera etapa y apellido** | P1 | H11, H17, H19, H7 | Pendiente (D-189). |
| E.124 | **Plan 12/12, paso 8 — Recepción: no-show, limpieza, daños** | P2 | H20 | Pendiente (D-190). |
| E.125 | **Plan 12/12, paso 9 — Portal del editor de Agenda** | P3 | H23 | Pendiente (D-192). API oficial de WhatsApp: más adelante (D-186). |

Correcciones del editor:

| # | Hallazgo | Estado |
|---|---|---|
| E.9 | "Publicar cambios" publica el borrador guardado, no el estado en pantalla | **Corregido y verificado en vivo** (prueba reversible) |
| E.10 | Aviso `Date.now()` al prerenderizar el layout | **Corregido**: `connection()` en `getSession()`; sin avisos en `/website` y `/calendar` |
| E.12 | Las guías inteligentes no ajustaban nunca (`Math.abs(diff) < Math.abs(bestDx)` con `bestDx = 0`) | **Corregido y verificado**: ahora ajusta a otros objetos, al centro y a las guías manuales |

## Etapas posteriores

8 · Piloto y producción · Transversal · Channel Manager y agenda turística (sujetos a autorización y
presupuesto). **Plan redactado y alineado con D-055…D-077** en `docs/12_PLAN_ETAPA_8_PILOTO.md`.
El responsable autorizó el avance **solo en modo local** (D-055) y aprobó el **cierre de la Etapa 8
local** (D-061). Evidencia en `docs/14_CHECKLIST_ETAPA_8_LOCAL.md` y
`docs/15_REVISION_SEGURIDAD_LOCAL_8_6.md`: env OK, flags simulados, sin secretos versionados.
Estado actual: 38 migraciones, `/api/health` 200, sin hallazgos críticos/altos y P0 de la auditoría
8.16 cerrado; P1.1/P1.2/P1.3, el aviso por email desde el lienzo y el P2 (S-08…S-11 + B1-B6) también.
Verificación: `tsc`, lint, 38 archivos / 257 pruebas, build y 7/7 E2E.

**Estado final local (E.24–E.29):** revisión 8.6 ejecutada; M-01 (MIME en upload), M-02 (esquema del
lienzo), cabeceras HTTP, nombre seguro de exportación e IP antiabuso de confianza aplicados y
verificados. Sin HMAC de IP, fail-closed ni rate-limit en borde; QR 2FA aceptado por origen confiable.

**Bloqueado:** publicación/despliegue, pagos reales, envíos reales, dominios, monitoreo, CI remoto y la
verificación en plataforma de `TRUSTED_IP_HEADER`; requieren autorización tarea por tarea (D-055).

**Decisiones de producto cerradas el 29/11/2026** (D-062…D-070): Mercado Pago sandbox, Resend sin
WhatsApp, Netlify con subdominio gratuito, staging con datos ficticios, sin migración, Sentry después,
GitHub Actions en repo privado y borrador local de términos y manual. El monto mensual lo define cada
hotel (D-071), sin valor global pendiente. Ninguna decisión autoriza su ejecución.

**D-08-09 ejecutado en local (8.15):** borradores en `docs/17_TERMINOS_BORRADOR.md` y `docs/18_MANUAL_USO.md`; pendientes de revisión, sin envío ni firma.

**Auditoría general ejecutada (8.16):** informe en `docs/19_AUDITORIA_GENERAL.md`. Sin críticos; 6 riesgos altos y 5 medios/bajos en seguridad, 3/9/6 hallazgos documentales y 3/7/5 de QA. Bloque P0 autorizado por el responsable (D-072).

**P0 de seguridad (8.17–8.19):** S-01…S-04 resueltos con migración `0037`; S-05/S-06 con 2FA obligatoria para administradores y reautenticación al desactivar (alcance local luego desactivado por D-080); S-07 con rango máximo de 366 días en RPC, API y pantalla (migración `0038`, D-074). `npm test`: 27 archivos / 175 pruebas; `tsc`, lint, build y E2E 5/5 OK.

**Alineación documental (8.20):** `README.md` y `docs/12_PLAN_ETAPA_8_PILOTO.md` alineados con D-055…D-074; el piloto y la producción siguen bloqueados hasta autorización explícita tarea por tarea.

**Base de pruebas reproducible (8.21 · P1.2):** Vitest separado en unitarias y base; PostgreSQL efímero con puerto libre (`TEST_PG_PORT` opcional); `test:e2e` encadena build, exige entorno/seed y no reutiliza servidor viejo. `tsc`, lint, 27 archivos / 175 pruebas y E2E 5/5 OK.

**Cobertura y E2E del editor (8.22 · P1.1):** lógica pura extraída a `editor-history.ts` y `canvas-geometry.ts`; `test:coverage` con umbrales sobre esos módulos (100% líneas/funciones, 95% ramas); E2E de guardar/publicar, undo/redo, bloqueo, nodos y render público, con restauración automática del sitio demo. `tsc`, lint, 31 archivos / 207 pruebas y E2E 6/6 OK.

**Alcance del editor y checklist (8.23 · P1.3):** D-076 registra formalmente el reemplazo de bloques pre-armados por el lienzo único, con su impacto (texto por idioma, widget bilingüe, migración `0026` histórica) y detecta que el aviso por email aún busca el bloque `contact` legado. `docs/14` quedó actualizado a 38 migraciones, 31 archivos / 207 pruebas, cobertura del editor y E2E 6/6 con puerto configurable.

**Aviso por email desde el lienzo (8.24 · D-077):** `src/lib/website-contact.ts` extrae el primer email válido de los objetos de texto publicados; no usa el bloque `contact` legado. Sin email no hay aviso y la reserva sigue. 5 unitarias nuevas (caso normal, bloque legado y contenido malformado), `npm test` 32 archivos / 212 pruebas y E2E 6/6 OK; verificado además contra el contenido publicado del hotel demo.

**Bloque P2 cerrado (8.25 · D-078):** S-08 valida el `slug` antes de redirigir; S-09 mueve el guard de `/api/upload` antes de validar la imagen; S-10 escapa UID y normaliza CR/LF en iCal; S-11 añade aviso opcional de `TRUSTED_IP_HEADER` en `env:check`. Saneamiento B1-B6 aplicado en `docs/01`, `04`, `05`, `06`, `09`, `10`, `11`, `12`, `15` y `17`. 8 unitarias nuevas; `npm test` 35 archivos / 220 pruebas, `tsc`, lint, build y E2E 6/6 OK. Sin despliegue ni envíos reales.

**QA baja cerrada (8.26 · D-079):** `check-env` comprueba el `role` de los JWT legacy para no confundir clave pública y de servicio; E2E de hotel no publicado exige el encabezado 404; contraseña demo marcada como ficticia en los scripts. 3 unitarias nuevas; `npm test` 36 archivos / 223 pruebas, `tsc`, lint, build y E2E 6/6 OK. Queda CI remoto, que requiere repositorio autorizado.

**2FA desactivada en local (8.27 · D-080):** ningún rol es redirigido a `/mfa` ni a enrolamiento; `/account/security` sigue ofreciendo TOTP como opción. La lógica de obligatoriedad permanece detrás de `MFA_ENFORCEMENT_ENABLED` para reactivarla en producción. E2E y smoke actualizados; 2 unitarias nuevas, `npm test` 36 archivos / 225 pruebas, `tsc`, lint, build y E2E 6/6 OK.

**Plantillas de página completa (8.28 · D-081):** las 4 plantillas del editor ahora incluyen hero, bienvenida/historia, habitaciones o servicios, detalles/experiencias, reserva con contacto y pie. Se mantiene el lienzo único y las fotos ficticias. Test nuevo verifica ids únicos, altura, imágenes, reserva, contacto y límites del lienzo. `npm test` 36 archivos / 226 pruebas, `tsc`, lint, build y E2E 6/6 OK.

**Carrusel opcional y GIF (8.29 · D-082):** el editor agrega un objeto de carrusel manual (1–12 fotos, flechas y puntos, sin autoplay) con edición de URL/alt, subida de archivo y alta/baja de fotos. Los GIF animados quedan admitidos como imágenes. El esquema Zod valida las fotos y el E2E verifica el carrusel en el sitio publicado. `npm test` 36 archivos / 230 pruebas, `tsc`, lint, build y E2E 6/6 OK.

**Vista previa y estilos de carrusel (8.30 · D-083):** el botón **Vista previa** abre `/preview/[hotelId]` en otra pestaña; la ruta exige `website.edit` y recibe el borrador en vivo por `BroadcastChannel`, sin guardar ni publicar. El preview comparte `SiteVisual` con el sitio público y alterna escritorio/celular. El carrusel suma Fundido, Deslizamiento y Miniaturas; el esquema acepta los tres y el E2E verifica el preview y el estilo deslizamiento en el sitio publicado. `npm test` 36 archivos / 231 pruebas, `tsc`, lint, build y E2E 6/6 OK.

**Asistente de contenido y diseño local (8.31 · D-084):** la pestaña **✨ Asistente IA** del editor ofrece seis acciones de texto y cuatro de diseño que arman una propuesta revisable y la aplican como un solo paso de deshacer. Todo el cálculo es determinista y local: sin API, claves ni costos; se controla con `AI_ENABLED`/`AI_PROVIDER=mock` y queda apagado en la build de producción si no se define. E2E nuevo propone, aplica y deshace una mejora; `npm test` 38 archivos / 257 pruebas, `tsc`, lint, build y E2E 7/7 OK.

**IA real en staging (8.32 · D-085):** con `AI_PROVIDER=openai` y `AI_API_KEY` en el servidor, las acciones de texto del asistente pasan por `POST /api/assist` (sesión + `website.edit`, Zod, límite de 20 pedidos cada 5 minutos y sin log del texto); las de diseño siguen locales. Sin clave o ante error, el editor cae al motor local y lo avisa. No se cargó clave, no hubo llamadas reales ni gasto. Pruebas nuevas con `fetch` simulado y de límite; verificación al cierre de 8.32.

**Cierre de pendientes locales (8.33 · D-086…D-089):** tarifa mensual por hotel (`0039` + sección Facturación), 2FA reactivable por `MFA_ENFORCEMENT_ENABLED`, auditoría de uso de IA en `audit_log` (`ai_assist`), IP de confianza con HMAC opcional + `TRUSTED_IP_REQUIRED` (fail-closed) y reacomodo mobile del lienzo en una columna (<640 px). `npm test` **41 archivos / 277 pruebas**, `tsc`, lint, build y E2E **7/7** OK. Todo local y reversible; producción sigue bloqueada por D-055.

**Migración a Cloudflare Workers (8.34–8.36 · D-090):** hosting elegido Cloudflare vía `@opennextjs/cloudflare` (matiza D-064). Adapter instalado (1.20.20), `open-next.config.ts` + `wrangler.jsonc`, IP sin `node:net` (`isValidIpLiteral`) y PDF gated con `REPORT_PDF_ENABLED` (CSV primero, import dinámico de `pdfkit` para que Workers no rompa el CSV). Cache Components/PPR desactivados y `instant` quitado de 18 páginas (no soportados en Workers). `opennextjs-cloudflare build` **pasa**; smoke en `wrangler dev` 200 en `/api/health`, `/`, `/login`, `/h/demo-giraldilla` y reserva web; **E2E 7/7 en el runtime de Workers**; CSV 200 y PDF 501 con la flag en `false`; HMAC de IP verificado con probe (mismo hex que Node). Bundle **2,18 MiB** comprimido (<3 MiB). Build saneado de secretos: `npm run build:cloudflare` quita del artefacto `DATABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` (solo quedan `NEXT_PUBLIC_*` y config), `npm run check:cloudflare` lo verifica y el smoke del Worker saneado volvió a dar **E2E 7/7**. `npm test` **42 archivos / 283 pruebas** (155 unitarias + 128 de base) y E2E **7/7** en Node. Sin desplegar (D-055); pendiente cargar secrets con `wrangler secret put` y `wrangler deploy`.

Pendiente P-06 (pantalla de configuración de reglas de estadía) **resuelto el 21/11/2026**
(migración `0033`, pantalla `/dashboard/[hotelId]/settings`). Pendiente P-07 (antiabuso por IP)
**resuelto el 21/11/2026** (migración `0034`). Pendiente P-04 (baja de membresías, bloqueo
inmediato) **resuelto el 21/11/2026** (migración `0035`). Pendiente P-05 (pg_cron) con **script
listo** (`scripts/pg-cron-setup.sql`, paso manual en Supabase). Pendiente P-03 (2FA con TOTP)
**resuelto el 21/11/2026** (enrolar + desafío en login). Restantes pendientes técnicos:
monitoreo de errores, CI remoto, dominios propios y fotos reales
(ver `docs/11_CIERRE_ETAPAS_0_7.md`).

---

## Cambios de alcance

| Fecha | Cambio | Motivo | Impacto | Autorizado por |
|---|---|---|---|---|
| — | — | — | — | — |
