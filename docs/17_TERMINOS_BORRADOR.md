# Términos y condiciones del servicio tuhotel — BORRADOR

Fecha de actualización: **14 de diciembre de 2026** · Estado: **BORRADOR INTERNO, NO APROBADO**.

> **Advertencia:** este documento es un borrador de trabajo para revisión de un abogado.
> **No es asesoramiento legal**, no está publicado ni en vigor, y no se aplica a ningún hotel ni
> huésped hasta su aprobación. Los datos entre corchetes **[pendiente: …]** deben completarse antes
> de su uso; no deben inventarse.

---

## 1. Objeto

`tuhotel` es una herramienta de gestión hotelera que se ofrece como servicio a establecimientos
alojativos. Los módulos del servicio son:

- Habitaciones y calendario de disponibilidad.
- Reservas (recepción de solicitudes web y carga desde el panel).
- Recepción y registro de ingreso y salida (check-in/check-out).
- Check-in web: página para que el huésped complete los datos de las personas que se alojan.
- Huéspedes: fichas y datos de contacto.
- Limpieza y mantenimiento de habitaciones e incidencias.
- Reportes de ocupación, ingresos, llegadas y salidas.
- Sitio web editable de cada establecimiento, con su página pública y su página de reservas.
- Cobros online con Mercado Pago (cuenta propia de cada establecimiento).
- Asistente de inteligencia artificial para sugerir mejoras de redacción del sitio.
- Comercio (punto de venta) y cuenta del huésped: venta de productos y consumos cargados a la reserva.

Los módulos se **activan por establecimiento**: tuhotel puede habilitar en cada hotel solo las
funciones contratadas, y las funciones no activadas no aparecen en su panel.

- **Prestador:** Leonel López **[pendiente: DNI/CUIT y domicilio]**. En estos textos, "tuhotel" se usa
  como **nombre comercial del titular**.
- **Establecimiento usuario:** cada hotel o alojamiento que contrata el servicio.
- **Dominio del servicio:** `tuhotel.app` **[pendiente de compra]**; hasta entonces, la dirección
  provisoria que se informe al establecimiento.

## 2. Cuentas, roles y accesos

- El acceso al panel se realiza con correo electrónico y contraseña. La verificación en dos pasos
  está disponible para cuentas administrativas; su obligatoriedad por rol queda
  **[pendiente: definir qué roles deben activarla]**.
- Roles iniciales del sistema: administrador del hotel, recepción, contenidos, reportes,
  limpieza, mantenimiento y **Cafetería** (venta en el punto de venta). Cada persona accede solo a
  los establecimientos y funciones de su rol.
- Los datos de cada hotel están **aislados**: ninguna cuenta puede ver información de otro hotel.
- El establecimiento es responsable de crear, mantener y dar de baja las cuentas de su personal, y
  de custodiar sus credenciales. **[Pendiente: procedimiento y plazos de baja inmediata.]**

## 3. Responsabilidades del establecimiento

- Cargar correctamente categorías, habitaciones, precios y disponibilidad.
- Revisar las solicitudes de reserva (web y del panel) y confirmarlas o cancelarlas según corresponda.
- Usar los datos personales de sus huéspedes conforme a la normativa aplicable y publicar su propia
  política de privacidad.
- Revisar el contenido de su sitio web antes de publicarlo y cargar solo imágenes y textos sobre los
  que tenga derechos.
- Mantener actualizadas sus reglas de estadía (noches mínimas/máximas y días de ingreso y salida).
- **Emitir las facturas y comprobantes fiscales que correspondan a sus huéspedes con su propio
  sistema, y cumplir sus obligaciones impositivas.**
- Responder ante sus huéspedes por precios, políticas de cancelación, devoluciones y reclamos
  (ver sección 6).

## 4. Rol de las partes sobre los datos personales

- El establecimiento es **responsable** de los datos personales de sus huéspedes: decide qué datos
  pide, con qué finalidad y por cuánto tiempo los conserva.
- tuhotel actúa como **encargado del tratamiento** de esos datos, por cuenta y siguiendo las
  instrucciones del establecimiento, conforme al **Acuerdo de encargo de tratamiento** que acompaña a
  estos términos (juego de documentos del servicio).
- Inscribir sus bases de datos de huéspedes ante la autoridad de aplicación (AAIP) y cumplir el
  registro que le corresponda es **obligación del establecimiento**.
