# Plan E.153 — Pruebas E2E en una base separada de producción

Origen: aviso de Supabase por exceso de uso de disco (IO), 14/12/2026. Pedido del responsable: «Sí, prepará el plan».
Estado: **propuesta, sin aprobar**. No se instala, se contrata ni se cambia nada hasta que el responsable elija una opción.

## 1. Situación (hecho comprobado, 14/12/2026)

- **Una sola base para todo:** producción (`tuhotel.app`) y las pruebas E2E usan la **misma** base de Supabase.
  - Las pruebas entran con las cuentas demo, crean y borran reservas, habitaciones, promos y usuarios, y publican el sitio demo.
  - Los hoteles reales (`lagiraldilla`) conviven con eso.
- **Medición en la base, solo lectura:**
  - pesa 24 MB y casi no lee del disco: el 100 % de las lecturas sale de la memoria;
  - lo que más trabajo da son las consultas de sesión del login: unas 400.000 en un mes;
  - escribió 17 GB de archivos temporales desde el 13/11, sin ninguna consulta de la app que lo explique.
- **Carga del 14/12:** dos suites completas (unos 24 min cada una) más varias corridas parciales, más de una hora y media seguida de carga. Es la causa más probable del aviso (supuesto; falta confirmarlo con el gráfico de Disk IO de Supabase).
- **Cómo se conectan las pruebas hoy:**
  - `playwright.config.ts`, `e2e/global-setup.ts` y 45 archivos de `e2e/` leen `.env.local`, que es el mismo de producción;
  - `NEXT_PUBLIC_SUPABASE_URL` queda fija dentro de la build (`npm run build`), así que la build de las pruebas apunta a producción.
- **Las pruebas de base de datos (`npm run test:db`) ya están separadas:** usan un PostgreSQL efímero (`embedded-postgres`) que no toca Supabase.
- **En esta PC (hecho comprobado):**
  - no hay Docker, WSL ni la herramienta `supabase`;
  - tiene 23,9 GB de RAM y 180 GB libres en D:.

## 2. Por qué conviene separarlas

- **Uso de disco:** la carga de las pruebas deja de gastar el margen de disco de producción.
- **Riesgo:** una prueba con un error no puede tocar datos reales. Hoy la protección es solo que las pruebas trabajan sobre el hotel demo.
- **Regla de AGENTS.md:** desarrollo y pruebas usan datos ficticios, separados de lo real.
- **Velocidad:** con la base local, la suite probablemente corra más rápido (supuesto).

## 3. Opciones

| | A. Supabase local en esta PC | B. Proyecto de Supabase aparte, solo para pruebas | C. Solo bajar la carga |
|---|---|---|---|
| **Qué es** | Supabase completo (base, login, archivos, Vault) corriendo en Docker en esta PC | Un segundo proyecto en la nube, con los mismos servicios que producción | Seguir con una sola base, pero correr la suite completa menos veces |
| **Costo** | $0 | $0 si el plan de la cuenta permite un proyecto gratis más; si no, tiene costo (**a verificar por el responsable**) | $0 |
| **Qué instala o crea el responsable** | Docker Desktop (con WSL2) y la virtualización activada en la PC. La licencia de Docker Desktop es gratis para uso personal y empresas chicas (**a verificar**) | El proyecto nuevo en Supabase y sus claves en un archivo `.env.e2e` (las claves no pasan por el asistente) | Nada |
| **Parecido a producción** | Alto (misma pila de Supabase; puede haber diferencias menores de versión) | Total | — |
| **Funciona sin internet** | Sí | No | — |
| **Separa los datos** | Sí | Sí | **No** |
| **Mantenimiento** | Encender Docker antes de las pruebas; actualizar la imagen de vez en cuando | Aplicar cada migración nueva también ahí. Un proyecto gratis se pausa si no se usa; habría que reactivarlo | — |
| **Uso de la PC** | Unos 2–4 GB de RAM mientras corre (supuesto) | Ninguno | — |

**Propuesta:** la **B** si la cuenta permite un proyecto gratis más (es la más simple y la más parecida a producción). Si no, la **A**, que es gratis. La **C** sola no alcanza: alivia el disco, pero las pruebas siguen sobre la base real.

## 4. Pasos (A y B comparten casi todo)

### Fase 0 — Decisión (responsable)
- Elegir A o B.
- En B, confirmar el costo (que sea $0) y crear el proyecto. En A, instalar Docker Desktop.
- El asistente no crea cuentas, no instala programas del sistema y no ve claves.

