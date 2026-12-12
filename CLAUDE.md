# CLAUDE.md

Las reglas del proyecto están en `AGENTS.md` y son obligatorias en cada tarea:

@AGENTS.md

Además, para Claude Code en la PC del responsable:

- Trabajar en una rama nueva por tarea, abrir pull request y verificar (`npm run typecheck`,
  `npm run lint`, `npm test`, `npm run test:e2e`) antes de pasar a `master`.
- Publicar solo desde `master` actualizado, con `npm run deploy:cloudflare`, y solo cuando el
  responsable lo pida. Si hay migraciones nuevas en `supabase/migrations`, avisar antes.
- No borrar archivos del proyecto sin confirmar; los temporales propios se borran al terminar.