- Los datos de las cuentas del panel (personal de los hoteles) los trata tuhotel como responsable,
  según su Política de privacidad.

## 5. Reservas y pagos

- Una solicitud enviada desde el sitio web queda **pendiente** hasta que el establecimiento la
  confirma, o hasta que se acredita el pago online cuando el huésped elige esa opción. La
  confirmación nunca es automática por el solo envío del formulario.
- Las reservas pendientes vencen si no se confirman ni se pagan dentro del plazo que fije el
  establecimiento **[pendiente: plazo de vencimiento]**.
- Los movimientos económicos registrados en la plataforma **no se editan ni se borran**: las
  correcciones se registran con movimientos compensatorios, para mantener la integridad del registro.
- No hay tarifas dinámicas, promociones ni devoluciones automáticas por parte de tuhotel.

## 6. Cobros online

- Cada establecimiento cobra con **su propia cuenta de Mercado Pago**. Los fondos se acreditan
  **directamente** en esa cuenta.
- tuhotel **no recibe, no retiene ni intermedia fondos**, y no responde por contracargos,
  devoluciones, comisiones, diferencias de acreditación ni disputas de pago entre el establecimiento,
  el huésped y Mercado Pago.
- tuhotel **no cobra comisión** sobre los pagos online de las reservas. Mercado Pago descuenta sus
  propios cargos según las condiciones que el establecimiento tenga con ese proveedor.
- **Sin acceso a la cuenta ni a los fondos.** tuhotel no ingresa a la cuenta de Mercado Pago del
  establecimiento ni dispone de sus fondos: no consulta su saldo y no retira ni transfiere dinero. Cada
  cobro se acredita directo en la cuenta del establecimiento.
- **Autorización limitada.** Para cobrar las reservas online, el establecimiento otorga a tuhotel una
  autorización limitada (credencial o conexión de Mercado Pago). Esa autorización:
  - se guarda **cifrada**;
  - no se muestra en ninguna pantalla, tampoco al personal del hotel una vez cargada;
  - se usa **solo** para crear el cobro de cada reserva y verificar el estado de ese pago.
- **Revocación.** El establecimiento puede revocar esa autorización en cualquier momento desde su cuenta
  de Mercado Pago o quitándola en la configuración del sistema. Desde ese momento, los pagos online de su
  sitio dejan de funcionar hasta que vuelva a conectar una cuenta.
  [pendiente: revisión de la asesoría legal sobre el alcance de esta cláusula]

## 7. Relación con el huésped

- El contrato de hospedaje es **entre el establecimiento y el huésped**. tuhotel no es parte de ese
  contrato ni interviene en la prestación del servicio de alojamiento.
- Precios, políticas de cancelación y devoluciones, reclamos y obligaciones ante consumidores son
  **responsabilidad exclusiva del establecimiento**, que debe exhibirlos en su sitio web.
- **[Pendiente: revisión legal sobre el botón de arrepentimiento en el sitio del hotel.]**

## 8. Comprobantes y obligaciones fiscales

- tuhotel es una herramienta de gestión. **No emite facturas ni otros comprobantes fiscales, no se
  integra con ARCA ni con sistemas de facturación, y no liquida, retiene ni informa impuestos.**
- Los tickets de Comercio y el detalle de cuenta son **comprobantes no fiscales**, de uso interno e
  informativo para el huésped, y llevan la leyenda **"Comprobante no válido como factura"**.
- La emisión de la factura de cada estadía y de cada consumo es **responsabilidad exclusiva del
  establecimiento**, con su propio sistema de facturación y conforme a la normativa que le aplique.
- El campo "N° de factura emitida" es **solo una referencia** que carga el establecimiento; tuhotel
  no verifica su validez ni su existencia.
- tuhotel no es responsable por la falta de emisión de facturas, por errores en ellas ni por las
  consecuencias fiscales de la actividad del establecimiento.

## 9. Sitio web del establecimiento

- El editor mantiene un **borrador** separado del contenido **publicado**. Publicar guarda y publica
  exactamente lo que se ve en el editor; mostrar u ocultar el sitio es una acción separada.
- El sitio solo es visible si el establecimiento está activo y su sitio está publicado.
- La interfaz pública ofrece selector de idioma (español/inglés) para los textos del sistema; el
  contenido cargado por el hotel (textos e imágenes del lienzo) es responsabilidad del establecimiento.
