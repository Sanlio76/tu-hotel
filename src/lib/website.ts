import { notFound } from "next/navigation";

import { createAnonClient } from "@/lib/supabase/anon";
import { createClient } from "@/lib/supabase/server";

export type Theme = {
  primary: string;
  accent: string;
  background: string;
  text: string;
  font: string;
};

export type Service = { title: string; description: string };
export type GalleryImage = { url: string; alt: string };

export type Block = {
  type: string;
  content: unknown;
};

export type WebsiteContent = {
  theme: Theme;
  blocks: Block[];
};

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

export const DEFAULT_THEME: Theme = {
  primary: "#0f766e",
  accent: "#d97706",
  background: "#fafaf9",
  text: "#1c1917",
  font: "sans",
};

function asContent(raw: Partial<WebsiteContent> | null | undefined): WebsiteContent {
  return {
    theme: { ...DEFAULT_THEME, ...(raw?.theme ?? {}) },
    blocks: raw?.blocks ?? [],
  };
}

/** Accesores por tipo de bloque (los textos viven en `content.es` por ahora). */
export function heroOf(block: Block): { subtitle: string; body: string } {
  const es = ((block.content as Record<string, unknown>).es ?? {}) as {
    subtitle?: string;
    body?: string;
  };
  return { subtitle: es.subtitle ?? "", body: es.body ?? "" };
}

export function servicesOf(block: Block): Service[] {
  const es = ((block.content as Record<string, unknown>).es ?? []) as Service[];
  return Array.isArray(es) ? es : [];
}

export function galleryOf(block: Block): GalleryImage[] {
  const images = block.content as unknown;
  return Array.isArray(images) ? (images as GalleryImage[]) : [];
}

export function contactOf(block: Block): {
  phone?: string;
  email?: string;
  address?: string;
} {
  return block.content as { phone?: string; email?: string; address?: string };
}

export function textOf(block: Block): { title: string; body: string } {
  const es = ((block.content as Record<string, unknown>).es ?? {}) as {
    title?: string;
    body?: string;
  };
  return { title: es.title ?? "", body: es.body ?? "" };
}

/**
 * Lee un hotel público por slug. Como usa el cliente anónimo, solo devuelve
 * hoteles publicados y activos; si no existe o no está publicado, responde 404.
 * El contenido sale de `website_content.published` (la versión en vivo).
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
