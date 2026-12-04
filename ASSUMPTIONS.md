# Supuestos configurables

Valores **provisionales** para poder construir y demostrar sin esperar definiciones del hotel.
No son políticas aprobadas. Todos deben poder cambiarse por configuración, sin tocar código.

| N.º | Supuesto | Valor de demo | Módulo | Si cambia |
|---|---|---|---|---|
| A-01 | Cantidad y tipo de habitaciones | 8 habitaciones ficticias en 2 categorías | Habitaciones | Cambia el seed y los ejemplos de la demo; no el modelo |
| A-02 | Moneda y precios | ARS, precios inventados | Tarifas / pagos | Cambia la configuración de moneda y el seed |
| A-03 | Vencimiento de reserva pendiente | 30 minutos | Reservas | Parámetro configurable por hotel |
| A-04 | Horarios de check-in / check-out | 14:00 / 10:00 | Recepción | Configuración por hotel |
| A-05 | Estadía mínima | 1 noche, sin restricción de día de ingreso/salida | Reservas | Reglas por fecha o temporada |
| A-06 | DNI del huésped | Opcional | Huéspedes | Pasa a obligatorio u omitido por configuración |
| A-07 | Cantidad de hoteles en staging | 2 ficticios (el segundo solo para probar aislamiento) | Plataforma | Se ajusta el seed |
| A-08 | Pagos | Solo movimientos simulados; sin pasarela | Pagos | Requiere definición de proveedor y autorización |
| A-09 | Idiomas de la web | Español únicamente | Web pública | Agrega capa de traducciones |
| A-10 | Notificaciones | Simuladas / internas; plantillas sin envío real | Notificaciones | Requiere proveedor y autenticación de dominio |
| A-11 | Asignación de habitación | Se permite reservar por categoría y asignar unidad después | Reservas | Cambia el flujo de asignación, no el modelo |
| A-12 | Datos de la propietaria y del personal | No se usan; todo ficticio | Todo | Nada hasta tener autorización y entorno productivo |
| A-13 | Cabecera de IP leída por la base de datos | `x-nf-client-connection-ip` (Netlify, D-060) | Antiabuso / RPC web | Configurar `app.trusted_ip_header` en otra plataforma; sin cabecera se mantiene fail-open. `env:check` solo avisa (D-078); la verificación en plataforma sigue pendiente |
| A-14 | Requerimiento de 2FA | Desactivado en local/staging; TOTP disponible como opción (D-080) | Acceso al panel | Reactivar `MFA_ENFORCEMENT_ENABLED` en la tarea de producción; no cambia la UI de `/account/security` |
| A-15 | Fotos de las plantillas web | Marcadores ficticios de `picsum.photos` (D-081) | Sitio público / demo | Reemplazar por imágenes propias y autorizadas antes de publicar; no hay fotos reales de hoteles |
| A-16 | Carrusel del sitio | Manual, sin autoplay; 1-12 fotos; JPG/PNG/WebP/GIF admitidos (D-082) | Sitio público / editor | Cambiar cantidad, agregar autoplay o límites por configuración; no requiere migración |
| A-17 | Asistente del sitio | Mock local determinista, sin proveedor externo ni red (D-084) | Editor de sitio | Integrar un proveedor real exige autorización, presupuesto, clave del lado servidor, límites, auditoría y kill switch; el mock se apaga con `AI_ENABLED=false` |

## Preguntas que pueden esperar (se cierran sobre la demo)

Cancelaciones y devoluciones · pasarela de pagos · facturación fiscal · registro legal de huéspedes ·
moneda e inflación · cierre de caja y arqueos · idiomas · plantillas de notificación · migración de datos
existentes · precio mensual del servicio · contrato, términos y capacitación · situación del responsable
frente a la Municipalidad.

Ninguna de estas preguntas bloquea la Etapa 1.
