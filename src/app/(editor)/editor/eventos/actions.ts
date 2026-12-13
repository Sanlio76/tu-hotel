"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAgendaEditorSession } from "@/lib/auth/session";
import type { SaveOutcome } from "@/lib/autosave";
import { isAppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

function backTo(eventId: string | null, message: string, ok = false): never {
  const base = eventId ? `/editor/eventos/${eventId}` : "/editor/eventos";
  const param = ok ? "ok" : "error";
  redirect(`${base}?${param}=${encodeURIComponent(message)}`);
}

function text(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

function optionalNumber(formData: FormData, name: string): number | null {
  const raw = text(formData, name).replace(",", ".");
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function socialLinks(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of [
    "instagram",
    "facebook",
    "tiktok",
    "youtube",
    "spotify",
    "web",
    "whatsapp",
  ]) {
    const value = text(formData, `social_${key}`);
    if (value) out[key] = value;
  }
  for (const n of [1, 2, 3]) {
    const url = text(formData, `social_other_${n}`);
    if (!url) continue;
    out[`other_${n}`] = url;
    const label = text(formData, `social_other_${n}_label`);
    if (label) out[`other_${n}_label`] = label;
  }
  return out;
}

/**
 * Contactos + video público + geocodificación al guardar (errores no bloquean el guardado principal salvo validación de la base).
 * El guardado automático no geocodifica (Nominatim admite pocos pedidos): la ubicación se calcula al enviar o al guardar a mano.
 */
async function applyContactsVideoGeocode(
  supabase: Awaited<ReturnType<typeof createClient>>,
  eventId: string,
  formData: FormData,
  venueName: string,
  geocode = true,
): Promise<string | null> {
  const { error: contactsError } = await supabase.rpc(
    "update_agenda_event_contacts",
    {
      p_event_id: eventId,
      p_contact_name: text(formData, "contactName") || null,
      p_contact_whatsapp: text(formData, "contactWhatsapp") || null,
      p_contact_phone: text(formData, "contactPhone") || null,
      p_contact_email: text(formData, "contactEmail") || null,
      p_show_whatsapp: formData.get("showWhatsapp") === "on",
      p_show_phone: formData.get("showPhone") === "on",
      p_show_email: formData.get("showEmail") === "on",
    },
  );
  if (contactsError) return contactsError.message;

  const { error: videoError } = await supabase.rpc("set_agenda_event_video", {
    p_event_id: eventId,
    p_video_url: text(formData, "videoUrl") || null,
  });
  if (videoError) return videoError.message;
  if (!geocode) return null;

  // Geocodificar una sola vez en el servidor cuando cambia la dirección o
  // todavía no hay coordenadas. Falla silenciosa: queda para el próximo guardado.
  const addressNow = text(formData, "address");
  const initialAddress = text(formData, "initialAddress");
  const hasCoords =
    text(formData, "initialLatitude") !== "" &&
    text(formData, "initialLongitude") !== "";
  if (addressNow && (!hasCoords || addressNow !== initialAddress)) {
    const { geocodeAddress } = await import("@/lib/geocode");
    const coords = await geocodeAddress(
      [venueName, addressNow].filter(Boolean).join(", "),
    );
    if (coords) {
      await supabase.rpc("set_agenda_event_coords", {
        p_event_id: eventId,
        p_latitude: coords.lat,
        p_longitude: coords.lng,
      });
    }
  }
  return null;
}

function coreParams(formData: FormData) {
  return {
    p_title: text(formData, "title"),
    p_summary: text(formData, "summary"),
    p_description: text(formData, "description"),
    p_category: text(formData, "category") || "otro",
    p_venue_name: text(formData, "venueName"),
    p_address: text(formData, "address") || null,
    p_latitude: optionalNumber(formData, "latitude"),
    p_longitude: optionalNumber(formData, "longitude"),
    p_is_free: formData.get("isFree") === "on",
    p_price_text: text(formData, "priceText") || null,
    p_title_en: text(formData, "titleEn") || null,
    p_summary_en: text(formData, "summaryEn") || null,
    p_description_en: text(formData, "descriptionEn") || null,
  };
}

async function rpcOrBack(
  eventId: string | null,
  run: () => PromiseLike<{ error: { message: string } | null }>,
  okMessage: string,
): Promise<never> {
  const { error } = await run();
  if (error) backTo(eventId, error.message);
  backTo(eventId, okMessage, true);
}

/**
 * Alta de evento (D-197): solo con el título se crea el borrador y se abre el
 * estudio, que guarda solo lo demás mientras se escribe.
 */
export async function createEditorDraft(formData: FormData) {
  await requireAgendaEditorSession();
  const title = text(formData, "title");
  if (title.length < 2) {
    redirect(`/editor/eventos/nuevo?error=${encodeURIComponent("Escribí el título del evento.")}`);
  }

  const supabase = await createClient();
  const { data: eventId, error } = await supabase.rpc("create_agenda_event", {
    p_title: title,
    p_summary: "",
    p_description: "",
    p_category: "otro",
    p_venue_name: "",
    p_address: null,
    p_latitude: null,
    p_longitude: null,
    p_is_free: false,
    p_price_text: null,
    p_ticket_url: null,
    p_social_links: {},
    p_title_en: null,
    p_summary_en: null,
    p_description_en: null,
  });
  if (error || !eventId) {
    redirect(
      `/editor/eventos/nuevo?error=${encodeURIComponent(error?.message ?? "No se pudo crear el evento.")}`,
    );
  }

  revalidatePath("/editor/eventos");
  redirect(`/editor/eventos/${eventId as string}?ok=${encodeURIComponent("Borrador creado: lo demás se guarda solo")}`);
}

/**
 * Guardado automático del estudio (D-197): solo borradores y rechazados.
 * No redirige ni geocodifica; devuelve el resultado para la barra superior.
 */
export async function autosaveEditorEvent(formData: FormData): Promise<SaveOutcome> {
  try {
    await requireAgendaEditorSession();
  } catch {
    return { ok: false, error: "Tu sesión terminó. Volvé a entrar." };
  }
  const eventId = text(formData, "eventId");
  if (!eventId) return { ok: false, error: "Evento inválido." };

  const supabase = await createClient();
  const { data: current } = await supabase
    .from("agenda_events")
    .select("status")
    .eq("id", eventId)
    .maybeSingle();
  if (!current || !["draft", "rejected"].includes(current.status as string)) {
    return { ok: false, error: "Este evento ya no se guarda solo: recargá la página." };
  }

  const { error } = await supabase.rpc("update_agenda_event", {
    p_event_id: eventId,
    ...coreParams(formData),
  });
  if (error) return { ok: false, error: error.message };

  const { error: linksError } = await supabase.rpc("set_agenda_event_links", {
    p_event_id: eventId,
    p_ticket_url: text(formData, "ticketUrl") || null,
    p_social_links: socialLinks(formData),
  });
  if (linksError) return { ok: false, error: linksError.message };

  const extraError = await applyContactsVideoGeocode(
    supabase,
    eventId,
    formData,
    text(formData, "venueName"),
    false,
  );
  if (extraError) return { ok: false, error: extraError };
  return { ok: true };
}

/** Edición de datos centrales + links/redes. */
export async function updateEditorEvent(formData: FormData) {
  await requireAgendaEditorSession();
  const eventId = text(formData, "eventId");
  if (!eventId) backTo(null, "Evento inválido.");

  const supabase = await createClient();
  try {
    const { error } = await supabase.rpc("update_agenda_event", {
      p_event_id: eventId,
      ...coreParams(formData),
    });
    if (error) backTo(eventId, error.message);

    const { error: linksError } = await supabase.rpc("set_agenda_event_links", {
      p_event_id: eventId,
      p_ticket_url: text(formData, "ticketUrl") || null,
      p_social_links: socialLinks(formData),
    });
    if (linksError) backTo(eventId, linksError.message);

    const extraError = await applyContactsVideoGeocode(
      supabase,
      eventId,
      formData,
      text(formData, "venueName"),
    );
    if (extraError) backTo(eventId, extraError);
  } catch (error) {
    if (isAppError(error)) backTo(eventId, error.message);
    throw error;
  }

  revalidatePath("/editor/eventos");
  backTo(eventId, "Cambios guardados", true);
}

export async function addEditorOccurrence(formData: FormData) {
  await requireAgendaEditorSession();
  const eventId = text(formData, "eventId");
  const starts = text(formData, "startsAt");
  const ends = text(formData, "endsAt");
  if (!eventId || !starts || !ends) backTo(eventId || null, "Completá inicio y fin de la fecha.");

  const supabase = await createClient();
  await rpcOrBack(
    eventId,
    () =>
      supabase.rpc("add_agenda_occurrence", {
        p_event_id: eventId,
        p_starts_at: new Date(starts).toISOString(),
        p_ends_at: new Date(ends).toISOString(),
        p_note: text(formData, "note") || null,
      }),
    "Fecha agregada",
  );
}

export async function deleteEditorOccurrence(formData: FormData) {
  await requireAgendaEditorSession();
  const eventId = text(formData, "eventId");
  const occurrenceId = text(formData, "occurrenceId");
  if (!occurrenceId) backTo(eventId || null, "Fecha inválida.");

  const supabase = await createClient();
  await rpcOrBack(
    eventId || null,
    () => supabase.rpc("delete_agenda_occurrence", { p_occurrence_id: occurrenceId }),
    "Fecha eliminada",
  );
}

export async function addEditorImage(formData: FormData) {
  await requireAgendaEditorSession();
  const eventId = text(formData, "eventId");
  const storagePath = text(formData, "storagePath");
  if (!eventId || !storagePath) backTo(eventId || null, "Subí una foto primero.");

  const supabase = await createClient();
  await rpcOrBack(
    eventId,
    () =>
      supabase.rpc("add_agenda_event_image", {
        p_event_id: eventId,
        p_storage_path: storagePath,
        p_alt_text: text(formData, "altText"),
        p_sort_order: Number(text(formData, "sortOrder") || "0") || 0,
      }),
    "Foto agregada",
  );
}

export async function deleteEditorImage(formData: FormData) {
  await requireAgendaEditorSession();
  const eventId = text(formData, "eventId");
  const imageId = text(formData, "imageId");
  if (!imageId) backTo(eventId || null, "Foto inválida.");

  const supabase = await createClient();
  await rpcOrBack(
    eventId || null,
    () => supabase.rpc("delete_agenda_event_image", { p_image_id: imageId }),
    "Foto eliminada",
  );
}

export async function submitEditorEvent(formData: FormData) {
  await requireAgendaEditorSession();
  const eventId = text(formData, "eventId");
  if (!eventId) backTo(null, "Evento inválido.");

  const supabase = await createClient();
  // El guardado automático no geocodifica: la ubicación se calcula al enviar.
  const { data: place } = await supabase
    .from("agenda_events")
    .select("venue_name, address")
    .eq("id", eventId)
    .maybeSingle();
  if (place?.address) {
    const { geocodeAddress } = await import("@/lib/geocode");
    const coords = await geocodeAddress(
      [place.venue_name, place.address].filter(Boolean).join(", "),
    );
    if (coords) {
      await supabase.rpc("set_agenda_event_coords", {
        p_event_id: eventId,
        p_latitude: coords.lat,
        p_longitude: coords.lng,
      });
    }
  }
  await rpcOrBack(
    eventId,
    () => supabase.rpc("submit_agenda_event", { p_event_id: eventId }),
    "Listo",
  );
}

export async function duplicateEditorEvent(formData: FormData) {
  await requireAgendaEditorSession();
  const eventId = text(formData, "eventId");
  if (!eventId) backTo(null, "Evento inválido.");

  const supabase = await createClient();
  const { data: newId, error } = await supabase.rpc("duplicate_agenda_event", {
    p_event_id: eventId,
  });
  if (error || !newId) backTo(eventId, error?.message ?? "No se pudo duplicar.");

  revalidatePath("/editor/eventos");
  redirect(
    `/editor/eventos/${newId as string}?ok=${encodeURIComponent("Evento duplicado en borrador")}`,
  );
}

/** Diseño de pantalla (kiosco) del propio evento. */
export async function updateEditorKiosk(formData: FormData) {
  await requireAgendaEditorSession();
  const eventId = text(formData, "eventId");
  if (!eventId) backTo(null, "Evento inválido.");

  const supabase = await createClient();
  await rpcOrBack(
    eventId,
    () =>
      supabase.rpc("update_agenda_event_kiosk", {
        p_event_id: eventId,
        p_layout: text(formData, "layout") || "clasico",
        p_description_pos: text(formData, "descriptionPos") || "hidden",
        p_bg_path: text(formData, "bgPath") || null,
        p_logo_path: text(formData, "logoPath") || null,
        p_video_url: text(formData, "videoUrl") || null,
        p_accent_color: text(formData, "accentColor") || null,
      }),
    "Diseño de pantalla guardado",
  );
}

export async function archiveEditorEvent(formData: FormData) {
  await requireAgendaEditorSession();
  const eventId = text(formData, "eventId");
  if (!eventId) backTo(null, "Evento inválido.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("archive_agenda_event", {
    p_event_id: eventId,
  });
  if (error) backTo(eventId, error.message);

  revalidatePath("/editor/eventos");
  redirect(`/editor/eventos?ok=${encodeURIComponent("Evento archivado")}`);
}
