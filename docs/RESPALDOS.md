# Respaldos de la base

Sin plan pago, Supabase **no hace respaldos automáticos**: si se pierde la base, no hay
restauración salvo el archivo que baja este script. El respaldo es de **solo lectura**
(`pg_dump` no modifica datos).

## Qué incluye y qué no

- **Incluye (archivo principal):** el esquema `public` completo —tablas y datos,
  funciones, políticas RLS, secuencias— en formato custom de `pg_dump` (comprimido,
  restaurable con `pg_restore`).
- **Incluye (archivo aparte, solo datos):** `auth.users` y `auth.identities` de
  `auth` (M1b), para poder restaurar las cuentas **con los mismos ids** antes que
  `public`. Sin este archivo, los datos de `public` cargan pero las FK hacia
  `auth.users` no se crean y nadie puede ingresar con su cuenta.
- **No incluye:** el resto de los esquemas administrados por Supabase (`storage`,
  `vault`, `realtime`, ni el resto de `auth`: sesiones, refresh tokens y factores
  MFA **no** viajan —tras restaurar, cada usuario vuelve a entrar y, si usaba doble
  factor, debe re-inscribirlo—). Esos esquemas ya vienen creados en un proyecto
  Supabase nuevo; la estructura de `auth.users`/`auth.identities` se recrea aparte
  si el destino es un PostgreSQL común (ver «base local descartable»).
- **No incluye los archivos del Storage** (fotos, PDF): el volcado de la base guarda
  solo sus referencias/URLs. Los archivos hay que respaldarlos aparte (procedimiento
  recomendado más abajo).

> ⚠ **El archivo `tuhotel-auth-*.dump` es el más sensible de los dos:** contiene
> hashes de contraseñas y datos personales. Guardarlo cifrado, no subirlo a ningún
> sitio público, no compartirlo por chat ni mail, y borrar los temporales de prueba.
> El `.dump` de `public` también contiene datos personales de huéspedes: mismo trato.
> Ninguno de los dos va al repositorio (el script además rechaza guardarlos adentro).

## Requisitos (una sola vez)

Herramientas cliente de PostgreSQL (`pg_dump`):

```powershell
winget install PostgreSQL.PostgreSQL.17   # requiere administrador
```

Sin administrador alcanza la instalación de usuario (`scoop install postgresql`):
trae las mismas herramientas en `~\scoop\apps\postgresql\current\bin` y las agrega
al PATH de usuario (abrir una terminal nueva). Si el `bin` no queda en el PATH, no pasa
nada: el script también acepta `PG_BIN_DIR` (la carpeta que contiene `pg_dump.exe`,
ej. `C:\Program Files\PostgreSQL\17\bin`).

## Configuración (`.env.local`, nunca versionado)

```ini
# Misma cadena «Session pooler» (puerto 5432) que DATABASE_URL.
BACKUP_DATABASE_URL=postgresql://...
# Carpeta FUERA del repositorio donde quedan los respaldos (se crea si falta).
BACKUP_DIR=D:\Respaldos\tuhotel
```

El script **falla con mensaje claro** si falta alguna variable, si `pg_dump` no está o
si `BACKUP_DIR` apunta dentro del repo. La cadena de conexión y la contraseña nunca se
imprimen: viajan al proceso `pg_dump` por variables de entorno de libpq, no por comando.

## Cómo correrlo

```powershell
npm run db:backup
```

Deja el par de la misma marca de tiempo, cada uno con su `.json` (tamaño, SHA-256 y
versión de `pg_dump`):

- `tuhotel-AAAAMMDD-HHMMSS.dump` — esquema `public`.
- `tuhotel-auth-AAAAMMDD-HHMMSS.dump` — **solo datos** de `auth.users`/`auth.identities`.

Ambos volcados van primero a temporales: solo aparecen con su nombre final si salieron
bien los dos. Si el rol de la conexión no puede leer las tablas de `auth`, el script
falla con un mensaje claro y **no deja ningún archivo**. Al terminar avisa en pantalla
que el archivo de `auth` es sensible (hashes y datos personales).

**Cada cuánto:** una vez por semana **y antes de cada migración** (y antes de cualquier
deploy que incluya migración). Guardar **dos copias**: la carpeta local y otra fuera de
esta PC (disco externo o nube privada). Un respaldo que vive solo en el mismo disco que
la base no protege de nada.

## Archivos del Storage: procedimiento recomendado (no implementado)

Los archivos (fotos de habitaciones, PDF del portal y de reglas, logos) viven en los
buckets de Supabase Storage y **no** van en los `.dump`. Procedimiento recomendado,
para ejecutar a mano hasta que exista un script:

