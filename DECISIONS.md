# Decisiones

Solo se listan acá las decisiones **confirmadas**. Las propuestas y los supuestos viven en
`ASSUMPTIONS.md` y en `docs/00_PAQUETE_DE_INICIO.md`.

Estados posibles: `Confirmada` (responsable del proyecto) · `Confirmada (plan)` (decisión del Plan Maestro v2.3)
· `Propuesta` (pendiente de aprobación, no se implementa como definitiva).

| N.º | Fecha | Decisión | Estado | Origen | Impacto |
|---|---|---|---|---|---|
| D-001 | 2026-11-21 | El proyecto nuevo se crea en `D:\PROYECTOS\LaGiraldilla\plataforma`. | Confirmada | Responsable | Ubicación de todo el trabajo |
| D-002 | 2026-11-21 | El desarrollo empieza desde cero. El programa, sitio y editor anteriores quedan descartados como base. | Confirmada (plan) | Plan v2.3 + Guía | No se reutiliza código ni arquitectura previa |
| D-003 | 2026-11-21 | El editor anterior se usa **solo como referencia funcional/de experiencia**. No se copia código, componentes, estilos ni marca. | Confirmada | Responsable (resuelve contradicción del v2.3) | Alcance del módulo Sitio web (Etapas 4 y 5) |
| D-004 | 2026-11-21 | El material anterior se conserva intacto y no se modifica desde este proyecto. | Confirmada (plan) | Plan v2.3 | Ninguna acción destructiva sobre carpetas previas |
| D-005 | 2026-11-21 | Multi-hotel con `hotel_id` en toda tabla de hotel, RLS activo y verificación adicional en servidor. | Confirmada (plan) | Plan v2.3 §5, §20 | Modelo de datos y todas las consultas |
| D-006 | 2026-11-21 | Permisos por módulo y acción, almacenados como datos, validados en el servidor. | Confirmada (plan) | Plan v2.3 §6.2 | Autenticación y autorización (Etapa 1) |
| D-007 | 2026-11-21 | Dinero como enteros en centavos con moneda; los movimientos económicos no se editan ni se borran. | Confirmada (plan) | Plan v2.3 §11.1 | Pagos y saldos (Etapa 6) |
| D-008 | 2026-11-21 | ADMIN global mínimo desde el inicio: alta/suspensión de hoteles, activación de módulos, usuarios globales y auditoría. | Confirmada (plan) | Plan v2.3 §4.1, A-1 | Etapa 1 |
| D-009 | 2026-11-21 | Supabase en plan gratuito solo para desarrollo y staging con datos ficticios; plan pago antes de datos reales. | Confirmada (plan) | Plan v2.3 §21.2, A-5 | Entornos y costos |
| D-010 | 2026-11-21 | Staging se crea en la Fundación (Etapa 1), no al final. | Confirmada (plan) | Plan v2.3 §22 | Etapa 1 |
| D-011 | 2026-11-21 | Sin pagos reales, envíos reales, publicación, despliegue a producción ni integraciones externas sin autorización explícita. | Confirmada (plan + Guía) | Plan v2.3 §34 | Todas las etapas |
| D-012 | 2026-11-21 | Stack aprobado: Next.js 16 + TypeScript + Tailwind 4 + Supabase (PostgreSQL, Auth, RLS). | Confirmada | Responsable | Implementación de todas las etapas |
| D-013 | 2026-11-21 | Pruebas de base de datos con PostgreSQL efímero (`embedded-postgres`), sin Docker, emulando `auth.uid()` como Supabase. | Confirmada | Responsable (aprobó el plan técnico) | Evidencia de aislamiento en cada entrega |
| D-014 | 2026-11-21 | Un rol por membresía en la Etapa 1. Multi-rol se evalúa si el hotel lo necesita. | Confirmada | Responsable | Modelo de permisos |
| D-015 | 2026-11-21 | La auditoría es inmutable por trigger: ni el propietario de la tabla puede borrarla. | Confirmada | Responsable | Operaciones sensibles |
| D-016 | 2026-11-21 | Los hoteles no se borran físicamente: `audit_log` los referencia con `ON DELETE RESTRICT`; se suspenden. | Confirmada | Responsable | Ciclo de vida de hoteles |
| D-017 | 2026-11-21 | Staging creado en Supabase (plan gratuito, región São Paulo) con datos ficticios y credenciales solo en `.env.local`. | Confirmada | Responsable | Entorno de validación de todas las etapas |
| D-018 | 2026-11-21 | Se usan las claves nuevas de Supabase (`sb_publishable_` / `sb_secret_`) cuando el panel las ofrece; las legacy siguen soportadas. | Confirmada | Responsable | Configuración de entornos |
| D-019 | 2026-11-21 | Etapa 2: tabla `guests` mínima desde ahora (nombre, email, teléfono). | Confirmada | Responsable | Núcleo de reservas |
| D-020 | 2026-11-21 | Etapa 2: incluir estados `checked_in` / `checked_out` / `no_show` y sus transiciones ya. | Confirmada | Responsable | Núcleo de reservas |
| D-021 | 2026-11-21 | Etapa 2: reglas de estadía por categoría, con herencia del hotel. | Confirmada | Responsable | Núcleo de reservas |
| D-022 | 2026-11-21 | Etapa 2: incluir bloqueos de disponibilidad (`room_blocks`). | Confirmada | Responsable | Núcleo de reservas |
| D-023 | 2026-11-21 | Etapa 2: vencimiento automático con `pg_cron` + respaldo bajo demanda. | Confirmada | Responsable | Núcleo de reservas |
| D-024 | 2026-11-21 | Etapa 2: orígenes de reserva `phone` / `whatsapp` / `walk_in` / `web` / `email` / `ota`. | Confirmada | Responsable | Núcleo de reservas |
| D-025 | 2026-11-21 | Etapa 3: contenido del sitio en `hotels.settings` (jsonb) ahora; tablas propias con el editor de la Etapa 4. | Confirmada | Responsable | Web pública |
| D-026 | 2026-11-21 | Etapa 3: vencimiento de la solicitud web configurable por hotel (`settings.web_booking_ttl_hours`, defecto 24 h). | Confirmada | Responsable | Web pública |
| D-027 | 2026-11-21 | Etapa 3: notificaciones simuladas con tabla `notifications` + aviso en el panel (sin envíos reales). | Confirmada | Responsable | Web pública |
| D-028 | 2026-11-21 | Etapa 3: imágenes de banco de stock externo (placeholder sin clave, reemplazable por fotos reales del hotel). | Confirmada | Responsable | Web pública |
| D-029 | 2026-11-21 | Etapa 4: las imágenes de la galería se **suben** a Supabase Storage (bucket público). | Confirmada | Responsable | Editor visual |
| D-030 | 2026-11-21 | Etapa 4: flujo de **borrador + publicar** (la web lee solo la versión publicada). | Confirmada | Responsable | Editor visual |
| D-031 | 2026-11-21 | Etapa 4: editor con **vista previa en vivo** (formularios + preview lado a lado). | Confirmada | Responsable | Editor visual |
| D-032 | 2026-11-21 | Etapa 5: **drag & drop libre** de bloques. | Confirmada | Responsable | Editor visual fase 2 |
| D-033 | 2026-11-21 | Etapa 5: **personalización libre de colores** (tema con paleta y tipografía editables). | Confirmada | Responsable | Editor visual fase 2 |
| D-034 | 2026-11-21 | Etapa 5: vista previa **escritorio + celular**. | Confirmada | Responsable | Editor visual fase 2 |
| D-035 | 2026-11-21 | Etapa 5: publicación **manual** (sin programar fecha). | Confirmada | Responsable | Editor visual fase 2 |
| D-036 | 2026-11-21 | Etapa 5: contenido y web en **español + inglés**, con selector de idioma. | Confirmada | Responsable | Editor visual fase 2 |
| D-037 | 2026-11-21 | Etapa 5: el sitio público pasa a **una sola página** con bloques (scroll); se eliminan las subpáginas del menú. | Confirmada | Responsable | Editor visual fase 2 |
| D-038 | 2026-11-21 | Etapa 5: orden de implementación — primero lo visual (bloques, colores, drag & drop, responsive) y los idiomas ES/EN al final. | Confirmada | Responsable | Editor visual fase 2 |
| D-039 | 2026-11-21 | Etapa 6: métodos de pago — efectivo, débito, crédito, transferencia, QR, otro. | Confirmada | Responsable | Operación diaria |
| D-040 | 2026-11-21 | Etapa 6: pagos parciales (seña + saldo pendiente). | Confirmada | Responsable | Operación diaria |
| D-041 | 2026-11-21 | Etapa 6: limpieza con estado simple limpia/sucia por habitación. | Confirmada | Responsable | Operación diaria |
| D-042 | 2026-11-21 | Etapa 6: mantenimiento con incidencias (tickets) con estado. | Confirmada | Responsable | Operación diaria |
| D-043 | 2026-11-21 | Etapa 6: huéspedes con documento + notas + preferencias. | Confirmada | Responsable | Operación diaria |
| D-044 | 2026-11-21 | Etapa 7: reportes con ocupación, ingresos, llegadas/salidas y tarifa media (ADR). | Confirmada | Responsable | Reportes |
| D-045 | 2026-11-21 | Etapa 7: exportación de reportes en CSV y PDF (a elección). | Confirmada | Responsable | Reportes |
| D-046 | 2026-11-21 | Etapa 7: iCal — exportar reservas a `.ics` y feed público de disponibilidad. | Confirmada | Responsable | iCal |
| D-047 | 2026-11-21 | Etapa 7: QR de check-in por reserva. | Confirmada | Responsable | QR |
| D-048 | 2026-11-28 | Editor: un objeto bloqueado no se agarra desde el lienzo (se selecciona en Capas para desbloquearlo); no se arrastra, redimensiona, alinea, duplica ni borra. Las copias nacen desbloqueadas. | Confirmada | Responsable (lista de mejoras del editor) | Sitio web |
| D-049 | 2026-11-28 | Editor: los grupos se modelan con `groupId` en cada objeto (sin objeto contenedor). Un clic sin arrastre sobre un objeto ya seleccionado reduce la selección a ese objeto o grupo. | Confirmada | Responsable (lista de mejoras del editor) | Sitio web |
| D-050 | 2026-11-28 | Editor: al alinear entre objetos, la referencia es el **último objeto seleccionado** (se muestra en Propiedades). "Alinear al lienzo" sigue alineando el conjunto; "Alinear entre objetos" mueve cada objeto contra la referencia sin moverla. Distribuir exige 3+ objetos, fija los extremos y reparte centros. | Confirmada | Responsable (lista de mejoras del editor) | Sitio web |
| D-051 | 2026-11-29 | Editor de nodos: insertar un nodo sobre una curva divide el segmento con de Casteljau para conservar la forma (en tramos rectos se inserta normal). Curva = manejadores simétricos según los vecinos (1/3 de la distancia); Esquina = sin manejadores. Al arrastrar una manija, la opuesta se refleja conservando su largo; Alt la deja independiente. | Confirmada | Responsable (lista de mejoras del editor) | Sitio web |
| D-052 | 2026-11-29 | Editor: el panel Propiedades muestra siempre el equivalente en cm junto a los px (X, Y, Ancho, Alto y tamaño del lienzo), pero los px siguen siendo el único valor editable y guardado. La conversión vive en `src/lib/canvas-units.ts` y la comparten el panel y las reglas. | Confirmada | Responsable (lista de mejoras del editor) | Sitio web |
| D-053 | 2026-11-29 | Editor: doble clic sobre un nodo alterna esquina ↔ curva; el evento se consume en el nodo para no reiniciar el modo nodos ni perder la selección. | Confirmada | Responsable (lista de mejoras del editor) | Sitio web |
| D-054 | 2026-11-29 | Editor: la referencia de alineación se puede elegir en un selector (por defecto, el último seleccionado; si sale de la selección se recalcula). Atajos Ctrl/Cmd+Shift+1…6 alinean (entre objetos con 2+, al lienzo con 1) y 7/8 distribuyen. | Confirmada | Responsable (lista de mejoras del editor) | Sitio web |
| D-055 | 2026-11-29 | Etapa 8 autorizada **solo en modo local** por el responsable. No se publica ni despliega; cada tarea de producción, pagos reales, envíos reales o integraciones externas requiere autorización explícita tarea por tarea (`docs/12_PLAN_ETAPA_8_PILOTO.md` §2). | Confirmada | Responsable ("SI" a avanzar en modo local) | Etapa 8 |
| D-056 | 2026-11-29 | Resultado de la revisión de seguridad local 8.6 (`docs/15_REVISION_SEGURIDAD_LOCAL_8_6.md`): sin hallazgos críticos/altos; M-01 (MIME en `/api/upload`) y M-02 (validación del JSON del lienzo) quedan como **propuestas** pendientes de aprobación, no como políticas aplicadas. | Propuesta registrada | Revisión local 8.6 | Etapa 8 |
| D-057 | 2026-11-29 | El responsable autorizó aplicar M-01 y M-02 en una entrega reversible y local. Se validan imágenes por MIME, extensión y bytes mágicos (PNG/JPG/WebP/GIF, sin SVG) y se valida el contenido del lienzo con Zod al guardar/publicar y al leer, con fallback a defaults. Los hallazgos bajos siguen documentados sin aplicar. | Confirmada | Responsable ("Sí" a aplicar M-01 y M-02) | Etapa 8 |
| D-058 | 2026-11-29 | El responsable autorizó añadir cabeceras de seguridad HTTP en `next.config.ts` para todas las rutas, manteniendo una CSP compatible con Next.js y el lienzo (scripts y estilos en línea permitidos; objetos y framing prohibidos). En ese momento quedaban sin aplicar los otros tres hallazgos bajos de 8.6. | Confirmada | Responsable ("Sí" a aplicar cabeceras) | Etapa 8 |
| D-059 | 2026-11-29 | El responsable autorizó sanear el nombre de archivo de exportación de reportes: `from`/`to` deben ser fechas ISO reales y el nombre se construye solo con dígitos y guiones; parámetros inválidos responden 400. Quedan sin aplicar el antiabuso por IP y el QR 2FA. | Confirmada | Responsable ("Sí" a sanear exportación) | Etapa 8 |
| D-060 | 2026-11-29 | Se adopta la opción recomendada del estudio 8.10: antiabuso por IP basado en `TRUSTED_IP_HEADER` (Netlify: `x-nf-client-connection-ip`), validado con `net.isIP`, ignorando `x-forwarded-for`/`x-real-ip`, con fail-open monitorizado en `/api/health`. No se cambia la RPC ni se activa HMAC o rate-limit en el borde. | Confirmada | Responsable ("La recomendada") | Etapa 8 |
| D-061 | 2026-11-29 | La Etapa 8 se cierra en modo local: 8.0–8.11 completados y verificados (150 pruebas, 5/5 E2E, build y lint). El piloto y cualquier tarea de producción quedan como trabajo futuro que exige autorización explícita tarea por tarea (D-055). | Confirmada | Responsable ("Sí" al cierre propuesto) | Etapa 8 |
| D-062 | 2026-11-29 | D-08-01: pasarela de pagos elegida = **Mercado Pago en sandbox**. No crea cuenta ni activa cobros; la integración real requerirá autorización. | Confirmada | Responsable (selección guiada) | Piloto / Etapa 8 |
| D-063 | 2026-11-29 | D-08-02: notificaciones = **Resend para email, sin WhatsApp** en el piloto. No configura envíos reales ni autentica dominio. | Confirmada | Responsable (selección guiada) | Piloto / Etapa 8 |
| D-064 | 2026-11-29 | D-08-03: hosting = **Netlify con subdominio gratuito** (`*.netlify.app`) para el piloto; dominio propio se evalúa después. No autoriza despliegue ni compra. | Confirmada | Responsable (selección guiada) | Piloto / Etapa 8 |
| D-065 | 2026-11-29 | D-08-04: el piloto **reutiliza el proyecto Supabase de staging con datos ficticios** y `APP_ENV=staging`. No crea proyectos ni aplica migraciones en producción. | Confirmada | Responsable (selección guiada) | Piloto / Etapa 8 |
| D-066 | 2026-11-29 | D-08-05: **sin migración de datos en el piloto**; altas ficticias manuales. Los datos reales de huéspedes siguen prohibidos sin autorización y revisión legal. | Confirmada | Responsable (selección guiada) | Piloto / Etapa 8 |
| D-067 | 2026-11-29 | D-08-06: monitoreo = **Sentry en plan gratuito, más adelante**. No se crea cuenta ni se conecta el servicio. | Confirmada | Responsable (selección guiada) | Piloto / Etapa 8 |
| D-068 | 2026-11-29 | D-08-07: CI = **GitHub Actions en repositorio privado**. Hoy no hay remoto; crearlo requiere autorización separada. | Confirmada | Responsable (selección guiada) | Piloto / Etapa 8 |
| D-069 | 2026-11-29 | D-08-08: modelo de precio = **tarifa fija por hotel y mes**. El monto no lo fija la plataforma; lo define cada hotel (ver D-071). No se aplica ningún cobro. | Confirmada (complementada por D-071) | Responsable (selección guiada) | Piloto / Etapa 8 |
| D-070 | 2026-11-29 | D-08-09: preparar **borrador local de términos y manual de uso** para revisión; sin envío, firma ni contacto con terceros. | Confirmada | Responsable (selección guiada) | Piloto / Etapa 8 |
| D-071 | 2026-11-29 | Aclaración del responsable sobre D-069: **el monto de la tarifa mensual lo ponen los hoteles**, no la plataforma. No hay un valor global pendiente de decisión. Esto no activa cobros ni define por sí solo un campo en la base de datos; su implementación requiere una tarea aprobada por separado. | Confirmada | Responsable ("El monto lo van a poner los hoteles") | Piloto / Etapa 8 |
| D-072 | 2026-11-29 | Auditoría 8.16: se autoriza el bloque P0 local. Se **matiza D-060** en un punto: `create_web_booking` deja de aceptar `p_ip` y deriva la IP de la cabecera de confianza en la base de datos; se endurecen `booking_balance`, `room_occupancy` y el vencimiento de pendientes. Sin publicación ni cobros. | Confirmada | Responsable ("SI" ante la propuesta de P0) | Seguridad local / migración 0037 |
| D-073 | 2026-11-30 | La **2FA es obligatoria para `hotel_admin` y para el administrador de plataforma**; para los demás roles queda disponible pero opcional. La comprobación se hace en el layout y en `requireSession` (acciones y API). Desactivar un factor exige un código TOTP vigente. **Alcance local desactivado por D-080; se reactiva en la tarea de producción.** | Confirmada | Responsable ("Continua" sobre el supuesto propuesto) | Seguridad local / acceso al panel |
| D-074 | 2026-11-30 | Reportes: **rango máximo de 366 días inclusive**. Se valida en las RPC (migración `0038`), en la API de exportación (HTTP 400) y en la pantalla (aviso y vuelta a los últimos 7 días). | Confirmada | Responsable ("Si" para continuar el P0) | Seguridad local / reportes |
| D-075 | 2026-11-30 | P1.1 de la auditoría: la cobertura medible se acota a los módulos puros del editor (`canvas-objects`, `canvas-units`, `canvas-geometry`, `editor-history`) con umbrales 90% líneas/funciones/sentencias y 80% ramas. El E2E del editor usa la cuenta `content`, guarda y publica en el sitio demo, y restaura el borrador, lo publicado y el flag del hotel al terminar la suite. | Confirmada | Responsable (bloque P1 autorizado) | QA local / editor |
| D-076 | 2026-11-30 | Cambio de alcance del editor: se reemplaza el editor de bloques pre-armados (Etapa 5) por un **lienzo único** `{ theme, canvas }` con objetos posicionados, formas, trazos y widget de reserva. La web pública renderiza el lienzo; cada objeto de texto es de un idioma y el widget conserva ES/EN por cookie. `docs/07`, `docs/08` y `docs/11` quedan como registro histórico. Impacto conocido: el aviso por email de una solicitud todavía busca el bloque `contact` legado y debe corregirse antes de activar envíos reales. | Confirmada | Responsable ("ok" a ejecutar P1.3) | Editor / documentación |
| D-077 | 2026-11-30 | El aviso de una solicitud web se envía al **primer email válido encontrado en los objetos de texto del lienzo publicado**; no se usa el bloque `contact` legado. Si el lienzo no contiene un email, no se envía aviso y la reserva sigue funcionando. La extracción tolera contenido ausente o malformado. | Confirmada | Responsable (eligió "Corregir aviso por email") | Sitio público / notificaciones |
| D-078 | 2026-11-30 | Bloque P2 de la auditoría: validar el `slug` antes de cualquier `redirect`; autorizar `/api/upload` antes de validar la imagen; escapar UID y normalizar CR/LF en iCal; y tratar `TRUSTED_IP_HEADER` como **aviso opcional** en `env:check`, sin bloquear el entorno local ni declarar obligatoriedad en producción sin decisión. Incluye el saneamiento documental B1-B6. La verificación de la cabecera en la plataforma sigue pendiente (D-055). | Confirmada | Responsable ("terminemos todo" sobre lo pendiente local) | Auditoría / higiene local |
| D-079 | 2026-11-30 | Cierre de QA baja: las claves JWT legacy de Supabase se aceptan solo cuando el `role` coincide con el uso (`anon` / `service_role`); los prefijos `sb_publishable_` y `sb_secret_` siguen definiendo la generación nueva. No crea credenciales ni activa servicios. | Confirmada | Responsable ("terminemos todo" sobre lo pendiente local) | QA local / entorno |
| D-080 | 2026-12-01 | **Desactivar por ahora el requerimiento de 2FA** en local/staging: la función sigue disponible y opcional en `/account/security`, pero ningún rol es redirigido a `/mfa` ni a enrolamiento. La lógica de obligatoriedad se conserva detrás de `MFA_ENFORCEMENT_ENABLED` y se reactivará en una tarea de producción aprobada. Matiza D-073. | Confirmada | Responsable ("Vamos a desactivarlo por ahora, agreguemos esa opción cuando esté en producción") | Acceso al panel / Etapa 8 |

