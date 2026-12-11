"use server";

import { getSession } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatStayRange } from "@/lib/date-format";

export type GlobalSearchItem = {
  id: string;
  title: string;
  subtitle: string;
  href: string;
};

export type GlobalSearchGroup = {
  key: "bookings" | "guests" | "rooms";
  label: string;
  items: GlobalSearchItem[];
};

function sanitize(q: string): string {
  return q.replace(/[%_(),\\]/g, "").trim();
}

/**
 * Búsqueda global del hotel actual (servidor, mínimo 2 caracteres, límite por
 * grupo). Cada grupo solo aparece si el usuario tiene el permiso para verlo.
 */
export async function globalSearch(
  hotelId: string,
  rawQuery: string,
): Promise<{ groups: GlobalSearchGroup[] }> {
  const query = rawQuery.trim();
  if (query.length < 2) return { groups: [] };

  const session = await getSession();
  const hotel = session?.hotels.find((h) => h.hotelId === hotelId);
  if (!session || !hotel) return { groups: [] };

  const supabase = await createClient();
  const safe = sanitize(query);
  const groups: GlobalSearchGroup[] = [];

  if (can(hotel.permissions, "bookings", "view")) {
    const items: GlobalSearchItem[] = [];
    const seen = new Set<string>();

    const { data: byCode } = await supabase
      .from("bookings")
      .select("id, code, status, check_in, check_out, guests(full_name)")
      .eq("hotel_id", hotelId)
      .ilike("code", `%${safe}%`)
      .order("check_in", { ascending: false })
      .limit(5);

    type BookingHit = {
      id: string;
      code: string;
      status: string;
      check_in: string;
      check_out: string;
      guests: { full_name: string } | { full_name: string }[] | null;
    };
    const pushBooking = (b: BookingHit) => {
      if (seen.has(b.id)) return;
      seen.add(b.id);
      const guest = Array.isArray(b.guests) ? b.guests[0] : b.guests;
      items.push({
        id: b.id,
        title: b.code,
        subtitle: `${guest?.full_name ?? "—"} · ${formatStayRange(b.check_in, b.check_out)}`,
        href: `/dashboard/${hotelId}/bookings#booking-${b.code}`,
      });
    };
    for (const b of (byCode ?? []) as unknown as BookingHit[]) pushBooking(b);

    if (items.length < 5) {
      const { data: guestHits } = await supabase
        .from("guests")
        .select("id")
        .eq("hotel_id", hotelId)
        .or(`full_name.ilike.%${safe}%,email.ilike.%${safe}%,document.ilike.%${safe}%`)
        .limit(10);
      const guestIds = ((guestHits ?? []) as Array<{ id: string }>).map((g) => g.id);
      if (guestIds.length > 0) {
        const { data: byGuest } = await supabase
          .from("bookings")
          .select("id, code, status, check_in, check_out, guests(full_name)")
          .eq("hotel_id", hotelId)
          .in("guest_id", guestIds)
          .order("check_in", { ascending: false })
          .limit(10);
        for (const b of (byGuest ?? []) as unknown as BookingHit[]) {
          if (items.length >= 5) break;
          pushBooking(b);
        }
      }
    }

    if (items.length > 0) {
      groups.push({ key: "bookings", label: "Reservas", items });
    }
  }

  if (can(hotel.permissions, "guests", "view")) {
    const { data } = await supabase
      .from("guests")
      .select("id, full_name, email, document")
      .eq("hotel_id", hotelId)
      .or(`full_name.ilike.%${safe}%,email.ilike.%${safe}%,document.ilike.%${safe}%`)
      .order("full_name", { ascending: true })
      .limit(5);
    const items = ((data ?? []) as Array<{
      id: string;
      full_name: string;
      email: string | null;
      document: string | null;
    }>).map((g) => ({
      id: g.id,
      title: g.full_name,
      subtitle: [g.email, g.document].filter(Boolean).join(" · ") || "Sin contacto",
      href: `/dashboard/${hotelId}/guests?guest=${g.id}&tab=historial`,
    }));
    if (items.length > 0) groups.push({ key: "guests", label: "Huéspedes", items });
  }

  if (can(hotel.permissions, "rooms", "view")) {
    const { data } = await supabase
      .from("rooms")
      .select("id, code, room_categories(name)")
      .eq("hotel_id", hotelId)
      .ilike("code", `%${safe}%`)
      .order("code", { ascending: true })
      .limit(5);
    type RoomHit = {
      id: string;
      code: string;
      room_categories: { name: string } | { name: string }[] | null;
    };
    const items = ((data ?? []) as unknown as RoomHit[]).map((r) => {
      const cat = Array.isArray(r.room_categories)
        ? r.room_categories[0]
        : r.room_categories;
      return {
        id: r.id,
        title: `Habitación ${r.code}`,
        subtitle: cat?.name ?? "Sin categoría",
        href: `/dashboard/${hotelId}/calendar?view=room&room=${r.id}`,
      };
    });
    if (items.length > 0) groups.push({ key: "rooms", label: "Habitaciones", items });
  }

  return { groups };
}
