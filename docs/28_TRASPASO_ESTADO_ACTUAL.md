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

1. **Identidad visual de tuhotel (Paquete 18, pendiente de decisión).** Hay tres direcciones de
   logo y paleta: **A · Arco** (verde laguna #134E48 + dorado #C8932F, continuidad con el panel
   actual), **B · Llave** (azul noche #1B2A4A + coral #E8664A) y **C · Techo** (terracota
   #D2693C + carbón #24201D). Tipografía propuesta: Outfit para logo/títulos. Falta que el
   responsable elija. Después: logo, favicon, íconos PWA (`public/icons`), colores del panel en
   `globals.css` (`--color-brand-*`, `--color-accent-*`). La marca tuhotel vive en el panel; el
   sitio de cada hotel usa sus propios colores.
2. **Vista general de páginas del editor (resto del Paquete 17, E.102).** Paso 1 (datos y
   lógica de vínculos, D-172) en la rama `paquete-17-board-vinculos`. Siguiente: modo Páginas
   (A1–A2). Ver `docs/paquetes/Paquete-17-editor-vista-de-paginas.md` (estado al inicio).

## Pendientes menores

- Rama vieja `wip-opencode` en GitHub: se puede borrar (ya está mergeada).
- El diseño de referencia (identidad + mockup del editor) está en un lienzo de diseño de
  claude.ai del responsable; pedirle capturas si hace falta.
