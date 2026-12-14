# Plan E.148 — «Conectar con Mercado Pago» (OAuth por hotel)

> **Estado: propuesta.** Pedido del responsable: «Planificar “Conectar”» (14/12/2026).
> Nada de este plan está aprobado ni implementado. Es una integración externa nueva: según `AGENTS.md`, cada
> fase que la active necesita autorización explícita del responsable.

## 1. Para qué

**Hoy (hecho comprobado, D-100 / D-112 / 0055):** cada hotel cobra con **su propia cuenta** y la plata va
directo al hotel.
- El administrador del hotel entra a **Configuración → Cobros** y pega la clave de acceso y la clave del
  webhook. Las saca del panel de desarrolladores de Mercado Pago.
- Se guardan cifradas en Supabase Vault (`set_payment_account`). El servidor las lee con
  `payment_account_secrets`, que solo puede usar `service_role`.

**El problema:** una dueña de hotel no técnica tendría que crear una aplicación de desarrollador, encontrar
claves y pegarlas. Es lento, propenso a errores y la obliga a manejar secretos.

**El objetivo:** un botón **«Conectar con Mercado Pago»**.
- El hotel entra a su cuenta de Mercado Pago, acepta, y vuelve conectado. No copia ninguna clave.
- Puede desconectarse cuando quiera.
- La plata sigue yendo directo al hotel.

## 2. Cómo funciona OAuth de Mercado Pago

Leído de la documentación oficial el 14/12/2026 (`/developers/es/docs/security/oauth/*` y la referencia de
`/oauth/token`). Lo marcado **[verificar]** no estaba claro o no se pudo leer, y se confirma en sandbox antes de
implementarlo.

| Tema | Qué dice la documentación |
|---|---|
| **Autorización** | `https://auth.mercadopago.com/authorization?client_id=APP_ID&response_type=code&platform_id=mp&state=…&redirect_uri=…`. Admite PKCE (`code_challenge`, `code_challenge_method=S256`); si se activa en la aplicación, pasa a ser obligatorio. |
| **Intercambio del código** | `POST https://api.mercadopago.com/oauth/token`, en JSON, con `client_id`, `client_secret`, `grant_type=authorization_code`, `code`, `redirect_uri`, `code_verifier` (con PKCE) y `test_token=true` (para sandbox). |
| **Respuesta** | `access_token`, `refresh_token`, `expires_in`, `user_id`, `scope`, `live_mode`. |
| **Vigencias** | El código dura 10 minutos y se usa una sola vez. El `access_token` dura 180 días. |
| **Renovación** | `grant_type=refresh_token`. Devuelve un `access_token` y un `refresh_token` **nuevos**. Requiere el permiso `offline_access`. La documentación se contradice sobre si el `refresh_token` se puede reusar, así que se trata como de **un solo uso**: se guarda siempre el nuevo. |
| **URL de retorno** | Fija y registrada en la aplicación, con coincidencia exacta. Los datos extra viajan en `state`, nunca en la URL. |
| **Revocación** | Si el vendedor desautoriza la aplicación, se invalidan sus tokens, y usarlos da `invalid_grant` o `forbidden`. También los invalidan un cambio de contraseña o un bloqueo por fraude. |
| **Comisión de la plataforma** | `marketplace_fee` en la preferencia. **No se usa en este plan:** cobrar comisión es una decisión de negocio aparte. |
| **[verificar] Webhook** | No quedó claro qué clave firma `x-signature` en los pagos de un vendedor conectado: la de la aplicación de la plataforma o la del vendedor. Tampoco cómo se llama el aviso de «autorizó / desautorizó». Se prueba en sandbox (Fase 2). |
| **Sandbox (verificado en 2a)** | Un **vendedor de prueba** autoriza la aplicación y `test_token=true` devuelve credenciales `TEST-`. Ver §2.1. |

### 2.1 Resultados de la Fase 2a (14/12/2026, `scripts/mp-oauth-poc.ts`, sandbox)

Prueba local corrida por el responsable con un vendedor de prueba. El script no imprime tokens ni guarda nada.

