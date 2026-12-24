import { notFound } from "next/navigation";
import { DEFAULT_WEEKEND_NIGHTS, asMixedStayRule, type WeekendConfig } from "@/lib/stay-price";

import { formatMoney } from "@/lib/format";
import { stripInvalidGuestScreens } from "@/lib/guest-screens";
import type { LegalData } from "@/lib/legal-privacy-template";
import type { OccupancyTier } from "@/lib/occupancy";
import { groupRoomPhotos, isValidPhotoUrl } from "@/lib/room-category";
import { createAnonClient } from "@/lib/supabase/anon";
import { createClient } from "@/lib/supabase/server";
import { websiteContentSchema } from "@/lib/website-schema";

import { DEFAULT_CANVAS, DEFAULT_THEME, contentPages } from "./website-model";

// Tipos, constantes y helpers puros (sin dependencias de servidor).
export * from "./website-model";

import type { WebsiteContent } from "./website-model";

function asContent(raw: Partial<WebsiteContent> | null | undefined): WebsiteContent {
  // Si el contenido publicado está malformado, se cae a los defaults en vez de
  // romper el render público (objects.map, aspect-ratio, estilos).
  // Etapa 1: una clave `guestScreens` inválida se ignora sola; jamás puede
  // dejar el sitio en blanco por sí misma.
  const parsed = websiteContentSchema.safeParse(stripInvalidGuestScreens(raw));
  if (parsed.success) return parsed.data;
  return {
    theme: { ...DEFAULT_THEME },
    canvas: { ...DEFAULT_CANVAS, objects: [] },
  };
}

