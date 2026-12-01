# Cierre de Etapas 0–7 · La Giraldilla

Fecha de cierre: **21/11/2026**

Estado: **completadas y verificadas en staging**, con datos 100 % ficticios y servicios externos apagados.

> **Actualización 30/11/2026 (D-076):** el editor de bloques de las Etapas 4–5 fue reemplazado por un
> **lienzo único**. Este documento conserva la evidencia histórica del cierre; el estado vigente del
> editor y de la Etapa 8 está en `docs/12_PLAN_ETAPA_8_PILOTO.md` y
> `docs/14_CHECKLIST_ETAPA_8_LOCAL.md`.

---

## 1. Estado general

| Etapa | Alcance | Estado |
|---|---|---|
| 0 · Paquete de inicio | Reglas, stack, plan, decisión y supuestos | ✅ |
| 1 · Fundación | Multi-hotel, RLS, autenticación, auditoría, staging | ✅ verificado |
| 2 · Núcleo de reservas | Habitaciones, calendario, bloqueos, reservas, vencimiento, reglas | ✅ verificado |
| 3 · Web pública | Sitio por hotel, disponibilidad, solicitud pendiente | ✅ verificado |
| 4 · Editor fase 1 | Contenido editable, Storage, borrador + publicación | ✅ verificado |
| 5 · Editor fase 2 · Estudio | Bloques, colores, drag & drop, ES/EN, preview responsive | ✅ verificado |
| 6 · Operación diaria | Recepción, pagos inmutables, limpieza, mantenimiento, huéspedes | ✅ verificado |
| 7 · Reportes, iCal y QR | Reportes + export CSV/PDF, iCal, QR de check-in | ✅ verificado |
| 8 · Piloto y producción | Publicar, pagos/envíos reales, dominios | ⏸️ requiere autorización |

## 2. Evidencia final

| Métrica | Valor |
|---|---|
| Migraciones aplicadas en staging | `0001`–`0035` |
| Pruebas | **123** (20 archivos: 19 de base + 1 unitario) |
| `npm run verify:staging` | **45/45 comprobaciones correctas** |
| Typecheck / lint / build | sin errores |

## 3. Qué quedó funcionando

- **Multi-hotel** con aislamiento por hotel en DB (RLS + verificación en servidor), permisos por módulo/acción,
  auditoría inmutable y dinero en centavos.
- **Reservas**: categorías y habitaciones, calendario, bloqueos, reserva manual multi-habitación, reserva
  pendiente con vencimiento, reglas de estadía, prevención de sobreventa, transiciones (check-in/out).
- **Web pública** por hotel (`/h/[slug]`): bloques editables, idiomas ES/EN, disponibilidad conectada al
  inventario, solicitud de reserva pendiente con antiabuso.
- **Editor** (Estudio): drag & drop de bloques, colores libres, borrador + publicación, vista previa responsive.
- **Operación**: recepción (hoy, check-in/out con cobro), pagos inmutables, limpieza, mantenimiento, huéspedes.
- **Reportes**: ocupación, ingresos, llegadas/salidas, ADR con export CSV/PDF; iCal (reservas + feed de
  disponibilidad); QR de check-in por reserva.

## 4. Pendientes

### 4.1 Técnicos (reversibles, no bloquean la demo)

> Numeración: `P-01`… identifica pendientes técnicos del cierre de etapas. Las propuestas de
> decisión usan `P-001`… en `DECISIONS.md`; no son la misma serie.

| # | Pendiente | Origen | Naturaleza |
|---|---|---|---|
| P-01 | Monitoreo de errores (proveedor externo, p. ej. Sentry) | 1.10 | Requiere conectar un proveedor |
| P-02 | Primera ejecución del pipeline de CI | 1.9 | Requiere remoto GitHub |
| P-03 | 2FA para administradores | 1.5 | Activar en Supabase Auth | ✅ **Hecho** (21/11/2026) — TOTP: enrolar + desafío en login |
| P-04 | Verificar baja inmediata de sesiones | 1.5 | Flujo real de desactivación | ✅ **DB hecho** (bloqueo inmediato); token Auth = a nivel app |
| P-05 | Automatizar vencimiento con `pg_cron` | 2.4 | Habilitar extensión + `cron.schedule` | ✅ **script listo** (`scripts/pg-cron-setup.sql`); paso manual en Supabase |
| P-06 | Pantalla de configuración de reglas de estadía | 2.5 | UI sobre reglas ya en DB | ✅ **Hecho** (21/11/2026) |
| P-07 | Antiabuso por IP | 3.4 | Hoy: honeypot + límite por email | ✅ **Hecho** (21/11/2026) |
| P-08 | Dominios propios por hotel | 3.x | Configuración DNS/producción |
| P-09 | Fotos reales del establecimiento | 3.6 | Contenido real del hotel |

### 4.2 Requieren autorización explícita (Etapa 8 / transversal)

- **Etapa 8 · Piloto y producción**: publicar el sitio, activar pagos reales, envíos de email/WhatsApp reales,
  dominios propios, migración de datos existentes.
- **Channel Manager** y **agenda turística** (transversal, sujetos a autorización y presupuesto).

### 4.3 Preguntas que pueden esperar (se cierran sobre la demo)

Cancelaciones y devoluciones · pasarela de pagos · facturación fiscal · registro legal de huéspedes ·
moneda e inflación · cierre de caja y arqueos · plantillas de notificación · migración de datos ·
precio mensual · contrato, términos y capacitación · situación frente a la Municipalidad.

---

**Hecho comprobado** vs **pendiente**: todo lo anterior está verificado contra staging; los pendientes son
explícitamente reversibles o requieren autorización, y no afectan la demo actual.
