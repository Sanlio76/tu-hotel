# Plantillas de sitio: cómo agregar una (para IA y personas)

Cada plantilla es **una carpeta** en `src/plantillas-sitio/<id>/`. Agregar una
plantilla nueva no requiere tocar código del editor: solo la carpeta, sus
metadatos y la regeneración del índice.

## Pasos exactos

1. Crear la carpeta `src/plantillas-sitio/<id>/` (el `<id>` es un slug corto
   en minúsculas, ej. `playero`).
2. Escribir `plantilla.json` en esa carpeta (formato abajo) y un `LEEME.md`
   corto opcional (de dónde viene el diseño).
3. Regenerar el índice y validar:
   - `npm run plantilla:indice` — reescribe `src/plantillas-sitio/index.ts`.
   - `npm run plantilla:validar` — debe decir `✓ ... válida(s)`. Si falla,
     cada mensaje dice qué campo corregir (en español).
4. Mirar la plantilla en el editor del sitio (empezar un sitio nuevo con ella
   o desde el modal «Plantillas») y comparar con el diseño de origen.
5. Recién entonces commitear carpeta + `index.ts` regenerado.

> El índice es un archivo generado: **no editarlo a mano**. Si una carpeta
> nueva no aparece en el editor, casi seguro falta correr `plantilla:indice`.

## Formato: plantilla.json

```json
{
  "id": "playero",
  "name": "Playero",
  "description": "Página completa con hero de playa, habitaciones y reserva.",
  "category": "Clásica",
  "theme": {
    "primary": "#134e48",
    "accent": "#b98a2e",
    "background": "#f8f4eb",
    "text": "#22302c",
    "font": "sans"
  },
  "canvas": {
    "width": 1200,
    "height": 3000,
    "background": "#f8f4eb",
    "objects": [
      { "id": "hero", "type": "image", "placeholder": true, "alt": "Foto de la playa al amanecer", "x": 0, "y": 0, "w": 1200, "h": 620 },
      { "id": "titulo", "type": "text", "x": 80, "y": 150, "w": 1000, "h": 110, "text": "Tu hotel junto al mar", "fontSize": 58, "color": "#ffffff", "bold": true }
    ]
  }
}
```

### Reglas que valida `plantilla:validar`

- `id` único y **igual al nombre de la carpeta**; `name`, `description` y
  `category` obligatorios y no vacíos.
- `theme`: `primary`, `accent`, `background`, `text` hex de 6 dígitos
  (`#134e48`); `font`: `"sans"` o `"serif"`.
- `canvas.width` hasta **1200** (el habitual es 1200; la plantilla `minimal`
  heredada usa 1100), `height` positivo, `background` hex.
- Cada objeto: `id` único, `type` válido (abajo), `x`/`y` ≥ 0, `w`/`h` > 0 y
  **todo dentro del ancho del lienzo** (`x + w ≤ canvas.width`).
- **Exactamente una** sección de reservas (`type: "booking"`).
- Colores de objeto (`fill`, `stroke`, `color`): hex 6/8, `none`,
  `transparent`, `rgb()`/`rgba()` seguros.
- **Sin URLs externas ni secretos** en ningún texto: las fotos van como
  marcadores (abajo), nunca `picsum` ni links, y nada de claves/contraseñas.
- Las imágenes de plantilla son **marcadores**: `type: "image"` con
  `"placeholder": true`, `alt` que dice qué foto va (ej. «Foto de la
  fachada») y **sin `url`**.

## Tipos de objeto (ejemplo mínimo de cada uno)

Todos llevan `id` único, `x`, `y`, `w`, `h`. Opcionales comunes: `rotation`
(grados −180..180 sobre el centro), `locked`, `link`, `mobileHidden`,
`mobileOrder`, `groupId`.

### text

```json
{ "id": "bienvenida", "type": "text", "x": 80, "y": 690, "w": 1040, "h": 76, "text": "Una estadía para recordar", "fontSize": 46, "color": "#134e48", "bold": true }
```

