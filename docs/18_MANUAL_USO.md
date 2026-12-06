# 18 — Manual de uso (borrador interno)

Fecha: **29/11/2026** · Estado: **BORRADOR PARA REVISIÓN Y CAPACITACIÓN**.

> Basado en el código versionado al 29/11/2026. No es capacitación formal ni una promesa de
> funcionalidades futuras. El piloto usa **datos ficticios**; pagos, emails y dominios reales siguen
> sin activarse (D-055).

---

## 1. Primer acceso

1. Entrar a `/login` con correo y contraseña.
2. Si el sistema pide el segundo factor, abrir la app de autenticación y completar el código de
   6 dígitos en `/mfa`. Los administradores de hotel y de plataforma deben activar un factor en
   `/account/security` antes de entrar al panel; los demás roles pueden hacerlo de forma opcional.
3. En `/dashboard`, elegir el hotel en el selector superior si hay más de uno.
4. La barra lateral muestra solo los módulos permitidos para el rol del usuario en ese hotel.

Si un módulo no aparece, revisar los permisos del rol; el servidor los verifica antes de cada acción.

## 2. Administración global (`/admin`)

Solo para administrador de plataforma:

- **Alta de hotel:** nombre y slug (`slug-del-hotel`). La acción `create_hotel` crea el hotel, copia
  los roles plantilla y escribe auditoría. Estado inicial: `active`.
- **Suspender/Reactivar:** determina si el hotel puede operar y publicarse.
- Esta pantalla no da de alta usuarios ni asigna roles; eso queda pendiente de una pantalla futura.

## 3. Configuración inicial del hotel

### 3.1 Habitaciones y categorías (`/dashboard/[hotelId]/rooms`)

- Crear primero la **categoría**: nombre, código (`a-z0-9` con guiones), **precio base por noche**
  (se ingresa en pesos y se guarda en centavos), ocupación por defecto y máxima.
- Crear después cada **habitación**: código, categoría activa opcional y piso.
- El estado de habitación disponible en esta pantalla es `active` / `inactive`. No hay aquí una acción
  para poner `maintenance`.
- No existe un módulo de tarifas: el total de la reserva se calcula en base al precio de la categoría
  por cada noche y habitación.

### 3.2 Reglas de estadía (`/dashboard/[hotelId]/settings`)

- Reglas del hotel: noches mínimas y máximas, días de ingreso y salida.
- Reglas por categoría: si un campo queda vacío, hereda del hotel.
- Días: `1 = lunes … 7 = domingo`. Sin casillas marcadas = sin restricción.
- Los cambios se validan y quedan auditados.

### 3.3 Bloqueos (`/dashboard/[hotelId]/calendar`)

- Vista de 14 días por habitación; navegar con "←", "Hoy" y "→".
- "Nuevo bloqueo" permite bloquear una habitación o **todo el hotel**, con motivo y rango
  (`ingreso < salida`). Requiere permiso `rooms.edit`.
- Los bloqueos se pueden eliminar desde la misma vista.

## 4. Operación diaria

### 4.1 Reservas (`/bookings` y `/bookings/new`)

- Alta manual: datos del huésped, ingreso/salida, adultos/menores, origen, estado (`confirmed` o
  `pending`), notas y habitaciones.
- El sistema valida reglas de estadía, solapes con reservas `pending/confirmed` y bloqueos, y calcula
  el total. Las reservas `pending` vencen automáticamente (por defecto 24 h; la web usa su propia
  configuración).
- Desde el listado se puede **confirmar**, **cancelar**, hacer **check-in**, **check-out** o marcar
  **no show**, según el estado y los permisos.
- "Descargar iCal" exporta las reservas confirmadas/en casa del hotel.

### 4.2 Sitio público y reserva web (`/h/[slug]`)

- Solo responde si el hotel está `active` y el sitio publicado.
- El visitante elige fechas, consulta disponibilidad por categoría y envía una solicitud.
- La solicitud se crea siempre como **`pending`**: el hotel debe confirmarla desde `/bookings`.
- El formulario tiene honeypot y controles de frecuencia por email e IP para reducir abuso.
- El selector ES/EN cambia los textos del sistema; los textos del lienzo son los que cargó el hotel.

### 4.3 Recepción (`/reception`)

- **Llegadas de hoy:** reservas `confirmed` con ingreso igual a la fecha actual. Mostrar el QR de la
  reserva; opcionalmente registrar una seña con su método de pago.
- **En casa:** reservas `checked_in`, saldo = total − cobros, con estado "Pagado", "Pendiente" o
  "A favor". Permite cobrar pagos parciales y hacer el check-out.
- Métodos de pago disponibles en la UI: efectivo, débito, crédito, transferencia, QR y otro.
- Los movimientos económicos no se editan ni se borran; se corrigen con compensatorios.

### 4.4 Huéspedes, limpieza y mantenimiento

- **Huéspedes (`/guests`):** alta y edición de nombre, email, teléfono, documento, notas y
  preferencias. Edición con `?edit=<id>`.
- **Limpieza (`/housekeeping`):** marcar habitaciones `clean` / `dirty`.
- **Mantenimiento (`/maintenance`):** crear tickets con descripción, habitación opcional y prioridad;
  cambiar estado `open → in_progress → done`.

