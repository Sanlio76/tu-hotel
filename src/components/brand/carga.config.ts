/**
 * Pantalla de carga con el logo animado (Paquete 21). Todo lo que se puede querer cambiar está
 * acá: ningún otro archivo repite estas rutas ni estos tiempos. Para cambiar la animación ver
 * `public/brand/carga/LEEME.md`.
 */
export const CARGA = {
  /** El logo entra (no se repite: queda en el último cuadro). */
  entrada: "/brand/carga/tuhotel-carga-entrada.webp",
  /** El logo se agranda y desaparece. Hoy no se usa (ver A-72): queda disponible. */
  salida: "/brand/carga/tuhotel-carga-salida.webp",
  /** El logo quieto: con «reducir movimiento» se muestra solo este. */
  quieto: "/brand/carga/tuhotel-carga-quieto.png",
  /** Duración de la entrada, en ms (la imprime `scripts/convertir-carga.py`). */
  entradaMs: 583,
  /** Duración de la salida, en ms. */
  salidaMs: 200,
  /** Cuánto esperar antes de mostrar el logo: si la página llega antes, no aparece. */
  retrasoMs: 300,
  /** Tamaño del logo en pantalla, en px (los archivos miden 256). */
  tamanoPx: 112,
  /** Barra fina de arriba al tocar un enlace: se oculta sola si la página no cambia en este tiempo. */
  barraMaxMs: 15_000,
} as const;
