import {
  contentPages,
  navItems,
  type CanvasObject,
  type WebsiteContent,
} from "@/lib/website-model";

/**
 * Vínculos entre páginas del sitio: qué objetos llevan a otra página, cuáles
 * apuntan a páginas que ya no existen y qué pasa al borrar una página.
 * Lógica pura (sin React ni servidor) para el editor y sus pruebas.
 *
 * Un objeto lleva a otra página si su `link` tiene `action: "page"` o, si no
 * tiene `link`, si es un botón con `action: "page"` (sitios viejos). Un destino
 * vacío equivale a la página de inicio (la primera), igual que en `linkHref`.
 */

export type PageLink = {
  /** Página donde está el objeto. */
  fromSlug: string;
  objectId: string;
  /** Página destino (ya resuelto el destino vacío a la de inicio). */
  toSlug: string;
  /** El destino no existe entre las páginas del sitio. */
  broken: boolean;
};

/** Destino de página de un objeto, o `null` si no lleva a otra página. */
export function pageLinkTarget(obj: CanvasObject, homeSlug: string): string | null {
  if (obj.link) {
    if (obj.link.action !== "page") return null;
    return obj.link.target?.trim() || homeSlug;
  }
  if (obj.type === "button" && obj.action === "page") {
    return obj.target?.trim() || homeSlug;
  }
  return null;
}

/** Todos los vínculos entre páginas del sitio, en orden de página y objeto. */
export function pageLinks(content: WebsiteContent): PageLink[] {
  const pages = contentPages(content);
  const homeSlug = pages[0]?.slug ?? "";
  const existing = new Set(pages.map((page) => page.slug));
  const links: PageLink[] = [];
  for (const page of pages) {
    for (const obj of page.canvas.objects) {
      if (obj.hidden) continue;
      const toSlug = pageLinkTarget(obj, homeSlug);
      if (toSlug === null) continue;
      links.push({
        fromSlug: page.slug,
        objectId: obj.id,
        toSlug,
        broken: !existing.has(toSlug),
      });
    }
  }
  return links;
}

/** Cantidad de vínculos que salen de cada página (para «3 →» del panel). */
export function outgoingLinkCounts(content: WebsiteContent): Map<string, number> {
  const counts = new Map<string, number>(
    contentPages(content).map((page) => [page.slug, 0]),
  );
  for (const link of pageLinks(content)) {
    counts.set(link.fromSlug, (counts.get(link.fromSlug) ?? 0) + 1);
  }
  return counts;
}

/** Vínculos cuyo destino ya no existe (aviso «Ir al botón»). */
export function brokenLinks(content: WebsiteContent): PageLink[] {
  return pageLinks(content).filter((link) => link.broken);
}

/**
 * Vínculos que llegan a una página desde otras páginas. Los de la misma página
 * no cuentan: se van con ella si se borra.
 */
export function incomingLinks(content: WebsiteContent, slug: string): PageLink[] {
  return pageLinks(content).filter(
    (link) => link.toSlug === slug && link.fromSlug !== slug,
  );
}

/**
 * Páginas a las que no se puede llegar: no son la de inicio, no están en el
 * menú y ningún vínculo de otra página lleva a ellas. Hoy todas las páginas de
 * un sitio multi están en el menú salvo que se edite `nav`.
 */
export function unreachablePages(content: WebsiteContent): string[] {
  const pages = contentPages(content);
  const homeSlug = pages[0]?.slug;
  const inNav = new Set(navItems(content).map((item) => item.slug));
  const reached = new Set(
    pageLinks(content)
      .filter((link) => link.fromSlug !== link.toSlug)
      .map((link) => link.toSlug),
  );
  return pages
    .map((page) => page.slug)
    .filter((slug) => slug !== homeSlug && !inNav.has(slug) && !reached.has(slug));
}

/**
 * Devuelve el contenido con los vínculos que apuntan a `fromSlug` redirigidos
 * a `toSlug` (por ejemplo, a «Inicio» antes de borrar una página). No modifica
 * el contenido recibido. Los objetos de la propia página `fromSlug` no cambian.
 */
export function retargetPageLinks(
  content: WebsiteContent,
  fromSlug: string,
  toSlug: string,
): WebsiteContent {
  const pages = contentPages(content);
  const homeSlug = pages[0]?.slug ?? "";

  const retarget = (obj: CanvasObject): CanvasObject => {
    if (pageLinkTarget(obj, homeSlug) !== fromSlug) return obj;
    if (obj.link) return { ...obj, link: { ...obj.link, target: toSlug } };
    return { ...obj, target: toSlug };
  };

  if (content.siteType === "multi" && content.pages && content.pages.length > 0) {
    return {
      ...content,
      pages: content.pages.map((page) =>
        page.slug === fromSlug
          ? page
          : {
              ...page,
              canvas: { ...page.canvas, objects: page.canvas.objects.map(retarget) },
            },
      ),
    };
  }
  if (homeSlug === fromSlug) return content;
  return {
    ...content,
    canvas: { ...content.canvas, objects: content.canvas.objects.map(retarget) },
  };
}

/**
 * Devuelve el contenido con un objeto llevando a otra página (crear un vínculo
 * arrastrando, Paquete 17 A4). Usa el mismo dato que el panel Propiedades: si
 * el objeto tiene `link`, cambia `link`; si es un botón sin `link` (sitios
 * viejos), cambia `action`/`target`. No modifica el contenido recibido y, si el
 * objeto ya llevaba a esa página o no existe, devuelve el mismo contenido.
 */
export function setPageLink(
  content: WebsiteContent,
  fromSlug: string,
  objectId: string,
  toSlug: string,
): WebsiteContent {
  const pages = contentPages(content);
  const homeSlug = pages[0]?.slug ?? "";
  const page = pages.find((p) => p.slug === fromSlug);
  const obj = page?.canvas.objects.find((o) => o.id === objectId);
  if (!page || !obj || pageLinkTarget(obj, homeSlug) === toSlug) return content;

  const relink = (o: CanvasObject): CanvasObject => {
    if (o.id !== objectId) return o;
    if (o.link || o.type !== "button") return { ...o, link: { action: "page", target: toSlug } };
    return { ...o, action: "page", target: toSlug };
  };

  if (content.siteType === "multi" && content.pages && content.pages.length > 0) {
    return {
      ...content,
      pages: content.pages.map((p) =>
        p.slug === fromSlug
          ? { ...p, canvas: { ...p.canvas, objects: p.canvas.objects.map(relink) } }
          : p,
      ),
    };
  }
  return {
    ...content,
    canvas: { ...content.canvas, objects: content.canvas.objects.map(relink) },
  };
}
