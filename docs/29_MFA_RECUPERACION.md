# Recuperación de acceso MFA (2FA) — procedimiento de emergencia

> **Supabase Auth no tiene códigos de recuperación.** Si un administrador pierde
> su factor TOTP (celular roto, app borrada), la recuperación es administrativa.
> Este documento describe las vías, en orden, y qué queda cubierto y qué no.

## Prevención (antes de que pase)

1. **Mínimo dos administradores globales con factor sano y verificado** en todo
   momento, cada uno con **dos factores TOTP** enrolados desde
   `/account/security` («Celular principal» y «Respaldo», guardado el segundo
   en una app/gestor separado). Perder un celular no bloquea a nadie.
2. Nunca dejar a un único global como único camino: es el caso sin red de
   seguridad de abajo.
3. Probar el procedimiento una vez por año con una cuenta de prueba (no con
   cuentas reales del responsable).

## Vía 1 — Un segundo administrador global (recomendada)

1. Un administrador global **distinto**, con su sesión verificada en aal2 si la
   exigencia está activa (`MFA_ENFORCEMENT_ENABLED=true`), entra a
   **`/admin/usuarios`**.
2. En la fila del usuario bloqueado abre **«Quitar 2FA (recuperación)»**,
   escribe el **motivo** (mínimo 3 caracteres; queda en auditoría) y confirma.
3. El sistema borra todos los factores TOTP de ese usuario con el cliente
   admin en el servidor (nunca desde el navegador), cierra sus sesiones si
   había un factor verificado (comportamiento de `deleteFactor` de GoTrue) y
   deja el registro `staff.mfa_factor_removed` en `audit_log` (actor, usuario
   afectado, hotel si tiene membresía, motivo; sin datos personales extra).
4. El usuario vuelve a entrar con su contraseña y, si la exigencia le
   corresponde (admin global o `hotel_admin`), el sistema lo deriva a enrolar
   de nuevo en `/account/security?requerido=1`.
5. No se puede usar esta acción sobre uno mismo: el propio factor solo se
   quita desde `/account/security` con sesión aal2 (y nunca dejando cero
   factores verificados si la exigencia aplica).

> La regla «no quedar sin factor» para el usuario propio se valida **solo en
> el navegador** (la pantalla de Seguridad): quien tenga una sesión aal2
> propia podría llamar a la API de Auth directamente (`mfa.unenroll`) y
> saltear esa regla de UI. La consecuencia no es un bloqueo permanente: sin
> ningún factor verificado, el layout vuelve a derivar al enrolamiento en el
> próximo ingreso si la exigencia le corresponde.

## Vía 2 — Panel de Supabase (último recurso)

Si no hay otro administrador global disponible o la app no responde:

1. Entrar al proyecto en **supabase.com → Authentication → Users**, buscar al
   usuario y **borrar sus factores MFA** desde la ficha (o con la Auth Admin
   API / `auth.admin.mfa.deleteFactor` usando la clave de servicio desde un
   entorno controlado).
2. Avisar al responsable: esta vía **no deja auditoría en `audit_log`** de la
   aplicación. Registrar la excepción a mano en el WORKLOG con fecha, cuenta
   afectada y motivo.
3. El usuario re-enrola en su próximo ingreso si la exigencia le corresponde.

## Vía 3 — Apagar la exigencia temporalmente (emergencia mayor)

Poner `MFA_ENFORCEMENT_ENABLED=false` (variable versionada en
`wrangler.jsonc`; hoy **no** está definida, así que la exigencia está apagada
y esta vía no aplica hasta que se active) y redesplegar para recuperar acceso,
**re-enrolar a todos los administradores afectados y volver a encenderla**.
Es la salida más débil: deja el panel sin 2FA mientras dura. Solo si las vías
1 y 2 no están disponibles.

## Qué cubre y qué no este procedimiento

- **Cubre**: pérdida/robo de un factor con otro global disponible (vía 1);
  pérdida del único factor pero con acceso al panel de Supabase (vía 2);
  quita de factores también deja las sesiones revocadas cuando había factor
  verificado.
- **No cubre**: perder **el único** factor del **único** administrador global
  sin acceso al panel de Supabase ni a Cloudflare. Por eso el punto 1 de
  prevención (≥2 globales con 2 factores) es obligatorio antes de activar
  `MFA_ENFORCEMENT_ENABLED=true`.
- **No cubre**: recuperar un factor ya borrado (el secreto TOTP no se puede
  reconstruir; hay que enrolar uno nuevo) ni revocar tokens de acceso ya
  emitidos antes de expirar si no había factor verificado al borrarlo.
- El enforcement vive en la capa aplicación (layouts + `requireSession`):
  Postgres/RLS no chequea aal2 (diagnóstico 8.316).
