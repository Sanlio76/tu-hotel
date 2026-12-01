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
| `npm test` | 230 pruebas: 106 unitarias + 124 de base de datos real |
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

8. Entrar con `duenia.demo@lagiraldilla.local` / `Demo1234!`.

### Usuarios ficticios

| Correo | Rol | Hotel |
|---|---|---|
| `admin.demo@lagiraldilla.local` | ADMIN global | — |
| `duenia.demo@lagiraldilla.local` | Dueña / administradora | Demo Giraldilla |
| `recepcion.demo@lagiraldilla.local` | Recepción | Demo Giraldilla |
| `contenido.demo@lagiraldilla.local` | Contenido | Demo Giraldilla |
| `limpieza.demo@lagiraldilla.local` | Limpieza | Demo Giraldilla |
| `otrohotel.demo@lagiraldilla.local` | Dueño | Demo Otro Hotel |

Contraseña ficticia de demostración de todos: `Demo1234!`. **Nunca** usar estas credenciales en producción.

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
