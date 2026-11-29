# 16 — Estudio: confianza de la IP antiabuso

Fecha: 2026-11-29. Responde al último hallazgo bajo de `docs/15_REVISION_SEGURIDAD_LOCAL_8_6.md`.

**Estado (2026-11-29):** estudio completado y opción recomendada aprobada e implementada en local
(D-060): `TRUSTED_IP_HEADER` + validación `net.isIP` + fail-open monitorizado. No se desplegó.
Las decisiones 2–4 de §6 (fail-closed, HMAC, rate-limit en el borde) siguen sin aplicar.

## 1. Situación actual

- `src/lib/client-ip.ts` toma la **primera** IP de `x-forwarded-for` y, si no hay, `x-real-ip`.
- `src/app/h/[slug]/actions.ts` recorta la cadena a 64 caracteres y la envía como `p_ip` a la RPC.
- `supabase/migrations/0034_antiabuse_ip.sql` limita a 5 solicitudes `pending` por IP y hotel en 1 hora,
  además del límite por email (10 min) y del honeypot del formulario.
- En local/E2E no hay proxy: la IP es una heurística y el límite por IP apenas se ejercita.

## 2. Modelo de amenaza

Cualquier cliente puede enviar `X-Forwarded-For: 203.0.113.7` (o `X-Real-IP`) en su petición. Si el
servidor lo toma literalmente, quien abusa puede rotar ese valor en cada envío y evadir el límite de
5 por hora; también podría hacer que se contabilice otra IP ajena. Tomar la **primera** entrada de
la lista es el peor criterio: es exactamente la que el cliente puede inventar.

El impacto está acotado: el endpoint público solo crea reservas `pending`, huéspedes y una notificación
por email al hotel; nunca confirma reservas ni cobra. Aun así, el antiabuso por IP deja de ser fiable.

Cuando existe un proxy, la IP fiable es la que fija el borde (o, si se interpreta la cadena, la primera
desde la derecha que no pertenezca a proxies confiables). Nunca la primera desde la izquierda.

## 3. Qué garantiza cada plataforma (evidencia)

- **Netlify** (plan actual en `docs/13_DESPLIEGUE.md`): el soporte oficial indica que la única
  cabecera con garantía es `x-nf-client-connection-ip`; `client-ip` y `x-forwarded-for` no lo están.
  Netlify elimina el resto de cabeceras `X-Nf-*` internas pero conserva esa y `x-nf-request-id`.
  Las Functions exponen además `context.ip`. Fuentes:
  <https://answers.netlify.com/t/is-the-client-ip-header-going-to-be-supported-long-term/11203> y
  <https://answers.netlify.com/t/upcoming-change-stripping-exposed-netlify-headers-from-function-and-proxy-requests/52665>.
- **Cloudflare** (alternativa del plan): `cf-connecting-ip` es fijada por el borde y no es
  modificable por el visitante; Cloudflare gestiona `x-forwarded-for` y elimina `x-real-ip`.
  Fuente: <https://developers.cloudflare.com/fundamentals/reference/http-headers/>.
- **Vercel**: `x-vercel-forwarded-for` (no es el plan del piloto).
- **Local / `next dev`**: no hay proxy confiable; ninguna cabecera de IP debe considerarse garantizada.

Matriz de referencia: <https://httptoolkit.com/blog/what-is-x-forwarded-for/>.

## 4. Opciones consideradas

| Opción | Coste | Seguridad | Comentario |
|---|---|---|---|
| A. Mantener `x-forwarded-for` (primera IP) | Nulo | Baja | El cliente controla el valor; el límite por IP es eludible. |
| B. Cabecera configurada por entorno + validación de IP | Bajo | Alta si el borde la fija | **Recomendada.** `TRUSTED_IP_HEADER` con el nombre exacto de la cabecera de la plataforma. |
| C. Conteo/lista de proxies confiables sobre XFF | Medio | Media | Solo aporta si hay un proxy propio conocido (p. ej. nginx). Frágil si cambia la topología. |
| D. Rate limit en el borde (Netlify/Cloudflare) | Medio, requiere despliegue | Alta | Complemento recomendado, no sustituye la defensa en la BD. Depende de tareas de producción bloqueadas. |

## 5. Diseño recomendado (opción B)

1. Variable de entorno `TRUSTED_IP_HEADER` (solo servidor):
   - Netlify: `x-nf-client-connection-ip`.
   - Cloudflare: `cf-connecting-ip`.
   - Local: **sin definir** → `getClientIp()` devuelve `null`.
2. `getClientIp()` lee **solo** esa cabecera, la valida con `node:net.isIP` (IPv4/IPv6), la normaliza
   y limita su longitud. Ignora por completo `x-forwarded-for` y `x-real-ip`.
3. Si la cabecera configurada falta: **fail-open** (continuar sin IP; siguen el honeypot y el límite
   por email) y registrar el hecho. Alternativa fail-closed (rechazar la solicitud) — requiere decisión.
   Se propone comprobar la presencia de la cabecera en la verificación del piloto y en `/api/health`.
4. La RPC sigue siendo la última línea de defensa: no se cambia `0034` ni permisos.
5. Opcional, **fuera del alcance mínimo**: guardar `HMAC(ip)` con una clave de servidor en lugar de la
   IP en claro (privacidad/retención). Afectaría a `scripts/verify-staging.ts`, que hoy espera la IP
   literal, y requeriría decidir política de conservación.

### Plan de implementación si se aprueba

- `src/lib/client-ip.ts` y nuevo `tests/unit/client-ip.test.ts`: simular `Headers` con un
  `X-Forwarded-For` falso y demostrar que se ignora; cabecera configurada válida; valor inválido → `null`.
- Documentar la variable en `docs/13_DESPLIEGUE.md` y en los comentarios de `netlify.toml`.
- `npm run env:check`: tratarla como opcional en local y requerida solo cuando `APP_ENV=production`
  (sujeto a la decisión de fail-open/fail-closed).
- Verificación: `tsc`, lint, `npm test`, `npm run build`, E2E y, en el piloto, una petición con
  `X-Forwarded-For` falsa para confirmar que no altera la IP contabilizada.

## 6. Decisiones abiertas

1. ¿Netlify (plan actual) o Cloudflare para el piloto? Define el valor de `TRUSTED_IP_HEADER`.
2. ¿Fail-open sin IP, o rechazar solicitudes cuando falte la cabecera configurada?
3. ¿Conservar la IP en claro o sustituirla por un HMAC con clave de servidor?
4. ¿Añadir rate-limit en el borde? Requiere autorización de despliegue.

## 7. Conclusión

El riesgo es real pero acotado. La corrección mínima (opción B con Netlify y fail-open monitorizado) es
pequeña, reversible y no toca la base de datos ni los permisos. Fue aprobada e implementada en local
el 2026-11-29 (D-060); la verificación en plataforma sigue pendiente del piloto autorizado.
