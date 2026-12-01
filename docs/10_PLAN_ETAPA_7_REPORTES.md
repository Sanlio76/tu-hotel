# Etapa 7 · Reportes, iCal y QR — Plan detallado

> Estado: **PROPUESTA, a aprobar por el responsable antes de escribir código.**
> Fecha: 21/11/2026. Sin código ni migraciones aplicadas todavía.
>
> **Registro histórico:** plan que originó la Etapa 7. Reportes quedaron limitados a 366 días
> (D-074) y el iCal escapa UID, CR y LF; ver `docs/14_CHECKLIST_ETAPA_8_LOCAL.md` y
> `docs/19_AUDITORIA_GENERAL.md`.

Leyenda: **[Hecho]** ya construido · **[Propuesta]** diseño listo para implementar ·
**[Supuesto]** decisión tomada para no frenar (se puede cambiar).

---

## 1. Objetivo

Darle al hotel **visibilidad** (reportes), **integración con calendarios** (iCal) y **comodidad**
(QR de check-in).

---

## 2. Alcance

### Entra

- **Reportes** con varias métricas: ocupación, ingresos, llegadas, salidas y tarifa media.
- **Exportación** en **CSV y PDF** (a elección).
- **iCal (ambos)**: exportar las reservas a `.ics` y un **feed público de disponibilidad**.
- **QR de check-in**: código QR por reserva para identificar/hacer check-in.

### No entra (posterior / autorización)

- Channel manager / sincronización con OTAs.
- Facturación electrónica.
- Auto check-in completo con formulario del huésped (fase 2).

---

## 3. Reportes [Propuesta]

| Métrica | Definición |
|---|---|
| Ocupación | % de habitaciones ocupadas por día (reservas `confirmed`/`checked_in` sobre activas). |
| Ingresos | suma de `total_cents` (confirmadas/en curso) y de pagos cobrados, en el rango. |
| Llegadas / salidas | conteo por día del período. |
| Tarifa media (ADR) | ingresos ÷ habitaciones-ocupadas. |

- Se calculan en la base (funciones SQL de solo lectura) y se muestran en una página del panel.
- Permisos: `reports.view` / `reports.export`.

---

## 4. iCal [Propuesta]

- **Exportar reservas**: endpoint que devuelve `.ics` con las reservas del hotel (fechas, código,
  huésped) para Google Calendar/Outlook.
- **Feed de disponibilidad**: endpoint público `.ics` con la disponibilidad (bloqueos/ocupación) para
  suscribir desde la web.

---

## 5. QR de check-in [Propuesta]

- Código QR **por reserva**, visible en recepción, que codifica el código de la reserva (o una URL
  corta). Al escanearlo se identifica la reserva para el check-in.
- Para esta fase: el QR enlaza al sitio público con el código de reserva; el **auto check-in** con
  formulario queda para fase 2.

---

## 6. Decisiones tomadas (21/11/2026)

| # | Tema | Decisión del responsable |
|---|---|---|
| 7.1 | Métricas | **(b)** más métricas: ocupación, ingresos, llegadas/salidas y tarifa media. |
| 7.2 | Exportación | **(a + b)** CSV y PDF, a elección del usuario. |
| 7.3 | iCal | **(a + b)** exportar reservas a `.ics` y feed público de disponibilidad. |
| 7.4 | QR | **(b)** QR de check-in por reserva. |

---

## 7. Migraciones previstas

| Pieza | Contenido |
|---|---|
| `0031_reports_functions.sql` | funciones SQL de ocupación, ingresos, llegadas/salidas y ADR. |

---

## 8. Tareas (granularidad de entrega)

| # | Tarea | Prio | Criterio de cierre |
|---|---|---|---|
| 7.1 | Reportes: funciones SQL de métricas | P0 | La base calcula ocupación, ingresos, llegadas/salidas y ADR |
| 7.2 | Pantalla de reportes + export CSV/PDF | P0 | Ver y descargar en CSV y PDF |
| 7.3 | iCal: exportar reservas + feed de disponibilidad | P1 | Descargar `.ics` de reservas y suscribirse a disponibilidad |
| 7.4 | QR de check-in por reserva | P1 | Generar y mostrar el QR |
| 7.5 | Verificación de aceptación | P0 | `verify:staging` ampliado en verde |

**Condición de salida:** el hotel ve las métricas, descarga reportes (CSV/PDF), exporta reservas a
`.ics`, publica un feed de disponibilidad y genera QR de check-in.

---

## 9. Riesgos y supuestos

- **[Supuesto]** Ocupación = reservas `confirmed`/`checked_in` sobre habitaciones activas.
- **[Riesgo]** El `.ics` debe validarse con un calendario real (fechas y zona horaria).
- **[Riesgo]** El PDF se genera con una librería local (sin servicio externo).
- **[Supuesto]** El QR usa una librería local.

---

## 10. Cómo se entrega

1. Confirmás este plan (y las interpretaciones de §6).
2. Implemento por tareas (7.1 → 7.5), una por vez, con migración + código + pruebas.
3. Cierre con `verify:staging` ampliado y registro actualizado.