Opcionales: `align` (`left`/`center`/`right`), `fontFamily` (valores de
`SITE_FONTS` en `src/lib/site-fonts.ts`, ej. el stack
`"var(--font-fraunces), Georgia, 'Times New Roman', serif"`).

### image (marcador de foto)

```json
{ "id": "hero", "type": "image", "placeholder": true, "alt": "Foto de la fachada", "x": 0, "y": 0, "w": 1200, "h": 620 }
```

Sin `url`: el editor lo dibuja como recuadro tintado con ese texto y el
asistente de inicio avisa «Faltan tus fotos». Al publicar sin reemplazarla se
sigue viendo el recuadro, así que una plantilla lista para hoteles reales
debería salir del editor con las fotos ya subidas por el hotel.

### booking (reservas — se llena solo con los datos del hotel)

```json
{ "id": "reserva", "type": "booking", "x": 300, "y": 2000, "w": 600, "h": 500 }
```

Es el widget real: muestra categorías, precios y disponibilidad del hotel.
Debe haber **exactamente uno** por plantilla.

### shape (rectángulo, elipse o línea)

```json
{ "id": "fondo-hero", "type": "shape", "shape": "rect", "x": 0, "y": 0, "w": 1200, "h": 620, "fill": "#134e48" }
{ "id": "separador", "type": "shape", "shape": "line", "x": 80, "y": 900, "w": 1040, "h": 2, "stroke": "#d6d0c4", "strokeWidth": 2 }
```

`shape`: `rect` | `ellipse` | `line`. `radius` redondea el rectángulo.

### path (trazo libre / dibujo SVG)

```json
{ "id": "onda", "type": "path", "x": 80, "y": 1200, "w": 400, "h": 60, "baseW": 400, "baseH": 60, "closed": false, "stroke": "#134e48", "strokeWidth": 2, "fill": "none",
  "pts": [{ "x": 0, "y": 30, "c2x": 120, "c2y": 0 }, { "x": 200, "y": 30, "c1x": 280, "c1y": 60 }, { "x": 400, "y": 30 }],
  "d": "M 0 30 C 120 0 280 60 400 30" }
```

`pts` son los puntos en coordenadas locales (`x`, `y` y manijas opcionales
`c1x/c1y/c2x/c2y`); `d` es el mismo trazo en formato SVG (`M/L/C/Z`), que es
lo que dibuja el sitio público. Al crear plantillas nuevas, lo más simple es
copiar un trazo dibujado en el editor (así `pts` y `d` quedan consistentes).

### carousel

No incluir en plantillas: las fotos las sube cada hotel en el editor. Si se
incluye, `images` va con objetos `{ url, alt }` (sin URLs externas en la
plantilla, así que en la práctica se agrega después).

### button (se llena solo según su acción)

```json
{ "id": "cta-reserva", "type": "button", "x": 80, "y": 350, "w": 260, "h": 54, "label": "Reservar", "action": "reserve", "variant": "filled", "fill": "#b98a2e", "color": "#ffffff", "fontSize": 18, "bold": true, "radius": 10 }
```

`action`: `reserve` (desplaza al widget `booking`), `whatsapp`, `phone`,
`url` (con `target`), `page` (con `target` = slug de página). `variant`:
`filled` | `outline` | `text`. Alternativa: `link: { "action": ..., "target": ... }`
sirve para cualquier objeto.

### video (YouTube/Vimeo)

```json
{ "id": "video-pileta", "type": "video", "x": 80, "y": 1500, "w": 800, "h": 450, "videoProvider": "youtube", "videoId": "dQw4w9WgXcQ", "alt": "Video de la pileta y el quincho" }
```

Solo se guarda el identificador ya extraído (`youtube`: 11 caracteres
`[A-Za-z0-9_-]`; `vimeo`: numérico). Ver `src/lib/video-embed.ts` para los
enlaces aceptados y cómo se arma el reproductor.

