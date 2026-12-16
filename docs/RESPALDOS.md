# Respaldos de la base

Sin plan pago, Supabase **no hace respaldos automáticos**: si se pierde la base, no hay
restauración salvo el archivo que baja este script. El respaldo es de **solo lectura**
(`pg_dump` no modifica datos).

## Qué incluye y qué no

- **Incluye:** el esquema `public` completo —tablas y datos, funciones, políticas RLS,
  secuencias— en formato custom de `pg_dump` (comprimido, restaurable con `pg_restore`).
- **No incluye:** los esquemas administrados por Supabase (`auth`, `storage`, `vault`,
  `realtime`). En un proyecto Supabase nuevo esos esquemas ya vienen creados; los usuarios
  de `auth` (correos y claves) **no** viajan en este respaldo y hay que recrearlos o
  restaurarlos por otra vía (panel de Supabase).
- **No incluye los archivos del Storage** (fotos, PDF): el volcado de la base guarda
  solo sus referencias/URLs. Los archivos hay que respaldarlos aparte (descarga del
  bucket `website` y los demás buckets que use el hotel).

> El archivo `.dump` contiene los datos personales de huéspedes. Guardarlo como un
> secreto: disco cifrado o nube privada, nunca en el repositorio ni en un chat.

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

Deja `tuhotel-AAAAMMDD-HHMMSS.dump` + un `.json` al lado con tamaño, SHA-256 y versión
de `pg_dump` usados (para verificar integridad antes de restaurar).

**Cada cuánto:** una vez por semana **y antes de cada migración** (y antes de cualquier
deploy que incluya migración). Guardar **dos copias**: la carpeta local y otra fuera de
esta PC (disco externo o nube privada). Un respaldo que vive solo en el mismo disco que
la base no protege de nada.

## Cómo restaurar

### En un proyecto Supabase nuevo o vacío

1. Crear el proyecto y, en su base, los roles que las políticas usan (`authenticated`,
   `anon`, `service_role` ya existen en Supabase).
2. **Recrear antes los usuarios de `auth` con los mismos ids** (export del proyecto
   origen o alta manual con el mismo UUID: los datos de `public` los referencian por FK).
   Si se restaura sin ellos, los datos cargan igual, pero las claves foráneas hacia
   `auth.users` no se crean y `pg_restore` termina con errores de ese tipo (verificado
   en la prueba local de M1).
3. Restaurar el esquema `public`:

   ```powershell
   pg_restore --no-owner -d "postgresql://..." tuhotel-20261215-223045.dump
   ```

   Si aparecen avisos por roles de Supabase que no existen en destino, son esperables;
   lo importante es que las tablas queden con datos (verificar conteos, abajo).
4. Volver a descargar el bucket `website` del Storage.

### En una base local descartable (prueba o recuperación rápida)

```powershell
# 1) Base vacía + roles mínimos, una función auth.uid() de mentira (las políticas de
#    RLS la referencian; igual que en tests/db/global-setup.ts) y las extensiones
#    comunes (btree_gist, pgcrypto, pg_trgm).
# 2) Restaurar (con --disable-triggers los datos cargan completos aunque falten los
#    usuarios de auth; las FK hacia auth.users no se crean hasta recrearlos):
pg_restore --no-owner --disable-triggers -d "postgres://postgres@127.0.0.1:5433/respaldo" tuhotel-20261215-223045.dump
# 3) Verificar conteos contra el origen (deben coincidir):
psql "postgres://..." -c "select (select count(*) from hotels),(select count(*) from rooms),(select count(*) from bookings),(select count(*) from rates);"
```

> Verificado en M1 (15/12/2026): respaldo real contra la base vigente y restauración en
> un PostgreSQL local descartable —los conteos de las **56 tablas de `public`**
> coincidieron fila por fila con el origen (hoteles 5, habitaciones 13, tarifas 97,
> reservas 268 en esa prueba)—; solo falló la creación de FK hacia `auth.users` por no
> existir esos usuarios en la base local vacía, como se anticipa arriba.

### Verificar un archivo antes de confiar en él

```powershell
# El SHA-256 del .json acompañante debe coincidir con el archivo:
Get-FileHash tuhotel-20261215-223045.dump -Algorithm SHA256
```