### Fase 1 — Separar la configuración (asistente, rama y PR)
1. **Archivo `.env.e2e`**, fuera del repo (en `.gitignore`), con:
   - las variables de Supabase del entorno de pruebas;
   - las cuentas `E2E_*` (ficticias);
   - `APP_ENV=e2e`.
   - Se agrega `.env.e2e.example` con los nombres, sin valores.
2. **Un solo cargador `e2e/env.ts`.** Reemplaza las 45 cargas de `.env.local` en `e2e/`, `playwright.config.ts` y `global-setup.ts`.
3. **Freno de seguridad.** La suite **se niega a correr** si:
   - la URL de Supabase es la de producción;
   - o `APP_ENV` no es `e2e`.
4. **`npm run test:e2e` construye con `.env.e2e`.** Las variables del proceso le ganan a `.env.local`, así la URL que queda en la build es la de pruebas.
   - La publicación (`deploy:cloudflare`) sigue construyendo aparte con las variables de producción, sin cambios.
   - Hay que comprobar que la build de pruebas **nunca** se publique.
5. **`seed:demo`, `db:migrate` y `setup:storage` aceptan `--env .env.e2e`.** El seed ya se niega a correr con `APP_ENV=production`.

### Fase 2 — Preparar la base de pruebas (asistente, con el OK del responsable)
1. Aplicar las 126 migraciones (`db:migrate`).
2. Crear los buckets `website` y `agenda` (`setup:storage`).
3. Cargar el demo (`seed:demo`): hoteles `demo-giraldilla` y `demo-otro-hotel`, cuentas demo, administrador de plataforma y editores. Hay que revisar si el seed cubre todo lo que suponen las pruebas; lo que falte se agrega al seed, nunca a mano.
4. En la opción A, poner datos de prueba ficticios en Vault donde las pruebas los necesiten.

### Fase 3 — Primera corrida y comparación
- Suite completa contra la base de pruebas. Hoy da 84 OK y 1 omitida; tiene que dar lo mismo.
- Las diferencias se corrigen en el seed o en la configuración, no en las pruebas, salvo que la prueba dependa de algo propio de producción.
- Comprobar en el panel de Supabase de producción que durante la corrida **no** hubo actividad de las pruebas.

### Fase 4 — Reglas y registro
- **`CLAUDE.md`:** la suite E2E corre contra la base de pruebas. Cada migración nueva se aplica primero ahí y, después de la suite, en producción, con aviso al responsable como hoy.
- **Después de publicar:** contra producción solo queda la comprobación sin login (`/login` 200, `/dashboard` 307).
- Registros: WORKLOG, DECISIONS, ASSUMPTIONS y BACKLOG.

### Fase 5 — Opcional: limpiar restos de pruebas en producción
- Hoy producción tiene datos de pruebas viejas, por ejemplo usuarios «E2E Temporal» y reservas «QA-…».
- **Primero un inventario de solo lectura**, y después la limpieza con baja lógica, con autorización aparte (AGENTS.md §3).
- El hotel demo de producción se puede dejar para mostrarlo.

## 5. Riesgos y cómo se cubren

- **Publicar una build que apunta a la base de pruebas.** La publicación siempre reconstruye con `build:cloudflare`, y `check:cloudflare` ya valida las variables. Se agrega una comprobación de que la URL de Supabase de la build publicada sea la de producción.
- **Migración aplicada en un lado y no en el otro.** `db:migrate` muestra las pendientes de cada base; la regla de la Fase 4 fija el orden.
- **Diferencias entre la base de pruebas y producción** (versión, Vault, login). Se cubren con la primera corrida completa y las comprobaciones de siempre después de publicar.
- **Proyecto gratis pausado (opción B).** El `global-setup` avisa claro si no responde.

## 6. Preguntas abiertas para el responsable

1. ¿Qué plan tiene hoy la cuenta de Supabase y cuántos proyectos tiene? Eso define si la B cuesta $0.
2. ¿Preferís no instalar Docker en tu PC? Si es así, queda la B.
3. ¿Confirmás con el gráfico de Disk IO (Supabase → Reports → Database) que el pico coincide con las pruebas del 14/12?
4. ¿Querés la Fase 5 (limpiar restos de pruebas en producción) ahora o más adelante?

## 7. Mientras tanto (supuesto operativo)

- **Mientras no se separe la base:** la suite completa corre solo antes de publicar, como ya dice `CLAUDE.md`, y nunca dos veces seguidas el mismo día sin necesidad.
- **Durante el desarrollo:** se corren solo las pruebas de pantalla de lo que se tocó.
