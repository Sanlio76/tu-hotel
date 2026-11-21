import QRCode from "qrcode";

/** Genera un código QR (data URL PNG) para el texto dado. */
export async function qrDataURL(text: string): Promise<string> {
  return QRCode.toDataURL(text, { margin: 1, width: 160 });
}
