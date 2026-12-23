# CLAUDE.md

Las reglas del proyecto están en `AGENTS.md` y son obligatorias en cada tarea:

@AGENTS.md

Además, para Claude Code en la PC del responsable:

- Trabajar en una rama nueva por tarea, abrir pull request y verificar antes de pasar a `master`:
  `npm run typecheck`, `npm run lint` y `npm test`.
- **E2E, solo las muy necesarias** (decisión del responsable, 14/12/2026, D-223): corren contra la
  misma base de Supabase que producción y gastan su margen de disco. Se corren solo los specs del
  área tocada cuando el cambio afecta un flujo de pantalla (no por cambios de texto, estilos menores
  ni documentación), una vez y no repetidas sin motivo. Sin crear otro entorno de Supabase.
- **E2E según el cambio** (decisión del responsable, 23/12/2026, D-336; reemplaza a D-224):
  los cambios de diseño o pantallas corren solo las E2E que usan las pantallas tocadas
  (incluidas las de otras áreas), una vez; sin suite completa, tampoco antes de publicar. La
  suite completa (`npm run test:e2e`) corre **solo** si hay una migración o cambia la lógica de
  login, permisos, cobros o reservas; antes de correrla, avisar al responsable y esperar su OK.
  Si una prueba falla por demora, correr esa sola una vez; si pasa, seguir y anotarlo.
  `typecheck`, `lint` y `npm test` siguen siempre.
- Publicar solo desde `master` actualizado, con `npm run deploy:cloudflare`, y solo cuando el
  responsable lo pida. Si hay migraciones nuevas en `supabase/migrations`, avisar antes.
- No borrar archivos del proyecto sin confirmar; los temporales propios se borran al terminar.