| Qué se probó | Resultado (hecho comprobado) | Consecuencia para el diseño |
|---|---|---|
| Autorización con `state` y PKCE S256 | Funciona; el canje devuelve HTTP 200. | Se usa PKCE siempre. |
| Código usado dos veces | El segundo intento da `invalid_grant`. | Uso único confirmado. |
| A quién pertenece el token | `users/me`: el mismo `user_id`, sitio MLA y marca `test_user`. | Guardar `mp_user_id` y comprobarlo con `users/me` al conectar. |
| Vigencia | `expires_in` = 180 días; viene `refresh_token`. | Renovación como en §3.4. |
| Credenciales del canje | Con `test_token=true` devuelve `TEST-…`; `live_mode` vino vacío. | — |
| **Renovación** | Sin `test_token`, la renovación devolvió credenciales **`APP_USR-…`** con `live_mode: true`, del mismo usuario de prueba. | **Una conexión de prueba puede pasar a credenciales de producción al renovarse.** La renovación tiene que mandar el mismo modo que la conexión y verificar el prefijo y el `live_mode` de lo que vuelve; si no coinciden, no se guarda y la cuenta queda en «Reconectar». **[verificar en 2b]** que `test_token` también sirva al renovar. |
| `refresh_token` viejo reusado | **Siguió sirviendo** (HTTP 200), al menos un rato después de renovar. | Resuelve la contradicción de la documentación: no es de un solo uso inmediato. Igual se guarda siempre el último. |
| **Permisos otorgados** | Muy amplios: cobros y preferencias, **devoluciones (`refunds`), cancelaciones, contracargos**, tarjetas y clientes guardados, suscripciones, punto de venta (instore) y `urn:global:admin:oauth`. **No** aparece ningún permiso de transferencias de dinero ni de saldo. | Afecta la cláusula de `docs/17` §6 (ver la nota del anexo técnico). **[verificar en 2b]** si la aplicación puede pedir menos permisos. |

### 2.2 Resultados de la Fase 2b (14/12/2026, sandbox; pausada por decisión del responsable)

Endpoint temporal de diagnóstico publicado (8.196) y retirado (8.197). El script se corrió con `--cobro` y `--cobro-usr`.

| Qué se probó | Resultado | Consecuencia para el diseño |
|---|---|---|
| Renovar con `test_token: true` | **Hecho comprobado:** devuelve `TEST-…` (HTTP 200). | La renovación manda siempre el modo de la conexión y verifica lo que vuelve (§2.1). |
| Token del canje después de renovar | **Hecho comprobado:** da HTTP 401 «invalid access token». **Cada renovación anula el access token anterior.** | Guardar el token nuevo en la misma operación de la renovación; si falla al guardar, la cuenta queda en «Reconectar». No usar un token viejo en reintentos. |
| Crear un cobro con el permiso del vendedor conectado | **Hecho comprobado:** HTTP 201, con `TEST-…` y con `APP_USR-…` (antes se comprobó que el token es de un usuario de prueba). | El cobro por hotel conectado funciona. |
| Pagar el cobro con el comprador de prueba | **Falló** en el checkout de Mercado Pago («Oh, no, algo anduvo mal»), en sandbox y en el checkout normal, con y sin sesión iniciada. No llegó ningún aviso. | **Supuesto:** Mercado Pago no permite mezclar cuentas reales y de prueba; la aplicación está creada con la cuenta real del responsable. Para probar pagos de punta a punta hace falta una **aplicación creada por un usuario de prueba** («integrador»). |
| Con qué clave llega firmado el aviso | **Sin verificar.** Según la documentación de Mercado Pago, es la clave secreta **de la aplicación**. | Fase 3 valida la firma con la clave de la aplicación de la plataforma. Se verifica con el primer cobro de prueba completo, o el primero real con autorización. Si no valida, se valida consultando el pago a la API (como ya hace el webhook) y se registra. |
| Pedir menos permisos · aviso de desautorización | **Sin verificar.** | Quedan para la Fase 3. |

## 3. Diseño propuesto

