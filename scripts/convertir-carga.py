#!/usr/bin/env python3
"""Convierte la secuencia PNG de After Effects en las animaciones de carga de tuhotel.

Uso (desde cualquier carpeta):
  python convertir-carga.py "<carpeta con 60fps_00000.png ...>" "<carpeta de salida>"

Parámetros ajustables abajo. Para cambiar la animación: exportar de nuevo desde After Effects
(PNG, 60 fps, RGB + Alfa, color Directo/sin matte, lienzo con el logo centrado) y correr este script.
Requiere: pip install pillow
"""
import os, sys
from PIL import Image

PREFIJO = "60fps_"          # nombre de los cuadros: 60fps_00000.png
ENTRADA = (0, 34)           # cuadros de la entrada (incluye el primero y el último quieto)
SALIDA = (58, 68)           # cuadros de la salida (empieza en el logo quieto)
LADO = 256                  # px del cuadrado final
MARGEN = 40                 # px de aire alrededor del logo, en el lienzo original
FPS = 60

def main(src, out):
    os.makedirs(out, exist_ok=True)
    def raw(i): return Image.open(os.path.join(src, f"{PREFIJO}{i:05d}.png")).convert("RGBA")
    idx = list(range(ENTRADA[0], ENTRADA[1] + 1)) + list(range(SALIDA[0], SALIDA[1] + 1))
    u = None
    for i in idx:
        b = raw(i).getchannel("A").getbbox()
        if b: u = b if u is None else (min(u[0], b[0]), min(u[1], b[1]), max(u[2], b[2]), max(u[3], b[3]))
    if u is None: sys.exit("Los cuadros no tienen canal alfa (están en blanco o con fondo). Reexportar con RGB + Alfa.")
    cx, cy = (u[0] + u[2]) / 2, (u[1] + u[3]) / 2
    lado = max(u[2] - u[0], u[3] - u[1]) + MARGEN
    box = (int(cx - lado / 2), int(cy - lado / 2), int(cx + lado / 2), int(cy + lado / 2))
    def fr(i): return raw(i).crop(box).resize((LADO, LADO), Image.LANCZOS)
    ent = [fr(i) for i in range(ENTRADA[0], ENTRADA[1] + 1)]
    sal = [fr(i) for i in range(SALIDA[0], SALIDA[1] + 1)] + [Image.new("RGBA", (LADO, LADO), (0, 0, 0, 0))]
    base = 1000 / FPS
    def dur(n):  # reparte 16/17 ms para promediar 60 fps
        t, out_ = 0.0, []
        for _ in range(n):
            d = round(base * (len(out_) + 1)) - round(base * len(out_)); out_.append(d)
        return out_
    kw = dict(save_all=True, loop=1, lossless=True, quality=100, method=6)
    ent[0].save(os.path.join(out, "tuhotel-carga-entrada.webp"), append_images=ent[1:], duration=dur(len(ent)), **kw)
    sal[0].save(os.path.join(out, "tuhotel-carga-salida.webp"), append_images=sal[1:], duration=dur(len(sal)), **kw)
    ent[-1].save(os.path.join(out, "tuhotel-carga-quieto.png"))
    print("entrada ms:", round(len(ent) * base), "| salida ms:", round(len(sal) * base), "| recorte:", box)

if __name__ == "__main__":
    if len(sys.argv) != 3: sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
