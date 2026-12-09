# Dominios por hotel (Fase C) — detalle técnico

Fecha: **09/12/2026** · Estado: **diseño (pendiente de aprobar y de comprar dominio)**

Objetivo: que cada hotel **decida** cómo se publica su sitio:

- **A · Subdominio nuestro** — ejemplo `hotelx.lagiraldilla.com` (lo brinda La Giraldilla).
- **B · Dominio propio** — ejemplo `www.hotelx.com.ar` (el hotel trae su dominio y lo apunta).

Ambos casos publican **solo el sitio público** (home + páginas + reserva), no el panel de
administración (que sigue en el subdominio principal).

---

## 1. Estado actual (hecho comprobado)

- La app corre en **Cloudflare Workers** (OpenNext), plan **gratuito**, subdominio
  `la-giraldilla-plataforma.lagiraldilla.workers.dev` (D-093).
- El sitio público de cada hotel vive en una **ruta**: `/h/{slug}` (y `/h/{slug}/{pagina}` desde
  8.46). No hay dominio por hotel.
- La identidad del hotel en la URL la da el **slug** de la ruta, no el `Host`.

## 2. Qué cambia conceptualmente

Pasar de "el hotel se identifica por la ruta" a "el hotel se identifica por el **dominio**". Para eso
hace falta:

1. Guardar qué dominios pertenecen a cada hotel (modelo de datos).
2. Resolver `Host` → hotel en el borde (en Cloudflare, antes de la app).
3. Servir el sitio en la raíz del dominio (`/`) en vez de `/h/{slug}`.
4. Verificar los dominios propios (evitar que un hotel "robe" el dominio de otro).

---

## 3. Modelo de datos

Tabla nueva `hotel_domains` (migración `0043`):

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid pk | |
| `hotel_id` | uuid fk → `hotels` | RLS: el hotel ve/edita solo lo suyo |
| `domain` | text **unique** | normalizado: minúsculas, sin `http://`, sin barra final, sin `www.` redundante |
| `kind` | text | `subdomain` (nuestro) o `custom` (propio) |
| `is_primary` | boolean | uno por hotel |
| `verified` | boolean | `true` para subdominios (los controlamos); `false` hasta verificar los custom |
| `verification` | jsonb | token TXT y estado para dominios propios |
| `created_at` / `updated_at` | timestamptz | |

Reglas:

- Solo el **admin global** crea/verifica/borra dominios; el **admin del hotel** puede **solicitar** un
  subdominio o proponer un dominio propio (queda pendiente de verificación).
- `domain` es único global (no puede apuntar a dos hoteles).
- Baja lógica: no se borra físicamente si hay historial; se puede marcar `verified=false` o quitar el
  vínculo.

## 4. Resolución Host → hotel (en el borde)

Se usa `proxy.ts` de OpenNext Cloudflare (el middleware de borde que corre antes de la app):

1. Tomar `Host` del request (ej. `hotelx.lagiraldilla.com` o `www.hotelx.com.ar`), normalizarlo.
2. Buscar el hotel por dominio. Para no pegarle a Supabase en cada request, se usa **caché** (KV o un
   `Map` con TTL corto, invalidado al cambiar dominios).
3. Si hay coincidencia con un dominio **verificado**:
   - Reescribir la ruta a `/h/{slug}{pathname}` internamente (reutiliza el sitio público actual), o
     servir directamente el home.
   - Marcar la request como "servida por dominio" para que los enlaces internos salgan relativos a `/`.
4. Si **no** hay coincidencia → comportamiento actual (panel, login, `/h/{slug}`, workers.dev).

Normalización: minúsculas, sin puerto, sin `www.` (se redirige `www.` → apex o se acepta ambos como
alias). Solo se sirve si `verified`; si el dominio existe pero no está verificado, se ignora (no rompe
nada).

## 5. Enlaces internos "host-aware"

Hoy el menú y los botones generan `/h/{slug}/…`. En un dominio propio, eso filtraría el prefijo `/h/`.
Solución: el render público recibe una **`basePath`**:

- Servido por dominio → `basePath = ""` → enlaces `/habitaciones`, `/contacto`.
- Servido por ruta compartida → `basePath = "/h/{slug}"` → enlaces `/h/{slug}/habitaciones`.

Ya existe el concepto (`sitePath` en `SiteVisual` y el menú `SiteNav`); se generaliza para que dependa
del contexto de dominio.

---

## 6. Escenario A — Subdominio nuestro (recomendado para empezar)

**Cómo funciona:**

1. Compramos un dominio raíz (ej. `lagiraldilla.com`) — **requiere autorización + pago**.
2. Lo agregamos como **zona** en Cloudflare (plan gratis) y apuntamos los nameservers a Cloudflare.
3. Ruta comodín **`*.lagiraldilla.com/*` → Worker** (gratis, porque es nuestra zona). Cloudflare emite
   el certificado TLS para la zona automáticamente.
4. El hotel elige un subdominio (ej. `hotelx`) → guardamos `hotelx.lagiraldilla.com` con
   `kind=subdomain`, `verified=true`. Si el nombre ya está tomado, se le pide otro.

**Costo/plan:** zona gratis + Workers gratis. No hace falta Workers Paid ni Cloudflare for SaaS.