### 3.1 Flujo
1. En **Configuración → Cobros**, el administrador (con `settings.manage`) toca **«Conectar con Mercado Pago»**.
2. El servidor genera `state` (aleatorio, de un solo uso, atado al hotel y al usuario, con vencimiento de 10
   minutos) y el par PKCE. Los guarda del lado del servidor y redirige a `auth.mercadopago.com/authorization`.
3. Mercado Pago vuelve a la URL fija `https://tuhotel.app/api/payments/mp/oauth/callback?code=…&state=…`.
4. El callback:
   - valida el `state` (existe, no venció, no se usó y es del mismo usuario con sesión);
   - verifica de nuevo `settings.manage` en ese hotel;
   - canjea el código e inmediatamente lo descarta.
5. Guarda `access_token` y `refresh_token` en **Vault** (como hoy), junto con `user_id`, `expires_at`,
   `live_mode` y `connected_at`. Queda auditado (`mp_connect`), sin valores.
6. Vuelve a Configuración → Cobros con «Mercado Pago conectado (cuenta ####)».

### 3.2 Datos (una migración, aditiva)
- **`hotel_payment_accounts`** suma:
  - `connection` (`manual` | `oauth`);
  - `mp_user_id`, `token_expires_at`, `refresh_token_secret_id`, `live_mode`, `connected_at`.
  - Las cuentas manuales de hoy siguen funcionando sin cambios.
- **Tabla `mp_oauth_states`:** `state`, `hotel_id`, `user_id`, `code_verifier` (en Vault o con hash),
  `expires_at` y `used_at`. Sin acceso para `authenticated`; la usa solo el servidor.
- **Funciones `SECURITY DEFINER`:**
  - `begin_mp_connect` y `complete_mp_connect`;
  - `refresh_mp_token`, solo `service_role`;
  - `disconnect_mp`, que reutiliza `delete_payment_account`.
  - Todas auditadas, todas verifican el hotel y ninguna devuelve secretos al panel.

### 3.3 Secretos de la plataforma
- `MP_OAUTH_CLIENT_ID` y `MP_OAUTH_CLIENT_SECRET` van como secretos del Worker (`wrangler secret`) y en
  `.env.local` para desarrollo. **Nunca** en el repositorio, en la base ni en la conversación.
- Si Mercado Pago firma los webhooks de los vendedores con la clave de la aplicación de la plataforma, se suma
  `MP_OAUTH_WEBHOOK_SECRET` (a confirmar en la Fase 2).

### 3.4 Renovación
- Un trabajo diario (`pg_cron` llamando a una ruta interna protegida, o al Worker programado) renueva los
  tokens que vencen en menos de 30 días. Guarda el nuevo `access_token` y el nuevo `refresh_token` en la misma
  operación.
- Si la renovación falla (revocado o vencido):
  - marca la cuenta «Reconectar» y deja de ofrecer «Pagar online»; la reserva por WhatsApp o email sigue;
  - avisa en el panel del hotel. No se manda email hasta que E.62 (Resend) esté activo.

### 3.5 Cobro y webhook
- La preferencia se crea con el `access_token` del hotel conectado, igual que hoy. `notification_url` sigue
  llevando el código de la reserva.
- El webhook valida la firma con la clave que corresponda (Fase 2) y **siempre** vuelve a consultar el pago con
  la API y el token del hotel, como hoy (D-112): estado aprobado, `external_reference` e importe.
- Si un hotel desautoriza la aplicación desde Mercado Pago, la próxima consulta da `forbidden`. Se marca
  «Reconectar» y la reserva queda pendiente, sin confirmarse sola.

### 3.6 Pantalla Configuración → Cobros
- **Sin cuenta:** botón principal «Conectar con Mercado Pago» y, en «Opciones avanzadas», la carga manual de
  hoy (para quien ya la usa).
- **Conectada:** «Conectada · cuenta #### · desde dd/mm», más el modo (prueba o real).
  «Desconectar» pide confirmación y borra los tokens de Vault.
- **Con error:** «Reconectar» con el motivo.

## 4. Fases

| Fase | Qué | Necesita del responsable | Migración |
|---|---|---|---|
| **0** | **Hecha (8.192), con el diagnóstico corregido.** La clave del webhook es obligatoria solo en **modo real**: sin ella, el guardado ya impide activar los cobros (y lo valida la base). En **sandbox** el aviso se acepta sin clave y el pago se verifica contra la API. El texto «(opcional)» era ambiguo, no falso. Ahora dice «obligatoria para cobrar en modo real» y el estado lo avisa en sandbox. | — | No |
| **1** | Terminar E.61 con la carga manual: el pago de prueba completo en sandbox. | Usuario de prueba y clave del webhook cargada (los pasos que ya te pasé) | No |
| **2** | **2a hecha (8.194)**, en §2.1. **2b pausada (8.197)**, en §2.2: `test_token` al renovar, renovación que anula el token anterior y cobro con el permiso conectado, comprobados; la firma del aviso, menos permisos y la desautorización quedan sin verificar. | Para retomar: una aplicación creada por un usuario de prueba | No |
| **3** | Implementación: migración, `begin`/`complete`/`disconnect`, callback y pantalla de Cobros. Pruebas de base (aislamiento por hotel, `state` de un solo uso y vencido, sin secretos en `authenticated`) y E2E con Mercado Pago simulado. | Revisar el PR; aplicar la migración (aviso antes) | Sí (0126) |
| **4** | Renovación automática y estado «Reconectar». | Autorizar el trabajo programado | Puede |
| **5** | Piloto: La Giraldilla conecta su cuenta real. **Activa cobros reales:** autorización explícita aparte, después de los términos y la privacidad (E.74). | Decisión de pasar a modo real | No |

## 5. Criterios de aceptación

1. **Conectar:** un vendedor de prueba se conecta desde Cobros sin copiar ninguna clave. El panel muestra
   «Conectada», y la base guarda solo referencias de Vault.
2. **Pago y confirmación:** un pago de prueba con la cuenta conectada confirma la reserva vía webhook, y la
   vuelta lleva al check-in web.
3. **Aislamiento:**
   - un `state` de otro hotel, de otro usuario, vencido o ya usado se rechaza;
   - un hotel no puede ver ni usar la conexión de otro;
   - ningún token aparece en respuestas, logs, auditoría ni capturas.
4. **Desconectar:** borra los tokens y deja de ofrecer «Pagar online».
5. **Revocación:** revocar desde Mercado Pago deja el hotel en «Reconectar», sin confirmar reservas falsamente.
6. **Renovación:** un token próximo a vencer se renueva y se guarda el `refresh_token` nuevo.
7. **Cuentas manuales:** las que ya existen siguen cobrando sin cambios.

## 6. Riesgos y preguntas abiertas
- **Firma del webhook con OAuth [verificar]:** si la firma la clave de la aplicación de la plataforma, esa clave
  pasa a ser crítica para todos los hoteles. Se guarda como secreto del Worker y se puede rotar.
- **Resuelto — comisión (D-221):** la plataforma **no** cobra comisión. No se usa `marketplace_fee`.
- **Resuelto — cuentas (D-221):** cada hotel conecta su propia cuenta. La cuenta del responsable se usa solo
  para pruebas, y el responsable no debe tener acceso a las cuentas de los hoteles.
  - Queda reflejado en los términos (`docs/17` §6): autorización limitada, cifrada, usada solo para cobrar y
    verificar, y revocable.
  - **Pendiente:** a nombre de quién se registra la «aplicación» de la plataforma en Mercado Pago, que es lo
    que ve el hotel al aceptar la conexión. Se define antes de la Fase 5.
- **La documentación de Mercado Pago se contradice** sobre el `refresh_token`. Por eso se lo trata como de un
  solo uso y se guarda siempre el nuevo.
- **Si el hotel cambia la contraseña de Mercado Pago,** se invalida el token. Se resuelve con el estado
  «Reconectar».

## 7. Fuera de alcance
- Cobrar comisión de plataforma.
- Split de pagos.
- Suscripciones.
- Devoluciones desde el panel. Hoy se hacen en Mercado Pago, y el pago en el sistema se corrige con un
  movimiento compensatorio.
