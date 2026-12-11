"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAgendaEditorSession } from "@/lib/auth/session";
import {
  createAgendaOrderPreference,
  platformMpAccessToken,
} from "@/lib/agenda/platform-payments";
import { createClient } from "@/lib/supabase/server";

function fail(message: string): never {
  redirect(`/editor/pagos?error=${encodeURIComponent(message)}`);
}

async function origin(): Promise<string> {
  const hdrs = await headers();
  const host = hdrs.get("host") ?? "";
  const proto = host.includes("localhost") || host.includes("127.0.0.1") ? "http" : "https";
  return `${proto}://${host}`;
}

/**
 * Inicia el pago de una orden: crea la orden si viene por evento (publicación
 * o destacado con fechas), genera la preferencia en la cuenta MP de la
 * plataforma y redirige a Mercado Pago.
 */
export async function startAgendaPayment(formData: FormData) {
  const { organizerId } = await requireAgendaEditorSession();
  const supabase = await createClient();

  const orderIdField = String(formData.get("orderId") ?? "").trim();
  const eventId = String(formData.get("eventId") ?? "").trim();
  const kind = String(formData.get("kind") ?? "").trim();
  const featuredFrom = String(formData.get("featuredFrom") ?? "").trim() || null;
  const featuredTo = String(formData.get("featuredTo") ?? "").trim() || null;

  let orderId = orderIdField;

  if (!orderId) {
    if (!eventId || (kind !== "publication" && kind !== "featured")) {
      fail("Datos inválidos.");
    }
    const { data, error } = await supabase.rpc("create_agenda_order", {
      p_event_id: eventId,
      p_kind: kind,
      p_featured_from: kind === "featured" ? featuredFrom : null,
      p_featured_to: kind === "featured" ? featuredTo : null,
    });
    if (error || !data) {
      fail(error?.message ?? "No se pudo crear la orden.");
    }
    orderId = data as string;
  }

  const { data: order } = await supabase
    .from("agenda_orders")
    .select(
      "id, kind, amount_cents, featured_from, featured_to, status, event:agenda_events(title)",
    )
    .eq("id", orderId)
    .eq("organizer_id", organizerId)
    .maybeSingle();
  if (!order || order.status !== "pending") {
    fail("La orden ya no está pendiente.");
  }
  const eventRow = Array.isArray(order.event) ? order.event[0] : order.event;

  if (!platformMpAccessToken()) {
    fail(
      "La cuenta de cobro de la plataforma todavía no está configurada. Avisale al administrador.",
    );
  }

  let preference: { id: string; initPoint: string };
  try {
    preference = await createAgendaOrderPreference(
      {
        id: order.id as string,
        kind: order.kind as "publication" | "featured",
        amountCents: order.amount_cents as number,
        featuredFrom: (order.featured_from as string) ?? null,
        featuredTo: (order.featured_to as string) ?? null,
        eventTitle: (eventRow?.title as string) ?? "Evento",
      },
      await origin(),
    );
  } catch (error) {
    fail(error instanceof Error ? error.message : "Mercado Pago no respondió.");
  }

  const { error: attachError } = await supabase.rpc(
    "attach_agenda_order_preference",
    { p_order_id: orderId, p_mp_preference_id: preference.id },
  );
  if (attachError) fail(attachError.message);

  revalidatePath("/editor/pagos");
  redirect(preference.initPoint);
}

/** Cancela una orden pendiente del propio organizador. */
export async function cancelAgendaOrder(formData: FormData) {
  await requireAgendaEditorSession();
  const orderId = String(formData.get("orderId") ?? "").trim();
  if (!orderId) fail("Orden inválida.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_agenda_order", {
    p_order_id: orderId,
  });
  if (error) fail(error.message);

  revalidatePath("/editor/pagos");
  redirect(`/editor/pagos?ok=${encodeURIComponent("Orden cancelada")}`);
}