- Cada hotel puede publicar su **política de privacidad** generada desde el panel, completando sus
  datos legales (razón social, CUIT, domicilio y correo de contacto).

## 10. Asistente con inteligencia artificial

- Los textos que sugiere el asistente son **sugerencias**: el establecimiento debe revisarlos antes
  de publicarlos y es responsable de lo que publique.
- Para generar las sugerencias, el texto de las indicaciones se procesa con un **proveedor externo**
  de inteligencia artificial.
- **No deben cargarse datos personales de huéspedes** en las indicaciones al asistente.

## 11. Propiedad intelectual

- tuhotel es una marca y un software cuyo **titular es Leonel López [pendiente: DNI/CUIT y
  domicilio]**. Todos los derechos sobre el software, su código, diseño y documentación pertenecen
  a su titular.
- El establecimiento obtiene una **licencia de uso no exclusiva e intransferible** mientras dure el
  servicio. El uso del sistema **no transfiere ningún derecho** sobre el software.
- Los datos y contenidos cargados por el establecimiento (fotos, textos, logos) son de su
  propiedad. El establecimiento otorga a tuhotel una **licencia limitada** para alojarlos y
  mostrarlos mientras dure el servicio, y garantiza tener derechos sobre ellos.

## 12. Uso aceptable

Está prohibido:

- Usar la plataforma para fines ilícitos o contrarios a la normativa aplicable.
- Cargar contenidos de terceros sin tener derechos sobre ellos.
- Intentar acceder a datos de otros establecimientos o de otras cuentas.
- Compartir cuentas de acceso con personas no autorizadas por el establecimiento.
- Vulnerar o intentar vulnerar la seguridad del servicio.

## 13. Suspensión del servicio

tuhotel puede suspender o limitar el acceso de un establecimiento ante falta de pago, uso indebido
o riesgo de seguridad, **con aviso previo salvo urgencia** (en cuyo caso se avisa a la brevedad).
**[Pendiente: plazos de aviso y regularización.]**

## 14. Fin del servicio

El establecimiento puede solicitar la **exportación de sus datos** dentro de **[pendiente: plazo]**
desde la baja. Vencido ese plazo, los datos se eliminan, salvo lo que deba conservarse por obligación
legal. La finalización no afecta los registros que deban mantenerse por normas contables o fiscales.

## 15. Incidentes de seguridad

Ante un acceso indebido o una filtración que afecte los datos de un establecimiento, tuhotel
**notificará al establecimiento sin demora injustificada**, con la información disponible en ese
momento y las medidas tomadas, y colaborará según el acuerdo de encargo.

## 16. Copias de seguridad y disponibilidad

- Los datos se respaldan en la infraestructura contratada **[pendiente: frecuencia y retención según
  el plan de Supabase]**.
- El servicio se presta con los medios razonables a su alcance, sin garantía de disponibilidad
  absoluta. tuhotel no responde por pérdida de datos cuando el daño no le sea imputable, ni por
  interrupciones de proveedores, redes o servicios de terceros.
- **[Pendiente: canales y tiempos de soporte.]**

## 17. Cambios en los términos

tuhotel puede actualizar estos términos. Los cambios importantes se avisarán por **correo electrónico
y en el panel con [pendiente: N] días de anticipación**. El uso continuado del servicio después de
la entrada en vigencia implica la aceptación de la nueva versión.

## 18. Tarifa del servicio

- La tarifa es **mensual y fija por hotel**; el importe vigente se acuerda con cada establecimiento.
- La factura de tuhotel al hotel por la tarifa del servicio la emite el prestador
  **[pendiente: condición fiscal del prestador]**.

## 19. Responsabilidad, ley aplicable y jurisdicción

Límites de responsabilidad, exclusiones, ley aplicable, jurisdicción, duración y renovación:
**[pendiente: revisión legal]**.

## 20. Agenda de eventos (contenido aportado por terceros)

- La agenda muestra eventos de la ciudad (fiestas, espectáculos, deportes, ferias) publicados
  por organizadores externos a través de cuentas de «editor de agenda». **Ni tuhotel ni el
  hotel organizan ni garantizan esos eventos**: fechas, lugares, precios y enlaces de entradas
  son responsabilidad exclusiva de cada organizador, que también responde por los derechos de
  las fotos e imágenes que sube.
