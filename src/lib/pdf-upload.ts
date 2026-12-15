/**
 * Validación de PDFs subidos como reglas del hotel (Paquete 24, Paso 1b).
 * Solo bucket `website`, tipo `application/pdf`, extensión `.pdf`, firma
 * `%PDF-` verificada en el servidor y máximo 10 MB. El contenido no se
 * ejecuta ni se procesa.
 */

export const MAX_PDF_BYTES = 10 * 1024 * 1024;

type UploadFile = {
  name: string;
  type: string;
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
};

export type PdfValidation =
  | { ok: true; mime: string; extension: string }
  | { ok: false; error: string };

export async function validatePdf(file: UploadFile): Promise<PdfValidation> {
  if (file.size > MAX_PDF_BYTES) {
    return { ok: false, error: "El PDF supera los 10 MB." };
  }
  const mime = file.type.toLowerCase().split(";")[0]?.trim() ?? "";
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (mime !== "application/pdf" || extension !== "pdf") {
    return { ok: false, error: "Solo se aceptan archivos PDF." };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const header = bytes.length >= 5 ? String.fromCharCode(...bytes.slice(0, 5)) : "";
  if (header !== "%PDF-") {
    return { ok: false, error: "El archivo no es un PDF válido." };
  }
  return { ok: true, mime, extension };
}
