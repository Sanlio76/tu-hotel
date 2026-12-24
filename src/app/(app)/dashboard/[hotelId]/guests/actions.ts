"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { findPossibleDuplicates } from "@/lib/guest-duplicate";
import { createClient } from "@/lib/supabase/server";

function listPath(hotelId: string, params: Record<string, string>): string {
  const qs = new URLSearchParams(params).toString();
  return `/dashboard/${hotelId}/guests${qs ? `?${qs}` : ""}`;
}

function fail(hotelId: string, message: string, guestId?: string | null): never {
  redirect(
    listPath(
      hotelId,
      guestId
        ? { guest: guestId, tab: "datos", error: message }
        : { error: message },
    ),
  );
}

function okList(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/guests`);
  redirect(listPath(hotelId, { ok: message }));
}

function okGuest(hotelId: string, guestId: string, tab: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/guests`);
  redirect(listPath(hotelId, { guest: guestId, tab, ok: message }));
}

function normalizeEmail(value: FormDataEntryValue | null): string {
  return String(value ?? "").trim().toLowerCase();
}

function friendlyGuestError(error: { code?: string; message: string }): string {
  if (error.code === "23505") {
    return "Ya existe un huésped con ese email en este hotel. Abrí su ficha para editarlo en vez de crear otro.";
  }
  return error.message;
}

export async function createGuest(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "guests", "create");

  const fullName = String(formData.get("fullName") ?? "").trim();
  if (fullName.length < 2) fail(hotelId, "Completá el nombre.");
  const email = normalizeEmail(formData.get("email")) || null;

  const supabase = await createClient();

  if (email) {
    const { data: existing } = await supabase
      .from("guests")
      .select("id")
      .eq("hotel_id", hotelId)
      .eq("email", email)
      .maybeSingle();
    if (existing) {
      redirect(
        listPath(hotelId, {
          edit: existing.id,
          error:
            "Ya existe un huésped con ese email en este hotel. Lo abrimos para editarlo.",
        }),
      );
    }
  }

  const phone = String(formData.get("phone") ?? "").trim() || null;
  const document = String(formData.get("document") ?? "").trim() || null;
  const doNotContact = String(formData.get("doNotContact") ?? "") === "1";
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const preferences = String(formData.get("preferences") ?? "").trim() || null;
  const forceNew = String(formData.get("forceNewGuest") ?? "") === "1";

  if (!forceNew) {
    // Aviso de posible duplicado: mismo nombre/teléfono con otro email.
    const candidates = await findPossibleDuplicates(supabase, hotelId, {
      fullName,
      email: email ?? "",
      phone: phone ?? "",
    });
    if (candidates.length > 0) {
      redirect(
        listPath(hotelId, {
          nuevo: "1",
          dup: candidates.map((c) => c.id).join(","),
          dupName: fullName,
          dupEmail: email ?? "",
          dupPhone: phone ?? "",
          dupDocument: document ?? "",
          dupNotes: notes ?? "",
          dupPreferences: preferences ?? "",
        }),
      );
    }
  }

  const { error } = await supabase.from("guests").insert({
    hotel_id: hotelId,
    full_name: fullName,
    email,
    phone,
    document,
    notes,
    preferences,
    do_not_contact: doNotContact,
  });
  if (error) fail(hotelId, friendlyGuestError(error));

  okList(hotelId, "Huésped creado");
}

export async function updateGuest(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "guests", "edit");

  const guestId = String(formData.get("guestId") ?? "");
  const inExpediente = String(formData.get("returnTo") ?? "") === "expediente";
  const fullName = String(formData.get("fullName") ?? "").trim();
  if (!guestId || fullName.length < 2) {
    fail(hotelId, "Datos inválidos.", inExpediente ? guestId || null : null);
  }

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("guests")
    .update(
      {
        full_name: fullName,
        email: normalizeEmail(formData.get("email")) || null,
        phone: String(formData.get("phone") ?? "").trim() || null,
        document: String(formData.get("document") ?? "").trim() || null,
        notes: String(formData.get("notes") ?? "").trim() || null,
        preferences: String(formData.get("preferences") ?? "").trim() || null,
        do_not_contact: String(formData.get("doNotContact") ?? "") === "1",
      },
      { count: "exact" },
    )
    .eq("id", guestId)
    .eq("hotel_id", hotelId);
  if (error) {
    fail(hotelId, friendlyGuestError(error), inExpediente ? guestId : null);
  }
  if (count !== 1) {
    fail(hotelId, "El huésped ya no existe en este hotel.", inExpediente ? guestId : null);
  }

  if (inExpediente) {
    okGuest(hotelId, guestId, "datos", "Huésped actualizado");
  }
  okList(hotelId, "Huésped actualizado");
}

/** Fusiona una ficha duplicada dentro de la ficha principal (expediente). */
export async function mergeGuest(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "guests", "edit");

  const primaryId = String(formData.get("primaryGuestId") ?? "");
  const duplicateId = String(formData.get("duplicateGuestId") ?? "");
  if (!primaryId) fail(hotelId, "Falta la ficha principal.");
  if (!duplicateId || duplicateId === primaryId) {
    fail(hotelId, "Elegí otra ficha para fusionar en esta.", primaryId);
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("merge_guests", {
    p_primary_id: primaryId,
    p_duplicate_id: duplicateId,
  });
  if (error) fail(hotelId, error.message, primaryId);

  okGuest(
    hotelId,
    primaryId,
    "historial",
    "Fichas fusionadas: las estadías pasaron a este huésped.",
  );
}