- tuhotel puede revisar, rechazar, retirar o archivar cualquier publicación en cualquier
  momento, sin que ello genere derecho a reembolso alguno más allá de lo previsto en las
  condiciones de anunciantes.
- Los hoteles pueden activar o desactivar el módulo Agenda de su sitio en cualquier momento;
  con el módulo desactivado la agenda no se muestra a sus huéspedes.
- Las condiciones de publicación para anunciantes (aprobación previa, pago posterior a la
  aprobación, vigencia y baja) se detallan en el documento de condiciones de anunciantes.
  **[pendiente: revisión legal]**

---

## Anexo A — Puntos abiertos

| Punto | Quién lo define | Estado |
|---|---|---|
| DNI/CUIT y domicilio del titular (Leonel López) | Responsable | Pendiente |
| Condición fiscal del prestador (factura a hoteles por la tarifa) | Responsable / contador | Pendiente |
| Facturación del hotel a sus huéspedes | Cada hotel | **Fuera del alcance de tuhotel**: la emite el hotel con su propio sistema |
| Obligatoriedad de doble factor por rol | Responsable | Pendiente |
| Plazo de vencimiento de reservas pendientes | Responsable | Pendiente |
| Procedimiento de baja inmediata de cuentas | Responsable | Pendiente |
| Plazos de suspensión y aviso previo | Responsable | Pendiente |
| Plazo para exportar datos tras la baja | Responsable / asesoría | Pendiente |
| Plazo de conservación y eliminación de datos | Asesoría legal | Pendiente |
| Frecuencia y retención de copias de seguridad (plan de Supabase) | Responsable | Pendiente |
| Días de anticipación para cambios de términos | Responsable | Pendiente |
| Botón de arrepentimiento en el sitio del hotel | Asesoría legal | Pendiente |
| Transferencias internacionales de datos | Asesoría legal | Pendiente |
| Incumplimiento y notificación de incidentes (detalles) | Asesoría legal | Pendiente |
| Soporte, disponibilidad y tiempos de respuesta | Responsable | Pendiente |
| Ley aplicable y jurisdicción | Asesoría legal | Pendiente |
| Alcance de la cláusula de acceso a Mercado Pago (§6) | Asesoría legal | Pendiente: redactada según D-221 |

## Anexo técnico interno (no forma parte del texto entregable)

- Representación del prestador y del encargado: ver el Acuerdo de encargo (doc. 25).
- Copias de seguridad: depende del plan contratado de la base de datos administrada.
- El dominio definitivo (`tuhotel.app`) se encuentra en compra al momento de esta versión.
- **§6 (D-221).** Cada hotel conecta su propia cuenta y tuhotel no cobra comisión. El texto **no** dice
  «tuhotel no tiene ningún acceso»: el sistema guarda la credencial cifrada del hotel para crear cobros y
  verificar pagos, y quien administra los servidores podría técnicamente usarla. Afirmar lo contrario sería
  falso.
  - **Mitigaciones:** Vault, solo `service_role`, sin mostrarla en pantallas y con auditoría.
  - **Uso de la credencial:** el sistema solo la usa para crear cobros y consultar pagos.
  - **Verificado en la Fase 2a de E.148 (14/12/2026):** la autorización de Mercado Pago otorga permisos
    amplios. Incluye crear cobros, pero también **devolver y cancelar pagos**, contracargos, tarjetas
    guardadas, suscripciones y punto de venta. **No** incluye transferencias de dinero ni consulta de saldo.
  - Por eso la cláusula describe lo que tuhotel **hace** («solo crear el cobro y verificar el pago»), y no
    lo que la credencial técnicamente permite.
  - **Para la asesoría legal:** evaluar si conviene informar al hotel el alcance real de los permisos que
    concede al conectar, por ejemplo devoluciones y cancelaciones. Lo muestra Mercado Pago en su pantalla de
    autorización.
  - **Alternativa sin credencial:** el link de pago propio del hotel, sin confirmación automática de la
    reserva. Ver `docs/paquetes/Plan-E148-conectar-mercado-pago.md`.

> Este borrador debe revisarse antes de cualquier uso contractual. No sustituye el dictamen de un
> profesional habilitado ni representa una política aprobada.