1. **Inventario:** en el panel de Supabase (Storage), anotar cada bucket con su
   configuración (público/privado), cantidad de objetos y tamaño total.
2. **Descarga manual:** desde el panel, descargar cada bucket (o carpeta por carpeta si
   el bucket es grande) a la misma carpeta privada de respaldos, conservando la
   estructura de claves (rutas dentro del bucket).
3. **Alternativa futura (script de servidor):** listar buckets/objetos paginando con la
   clave de servicio —solo en un script de servidor, nunca en el navegador— y descargar
   el árbol completo con manifiesto (ruta, tamaño, SHA-256). Recién se implementa
   cuando se pida; hasta entonces vale la descarga manual del paso 2.
4. **Restauración:** recrear los buckets con el mismo nombre y visibilidad, subir los
   objetos conservando las claves, y verificar cantidad/tamaños contra el inventario
   del paso 1 abriendo algunas fotos/PDF (portal y reglas).
5. **Frecuencia:** la misma rutina que la base (semanal y antes de cada migración),
   guardando los archivos junto a los `.dump` en la copia privada y en la copia fuera
   de esta PC.

## Cómo restaurar

### En un proyecto Supabase nuevo o vacío (orden exacto: primero `auth`, después `public`)

1. Crear el proyecto y, en su base, los roles que las políticas usan (`authenticated`,
   `anon`, `service_role` ya existen en Supabase).
2. **Restaurar primero los usuarios** (archivo aparte, solo datos; conserva los mismos
   ids y las contraseñas hasheadas, que solo funcionan si el destino corre la misma
   configuración de `auth` —si no, habrá que resetear claves—):

   ```powershell
   pg_restore --data-only --no-owner -d "postgresql://..." tuhotel-auth-20261215-223045.dump
   ```

   Verificar que la cantidad de usuarios coincide con el origen
   (`select count(*) from auth.users` / `auth.identities` en ambos lados).
3. **Recién después, restaurar el esquema `public`** (ahora las FK hacia `auth.users`
   se crean sin errores de ese tipo):

   ```powershell
   pg_restore --no-owner -d "postgresql://..." tuhotel-20261215-223045.dump
   ```

   Si aparecen avisos por roles de Supabase que no existen en destino, son esperables;
   lo importante es que las tablas queden con datos (verificar conteos, abajo).
4. Reconfigurar el proveedor de autenticación del proyecto (URL del sitio, etc.),
   probar un ingreso real, y recordar que **el segundo factor (MFA) no viaja**: quien
   lo usaba debe re-inscribirlo. Volver a subir los buckets del Storage.

### En una base local descartable (prueba o recuperación rápida)

```powershell
# 0) Extensiones que la estructura de auth/public puede necesitar:
#    citext (email), pgcrypto, btree_gist, pg_trgm.
# 1) Crear la estructura mínima de auth (solo las dos tablas) desde el origen:
#    primero el esquema (el volcado --table no lo crea solo); los errores de
#    triggers/funciones propias de Supabase son esperables; en Supabase destino
#    este paso no hace falta porque el esquema ya existe
psql "postgres://postgres@127.0.0.1:5433/respaldo" -c "create schema if not exists auth"
pg_dump --schema-only --table=auth.users --table=auth.identities `
  -f auth-schema.sql "postgresql://<origen>"
psql "postgres://postgres@127.0.0.1:5433/respaldo" -f auth-schema.sql
#    + roles mínimos y una función auth.uid() de mentira (las políticas de RLS la
#    referencian; igual que en tests/db/global-setup.ts), si el paso 1 no los creó.
# 2) Primero los datos de auth (los ids se conservan tal cual):
pg_restore --data-only --no-owner --disable-triggers `
  -d "postgres://postgres@127.0.0.1:5433/respaldo" tuhotel-auth-20261215-223045.dump
# 3) Después el esquema public completo:
pg_restore --no-owner --disable-triggers `
  -d "postgres://postgres@127.0.0.1:5433/respaldo" tuhotel-20261215-223045.dump
