import { isValidPhotoUrl } from "./room-category";
import { visibleCanvasObjects } from "./canvas-layers";
import { contentPages, type WebsiteContent } from "./website-model";

/**
 * Imagen y texto para compartir el sitio (SEO/OG), desde la página de
 * inicio. Los objetos ocultos en Capas no se usan: lo que no se ve en la
 * página tampoco sale al compartirla.
 */

/** Primera imagen usable de la página de inicio (objeto imagen o carrusel). */
export function shareCoverImage(content: WebsiteContent): string | undefined {
  const home = contentPages(content)[0];
  for (const obj of visibleCanvasObjects(home?.canvas.objects ?? [])) {
    if (obj.type === "image" && obj.url && isValidPhotoUrl(obj.url)) return obj.url;
    if (obj.type === "carousel") {
      const first = obj.images?.find((img) => isValidPhotoUrl(img.url));
      if (first) return first.url;
    }
  }
  return undefined;
}

/** Primer texto visible de la página de inicio, limpio y recortado para SEO/OG. */
export function shareDescription(content: WebsiteContent): string | undefined {
  const home = contentPages(content)[0];
  const obj = visibleCanvasObjects(home?.canvas.objects ?? []).find(
    (o) => o.type === "text" && o.text?.trim(),
  );
  const raw = obj?.text?.replace(/[#>*`_]/g, " ").replace(/\s+/g, " ").trim();
  if (!raw) return undefined;
  return raw.length > 160 ? `${raw.slice(0, 157).trimEnd()}…` : raw;
}
