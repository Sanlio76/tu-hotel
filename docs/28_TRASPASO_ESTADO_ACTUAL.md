# 28 — Traspaso: estado actual y próximos pasos

Documento para retomar el trabajo en una sesión nueva (Claude Code u otra). Leer junto con
`AGENTS.md`, y las últimas entradas de `WORKLOG_AI.md`, `BACKLOG.md` y `DECISIONS.md`.
Actualizar este archivo al cerrar cada tarea grande.

## Estado al 12/12/2026

- **Plataforma:** tuhotel, en producción en `tuhotel.app` (Cloudflare Workers, D-168). Sitios de
  hotel por subdominio (`{slug}.tuhotel.app`). Hotel demo: `demo-giraldilla`.
- **Último publicado:** merge del PR #1 (`6a29e01`), versión Worker `e2b5205e`. Incluye
  enlaces en cualquier objeto del editor, menú editable, panel de páginas, lienzo tipo Figma
  (D-169), acentos del admin (D-170) y tarjeta de producto accesible en Comercio (D-171).
- **Verificación vigente:** tsc, lint, 259 unitarias y E2E en staging OK.
- **Forma de trabajo:** el responsable decide y aprueba; el asistente programa, prueba, sube con
  rama + pull request y publica cuando se le pide (`npm run deploy:cloudflare` desde `master`).

## Próximos pasos (en orden)

1. **Identidad visual de tuhotel — decidida (D-172), falta aplicarla.** Paleta A (laguna
   #134E48 + dorado #C8932F + arena #F6F3EC), ícono techo con sonrisa y Quicksand 700 para el
   logotipo. Archivos en `public/brand/`. Instrucciones completas en
   `docs/paquetes/Paquete-18-identidad-visual.md`.
2. **Vista general de páginas del editor (resto del Paquete 17, E.102).** Paso 1 (datos y
   lógica de vínculos, D-173) en la rama `paquete-17-board-vinculos`. Siguiente: modo Páginas
   (A1–A2). Ver `docs/paquetes/Paquete-17-editor-vista-de-paginas.md` (estado al inicio).

## Pendientes menores

- Rama vieja `wip-opencode` en GitHub: se puede borrar (ya está mergeada).
- El diseño de referencia (identidad + mockup del editor) está en un lienzo de diseño de
  claude.ai del responsable; pedirle capturas si hace falta.
