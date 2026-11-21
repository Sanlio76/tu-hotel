# Entornos y puesta en marcha

## Estado actual

| Entorno | Estado | Qué falta |
|---|---|---|
| Local (código) | **Operativo** | Nada: `npm install` + `npm run dev` |
| Local (base de datos) | **Operativo para pruebas** | PostgreSQL efímero automático en `npm test` |
| Staging | **Bloqueado** | Crear el proyecto de Supabase (requiere cuenta y autorización del responsable) |
| Producción | Fuera de alcance | Etapa 8 |

El bloqueo de staging no es técnico: crear el proyecto implica abrir una cuenta en un proveedor
externo. Según las reglas del proyecto, eso requiere autorización explícita.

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
| `npm test` | Pruebas unitarias + base de datos real (26 pruebas) |
| `npm run test:db` | Solo aislamiento, permisos, auditoría y exclusión |
| `npm run db:migrate` | Aplica migraciones a `DATABASE_URL` |
| `npm run seed:demo` | Carga usuarios y hoteles ficticios en staging |

`npm test` levanta un PostgreSQL efímero con `embedded-postgres`, sin Docker. Emula `auth.uid()`
igual que Supabase y aplica las migraciones reales.

---

## Crear staging (requiere autorización)

1. Crear un proyecto **gratuito** en Supabase, región **South America (São Paulo)**.
2. En *Project Settings → API*, copiar:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` → `SUPABASE_SERVICE_ROLE_KEY` (solo servidor)
3. Copiar `.env.example` a `.env.local` y completar los tres valores.
4. En *Project Settings → Database*, copiar la cadena de conexión (URI) con la contraseña.
5. Aplicar el esquema:

   ```powershell
   $env:DATABASE_URL="postgresql://postgres:...@...:5432/postgres"
   npm run db:migrate
   ```

6. Cargar datos ficticios:

   ```powershell
   npm run seed:demo
   ```

7. Entrar con `duenia.demo@lagiraldilla.local` / `Demo1234!`.

### Usuarios ficticios

| Correo | Rol | Hotel |
|---|---|---|
| `admin.demo@lagiraldilla.local` | ADMIN global | — |
| `duenia.demo@lagiraldilla.local` | Dueña / administradora | Demo Giraldilla |
| `recepcion.demo@lagiraldilla.local` | Recepción | Demo Giraldilla |
| `contenido.demo@lagiraldilla.local` | Contenido | Demo Giraldilla |
| `limpieza.demo@lagiraldilla.local` | Limpieza | Demo Giraldilla |
| `otrohotel.demo@lagiraldilla.local` | Dueño | Demo Otro Hotel |

Contraseña de todos: `Demo1234!`. **Nunca** usar estas credenciales en producción.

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
| Staging con datos ficticios | **Pendiente**: requiere crear el proyecto |
