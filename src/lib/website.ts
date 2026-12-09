import { notFound } from "next/navigation";

import { createAnonClient } from "@/lib/supabase/anon";
import { createClient } from "@/lib/supabase/server";
import { websiteContentSchema } from "@/lib/website-schema";

export type Theme = {
  primary: string;
  accent: string;
  background: string;
  text: string;
  font: string;
};

export type ShapeKind = "rect" | "ellipse" | "line";

/** Foto de un carrusel: misma validación de URL que una imagen suelta. */
export type CarouselImage = {
  url: string;
  alt?: string;
};

/** Variantes visuales del carrusel. "fade" es la opción compatible con datos viejos. */
export type CarouselStyle = "fade" | "slide" | "thumbnails";

/** Acción de un botón del sitio. */
export type ButtonAction = "reserve" | "whatsapp" | "phone" | "url";

/** Punto de un trazo libre, en coordenadas locales del objeto. */
export type PathPoint = {
  x: number;
  y: number;
  c1x?: number;
  c1y?: number;
  c2x?: number;
  c2y?: number;
};

export type CanvasObject = {
  id: string;
  type: "text" | "image" | "booking" | "shape" | "path" | "carousel" | "button";
  x: number;
  y: number;
  w: number;
  h: number;
  // texto
  text?: string;
  fontSize?: number;
  color?: string;
  align?: "left" | "center" | "right";
  bold?: boolean;
  fontFamily?: string;
  // imagen
  url?: string;
  alt?: string;
  // carrusel
  images?: CarouselImage[];
  carouselStyle?: CarouselStyle;
  // forma
  shape?: ShapeKind;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  radius?: number;
  // trazo libre (pluma)
  d?: string;
  baseW?: number;
  baseH?: number;
  closed?: boolean;
  pts?: PathPoint[];
  // botón
  label?: string;
  action?: ButtonAction;
  target?: string;
  /** Bloqueado: no se puede arrastrar, redimensionar, alinear ni borrar desde el lienzo. */
  locked?: boolean;
  /** Grupo: los objetos con el mismo valor se seleccionan y mueven juntos. */
  groupId?: string;
};

export type WebsiteContent = {
  theme: Theme;
  canvas: {
    width: number;
    height: number;
    background: string;
    objects: CanvasObject[];
  };
};

export const DEFAULT_THEME: Theme = {
  primary: "#134e48",
  accent: "#b98a2e",
  background: "#f8f4eb",
  text: "#22302c",
  font: "sans",
};

export const DEFAULT_CANVAS: WebsiteContent["canvas"] = {
  width: 1000,
  height: 1600,
  background: "#f8f4eb",
  objects: [],
};

function asContent(raw: Partial<WebsiteContent> | null | undefined): WebsiteContent {
  // Si el contenido publicado está malformado, se cae a los defaults en vez de
  // romper el render público (objects.map, aspect-ratio, estilos).
  const parsed = websiteContentSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  return {
    theme: { ...DEFAULT_THEME },
    canvas: { ...DEFAULT_CANVAS, objects: [] },
  };
}

export type PublicHotel = {
  id: string;
  slug: string;
  name: string;
  content: WebsiteContent;
};

export type PublicCategory = {
  id: string;
  name: string;
  code: string;
  description: string | null;
  base_price_cents: number;
  max_occupancy: number;
};

/**
 * Lee un hotel público por slug. Como usa el cliente anónimo, solo devuelve
 * hoteles publicados y activos; si no existe o no está publicado, responde 404.
 */
export async function getPublicHotel(slug: string): Promise<PublicHotel> {
  const supabase = createAnonClient();
  const { data } = await supabase
    .from("hotels")
    .select("id, slug, name")
    .eq("slug", slug)
    .maybeSingle();

  if (!data) notFound();

  const { data: content } = await supabase
    .from("website_content")
    .select("published")
    .eq("hotel_id", data.id)
    .maybeSingle();

  return {
    id: data.id,
    slug: data.slug,
    name: data.name,
    content: asContent(content?.published as Partial<WebsiteContent> | null),
  };
}

export async function getPublicCategories(
  hotelId: string,
): Promise<PublicCategory[]> {
  const supabase = createAnonClient();
  const { data } = await supabase
    .from("room_categories")
    .select("id, name, code, description, base_price_cents, max_occupancy")
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .order("sort_order", { ascending: true });

  return (data ?? []) as unknown as PublicCategory[];
}

/** Lee el borrador del sitio para el editor (cliente autenticado). */
export async function getWebsiteDraft(
  hotelId: string,
): Promise<WebsiteContent> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("website_content")
    .select("draft")
    .eq("hotel_id", hotelId)
    .maybeSingle();

  return asContent(data?.draft as Partial<WebsiteContent> | null);
}

/** Lee la versión publicada del sitio (cliente autenticado). */
export async function getWebsitePublished(
  hotelId: string,
): Promise<WebsiteContent> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("website_content")
    .select("published")
    .eq("hotel_id", hotelId)
    .maybeSingle();

  return asContent(data?.published as Partial<WebsiteContent> | null);
}

export type Availability = {
  category_id: string;
  category_name: string;
  total_rooms: number;
  booked_rooms: number;
  blocked_rooms: number;
  available_rooms: number;
};

export async function getAvailability(
  hotelId: string,
  checkIn: string,
  checkOut: string,
): Promise<Availability[]> {
  const supabase = createAnonClient();
  const { data, error } = await supabase.rpc("category_availability", {
    p_hotel_id: hotelId,
    p_check_in: checkIn,
    p_check_out: checkOut,
  });

  if (error) return [];
  return (data ?? []) as unknown as Availability[];
}

export function pesos(cents: number): string {
  return (cents / 100).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
  });
}
