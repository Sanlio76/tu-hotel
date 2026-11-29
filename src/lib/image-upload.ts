/**
 * Validación de imágenes subidas al bucket público del sitio.
 * MIME, extensión y bytes mágicos: el `type` del navegador no es confiable.
 */

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

type UploadFile = {
  name: string;
  type: string;
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
};

export type ImageValidation =
  | { ok: true; mime: string; extension: string }
  | { ok: false; error: string };

const FORMATS: Array<{
  mime: string;
  extensions: string[];
  matches: (b: Uint8Array) => boolean;
}> = [
  {
    mime: "image/png",
    extensions: ["png"],
    matches: (b) =>
      b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a,
  },
  {
    mime: "image/jpeg",
    extensions: ["jpg", "jpeg"],
    matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    mime: "image/gif",
    extensions: ["gif"],
    matches: (b) =>
      String.fromCharCode(...b.slice(0, 6)) === "GIF87a" ||
      String.fromCharCode(...b.slice(0, 6)) === "GIF89a",
  },
  {
    mime: "image/webp",
    extensions: ["webp"],
    matches: (b) =>
      String.fromCharCode(...b.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...b.slice(8, 12)) === "WEBP",
  },
];

export async function validateImage(file: UploadFile): Promise<ImageValidation> {
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: "El archivo supera los 5 MB." };
  }
  const mime = file.type.toLowerCase().split(";")[0]?.trim() ?? "";
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const format = FORMATS.find(
    (f) => f.mime === mime && f.extensions.includes(extension),
  );
  if (!format) {
    return { ok: false, error: "Solo se permiten imágenes PNG, JPG, WebP o GIF." };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!format.matches(bytes)) {
    return { ok: false, error: "El archivo no es una imagen válida." };
  }
  return { ok: true, mime: format.mime, extension };
}

/** Nombre seguro para la ruta del bucket (sin separadores ni puntos iniciales). */
export function safeUploadName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const lastDot = base.lastIndexOf(".");
  const stem = lastDot > 0 ? base.slice(0, lastDot) : base;
  const extension = lastDot > 0 ? base.slice(lastDot + 1) : "";
  const safeStem = stem
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(-60);
  const safeExtension = extension.replace(/[^a-zA-Z0-9]/g, "").slice(0, 10);
  return `${safeStem || "imagen"}${safeExtension ? `.${safeExtension}` : ""}`.slice(0, 80);
}