/** Primera foto usable de la página de inicio (hero de las pantallas del huésped). */
export function homeCoverPhoto(content: WebsiteContent): string | null {
  const home = contentPages(content)[0];
  for (const obj of home?.canvas.objects ?? []) {
    if (obj.type === "image" && obj.url && isValidPhotoUrl(obj.url)) return obj.url;
    if (obj.type === "carousel") {
      const first = obj.images?.find((img) => isValidPhotoUrl(img.url));
      if (first) return first.url;
    }
  }
  return null;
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
  /** Lo mismo para las noches de fin de semana (E.130). */
  from_weekend_price_cents: number;
  weekend_extra_guest_cents: number;
  weekend: WeekendConfig;
  max_occupancy: number;
  extra_guest_cents: number;
  photo_url: string | null;
  /**
   * Fotos de las habitaciones activas de este tipo (E.154): sin repetir, válidas y distintas de la
   * del tipo, hasta `MAX_ROOM_PHOTOS` (`room-category.ts`). El huésped reserva un tipo, no una habitación.
   */
  room_photos: string[];
  /** Tramos por cantidad de personas de su tarifa (Paquete 23); vacío = persona extra. */
  occupancy: OccupancyTier[];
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
    Omit<
      PublicCategory,
      "from_price_cents" | "from_weekend_price_cents" | "weekend_extra_guest_cents" | "weekend" | "room_photos" | "occupancy"
    >
  >;

  // Fotos de las habitaciones (E.154). El anónimo solo ve habitaciones activas de hoteles
  // publicados (RLS `rooms_select_anon`).
  const { data: roomPhotoData } = await supabase
    .from("rooms")
    .select("category_id, photo_url")
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .not("photo_url", "is", null)
    .order("sort_order", { ascending: true })
    .order("code", { ascending: true });
  const roomPhotos = groupRoomPhotos(
    (roomPhotoData ?? []) as Array<{ category_id: string | null; photo_url: string | null }>,
    new Map(categories.map((c) => [c.id, c.photo_url])),
  );

  // Precios desde la base (D-199, 0117): tarifa de la categoría y «desde», el
  // menor precio efectivo entre sus habitaciones activas (mismo cálculo que la
  // reserva web).
  const { data: priceData } = await supabase.rpc("public_category_prices", {
    p_hotel_id: hotelId,
  });
  const priceByCategory = new Map(
    (
      (priceData ?? []) as Array<{
        category_id: string;
        night_cents: number;
        extra_guest_cents: number;
        from_night_cents: number;
        weekend_night_cents: number;
        weekend_extra_cents: number;
        from_weekend_night_cents: number;
        weekend_nights: number[];
        mixed_stay_rule: string;
      }>
    ).map((p) => [p.category_id, p]),
  );
  // Tramos por cantidad de personas (Paquete 23): precios públicos de la tarifa del tipo.
  const { data: occupancyData } = await supabase.rpc("public_category_occupancy", { p_hotel_id: hotelId });
  const occupancyByCategory = new Map<string, OccupancyTier[]>();
  for (const row of (occupancyData ?? []) as Array<OccupancyTier & { category_id: string }>) {
    const { category_id, ...tier } = row;
    occupancyByCategory.set(category_id, [...(occupancyByCategory.get(category_id) ?? []), tier]);
  }
  return categories.map((cat) => {
    const price = priceByCategory.get(cat.id);
    const room_photos = roomPhotos.get(cat.id) ?? [];
    const occupancy = occupancyByCategory.get(cat.id) ?? [];
    if (!price) {
      return {
        ...cat,
        room_photos,
        occupancy,
        from_price_cents: cat.base_price_cents,
        weekend_extra_guest_cents: cat.extra_guest_cents,
        from_weekend_price_cents: cat.base_price_cents,
        weekend: { weekendNights: DEFAULT_WEEKEND_NIGHTS, rule: "per_night" as const },
      };
    }
    return {
      ...cat,
      room_photos,
      occupancy,
      base_price_cents: price.night_cents,
      extra_guest_cents: price.extra_guest_cents,
      from_price_cents: price.from_night_cents,
      weekend_extra_guest_cents: price.weekend_extra_cents,
      from_weekend_price_cents: price.from_weekend_night_cents,
      weekend: {
        weekendNights: (price.weekend_nights ?? DEFAULT_WEEKEND_NIGHTS).map(Number),
        rule: asMixedStayRule(price.mixed_stay_rule),
      },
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
  return formatMoney(cents);
}

export type StayQuote = {
  adults: number;
  /** null = la tarifa no tiene precio para esa cantidad de personas (Paquete 23). */
  total_cents: number | null;
  normal_cents: number | null;
  promo_name: string | null;
  /** Extras de la tarifa (0137); ausentes en la estimación plural (`public_category_quotes`). */
  extras_per_stay_cents?: number | null;
  extras_per_night_cents?: number | null;
};

/**
 * Estimación de la estadía con promo (E.131, `public_category_quotes`): por
 * categoría, la habitación más barata, para 0 (sin persona extra) a N personas.
 */
export async function getPublicCategoryQuotes(
  hotelId: string,
  checkIn: string,
  checkOut: string,
  maxAdults: number,
): Promise<Map<string, StayQuote[]>> {
  const supabase = createAnonClient();
  const { data } = await supabase.rpc("public_category_quotes", {
    p_hotel_id: hotelId,
    p_check_in: checkIn,
    p_check_out: checkOut,
    p_max_adults: maxAdults,
  });
  const out = new Map<string, StayQuote[]>();
  for (const row of (data ?? []) as Array<StayQuote & { category_id: string }>) {
    const { category_id, ...quote } = row;
    out.set(category_id, [...(out.get(category_id) ?? []), quote]);
  }
  return out;
}

/**
 * Cotización exacta de un tipo (`public_category_quote`, 0137): trae los
 * renglones de extras por separado, que la estimación plural no expone.
 * `adults = 0` cotiza como 1 en la base (sin persona extra / primer tramo).
 */
export async function getPublicCategoryQuote(
  hotelId: string,
  categoryId: string,
  checkIn: string,
  checkOut: string,
  adults: number,
): Promise<StayQuote | null> {
  const supabase = createAnonClient();
  const { data } = await supabase.rpc("public_category_quote", {
    p_hotel_id: hotelId,
    p_category_id: categoryId,
    p_check_in: checkIn,
    p_check_out: checkOut,
    p_adults: adults,
  });
  const row = ((data ?? []) as Array<Omit<StayQuote, "adults">>)[0];
  return row ? { ...row, adults } : null;
}