> Nota: D-062…D-070 fijan preferencias de producto. **No autorizan** crear cuentas, contratar,
> desplegar, cobrar, enviar emails reales, usar datos reales ni crear el repositorio remoto. Cada
> ejecución sigue requiriendo autorización explícita tarea por tarea (D-055).

## Propuestas pendientes de aprobación

> Numeración: `P-001`… son propuestas de decisión de la Etapa 0. No confundir con los pendientes
> técnicos `P-01`… de `docs/11_CIERRE_ETAPAS_0_7.md`: son series distintas.

| N.º | Propuesta | Estado | Qué se necesita |
|---|---|---|---|
| P-001 | Stack: Next.js + TypeScript + Tailwind + shadcn/ui + Supabase (Postgres, Auth, Storage) + Vercel. | Propuesta | Aprobación del responsable antes de la Etapa 1. Nota: shadcn/ui no se instaló; ver `docs/01` |
| P-002 | División MVP-A / MVP-B tal como la propone el plan. | Propuesta | Validación con la propietaria sobre la demo |
| P-003 | Vencimiento de reserva pendiente de 30 min en la demo. | Propuesta | Aprobación como supuesto de demo |
| P-004 | Antiabuso por IP: usar `TRUSTED_IP_HEADER` por entorno (Netlify: `x-nf-client-connection-ip`), validar con `net.isIP` y dejar `null` en local. Estudio en `docs/16_ESTUDIO_CONFIANZA_PROXY.md`. | Aprobada e implementada (D-060) | Solo queda la verificación en plataforma al desplegar |
