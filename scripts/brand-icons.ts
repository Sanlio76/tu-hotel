import { copyFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

/**
 * Regenera los íconos de tuhotel a partir de los vectores de `public/brand/`
 * (Paquete 18, D-172). Uso: `npx tsx scripts/brand-icons.ts`.
 *
 * - `src/app/favicon.ico` (16, 32 y 48 px) y `src/app/icon.svg` desde el favicon.
 * - `public/icons/icon-192.png` e `icon-512.png` desde el ícono principal.
 * - `public/icons/apple-touch-icon.png` (180 px) e `icon-maskable-512.png`
 *   desde la versión maskable (fondo a sangre, sin transparencia).
 */

const root = process.cwd();
const brand = (name: string) => path.join(root, "public", "brand", name);

async function png(svgFile: string, size: number): Promise<Buffer> {
  const svg = await readFile(svgFile);
  // Densidad alta para que el vector se rasterice nítido a cualquier tamaño.
  return sharp(svg, { density: 1200 }).resize(size, size).png().toBuffer();
}

/** Arma un .ico con imágenes PNG embebidas (formato admitido desde Windows Vista). */
function ico(images: Array<{ size: number; data: Buffer }>): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reservado
  header.writeUInt16LE(1, 2); // tipo: ícono
  header.writeUInt16LE(images.length, 4);

  const entries: Buffer[] = [];
  let offset = 6 + 16 * images.length;
  for (const { size, data } of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // ancho
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // alto
    entry.writeUInt8(0, 2); // sin paleta
    entry.writeUInt8(0, 3); // reservado
    entry.writeUInt16LE(1, 4); // planos
    entry.writeUInt16LE(32, 6); // bits por píxel
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += data.length;
  }
  return Buffer.concat([header, ...entries, ...images.map((image) => image.data)]);
}

async function main() {
  const favicon = brand("tuhotel-favicon.svg");
  const icon = brand("tuhotel-icon.svg");
  const maskable = brand("tuhotel-icon-maskable.svg");

  const icoImages = await Promise.all(
    [16, 32, 48].map(async (size) => ({ size, data: await png(favicon, size) })),
  );
  await writeFile(path.join(root, "src", "app", "favicon.ico"), ico(icoImages));
  await copyFile(favicon, path.join(root, "src", "app", "icon.svg"));

  const icons = path.join(root, "public", "icons");
  await writeFile(path.join(icons, "icon-192.png"), await png(icon, 192));
  await writeFile(path.join(icons, "icon-512.png"), await png(icon, 512));
  await writeFile(path.join(icons, "apple-touch-icon.png"), await png(maskable, 180));
  await writeFile(path.join(icons, "icon-maskable-512.png"), await png(maskable, 512));

  console.log("Íconos de tuhotel regenerados.");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
