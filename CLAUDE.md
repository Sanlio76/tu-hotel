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
- La suite E2E completa (`npm run test:e2e`) se corre **solo antes de una publicación grande**, una
  vez, sobre `master` actualizado (decisión del responsable, 14/12/2026, D-224; reemplaza la del
  12/12). Es grande si incluye una migración, toca login, permisos, cobros o reservas, cambia
  componentes compartidos por varias pantallas, o junta varios paquetes. Si no es grande, se
  publica con `typecheck`, `lint`, `npm test` y las E2E puntuales que ya se corrieron, y se avisa
  al responsable que no se corrió la suite completa.
- Publicar solo desde `master` actualizado, con `npm run deploy:cloudflare`, y solo cuando el
  responsable lo pida. Si hay migraciones nuevas en `supabase/migrations`, avisar antes.
- No borrar archivos del proyecto sin confirmar; los temporales propios se borran al terminar.