## 5. Sitio web (`/dashboard/[hotelId]/website`)

1. Elegir una plantilla de **página completa** (Clásico laguna, Minimal, Galería o Editorial) o editar
   el lienzo existente. Cada una trae hero, secciones, reserva, contacto y pie; las fotos son
   marcadores ficticios que se reemplazan desde el editor.
2. Herramientas del lienzo: texto, imagen, formas, pluma/vector, widget de reserva y carrusel
   opcional.
3. **Vista previa:** el botón abre una pestaña nueva con el borrador actual, sin guardarlo ni
   publicarlo. Se actualiza mientras editás y permite alternar entre escritorio y celular. El
   formulario de reserva se muestra como maqueta visual y no envía solicitudes.
4. Ajustar tema (colores y tipografía), capas, alineación, guías, reglas en px/cm y zoom.
5. Usar **Guardar borrador** para conservar sin publicar.
6. **Publicar cambios** guarda y publica lo que se ve en pantalla (no un borrador anterior).
7. **Publicar sitio** / **Despublicar** controla la visibilidad pública.
8. **Carrusel:** **+ Carrusel** crea un objeto con 3 fotos ficticias. En Propiedades se elige el
   estilo (**Fundido**, **Deslizamiento** o **Miniaturas**) y se edita la URL, el texto alternativo,
   la subida de archivo y el alta/baja de fotos (1–12). La navegación es manual, sin autoplay.
9. Las imágenes se suben desde el editor; se validan por MIME, extensión y bytes mágicos. Se admiten
   JPG, PNG, WebP y GIF animado (máximo 5 MB por archivo).
10. **Asistente IA:** la pestaña derecha **✨ Asistente IA** ofrece acciones de
    redacción sobre el texto seleccionado (mejorar, acortar, ampliar, tono cercano, título, llamado a
    la acción) y de diseño (paleta, jerarquía, márgenes, contraste). Genera una **propuesta** que se
    revisa antes de aplicar; al aplicarla entra al historial como un paso (Ctrl+Z la deshace). Si el
    entorno tiene IA real configurada (`AI_PROVIDER=openai` + `AI_API_KEY`), las acciones de texto se
    redactan con IA; si no hay clave o el proveedor falla, se usa el motor local y se avisa. Las
    acciones de diseño se calculan siempre en el navegador. Se puede apagar con `AI_ENABLED=false`.

## 6. Reportes (`/reports`)

- Rango por defecto: últimos 7 días; se cambia con `?from=YYYY-MM-DD&to=YYYY-MM-DD`.
- Rango máximo: **366 días inclusive**. Si se supera o las fechas son inválidas, la pantalla avisa
  y vuelve a mostrar los últimos 7 días.
- Indicadores: ingresos de reservas, cobros, tarifa media y ocupación promedio.
- Tablas: ocupación por día y llegadas/salidas.
- Exportación CSV/PDF desde `/api/reports/export`; fechas inválidas o rangos demasiado amplios
  responden HTTP 400.
- Un error de exportación no modifica datos.

## 7. Seguridad y avisos

- **2FA:** `/account/security` permite enrolar, ver el QR/secret, verificar y desactivar TOTP.
  Para desactivarla se pide un código vigente de la app. En local/staging es **opcional** (D-080);
  el requerimiento para administradores se reactivará en producción.
- **Notificaciones:** `/dashboard/notifications`; marcar leídas o todas como leídas.
- La sesión se comprueba en servidor. Mientras el requerimiento esté desactivado no hay
  redirecciones a `/mfa` ni a `/account/security`; cuando se reactive, un administrador sin factor
  será enviado a activarlo.

## 8. Límites actuales (importante para la capacitación)

- No hay pantalla de tarifas dinámicas ni de devoluciones con reintegro.
- No hay UI para crear/editar roles, asignar membresías ni consultar auditoría, aunque los permisos
  y las tablas existan en la base de datos.
- Pagos y envíos de email están simulados hasta que se autorice su activación.
- El vencimiento automático de pendientes por `pg_cron` es un paso manual pendiente en Supabase; el
  listado de reservas ejecuta además el vencimiento como respaldo bajo demanda.
- El precio mensual por hotel es una decisión comercial (D-071); hoy **no hay campo en el sistema**
  para guardarlo ni se cobra importe alguno.

## 9. Problemas frecuentes

| Síntoma | Causa probable | Acción |
|---|---|---|
| No aparece un módulo en el menú | Rol sin permiso | Revisar permisos del rol en ese hotel |
| La reserva web no está confirmada | Es `pending` | Confirmarla desde `/bookings` |
| El sitio público da 404 | Hotel no `active` o sitio no `published` | Revisar `/admin` y `/website` |
| Exportación devuelve 400 | Fechas fuera de formato ISO | Usar `YYYY-MM-DD` reales |
| No se puede subir una imagen | Formato no permitido | Usar JPG/PNG/WebP/GIF válidos |

---

> Documento de trabajo: debe revisarse con el responsable antes de usarse en una capacitación real.
> No incluye datos personales ni credenciales.