## Medidas del lienzo y ritmo habitual

- Ancho de trabajo **1200** (la plantilla `minimal` heredada usa 1100).
- Márgenes laterales habituales: **x = 80**, contenido de **w = 1040**. El
  hero va a todo ancho (`x: 0, w: 1200`).
- Encabezado de sección típico: kicker (14 px, acento, mayúsculas) + título
  (46 px) 40 px abajo + bajada (20 px) 122 px abajo; la sección siguiente
  empieza ~140–200 px después de la bajada.
- Grilla de fotos: tres columnas de 320×260 con 40 px entre sí
  (x = 80 / 440 / 800), rótulo centrado debajo.
- Altos totales de las plantillas actuales: 2700–3400 según secciones.
- En celular el sitio reacomoda en una sola columna (`buildMobileStack`):
  no hace falta diseñar la versión móvil, pero conviene que cada foto/texto
  se entienda solo si cambia el orden vertical.

## Tema

- Colores hex de 6: `primary` (marca/títulos), `accent` (detalles y CTAs),
  `background` (fondo del lienzo, debe coincidir con `canvas.background`),
  `text`.
- `font`: `"sans"` o `"serif"` (define la base; textos puntuales pueden usar
  `fontFamily` de la lista `SITE_FONTS`).
- Paleta de referencia de la casa: laguna `#134e48`, picaporte `#c8932f`
  (acentos viejos usan `#b98a2e`), arena `#f8f4eb`, tinta `#22302c`.

## Objetos que se llenan solos con los datos del hotel

- **`booking`**: categorías, precios y disponibilidad reales del hotel.
- **Botones `reserve`**: desplazan al widget de reserva de la misma página.
- **Textos de contacto**: al crear el sitio desde la plantilla, el asistente
  reemplaza «Tu hotel», `+54 2241 00-0000`, `reservas@tuhotel.com` y
  `Av. Costanera s/n…` por los datos reales (`personalizeText` en
  `src/lib/site-onboarding.ts`). Si la plantilla necesita teléfono/email/
  dirección, escribilos con esos textos tal cual.
- La sección «Habitaciones» de una plantilla son tarjetas de texto + fotos
  marcadoras: los precios de esas tarjetas **no** se llenan solos (son textos
  editables); el precio real vive en el widget `booking`.

## Convertir un diseño (captura, HTML o Figma) a plantilla.json

1. Medir el diseño y escalar todo a un lienzo de **1200** de ancho (si la
   captura mide 1440, multiplicar coordenadas por 1200/1440).
2. Anotar la paleta exacta en hex (fondo, texto, acentos) para `theme`.
3. Recorrer el diseño de arriba abajo y mapear cada elemento a un objeto de
   la tabla de arriba. No copiar textos, marcas ni fotos de la referencia:
   escribir textos propios equivalentes y fotos como **marcadores** cuyo
   `alt` describe la foto buscada («Foto de la fachada al atardecer»).
4. Ubicar **un solo** `booking` donde vaya la reserva y botones `reserve`
   donde el diseño tenga llamadas a reservar.
5. Correr `npm run plantilla:indice` y `npm run plantilla:validar`; corregir
   hasta que valide.
6. Abrir la plantilla en el editor, compararla con el diseño y ajustar
   medidas/interlineados. Recién ahí commitear.

## Archivos de este formato

- `src/lib/site-templates.ts` — cargador (exporta `SITE_TEMPLATES` igual que
  siempre; el editor y el onboarding no cambian su uso).
- `src/lib/site-template-validar.ts` — la validación compartida por el script
  y la prueba unitaria.
- `scripts/validar-plantillas.ts` / `scripts/generar-indice-plantillas.ts` —
  los comandos `npm run plantilla:validar` / `plantilla:indice`.
- `plantilla.nueva.md` — prompt listo para pedirle a una IA una plantilla nueva.
