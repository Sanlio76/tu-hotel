# AGENTS.md — Reglas del proyecto

Archivo de reglas obligatorias para asistentes de IA y colaboradores.
Se lee al comenzar **cada** tarea. Si una instrucción de este archivo contradice un pedido explícito y
reciente del responsable del proyecto, se sigue el pedido explícito y se deja constancia de la diferencia.

## 1. Alcance y ubicación

- Trabajar únicamente dentro de `D:\PROYECTOS\LaGiraldilla\plataforma`.
- No modificar, mover ni borrar `D:\PROYECTOS\PDF LA GIRALDILLA` ni ningún proyecto anterior.
- El software anterior (programa, sitio, editor) está **descartado como base de implementación**.
  Se consulta solo como referencia funcional/de experiencia si el responsable lo pide.
  **No se copia código, componentes, estilos ni arquitectura.**
- No contactar a la propietaria, al personal, proveedores ni terceros.

## 2. Datos y seguridad

- Desarrollo y staging usan **datos ficticios**. Nunca datos reales de huéspedes.
- **Secretos fuera del repositorio**: `.env` local, gestor de secretos o variables del proveedor.
  Nunca en código, commits, documentación, capturas ni conversaciones con IA.
- **Aislamiento por hotel** en base de datos, backend, archivos, búsqueda, notificaciones y exportaciones.
  Toda tabla de hotel lleva `hotel_id`. RLS activo y además verificación en servidor (defensa en profundidad).
- **Permisos** por módulo y acción, como datos, verificados en el servidor.
- **Dinero**: enteros en centavos + moneda. Los movimientos económicos no se editan ni se borran;
  se corrigen con movimientos compensatorios.
- **Baja lógica** en lugar de borrado físico de entidades con historial.
- **Auditoría** de acciones sensibles: quién, cuándo, qué cambió.
- Fechas con zona horaria del establecimiento; las noches de estadía se guardan como fechas.

## 3. Prohibiciones sin autorización explícita

- Publicar el sitio o desplegar a producción.
- Activar pagos reales, envíos de email/WhatsApp reales o cualquier integración externa.
- Contratar o comprar servicios.
- Usar datos reales.
- Ejecutar acciones destructivas o irreversibles sobre datos o infraestructura.

Si una tarea requiere algo de esta lista: detenerse, explicar el bloqueo y proponer una alternativa segura.

## 4. Cómo se trabaja

- **Un paso por vez.** No adelantar etapas ni ejecutar todo el plan en una respuesta.
- Antes de una entrega: informar qué se va a cambiar y qué artefactos quedarán listos.
- Después: resumir archivos, decisiones, evidencia, estado y próximo paso.
- Separar siempre: **hecho comprobado · decisión del responsable · propuesta · supuesto · pregunta abierta**.
- No presentar propuestas del plan como políticas aprobadas por el hotel.
- No frenar tareas reversibles por dudas operativas no esenciales: registrarlas como supuesto configurable.
- No considerar terminada una etapa porque la interfaz se ve bien: hacen falta criterios de aceptación y evidencia.
- Todo cambio de alcance se registra con impacto antes de implementarse.

## 5. Registro obligatorio

Después de cada tarea, actualizar:

| Archivo | Qué se registra |
|---|---|
| `WORKLOG_AI.md` | Fecha, etapa, cambios, verificación, pendientes |
| `DECISIONS.md` | Decisiones confirmadas (con origen y fecha) |
| `ASSUMPTIONS.md` | Supuestos configurables y su impacto si cambian |
| `BACKLOG.md` | Estado de tareas y cambios de alcance |

Nunca incluir claves, secretos ni datos personales en estos archivos.

## 6. Convenciones técnicas

Confirmadas en la Etapa 1. Mientras no se confirmen, se tratan como **propuestas**:

- TypeScript en modo estricto; Next.js (App Router); Tailwind CSS + shadcn/ui.
- PostgreSQL con migraciones versionadas y controladas.
- RLS por hotel y restricción de exclusión por rango de fechas.
- Pruebas: unitarias + integración de base de datos + end-to-end (Playwright).
- UTF-8 en todo el sistema.
- Nombres de tablas y columnas en `snake_case`; código e identificadores en inglés, textos de interfaz en español.
- Revisión obligatoria de seguridad y de base de datos en todo código generado por IA, antes de aceptarlo.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Agentes en paralelo: migraciones y publicaciones (2026-12-21)

- **Un solo agente por vez para migraciones y publicaciones.** Si durante una
  secuencia aparece un deploy que no hiciste (otra sesión desplegó en el
  medio), frená, registralo y avisá antes de seguir: el punto de vuelta y el
  estado de la base pueden haber cambiado. Las verificaciones de conteo de
  migraciones y de Worker vigente se hacen justo antes de aplicar/desplegar,
  nunca se dan por supuestas entre mensajes.
