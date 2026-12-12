# Paquete 18 — Identidad visual de tuhotel

Decisión del responsable (12/12/2026, D-172): **paleta A (Arco) + ícono C (techo con sonrisa) +
tipografía Quicksand** para el logo. Seguir `AGENTS.md`. Solo presentación: sin cambios de
lógica, permisos ni base. La marca tuhotel vive en el **panel**; los sitios de cada hotel siguen
usando sus propios colores y tipografías (no tocar `SiteVisual`, temas del editor ni
`site-fonts`).

## Archivos de marca (ya están en el repo)

En `public/brand/`, dibujados en vector — **no redibujar**:

| Archivo | Uso |
|---|---|
| `tuhotel-icon.svg` | Ícono principal: cuadrado redondeado verde, techo arena, sonrisa dorada |
| `tuhotel-icon-inverse.svg` | Versión clara para usar sobre fondos verdes/oscuros (barra del admin) |
| `tuhotel-favicon.svg` | Favicon: solo el techo (a 16–32 px la sonrisa no se distingue) |
| `tuhotel-icon-maskable.svg` | Ícono PWA «maskable» (fondo a sangre, dibujo dentro de la zona segura) |

## Colores

| Token | Hex | Uso |
|---|---|---|
| Laguna | `#134E48` | Color de marca (ya es `--color-brand-800`) |
| Picaporte | `#C8932F` | Acento dorado de la marca |
| Arena | `#F6F3EC` | Fondo claro de marca |
| Tinta | `#1C2624` | Texto principal |

La escala `--color-brand-*` actual de `src/app/globals.css` ya está construida alrededor de
`#134E48`: **mantenerla**. Ajustar `--color-accent-500/600/700` para que el 600 sea `#C8932F`
(500 un poco más claro, 700 más oscuro; el 700 debe pasar 4,5:1 como texto sobre blanco: si no
pasa, oscurecerlo hasta que pase). El badge «ADMIN GLOBAL» pasa a dorado claro `#E0B65C` con
texto `#1C2624`.

## Tipografía

- **Quicksand** (peso 700) solo para el **logotipo** «tuhotel». Cargarla con `next/font/google`
  (`Quicksand`, `weight: ["700"]`, `display: "swap"`, variable `--font-brand`) en
  `src/app/layout.tsx`, junto a Geist. Clase utilitaria `font-brand` en `globals.css`.
- El resto del panel **sigue en Geist** (no cambiar textos, tablas ni formularios).
- Letter-spacing del logotipo: `-0.01em`. La «t» queda como viene en la fuente (el responsable
  descartó estirarla).

## Dónde va

1. **Componente nuevo `src/components/brand-logo.tsx`**: ícono + logotipo, con props
   `variant: "light" | "dark"` (dark = sobre fondo verde, usa `tuhotel-icon-inverse.svg` y texto
   blanco), `size: "sm" | "md" | "lg"` (ícono 24/32/56 px, texto 18/22/40 px) y `showText`
   (por defecto true). El ícono con `<img alt="">` cuando va con texto, y el conjunto con
   `aria-label="tuhotel"`.
2. Reemplazar el texto suelto «tuhotel» por `BrandLogo` en:
   - `src/app/page.tsx` (portada, ~l. 12) → `size="lg"`.
   - `src/app/login/page.tsx` (~l. 21, el enlace «← tuhotel») → ícono sm + texto, conservar la flecha.
   - `src/app/(platform)/layout.tsx` (~l. 34, barra del admin global) → `variant="dark"`.
   - `src/app/(app)/sidebar.tsx` (~l. 380) → mismo fondo que hoy; elegir variante según el fondo.
   - `src/app/(editor)/layout.tsx` (~l. 37, «tuhotel · Agenda») → `variant="dark"`, conservar «· Agenda».
3. **Favicon**: reemplazar `src/app/favicon.ico` generándolo desde `tuhotel-favicon.svg`
   (16, 32 y 48 px dentro del .ico) y agregar `src/app/icon.svg` (copia del favicon SVG) para
   navegadores modernos.
4. **PWA**: regenerar `public/icons/icon-192.png` e `icon-512.png` desde `tuhotel-icon.svg`,
   `apple-touch-icon.png` (180 px) desde `tuhotel-icon-maskable.svg` (iOS no usa transparencia),
   y sumar `icon-maskable-512.png` desde `tuhotel-icon-maskable.svg` en el manifest con
   `"purpose": "maskable"`. En `public/manifest.webmanifest`: `background_color` `#F6F3EC`,
   `theme_color` `#134E48`. Para generar los PNG, usar `sharp` (ya suele estar con Next) en un
   script de `scripts/` que quede en el repo (`scripts/brand-icons.ts`), así se pueden regenerar.
5. **Metadatos**: `themeColor` `#134E48` donde esté definido (layout raíz / viewport).

## Pruebas y criterios de aceptación

- Unitaria: `BrandLogo` renderiza el ícono correcto por variante y respeta `showText`.
- E2E: actualizar las pruebas que buscan el texto «tuhotel» (p. ej. `agenda-editor.spec.ts`
  busca «tuhotel · Agenda») para que sigan pasando con el logo; agregar una que verifique que
  `/favicon.ico`, `/icon.svg`, los íconos del manifest y `icon-maskable-512.png` responden 200.
  La prueba existente de PWA en `panel.spec.ts` debe seguir pasando.
- Contraste AA del dorado como texto (si se usa como texto).
- `npm run typecheck`, `npm run lint`, `npm test` y `npm run test:e2e` en verde.
- Registrar D-172 como aplicada en DECISIONS (ya está la decisión), BACKLOG y WORKLOG, y
  actualizar `docs/28_TRASPASO_ESTADO_ACTUAL.md`.

Referencia visual: lienzo de diseño «tuhotel — identidad visual y editor del sitio», tablero
«A + logo C — 4 tipografías», opción 3 (Quicksand).
