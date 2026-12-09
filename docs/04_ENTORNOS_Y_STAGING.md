# Entornos y puesta en marcha

## Estado actual

| Entorno | Estado | Qué falta |
|---|---|---|
| Local (código) | **Operativo** | Nada: `npm install` + `npm run dev` |
| Local (base de datos) | **Operativo para pruebas** | PostgreSQL efímero automático en `npm test` |
| Staging | **Operativo** | Proyecto Supabase con datos ficticios, verificado el 21/11/2026 |
| Producción | Fuera de alcance | Etapa 8 |

Proyecto de staging: `seyzewovacqbgiowpdkh.supabase.co` (plan gratuito, región São Paulo).
Es un entorno de desarrollo, **no un dominio público ni de producción**. Las credenciales viven solo en `.env.local`.

---

## Puesta en marcha local

```powershell
npm install
npm run dev
```

Sin `.env.local` la aplicación arranca igual y muestra un aviso de configuración.
El endpoint `/api/health` responde sin base de datos.

### Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript estricto |
| `npm test` | 257 pruebas: 133 unitarias + 124 de base de datos real |
| `npm run test:unit` | Solo unitarias puras (sin base de datos) |
| `npm run test:db` | Solo base: aislamiento, permisos, auditoría, reglas y exclusión |
| `npm run test:coverage` | Cobertura de los módulos puros del editor |
| `npm run test:e2e` | 6 E2E contra la build local; requiere `.env.local` y seed demo |
| `npm run db:migrate` | Aplica migraciones a `DATABASE_URL` |
| `npm run seed:demo` | Carga usuarios y hoteles ficticios en staging |

`npm test` levanta un PostgreSQL efímero con `embedded-postgres`, sin Docker. Emula `auth.uid()`
igual que Supabase y aplica las migraciones reales. El puerto es libre por defecto;
`TEST_PG_PORT` permite fijarlo. Los E2E usan `3100` por defecto y `E2E_PORT` lo cambia.

---

## Crear staging (requiere autorización)

1. Crear un proyecto **gratuito** en Supabase, región **South America (São Paulo)**.
2. Abrir el proyecto y usar el botón **Connect** (arriba a la derecha del dashboard):
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `Publishable key` (`sb_publishable_...`) o la `anon` legacy → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. En **Project Settings → API Keys**, revelar la **secret key** (`sb_secret_...`) o la
   `service_role` legacy → `SUPABASE_SERVICE_ROLE_KEY` (solo servidor).
4. En **Connect → Session pooler**, copiar la URI y reemplazar `[YOUR-PASSWORD]`:
   - Es IPv4 y funciona en el plan gratuito. La conexión *Direct* es solo IPv6 y puede fallar.
   - Si no tenés la contraseña: **Connect → Reset database password**.
5. Verificar el archivo sin exponer valores:

   ```powershell
   npm run env:check
   ```

6. Aplicar el esquema:

   ```powershell
   npm run db:migrate
   ```

7. Cargar datos ficticios:

   ```powershell
   npm run seed:demo
   ```

8. Entrar con la cuenta del hotel demo (ver *Usuarios ficticios*). Las contraseñas se definen por
   entorno (`SEED_*`) o desde **Administración global → Usuarios**; no van en el repositorio.

### Usuarios

| Correo | Rol | Hotel |
|---|---|---|
| El email del responsable (variable `SEED_ADMIN_EMAIL`) | ADMIN global + administrador del hotel | Demo Giraldilla |
| `usuario@lagiraldilla.local` | Administrador del hotel (control total, incluye editor web) | Demo Giraldilla |

- Las contraseñas **no** se guardan en el repo: se generan desde **Administración global → Usuarios**
  y se entregan por un canal seguro; se pueden restablecer desde la misma pantalla.
- `npm run seed:demo` crea/actualiza estas cuentas si están definidas `SEED_ADMIN_EMAIL` /
  `SEED_ADMIN_PASSWORD` (y opcionalmente `SEED_DEMO_EMAIL` / `SEED_DEMO_PASSWORD`).
- El alta de usuarios y el cambio de contraseña quedan auditados (`audit_log`).
- Un **administrador de hotel** gestiona los usuarios de **su** hotel desde `Equipo` (dentro del
  panel), sin ver otros hoteles ni `/admin` global.
- **Nunca** usar estas credenciales en producción.

---

## Reglas de staging

- Datos 100 % ficticios.
- Email, WhatsApp, pagos e integraciones desactivados o simulados.
- Acceso protegido; no indexar.
- El plan gratuito puede pausar proyectos inactivos: "despertar" el entorno antes de una demo.
- Antes de cualquier dato real: plan pago con backups, revisión legal y autorización.

---

## Verificación de aceptación de la Etapa 1

| Criterio | Evidencia |
|---|---|
| Aislamiento entre hoteles | `tests/db/isolation.test.ts` — 15 pruebas |
| Permisos en servidor | `has_permission()` + `requirePermission()` + pruebas |
| Baja inmediata de sesiones | `auth.admin.signOut` / `deleteUser` (pendiente de probar en staging) |
| Auditoría inmutable | Triggers + prueba de `DELETE` bloqueado |
| Sin secretos en el repo | `.gitignore`, `.env.example` vacío, revisión manual |
| Staging con datos ficticios | **Verificado**: `npm run verify:staging` → 7/7 |
