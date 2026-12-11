import { notFound } from "next/navigation";

import type { LegalData } from "@/lib/legal-privacy-template";
import { createAnonClient } from "@/lib/supabase/anon";
import { createClient } from "@/lib/supabase/server";
import { websiteContentSchema } from "@/lib/website-schema";

import { DEFAULT_CANVAS, DEFAULT_THEME } from "./website-model";

// Tipos, constantes y helpers puros (sin dependencias de servidor).
export * from "./website-model";

import type { WebsiteContent } from "./website-model";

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
  timezone: string;
  /** Ciudad normalizada para la agenda (puede ser null). */
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  enabledModules: string[];
  modulesConfigured: boolean;
  legal: LegalData | null;
  settings: Record<string, unknown>;
  content: WebsiteContent;
  contact?: {
    email?: string | null;
    phone?: string | null;
    whatsapp?: string | null;
  };
};

export type PublicCategory = {
  id: string;
  name: string;
  code: string;
  description: string | null;
  base_price_cents: number;
  /** Precio menor entre las habitaciones activas (precio propio o de categoría). */
  from_price_cents: number;
  max_occupancy: number;
  extra_guest_cents: number;
  photo_url: string | null;
};

/**
 * Lee un hotel público por slug. Como usa el cliente anónimo, solo devuelve
 * hoteles publicados y activos; si no existe o no está publicado, responde 404.
 */
export async function getPublicHotel(slug: string): Promise<PublicHotel> {
  const supabase = createAnonClient();
  const { data } = await supabase
    .from("hotels")
    .select("id, slug, name, timezone, city, latitude, longitude, enabled_modules, settings, contact")
    .eq("slug", slug)
    .maybeSingle();

  if (!data) notFound();

  const { data: content } = await supabase
    .from("website_content")
    .select("published")
    .eq("hotel_id", data.id)
    .maybeSingle();

  const settingsObj = (data.settings ?? {}) as Record<string, unknown>;
  return {
    id: data.id,
    slug: data.slug,
    name: data.name,
    timezone: data.timezone ?? "America/Argentina/Buenos_Aires",
    city: data.city ?? null,
    latitude: data.latitude ?? null,
    longitude: data.longitude ?? null,
    enabledModules: (data.enabled_modules ?? []) as string[],
    modulesConfigured: settingsObj.modules_configured === true,
    legal: (() => {
      const s = (data.settings ?? {}) as Record<string, unknown>;
      const str = (k: string) => (typeof s[k] === "string" ? (s[k] as string) : "");
      const legal = {
        name: str("legal_name"),
        cuit: str("legal_cuit"),
        address: str("legal_address"),
        email: str("legal_email"),
      };
      return legal.name && legal.cuit && legal.address && legal.email
        ? legal
        : null;
    })(),
    settings: (data.settings ?? {}) as Record<string, unknown>,
    content: asContent(content?.published as Partial<WebsiteContent> | null),
    contact: (data.contact ?? undefined) as PublicHotel["contact"],
  };
}

export async function getPublicCategories(
  hotelId: string,
): Promise<PublicCategory[]> {
  const supabase = createAnonClient();
  const { data } = await supabase
    .from("room_categories")
    .select("id, name, code, description, base_price_cents, max_occupancy, extra_guest_cents, photo_url")
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .order("sort_order", { ascending: true });

  const categories = (data ?? []) as unknown as Array<
    Omit<PublicCategory, "from_price_cents">
  >;

  // Precio «desde»: el menor precio efectivo entre las habitaciones activas
  // de cada categoría (precio propio de la habitación o el de la categoría).
  const { data: roomsData } = await supabase
    .from("rooms")
    .select("category_id, base_price_cents")
    .eq("hotel_id", hotelId)
    .eq("status", "active");
  const roomRows = (roomsData ?? []) as Array<{
    category_id: string | null;
    base_price_cents: number | null;
  }>;
  return categories.map((cat) => {
    const prices = roomRows
      .filter((r) => r.category_id === cat.id)
      .map((r) => r.base_price_cents ?? cat.base_price_cents);
    return {
      ...cat,
      from_price_cents:
        prices.length > 0 ? Math.min(...prices) : cat.base_price_cents,
    };
  });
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
