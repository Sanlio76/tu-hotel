# Plantillas del portal «Mi estadía»: cómo agregar una (para IA y personas)

Cada plantilla del portal es **una carpeta** en `src/plantillas-portal/<id>/`
con un `plantilla.json`. Agregar una nueva no requiere tocar código: solo la
carpeta, regenerar el índice y validar.

## Pasos exactos

1. Crear la carpeta `src/plantillas-portal/<id>/` (slug corto en minúsculas,
   ej. `playero`).
2. Escribir `plantilla.json` (formato abajo).
3. Regenerar el índice y validar:
   - `npm run portal:indice` — reescribe `src/plantillas-portal/index.ts`.
   - `npm run portal:validar` — debe decir `✓ ... válida(s)`. Si falla, cada
     mensaje dice qué campo corregir (en español).
4. Abrir Configuración → Check-in y portal → «Cambiar plantilla» en el editor,
   elegir la nueva, ver la vista previa y aplicar; comparar con el diseño de
   origen.
5. Recién entonces commitear carpeta + `index.ts` regenerado.

> El índice es un archivo generado: **no editarlo a mano**. Si una plantilla
> nueva no aparece en el editor, casi seguro falta correr `portal:indice`.

## Formato: plantilla.json

Es el layout del portal (`src/lib/guest-portal-layout.ts`) con metadatos:

```json
{
  "id": "playero",
  "name": "Playero",
  "description": "Dos páginas: la estadía y la playa, con tonos claros.",
  "layout": {
    "v": 1,
    "pages": [
      {
        "id": "mi-estadia",
        "name_es": "Mi estadía",
        "name_en": "My stay",
        "blocks": [
          { "id": "horarios", "type": "horarios", "visible": true, "for_companions": true, "title_es": "Horarios de ingreso y salida" },
          { "id": "bienvenida", "type": "texto", "visible": true, "for_companions": true, "title_es": "[Bienvenidos]", "body_es": "[Una bienvenida de ejemplo, entre corchetes]." },
          { "id": "pin", "type": "pin", "visible": true, "for_companions": false, "title_es": "Código de cargo" }
        ]
      }
    ]
  }
}
```

### Reglas que valida `portal:validar`

- `id` único y **igual al nombre de la carpeta**; `name` y `description`
  obligatorios y no vacíos.
- `layout` pasa el **mismo esquema zod** que el portal real (tipos válidos,
  límites: máx. 5 páginas, 30 bloques por página, textos ≤4000, URLs
  https://, teléfonos con formato válido).
- **Ids de bloque únicos dentro de cada página.**
- **Exactamente un bloque `pin` en la primera página** (el código de cargo es
  obligatorio; el portal lo fuerza siempre visible y nunca para acompañantes).
- **Sin URLs externas ni secretos** en ningún texto: nada de fotos de stock,
  `http://`, `tel:` ni `wa.me/` reales, ni claves pegadas en textos.
- **Textos de ejemplo entre [corchetes]** y **direcciones marcador** con el
  anfitrión entre corchetes: `https://[tu-hotel]/portal/foto.jpg`,
  `https://[tu-hotel]/servicios`. Al aplicar la plantilla, el hotel reemplaza
  todo eso por lo suyo desde el editor.
- La red y la clave del bloque `wifi` también van entre corchetes:
  `"network": "[Red wifi]"`, `"password": "[clave wifi]"`.
- Teléfonos de ejemplo ficticios con formato seguro: `+54 9 11 5555 0100`
  (nunca números reales).

### Tipos de bloque (los mismos del portal real)

Fijos: `horarios`, `pin`, `checkin`, `reglas`, `info`, `agenda` (solo llevan
título; su contenido se carga en Configuración → Check-in y portal o en la
agenda pública).

Propios (llevan sus datos en el bloque):

- `texto`: `title_es`, `body_es` (+ `title_en`/`body_en` opcionales)
- `wifi`: `title_es`, `network`, `password`
- `enlace`: `title_es`, `label_es`, `url` (+ `label_en` opcional)
- `telefonos`: `title_es`, `items: [{ label_es, phone }]`
- `foto`: `title_es`, `url`, `alt_es`/`alt_en`
- `pdf`: `title_es`, `url`, `label_es` (+ `label_en`)

Comunes a todos: `id` (slug), `visible`, `for_companions` (sí por defecto;
`false` en el PIN). Cada bloque se renderiza con el mismo componente en el
portal real y en la vista previa del editor.

## Qué pasa al aplicar una plantilla (desde el editor)

- Se reemplaza **todo el layout** (orden y bloques propios): el editor avisa
  con confirmación y ofrece «Deshacer» hasta guardar.
- Se **conserva lo ya cargado** que vive dentro de los bloques `wifi`
  (red/clave) y `pdf` (archivo), emparejando por orden entre los del mismo
  tipo (`mergePortalTemplate` en `src/lib/guest-portal-layout.ts`).
- Los horarios, las reglas (texto y PDF) y la información no se tocan: su
  contenido vive en Configuración → Check-in y portal, fuera del layout.

## Convertir un diseño a plantilla.json

1. Listar las páginas del diseño (la primera siempre «Mi estadía») y, en cada
   una, los bloques de arriba abajo mapeándolos a los tipos de arriba.
2. Escribir textos propios de ejemplo **entre corchetes**, sin copiar textos,
   marcas ni fotos de la referencia.
3. Fotos/PDF/enlaces: dirección marcador `https://[tu-hotel]/…` y `alt`
   describiendo la foto buscada («[Foto del frente al atardecer]»).
4. Incluir el `pin` en la primera página y los fijos que el diseño muestre.
5. Correr `npm run portal:indice` y `npm run portal:validar`; corregir hasta
   que valide.
6. Abrir el editor, aplicar la plantilla en un hotel de prueba y comparar con
   el diseño. Recién ahí commitear.

## Archivos de este formato

- `src/lib/portal-templates.ts` — cargador (`PORTAL_TEMPLATES`).
- `src/lib/portal-template-validar.ts` — la validación compartida por el
  script y la prueba unitaria.
- `scripts/validar-plantillas-portal.ts` / `scripts/generar-indice-plantillas-portal.ts`
  — los comandos `npm run portal:validar` / `portal:indice`.
- `src/lib/guest-portal-layout.ts` — esquema del layout y `mergePortalTemplate`.
