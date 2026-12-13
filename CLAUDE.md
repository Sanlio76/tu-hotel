# CLAUDE.md

Las reglas del proyecto están en `AGENTS.md` y son obligatorias en cada tarea:

@AGENTS.md

Además, para Claude Code en la PC del responsable:

- Trabajar en una rama nueva por tarea, abrir pull request y verificar antes de pasar a `master`:
  `npm run typecheck`, `npm run lint`, `npm test` y las E2E de lo que se tocó (`npm run build` y
  `npx playwright test <specs>`).
- La suite E2E completa (`npm run test:e2e`) se corre una vez antes de publicar, sobre `master`
  actualizado (decisión del responsable, 12/12/2026).
- Publicar solo desde `master` actualizado, con `npm run deploy:cloudflare`, y solo cuando el
  responsable lo pida. Si hay migraciones nuevas en `supabase/migrations`, avisar antes.
- No borrar archivos del proyecto sin confirmar; los temporales propios se borran al terminar.
