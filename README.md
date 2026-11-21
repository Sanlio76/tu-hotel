# La Giraldilla — Plataforma hotelera

Plataforma web modular y multi-hotel. **Hotel La Giraldilla** (Chascomús, Buenos Aires) es el primer
establecimiento; la arquitectura se diseña desde el inicio para incorporar otros hoteles sin mezclar datos.

> Este repositorio es el **proyecto nuevo**, construido desde cero.
> El programa, sitio y editor anteriores **no se reutilizan** como base. El material previo queda intacto en
> `D:\PROYECTOS\PDF LA GIRALDILLA` y no se modifica desde acá.

## Estado

| Etapa | Estado |
|---|---|
| 0 · Paquete de inicio desde cero | **Completada** (21/11/2026) |
| 1 · Fundación | **Completada y verificada en staging** (21/11/2026) |
| 2 · Núcleo de reservas | **Completada y verificada en staging** (21/11/2026) |
| 3 · Web pública y primera demostración | **Completada y verificada en staging** (21/11/2026) |
| 4 · Editor visual fase 1 | **Completada y verificada en staging** (21/11/2026) |
| 5 · Editor visual fase 2 (Estudio ADMIN) | **Completada y verificada en staging** (21/11/2026) |
| 6 · Operación diaria | **Completada y verificada en staging** (21/11/2026) |
| 7 · Reportes, iCal y QR | **Completada y verificada en staging** (21/11/2026) |

La Fundación incluye: esquema multi-hotel con RLS, autenticación, roles y permisos como datos,
auditoría inmutable, ADMIN global mínimo, restricción de exclusión, pruebas automáticas sobre
PostgreSQL real y staging con datos ficticios.

El Núcleo de reservas incluye: habitaciones y categorías, calendario con bloqueos, reservas
manuales multi-habitación con origen y total en centavos, reserva pendiente con vencimiento,
reglas de estadía por categoría, prevención de sobreventa bajo concurrencia y transiciones con
trazabilidad. Ver `docs/05_PLAN_ETAPA_2_RESERVAS.md`.

## Arranque rápido

```powershell
npm install
npm test          # 123 pruebas: unitarias + base de datos (aislamiento, RLS, reglas, pagos…)
npm run dev       # http://localhost:3000
npm run build
npm run test:e2e  # Playwright contra la build de producción (requiere staging)
```

La aplicación arranca sin base de datos y muestra un aviso de configuración.
Para conectar staging, seguir `docs/04_ENTORNOS_Y_STAGING.md`.

## Stack

Next.js 16 (App Router) · TypeScript estricto · Tailwind CSS 4 · Supabase (PostgreSQL, Auth, RLS) ·
Vitest · PostgreSQL efímero para pruebas (sin Docker) · Playwright (E2E).

## Documentación

| Archivo | Contenido |
|---|---|
| `docs/00_PAQUETE_DE_INICIO.md` | Alcance, usuarios, módulos, etapas, recorrido demostrable |
| `docs/01_ARQUITECTURA_INICIAL.md` | Comparación de stacks y arquitectura propuesta |
| `docs/02_MODELO_DE_DATOS.md` | Tablas, funciones, políticas RLS y exclusión |
| `docs/03_MATRIZ_DE_PERMISOS.md` | Matriz propuesta por rol (a validar con el hotel) |
| `docs/04_ENTORNOS_Y_STAGING.md` | Entornos, comandos y puesta en marcha de staging |
| `BACKLOG.md` | Backlog priorizado por etapa |
| `DECISIONS.md` | Decisiones confirmadas con fecha y origen |
| `ASSUMPTIONS.md` | Supuestos configurables de demostración |
| `WORKLOG_AI.md` | Registro de trabajo, verificación y pendientes |
| `AGENTS.md` | Reglas obligatorias para asistentes de IA y colaboradores |

## Reglas que no se negocian

1. Datos ficticios en desarrollo y staging. Nunca datos reales de huéspedes.
2. Aislamiento por hotel en base de datos, backend, archivos, búsquedas y exportaciones.
3. Permisos verificados en el servidor, no solo en la interfaz.
4. Dinero como enteros (centavos) con moneda; los movimientos no se editan ni se borran.
5. Sin secretos en el código ni en la documentación.
6. Nada de pagos reales, envíos reales, publicación, despliegue a producción ni integraciones externas sin
   autorización explícita para esa acción.

## Cómo se trabaja

Un paso por vez. Antes de cada entrega se informa qué cambia y qué artefactos quedan listos; después se
resume archivo, decisión, evidencia, estado y próximo paso. Las propuestas del plan no se presentan como
políticas aprobadas por el hotel.

## Próximo paso

Autorizar la creación del proyecto de staging y avanzar a la **Etapa 2 · Núcleo de reservas**.
