# Informe nocturno — 12/12/2026

Trabajo autónomo pedido por el responsable sobre `docs/DATOS_PARA_CLAUDE_v2.txt`. Por ese
pedido explícito se dejó de lado la regla «un paso por vez» (D-181).
Reglas que se cumplieron toda la noche:

- una rama y un PR por tarea, desde `master` actualizado
- `typecheck`, `lint`, `npm test` y `npm run test:e2e` en verde antes de cada merge
- **no se publicó ni se desplegó nada**
- **no se aplicó ninguna migración en ningún entorno remoto**
- solo datos ficticios

## 1. Hecho comprobado

### Paso 0
- **Paquete 19:** las Fases B, C y D ya estaban mergeadas (PRs #13, #18 y #19). No hubo que terminar nada.
- **Tareas que ya estaban en `master` y no se rehicieron:**
  - C2: rótulo «Habitaciones» y `aria-label` en el widget (PR #14)
  - H13, parte 1: `sanitizeIlike` conserva el `_` escapado, con pruebas (PR #15)
  - H24: «Copiar enlace de Mi estadía» y «Ver como huésped» en Recepción y en la cuenta (PR #17)

### Tareas hechas y mergeadas

| Tarea | PR | Qué quedó |
|---|---|---|
| B1 | [#20](https://github.com/Sanlio76/tu-hotel/pull/20) | E2E «Fase B de punta a punta»: recorte, esquinas, aspectos Lleno/Borde/Texto y estilo de texto, verificados en el sitio público |
| B5 | [#21](https://github.com/Sanlio76/tu-hotel/pull/21) | «Color de la letra» solo con el aspecto «Lleno»; con Borde/Texto se aclara qué color manda |
| B6 | [#22](https://github.com/Sanlio76/tu-hotel/pull/22) | El lienzo pinta los botones con el color principal del tema; los botones nuevos siguen el tema |
| B7 | [#23](https://github.com/Sanlio76/tu-hotel/pull/23) | BACKLOG E.104 / E.102 y traspaso con el estado real |
| H3 | [#24](https://github.com/Sanlio76/tu-hotel/pull/24) | Migración nueva `0102`: `create_booking` informa el código de habitación con textos UTF-8; `set_room_prices` corregido; prueba de acentos rotos en las migraciones desde la 0102 |
| H16 | [#25](https://github.com/Sanlio76/tu-hotel/pull/25) | Nueva reserva deshabilita habitaciones ocupadas o bloqueadas con el motivo y las destilda al cambiar fechas; el servidor sigue validando |
| H22 | [#26](https://github.com/Sanlio76/tu-hotel/pull/26) | Código de reserva a mano en la pantalla de escaneo del celular |

PRs abiertos: ninguno. Este informe va en su propio PR, `noche-informe`.

### Migraciones nuevas
- **`supabase/migrations/0102_create_booking_messages.sql`** (H3, D-182):
  - probada solo en el PostgreSQL efímero de `npm run test:db`
  - **sin aplicar en staging ni en producción**
  - hasta que se aplique, staging y producción siguen mostrando el UUID y los acentos rotos
  - hay que aplicarla antes de la próxima publicación o junto con ella

### Estado de las pruebas (última corrida de cada tarea)
- `npm run typecheck` y `npm run lint`: verdes en todas.
- `npm test`: al final, 328 unitarias y 253 de base, todas OK.
- `npm run test:e2e`: la última corrida completa dio **48 OK y 1 omitida** (en la rama de H22, con todo lo de la noche incluido). La omitida es la de recepción, que se omite siempre.
- **Fallas de la noche y qué se hizo con cada una:**
  - **B1, primera corrida:** la prueba nueva encontró en el editor un borrador del demo que no venía de ninguna prueba (dos páginas, galería y opiniones). Sola y junto a la anterior pasaba, y la segunda corrida completa dio todo OK.
  - **H3, primera corrida:** falló el calendario. El reintento agregado en el PR #19 usaba `getByLabel`, que encontraba dos elementos al abrirse la lista. Se corrigió a `getByRole("combobox")`: 3 de 3 OK, y la suite completa OK.
  - **H16, primera corrida:** falló Comercio, porque el clic en «Productos» no navegó en 10 s. Sola pasó 2 de 2, y la segunda corrida completa dio todo OK.

### Hechos operativos de la noche
- **Cambio de rama desde afuera:** a las 07:22 algo pasó la carpeta de trabajo a `master` un minuto después de crear la rama de B1. Está en el reflog y no lo hice yo. El commit de B1 cayó en `master` local, sin subirse. Se movió a su rama y se devolvió `master` a `origin/master`, sin pérdidas. Desde entonces se verificó la rama antes de cada commit.
- **Herramienta externa abierta:** en la PC había abierta una aplicación de OpenAI Codex con control de pantalla. No se pudo atribuir a nada concreto ni el cambio de rama ni la escritura en el borrador del demo.

## 2. Supuestos (registrados)
- **A-39 (H16):** quien puede crear reservas ve qué habitaciones están libres aunque no pueda ver reservas ni bloqueos. El código de la reserva y el motivo del bloqueo solo se muestran con el permiso de ver.
- **B6:** los botones nuevos guardan `radius: 10`, así que la diferencia de radio por defecto entre el lienzo (10) y el sitio público (0) solo afecta a botones viejos sin radio.
- **Fallas intermitentes:** las de Comercio y la escritura externa se tomaron como intermitentes porque pasaron solas y en la segunda corrida completa.

## 3. Preguntas abiertas para el responsable
1. **H3:** ~~¿cuándo se aplica la migración 0102?~~ Resuelto: el responsable la autorizó y se aplicó después del informe (WORKLOG 8.125).
2. **Borrador del demo:** ¿quién o qué más usa el hotel demo de staging, por ejemplo Codex u otra sesión? Si se edita mientras corren las E2E, las pruebas del editor pueden fallar.
3. **Radio por defecto del botón:** ¿unificar el lienzo y el sitio público (10 o 0)?
4. **Siguen pendientes de decisión, sin tocar:**
   - B2: descripción obligatoria en carruseles
   - B4: «Rectas» en celular
   - C4: la CSP y Cloudflare Insights
   - el modelo del QR, el pago, el PDF y el email (D, C1, H1, H6)
   - los cargos con aprobación y PIN (H9, H11, H12, H17, H19)
   - H14, H18, H20, H21 y H23
   - el vencimiento de pendientes y el antibot
   - la limpieza de datos demo y E2E
5. **B3:** antes de publicar la Fase B conviene relevar los borradores con fotos sin descripción, porque al publicar quedarían bloqueados.

## 4. Próximo paso sugerido
- Revisar los PRs mergeados.
- Decidir cuándo aplicar la migración 0102.
- Cuando el responsable lo pida: aplicar la migración y publicar `master` con `npm run deploy:cloudflare`. Eso sube las Fases B, C y D, B5, B6, H16 y H22.
