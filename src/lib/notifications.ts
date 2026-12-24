import { createClient } from "@/lib/supabase/server";

export type Notification = {
  id: string;
  hotel_id: string;
  type: string;
  title: string;
  body: string | null;
  read: boolean;
  created_at: string;
  hotels: { name: string } | null;
};

export type ImportantNote = {
  id: string;
  body: string;
  priority: string;
  created_at: string;
  hotel_id: string;
  hotels: { name: string } | null;
};

/** Novedades importantes sin resolver de los hoteles dados (RLS: solo con notes.view). */
export async function getImportantNotes(hotelIds: string[]): Promise<ImportantNote[]> {
  if (hotelIds.length === 0) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("shift_notes")
    .select("id, body, priority, created_at, hotel_id, hotels(name)")
    .in("hotel_id", hotelIds)
    .eq("priority", "important")
    .is("resolved_at", null)
    .order("created_at", { ascending: true })
    .limit(20);

  return (data ?? []) as unknown as ImportantNote[];
}

export async function getImportantNotesCount(hotelIds: string[]): Promise<number> {
  if (hotelIds.length === 0) return 0;
  const supabase = await createClient();
  const { count } = await supabase
    .from("shift_notes")
    .select("id", { count: "exact", head: true })
    .in("hotel_id", hotelIds)
    .eq("priority", "important")
    .is("resolved_at", null);

  return count ?? 0;
}

export async function getUnreadNotificationCount(): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("read", false)
    .is("deleted_at", null);

  return count ?? 0;
}

export async function getNotifications(): Promise<Notification[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, hotel_id, type, title, body, read, created_at, hotels(name)")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(50);

  return (data ?? []) as unknown as Notification[];
}
