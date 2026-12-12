/**
 * Primer arranque del sitio (Paquete 19, Fase C): elegir una plantilla o
 * empezar en blanco, una o varias páginas, y volcar los datos del hotel
 * (nombre, WhatsApp, dirección, email y logo) en los textos de la plantilla.
 * Nada de esto se guarda en Ajustes: solo cambia el borrador del sitio.
 */
import type { SiteTemplate } from "./site-templates";
import type { HotelSiteData } from "./site-sections";
import {
  DEFAULT_CANVAS,
  DEFAULT_THEME,
  contentPages,
  type Canvas,
  type CanvasObject,
  type SiteType,
  type WebsiteContent,
} from "./website-model";

/** Sitio sin ningún objeto en ninguna página: se ofrece el primer arranque. */
export function isBlankSite(content: WebsiteContent): boolean {
  return contentPages(content).every((page) => page.canvas.objects.length === 0);
}

/** Textos ficticios de las plantillas que se reemplazan por los datos del hotel. */
const PLACEHOLDER_PHONE = "+54 2241 00-0000";
const PLACEHOLDER_EMAIL = "reservas@tuhotel.com";
const PLACEHOLDER_ADDRESSES = ["Av. Costanera s/n, Chascomús", "Av. Costanera s/n"];
const DEMO_NOTE = " · datos ficticios de demostración";

export function personalizeText(text: string, data: HotelSiteData): string {
  let out = text;
  const name = data.name.trim();
  if (name) {
    out = out.split(DEMO_NOTE).join("").split("Tu hotel").join(name);
  }
  if (data.whatsapp.trim()) out = out.split(PLACEHOLDER_PHONE).join(data.whatsapp.trim());
  if (data.email.trim()) out = out.split(PLACEHOLDER_EMAIL).join(data.email.trim());
  if (data.address.trim()) {
    for (const placeholder of PLACEHOLDER_ADDRESSES) {
      out = out.split(placeholder).join(data.address.trim());
    }
  }
  return out;
}

/** Vuelca los datos en los textos y agrega el logo arriba a la izquierda. */
export function personalizeCanvas(
  canvas: Canvas,
  data: HotelSiteData,
  logoUrl: string | undefined,
  newId: () => string,
): Canvas {
  const objects: CanvasObject[] = canvas.objects.map((o) =>
    o.type === "text" && o.text ? { ...o, text: personalizeText(o.text, data) } : o,
  );
  if (logoUrl) {
    objects.push({
      id: newId(),
      type: "image",
      x: 40,
      y: 24,
      w: 96,
      h: 96,
      url: logoUrl,
      alt: `Logo de ${data.name.trim() || "el hotel"}`,
      fit: "contain",
    });
  }
  return { ...canvas, objects };
}

/** Contenido inicial: plantilla elegida (o lienzo en blanco) con los datos del hotel. */
export function buildStartContent(options: {
  template: SiteTemplate | null;
  siteType: SiteType;
  data: HotelSiteData;
  logoUrl?: string;
  newId: () => string;
}): WebsiteContent {
  const { template, siteType, data, logoUrl, newId } = options;
  const theme = template ? { ...template.theme } : { ...DEFAULT_THEME };
  const base: Canvas = template
    ? { ...template.canvas, objects: template.canvas.objects.map((o) => ({ ...o })) }
    : { ...DEFAULT_CANVAS, objects: [] };
  const canvas = personalizeCanvas(base, data, logoUrl, newId);
  if (siteType === "multi") {
    return { theme, siteType: "multi", canvas, pages: [{ slug: "inicio", title: "Inicio", canvas }] };
  }
  return { theme, siteType: "single", canvas };
}