**Límites** (Cloudflare, gratis): 100.000 requests/día de código (los estáticos son ilimitados); hasta
100 dominios custom por zona (los subdominios de zona propia no cuentan como "custom hostname").

## 7. Escenario B — Dominio propio del hotel

Es el caso difícil. Cloudflare **Workers solo acepta dominios custom cuya zona esté en Cloudflare**
(nameservers en Cloudflare). Un hotel que tiene su dominio en otro proveedor (GoDaddy, NIC, etc.) no
puede apuntarlo directo a un Worker por CNAME con TLS.

**Opciones para soportar dominios propios:**

| Opción | Qué implica | Costo/requisito |
|---|---|---|
| **B1 · Cloudflare for SaaS** (custom hostnames) | Nuestra zona actúa de proveedor; el hotel agrega un CNAME de su subdominio hacia nuestro fallback origin. Cloudflare emite TLS para cada hostname automáticamente. | Requiere plan pago de Cloudflare (confirmar: Business/Enterprise o plan SaaS). A confirmar. |
| **B2 · El hotel delega su DNS a Cloudflare** | El hotel mueve sus nameservers a Cloudflare (gratis) y su dominio se convierte en zona Cloudflare → se usa la misma ruta/custom domain que el escenario A. | Gratis para el hotel, pero requiere que el hotel **mueva sus DNS** (cambio operativo que no todos aceptan). |
| **B3 · El hotel apunta un subdominio por CNAME** | Solo si el dominio ya es una zona Cloudflare (o se delega). Similar a B2. | Como B2. |

**Flujo de verificación (dominio propio):**

1. El hotel ingresa `www.hotelx.com.ar`.
2. Sistema guarda `kind=custom`, `verified=false` y muestra **instrucciones DNS** (CNAME a nuestro
   fallback origin, o token TXT `_lagiraldilla.hotelx.com.ar`).
3. El hotel (o su DNS) aplica el registro.
4. El admin global (o un chequeo automático) verifica el token/HTTPS y marca `verified=true`.
5. Recién entonces el dominio sirve el sitio.

---

## 8. UI (dónde decide el hotel)

En el editor del sitio (o una sección "Dominio" dentro de Configuración/Sitio web):

- **"Usar un subdominio nuestro"**: campo con el nombre deseado → vista previa `hotelx.lagiraldilla.com`
  → se crea si está libre.
- **"Usar mi dominio propio"**: campo de dominio + instrucciones de DNS + estado de verificación.
- El **admin global** (en `/admin` o desde la ficha del hotel) ve **todos** los dominios, verifica y
  revoca.

## 9. Seguridad

- **Anti-squatting**: un dominio propio solo sirve el sitio si `verified=true` (verificación por token
  TXT o HTTPS). Nadie puede publicar sobre el dominio de otro.
- **Aislamiento**: la resolución es por coincidencia exacta de `Host` normalizado; RLS limita qué
  dominios ve/edita cada hotel.
- **Solo sitio público**: el dominio no expone `/login`, `/dashboard` ni datos; el panel sigue en el
  subdominio principal con Auth.
- **Auditoría**: alta/verificación/revocación de dominios se registran en `audit_log`.

## 10. Costos estimados (a confirmar)

| Ítem | Costo aprox. | Nota |
|---|---|---|
| Dominio raíz `lagiraldilla.com` | ~USD 10–12/año | O `.com.ar` (NIC). Requiere autorización + pago |
| Zona Cloudflare + Workers (gratis) | $0 | Cubre el escenario A |
| Workers Paid | $5/mes | Solo si se superan límites del plan gratis |
| Cloudflare for SaaS (B1) | a confirmar | Posible plan Business/Enterprise |

## 11. Pasos de implementación (propuesta)

1. **Fase C1 · Subdominios** (sin costo extra): migración `0043`, `proxy.ts` con resolución
   Host→hotel, caché, `basePath` host-aware, UI de subdominio. Compra del dominio raíz cuando se
   autorice.
2. **Fase C2 · Dominios propios**: verificación por token/CNAME + Cloudflare for SaaS (o delegación de
   DNS), según lo que se decida en B1/B2/B3.
3. Pruebas E2E: subdominio y (si aplica) dominio propio end-to-end.

---

## 12. Decisiones y preguntas abiertas

**Confirmado (D-099):**

- **Alcance:** subdominios primero (Fase C1); dominios propios después.
- **Dominios propios:** modalidad **B2** — el hotel **delega sus nameservers a Cloudflare** (no se usa
  Cloudflare for SaaS).

**Pendiente:**

- **Dominio raíz**: **decidido `tuhotel.site`** (TLD `.site`). Cloudflare **no regala dominios**: hay que
  comprarlo (idealmente en Cloudflare Registrar, que ya lo deja como zona de Cloudflare). Costo aprox.:
  primer año barato (~USD 1–3 de promo), renovación ~USD 20–30/año (a confirmar al comprar).
- **Autorización**: compra del dominio raíz (D-055); sin compra, la Fase C1 queda como código listo pero
  sin dominios en vivo.

Nada de esto se ejecuta sin la autorización explícita del responsable (compra de dominio y/o plan pago).