# 4) Verificar conteos y FK (deben coincidir / existir):
psql "postgres://..." -c "select (select count(*) from auth.users),(select count(*) from auth.identities),(select count(*) from hotels),(select count(*) from rooms),(select count(*) from bookings),(select count(*) from rates);"
psql "postgres://..." -c "select count(*) from pg_constraint where contype='f' and confrelid='auth.users'::regclass;"
```

> **Excepción conocida en la restauración de `public` (diagnóstico del 16/12/2026, sin
> corregir —decisión pendiente del responsable):** la creación de la FK
> `bookings_guest_id_fkey` (`public.bookings.guest_id` → `public.guests(id)`) falla
> porque **en el origen ya hay 14 reservas huérfanas** (todas `cancelled`, del hotel
> demo, sin el huésped referenciado: 7 `guest_id` inexistentes × 2 reservas). El error
> literal al restaurar es `insert or update on table "bookings" violates foreign key
> constraint "bookings_guest_id_fkey"` con detalle `Key (guest_id)=(…) is not present
> in table "guests"`. Los datos cargan completos; lo único que no se crea es esa FK.
> No es orden de restauración ni extensión faltante. Opciones sobre la mesa (ninguna
> aplicada): **A)** borrar esas 14 reservas canceladas tras revisar sus líneas/pagos
> asociados; **B)** recrear los 7 huéspedes faltantes mínimos; **C)** reapuntarlas a un
> huésped genérico del hotel; **D)** dejar el origen como está y aceptar que esa FK no
> se cree al restaurar (salida de emergencia: restaurar excluyendo esa constraint del
> TOC con `pg_restore -l` hasta decidir). Hasta que se decida, todo restore va a
> reportar ese único error de FK además de los avisos esperables.
>
> Verificado en M1/M1b (15–16/12/2026): respaldo real contra la base vigente y
> restauración completa en un PostgreSQL local descartable (eliminado al terminar)
> siguiendo este orden —**auth primero, `public` después**—: conteos de origen y
> restaurado idénticos en `auth.users`/`auth.identities` (14 y 14 en esa prueba) y en
> las tablas clave de `public` (hoteles 5, habitaciones 13, tarifas 105, reservas
> 268), y las claves foráneas hacia `auth.users` **sí se crearon** (18, sin errores de
> ese tipo; en M1, sin el archivo de `auth`, no se creaban). En M1 las 56 tablas de
> `public` también habían coincidido fila por fila.
>
> **Actualización (16/12/2026): la excepción de `bookings_guest_id_fkey` ya no aplica.**
> Había 14 reservas canceladas del demo huérfanas (7 huéspedes inexistentes) que
> impedían crear esa FK al restaurar. Con respaldo previo del mismo día
> (`tuhotel-20261216-015509.dump`, 1.318.924 bytes, y su par de `auth`, 5.460 bytes,
> ambos con manifiesto) se re-verificó que seguían siendo exactamente esas 14 —todas
> canceladas, del demo, sin líneas, pagos, cargos ni ningún otro dependiente— y se
> borraron por id exacto en una sola transacción (14 filas). Control posterior:
> **0 huérfanas en las 3 FK de `bookings`** y total de reservas 268 → 254. Si en una
> restauración futura volviera a fallar esa FK, contar huérfanas antes de tocar nada:
> `select count(*) from bookings b where b.guest_id is not null and not exists
> (select 1 from guests g where g.id = b.guest_id)`.

### Prueba de restauración periódica (recomendada)

Un respaldo que nunca se restauró no es un respaldo:

- **Cada mes** (y siempre antes de una migración grande si la última prueba es vieja):
  restaurar el último par auth+public en una base local **descartable**, en el orden de
  arriba, y comparar conteos (`auth.users`, `auth.identities`, hoteles, habitaciones,
  reservas) y la existencia de FK hacia `auth.users`. Anotar fecha y resultado en el
  registro privado de respaldos (nunca el contenido), y **eliminar la base de prueba y
  cualquier volcado temporal al terminar** —en especial el de `auth`, que lleva hashes—.
- Si la prueba falla, ese respaldo no sirve: generar uno nuevo y repetir antes de
  confiar en la rutina semanal.

### Respaldo automático diario cifrado (Etapa 1 implementada; tarea programada en Etapa 2)

Orquestador: `scripts/backup-diario.ps1` (PowerShell 5.1, sin secretos adentro).
Flujo de cada corrida: **validar → respaldar → verificar SHA-256 → cifrar →
copiar a Drive → rotar → marcar OK**.

- **Configuración fuera del repo** (`D:\Respaldos\automatico\config.json`;
  crearla recién en la Etapa 2 con la clave real): `ageRecipient` (clave
  pública age, `age1...`; la **privada no vive en esta PC** ni en el repo),
  `ageExe` (`D:\Respaldos\automatico\tools\age\age.exe`, age portable
  v1.4.0 instalado en la Etapa 1 con SHA-256 verificado contra el digest de
  la release oficial), `drivePath`
  (`G:\Mi unidad\tuhotel-respaldo-cifrado`), `retentionDaily=7`,
  `retentionWeekly=4`, `localRetentionDaily=7`, `dedupeHours=20`,
  `staleHours=36`.
- **Validación primero, sin escribir nada:** si falta la clave pública, el
  `age.exe` o la carpeta de Drive, sale con error claro antes de respaldar.
- **Respaldo:** invoca el `db:backup` de siempre (lee `.env.local` internamente;
  la URL nunca está en el script ni en la tarea), toma el par más reciente de
  `D:\Respaldos\tuhotel` y verifica tamaño + SHA-256 de ambos volcados contra
  sus manifiestos. Si no coincide, aborta sin cifrar.
- **Cifrado y copia:** cada `.dump` se cifra con age a la clave pública
  (staging local en `automatico\cifrados\<marca>\`, que se borra tras copiar),
  los manifiestos viajan tal cual (no tienen secretos), y en Drive solo entran
  `.age`: copia a `diarios\.uploading-<marca>` y renombra a `diarios\<marca>`
  —una semana va también a `semanales\<marca>` (domingo o primera de la semana)—.
  Las copias locales en `D:` (y las manuales en `E:`) siguen **sin cifrar**,
  como hoy; a Drive solo viaja cifrado.
- **Rotación:** Drive conserva los últimos **7 diarios + 4 semanales**; en
  local quedan los últimos **7 pares** crudos en `D:\Respaldos\tuhotel`.
- **Dedupe:** si el marcador `automatico\ultimo-ok.txt` tiene menos de 20 h,
  registra «omitido» y sale sin respaldar (doble ejecución del día inofensiva).
- **Alerta:** si el último OK supera las **36 h**, escribe
  `ALERTA-respaldo-vencido.txt` en el escritorio y deja `WARN` en
  `automatico\backup-diario.log` (log sin secretos; el marcador solo se
  actualiza tras verificar la copia en Drive).
- **Restaurar desde el cifrado:** descifrar con la clave privada (fuera de la
  PC) un `.dump.age` a un temporal, verificar su SHA-256 contra el manifiesto
  copiado y seguir el procedimiento de restauración de arriba (auth → public).

**Activación (Etapa 2, aún no ejecutada):**

1. Generar el par de claves age **fuera de esta PC** (o con la privada
   llevada al gestor de contraseñas/offline apenas generada) y pegar solo la
   pública (`age1...`, X25519 de 62 caracteres o la híbrida ML-KEM de
   age ≥1.4, ~1959) en `ageRecipient` de `config.json`. Crear además la
   carpeta `G:\Mi unidad\tuhotel-respaldo-cifrado`.
2. Registrar la tarea (usuario actual, solo con sesión iniciada; sin
   contraseña guardada; `StartWhenAvailable` cubre lo perdido por apagado).
   La tarea apunta a una **copia del script fuera del repo**
   (`D:\Respaldos\automatico\backup-diario.ps1`), así un cambio de rama en la
   carpeta del proyecto no la mueve ni la rompe; el repo se pasa por
   `-RepoDir` (de ahí sale el `npm run db:backup`):

   ```powershell
   Copy-Item "D:\PROYECTOS\LaGiraldilla\plataforma-muse\scripts\backup-diario.ps1" "D:\Respaldos\automatico\backup-diario.ps1" -Force
   $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument '-NoProfile -ExecutionPolicy Bypass -File "D:\Respaldos\automatico\backup-diario.ps1" -ConfigPath "D:\Respaldos\automatico\config.json" -RepoDir "D:\PROYECTOS\LaGiraldilla\plataforma-muse"'
   $daily = New-ScheduledTaskTrigger -Daily -At 03:00
   $logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:COMPUTERNAME\$env:USERNAME"
   $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
   Register-ScheduledTask -TaskName "TuHotel-RespaldoDiario" -Action $action -Trigger $daily, $logon -Settings $settings -Description "Respaldo diario cifrado (age) a Google Drive" -Force
   ```
3. Corrida manual de prueba (`Start-ScheduledTask`) y verificación del log,
   la copia cifrada en Drive y una restauración de prueba descifrando con la
   clave privada.

Probado en la Etapa 1 (19/12/2026) **solo con archivos ficticios, clave age
descartable y carpetas temporales**: validación sin clave (falla sin escribir),
flujo completo (cifrado + copia + rotación a 7), dedupe <20 h, alerta >36 h y
descifrado byte a byte — todo limpio al terminar. No se cifró ni subió ningún
respaldo real y la tarea **no** fue creada. Errores de procedimiento ya
conocidos y corregidos en el script: el filtro de archivos del par debe ser
`tuhotel-<marca>.dump` (no anclar a dígitos) y la validación de la clave
acepta cualquier longitud bech32 `age1...` (age 1.4 genera claves híbridas
post-cuánticas largas por defecto).

### Verificar un archivo antes de confiar en él

```powershell
# El SHA-256 del .json acompañante debe coincidir con el archivo (ambos volcados):
Get-FileHash tuhotel-20261215-223045.dump -Algorithm SHA256
Get-FileHash tuhotel-auth-20261215-223045.dump -Algorithm SHA256
```
