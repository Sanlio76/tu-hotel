# 28 — Traspaso: estado actual y próximos pasos

Documento para retomar el trabajo en una sesión nueva (Claude Code u otra). Leer junto con
`AGENTS.md`, y las últimas entradas de `WORKLOG_AI.md`, `BACKLOG.md` y `DECISIONS.md`.
Actualizar este archivo al cerrar cada tarea grande.

## Estado al 12/12/2026

- **Plataforma:** tuhotel, en producción en `tuhotel.app` (Cloudflare Workers, D-168). Sitios de
  hotel por subdominio (`{slug}.tuhotel.app`). Hotel demo: `demo-giraldilla`.
- **Último publicado:** `master` en `ff40955` (PR #6 y #5), versión Worker `b6dd70d0`.
  Incluye la identidad visual tuhotel (D-172) y la base de la vista de páginas del editor
  (D-173, sin interfaz todavía), sobre lo anterior: enlaces en objetos, menú editable, lienzo
  tipo Figma (D-169), acentos del admin (D-170) y tarjeta accesible en Comercio (D-171).
- **Verificación vigente:** tsc, lint, 286 unitarias y E2E en staging (38 OK, 1 omitida) OK.
- **Forma de trabajo:** el responsable decide y aprueba; el asistente programa, prueba, sube con
  rama + pull request y publica cuando se le pide (`npm run deploy:cloudflare` desde `master`).

## Próximos pasos (en orden)

1. **Identidad visual de tuhotel (D-172, E.103) — aplicada y publicada** (PR #6, versión
   `b6dd70d0`). E2E 38 OK / 1 omitida. Para regenerar íconos:
   `npx tsx scripts/brand-icons.ts`.
2. **Vista general de páginas del editor (resto del Paquete 17, E.102).** Paso 1 (datos y
   lógica de vínculos, D-173) en `master` (PR #5). Paso 2 (modo Páginas, D-175) también está
   en `master` (PR #8). Siguiente: flechas y crear vínculos arrastrando (A3–A4). Ver
   `docs/paquetes/Paquete-17-editor-vista-de-paginas.md` (estado al inicio).

3. **Rediseño del editor (Paquete 19, D-174)** — Fases A–D, una rama y un PR por fase:
   `docs/paquetes/Paquete-19-rediseno-editor.md`. La **Fase A** (D-176) está publicada
   (versión `22182e83`). Las **Fases B, C y D** (D-177, D-178, D-180) están **publicadas** desde el 12/12/2026 (versión `856b91f8`), junto con B5, B6, H16, H22 y los PRs #14, #15 y #17. Seguimiento del 12/12 (D-181): B1, B5 y B6 de `docs/DATOS_PARA_CLAUDE_v2.txt`.

## Pendientes menores

- Rama vieja `wip-opencode` en GitHub: se puede borrar (ya está mergeada).
- El diseño de referencia (identidad + mockup del editor) está en un lienzo de diseño de
  claude.ai del responsable; pedirle capturas si hace falta.
