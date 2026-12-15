# Prompt para pedir una plantilla nueva

Copiar y pegar (completar `<diseño>` con la captura, el HTML o el enlace de
Figma que pase el responsable):

---

Actuá como implementador de plantillas del editor de tuhotel.app. Leé primero
`src/plantillas-sitio/LEEME.md` completo (formato carpeta, reglas, tipos de
objeto, medidas y tema) y seguí sus pasos exactos.

Agregá esta plantilla: `<diseño>`

Requisitos:

1. Crear la carpeta `src/plantillas-sitio/<id>/` con `plantilla.json` (mismo
   `id` que la carpeta) y un `LEEME.md` corto con el origen del diseño.
2. Lienzo de ancho 1200 (salvo que el diseño pida otra cosa hasta 1200),
   márgenes habituales (x=80, contenido 1040), una sola sección de reservas
   (`type: "booking"`), y las fotos como marcadores
   (`type: "image"`, `placeholder: true`, `alt` que diga qué foto va, sin
   `url`). Nada de URLs externas, textos de la referencia ni secretos.
3. Botones de reserva con `action: "reserve"`; teléfono/email/dirección con
   los textos que el asistente reemplaza solo (ver LEEME).
4. Correr `npm run plantilla:indice` y `npm run plantilla:validar` hasta que
   valide sin errores, y mostrar la plantilla en el editor para comparar con
   el diseño.
5. No tocar el código del editor ni el cargador: solo la carpeta nueva y el
   `index.ts` regenerado.

---

Al terminar, dejar creados solo:

- `src/plantillas-sitio/<id>/plantilla.json`
- `src/plantillas-sitio/<id>/LEEME.md`
- `src/plantillas-sitio/index.ts` (regenerado, commiteado tal cual sale del script)
