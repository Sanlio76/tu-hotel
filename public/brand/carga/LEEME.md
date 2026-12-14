# Pantalla de carga de tuhotel

Logo animado que aparece mientras llega una pantalla del panel o una página de la web del hotel (Paquete 21).

## Archivos

| Archivo | Qué es | Medida |
|---|---|---|
| `tuhotel-carga-entrada.webp` | El logo entra: 583 ms a 60 fps. No se repite: queda en el último cuadro. | 256×256, fondo transparente |
| `tuhotel-carga-salida.webp` | El logo se agranda y desaparece: 200 ms, termina transparente. **Hoy no se usa** (ver abajo). | 256×256, fondo transparente |
| `tuhotel-carga-quieto.png` | El logo fijo (último cuadro de la entrada). Se usa con «reducir movimiento». | 256×256, fondo transparente |

- **Configuración:** las rutas, los tiempos, el retraso antes de mostrarse (300 ms) y el tamaño en pantalla (112 px) están en `src/components/brand/carga.config.ts`, y en ningún otro lado.
- **Componente:** `src/components/brand/pantalla-de-carga.tsx`. No hay que tocarlo para cambiar la animación.
- **La salida no se reproduce:** cuando llega la página, Next.js reemplaza la pantalla de carga al instante. Reproducir la salida obligaría a demorar el contenido, así que el archivo queda disponible pero sin usar (supuesto A-72).

## Cómo cambiar la animación

1. **Exportar de After Effects:**
   - PNG, **60 fps**, **RGB + Alfa**, color **Directo (sin matte)**;
   - lienzo con el logo centrado y fondo transparente.

   Si sale con fondo negro, está mal.
2. **Dejar la secuencia en una carpeta**, con nombres `60fps_00000.png`, `60fps_00001.png`…
3. **Ajustar los rangos** `ENTRADA` y `SALIDA` al inicio de `scripts/convertir-carga.py`, si cambió la cantidad de cuadros.
4. **Correr el script** (requiere `pip install pillow`):
   ```
   python scripts/convertir-carga.py "<carpeta de la secuencia>" public/brand/carga
   ```
5. **Actualizar los tiempos** `entradaMs` y `salidaMs` en `src/components/brand/carga.config.ts` con los que imprime el script.
6. **No tocar el componente.**
