# Checklist · Piloto con la propietaria

Fecha: **09/12/2026** · Estado: **piloto desplegado** (D-093) · Datos **ficticios** (D-065/D-066).

Este documento ordena la preparación y la demostración del piloto. No es una aprobación del hotel:
las decisiones que afectan al negocio se marcan como **decisión pendiente** de la propietaria.
Nunca incluye contraseñas ni datos personales.

---

## 0. Antes de mostrar (bloqueantes de seguridad)

El piloto está **público** en `workers.dev`. Hoy hay **dos cuentas**: el admin global (el responsable)
y el usuario del hotel demo con control total. Antes de mostrarlo:

- [ ] **Definir la contraseña** de cada cuenta (se genera/restablece en **Administración global →
      Usuarios**) y entregarla **por canal seguro** (no en el repo ni en el chat).
- [ ] Decidir acceso: dejarlo público con datos ficticios **o** restringirlo (Cloudflare Access /
      allowlist de IP). Ver *pregunta abierta* Q1.
- [ ] Revisar **Preview URLs** (`preview_urls` en `wrangler.jsonc`): desactivarlas si no se usan.
- [ ] Confirmar en `/api/health` que `env` es `staging` y los datos siguen siendo ficticios.
- [ ] (Recomendado) activar **2FA** en la cuenta del admin desde `/account/security`.

## 1. Qué está desplegado (hecho comprobado)

- **URL:** https://la-giraldilla-plataforma.lagiraldilla.workers.dev
- **Backend:** Supabase de staging (`seyzewovacqbgiowpdkh`, São Paulo), `APP_ENV=staging`.
- **Datos:** hotel ficticio `demo-giraldilla` (2 hoteles, 2 usuarios, 6 habitaciones, reservas demo).
- **Verificado:** `/api/health`, `/`, `/login`, `/h/demo-giraldilla` → 200; **E2E 6/6** contra producción
  (público, panel, editor, reserva web; el caso de recepción se omite sin esa cuenta) y
  **45/45** comprobaciones de `verify:staging`; bundle 2,18 MiB (< 3 MiB).

## 2. Accesos y roles

| Rol | Cuenta | Uso en la demo |
|---|---|---|
| Admin global + administrador del hotel | El email del responsable | Todo el hotel, alta de usuarios y contraseñas, ajustes, reportes, publicación |
| Administrador del hotel demo | `usuario@lagiraldilla.local` | Todo lo del hotel, incluido el editor web |

> Las contraseñas no están en el repo: se generan y restablecen desde `/admin` y se entregan por un
> canal seguro. El hotel público es `/h/demo-giraldilla`. El segundo hotel (`demo-otro-hotel`) queda
> sin usuarios.

**Gestión de usuarios por nivel:**
- **Admin global** (`/admin`): crea usuarios para cualquier hotel y cualquier rol.
- **Administrador de hotel** (`Equipo`, dentro del panel): crea usuarios **solo de su hotel**, cambia
  roles, restablece contraseñas y activa/desactiva acceso. No ve otros hoteles ni accede a `/admin`.

## 3. Recorrido de demo por módulo

### Sitio público
- [ ] Home del hotel: textos, imágenes, datos de contacto y widget de reserva.
- [ ] Enviar una **solicitud de reserva web** y verla llegar al panel.
- [ ] Hotel inexistente devuelve 404.
- [ ] Revisar en mobile (< 640 px): lienzo en una columna y legibilidad.

### Panel
- [ ] Login y logout; redirección a `/dashboard`.
- [ ] **Calendario**: ocupación, colores por estado, navegación de mes.
- [ ] **Reservas**: alta manual, estados, asignación de habitaciones, validación de solapamientos.
- [ ] **Huéspedes**: alta y búsqueda.
- [ ] **Recepción**: check-in / check-out.
- [ ] **Housekeeping** y **Mantenimiento**: estados de limpieza/incidencias.
- [ ] **Reportes**: descarga **CSV** (funciona). **PDF**: aviso de no disponible en este entorno
      (responde 501 por `REPORT_PDF_ENABLED=false`).
- [ ] **Editor del sitio**: editar bloques, guardar borrador, **previsualizar** y **publicar**; subir
      una imagen.
- [ ] **Asistente IA**: funciona en modo local/mock (sin costo ni clave externa).
- [ ] **Notificaciones** y **Seguridad de la cuenta** (2FA opcional).

## 4. Límites del piloto (lo que todavía NO hace)

| Área | Estado actual |
|---|---|
| Pagos | Mercado Pago **sandbox**, sin cobros reales activos |
| Emails | **Simulados** (sin Resend ni dominio verificado) |
| PDF de reportes | **501** en Workers; solo CSV |
| Datos reales | **Prohibidos** sin autorización y revisión legal (D-066) |
| Dominio | Subdominio `workers.dev` (sin dominio propio) |
| WhatsApp | No incluido |
| Channel Manager / OTAs / agenda turística | No diseñado |

## 5. Decisiones que necesitamos de la propietaria

- [ ] **Dominio**: seguir en `workers.dev` o comprar dominio propio (`.com`/`.com.ar`).
- [ ] **2FA obligatorio** para administradores en producción (`MFA_ENFORCEMENT_ENABLED=true`) y si se
      extiende a todos los roles.
- [ ] **Registro municipal de huéspedes**: ¿qué datos exige la municipalidad? (ver `ASSUMPTIONS.md`).
- [ ] **Facturación / moneda**: régimen fiscal y moneda de los movimientos.
- [ ] **Pagos y emails reales**: cuándo y con qué proveedor se activan (requieren autorización).
- [ ] **Datos personales**: política de privacidad y base legal antes de cargar datos reales.
- [ ] **OTAs / Channel Manager**: si entra en el alcance del piloto.

## 6. Criterios de aceptación del piloto

Se considera aceptado cuando, **sin asistencia del desarrollo**, la propietaria puede:

1. Recibir una solicitud de reserva web y verla en el panel.
2. Crear una reserva manual, hacer check-in y check-out, y ver la ocupación en el calendario.
3. Editar y **publicar** el sitio del hotel, incluyendo una imagen.
4. Descargar un reporte en CSV.
5. Entrar y salir del panel con su cuenta y, si se activó, usar 2FA.

Sin errores bloqueantes y con los datos de prueba intactos.

## 7. Preguntas abiertas y supuestos

- **Q1 (seguridad):** ¿el piloto se muestra público con datos ficticios o se restringe el acceso?
  *Supuesto por defecto:* público, con credenciales rotadas y datos ficticios.
- **Q2:** ¿se usa un dominio propio ya o se espera al cierre del piloto?
- **Q3:** ¿quién administra las cuentas del personal y con qué roles?
- **Q4:** ¿qué datos exige el registro municipal y en qué formato?

## 8. Registro de la sesión (completar el día de la demo)

- Fecha y participantes:
- Módulos recorridos:
- Hallazgos (bloqueantes / mejoras):
- Decisiones tomadas:
- Próximos pasos y responsables:

---

**Referencias:** `docs/12_PLAN_ETAPA_8_PILOTO.md` (plan), `docs/18_MANUAL_USO.md` (manual),
`docs/20_DESPLIEGUE_CLOUDFLARE.md` (infra), `WORKLOG_AI.md` 8.40.
