"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { noticeChargeToGuest } from "@/lib/charge-notice";
import { chargePinFailureMessage } from "@/lib/charge-pin";
import { parseChargeRequest } from "@/lib/charge-request";
import { requirePermission } from "@/lib/auth/session";
import {
  createPosQrPreference,
  resolvePosMpAccount,
} from "@/lib/pos/qr-payments";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

function fail(hotelId: string, message: string): never {
  redirect(
    `/dashboard/${hotelId}/comercio?error=${encodeURIComponent(message)}`,
  );
}

function okTicket(hotelId: string, saleId: string, notice?: string): never {
  const query = new URLSearchParams({ ok: "1" });
  if (notice) query.set("notice", notice);
  redirect(`/dashboard/${hotelId}/comercio/ticket/${saleId}?${query.toString()}`);
}

function ok(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/comercio`);
  redirect(
    `/dashboard/${hotelId}/comercio?ok=${encodeURIComponent(message)}`,
  );
}

export type SaleState = { error: string | null };

/**
 * Registra una venta POS (precio y total salen de la base, ver RPC).
 * Los errores vuelven como estado para mostrarlos en línea sin perder el
 * pedido en pantalla; el éxito redirige al ticket como hasta ahora.
 */
export async function createSale(_prev: SaleState, formData: FormData): Promise<SaleState> {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "pos", "sell", { screen: "comercio" });

  const pointId = String(formData.get("pointId") ?? "");
  const mode = String(formData.get("mode") ?? "paid");
  const paymentMethod = String(formData.get("paymentMethod") ?? "").trim() || null;
  const bookingId = String(formData.get("bookingId") ?? "").trim() || null;
  const surname = String(formData.get("guestLastName") ?? "").trim() || null;
  const adultConfirmed = String(formData.get("adultConfirmed") ?? "") === "1";
  const chargePin = String(formData.get("chargePin") ?? "").trim() || null;
  // Quién pidió y por qué canal (D-189): obligatorios al cargar a la habitación.
  const request = mode === "charge" ? parseChargeRequest(formData) : null;
  if (mode === "charge" && !request) {
    return { error: "Indicá quién pidió el consumo y por qué canal." };
  }

  let items: unknown;
  try {
    items = JSON.parse(String(formData.get("items") ?? "[]"));
  } catch {
    return { error: "El pedido no es válido." };
  }
  if (!pointId || !Array.isArray(items) || items.length === 0) {
    return { error: "Agregá al menos un producto al pedido." };
  }

  const isQr = mode === "paid" && paymentMethod === "qr";
  // Resolver la cuenta ANTES de crear la venta: con QR, sin cuenta de MP
  // (del punto o del hotel) no se crea ninguna venta pendiente huérfana.
  const admin = isQr ? createAdminClient() : null;
  const qrAccount = isQr ? await resolvePosMpAccount(admin!, pointId, hotelId) : null;
  if (isQr && !qrAccount) {
    return {
      error:
        "Este punto no tiene cuenta de Mercado Pago para cobrar con QR. Cargala en Productos (cuenta del punto) o en Configuración → Cobros (cuenta del hotel).",
    };
  }

  const supabase = await createClient();
  const { data: saleId, error } = await supabase.rpc("create_pos_sale", {
    p_hotel_id: hotelId,
    p_point_id: pointId,
    p_items: items,
    p_mode: mode,
    p_payment_method: paymentMethod,
    p_booking_id: bookingId,
    p_guest_last_name: surname,
    p_adult_confirmed: adultConfirmed,
    p_charge_pin: chargePin,
    p_requested_by: request?.requestedBy ?? null,
    p_request_channel: request?.channel ?? null,
    p_request_note: request?.note ?? null,
  });
  if (error) return { error: error.message };

  const pinFailure = chargePinFailureMessage(saleId);
  if (pinFailure) return { error: pinFailure };

  if (isQr && qrAccount) {
    // La venta quedó pending_payment: crear la preferencia y adjuntarla.
    // Si Mercado Pago falla, se anula la pendiente (compensación) y se avisa.
    const saleIdStr = String(saleId);
    const { data: saleRow } = await supabase
      .from("pos_sales")
      .select("total_cents, pos_points(name)")
      .eq("id", saleIdStr)
      .maybeSingle();
    const pointRel = saleRow?.pos_points as
      | { name: string }
      | { name: string }[]
      | null
      | undefined;
    const pointName = Array.isArray(pointRel)
      ? (pointRel[0]?.name ?? "Punto de venta")
      : (pointRel?.name ?? "Punto de venta");

    try {
      const hdrs = await headers();
      const host = hdrs.get("host") ?? "";
      const proto = host.includes("localhost") || host.includes("127.0.0.1") ? "http" : "https";
      const preference = await createPosQrPreference(qrAccount, {
        saleId: saleIdStr,
        totalCents: Number(saleRow?.total_cents ?? 0),
        pointName,
        origin: `${proto}://${host}`,
        hotelId,
      });
      const { error: attachError } = await supabase.rpc(
        "attach_pos_sale_preference",
        {
          p_sale_id: saleIdStr,
          p_preference_id: preference.id,
          p_init_point: preference.initPoint,
        },
      );
      if (attachError) throw new Error(attachError.message);
    } catch (error) {
      await admin!
        .from("pos_sales")
        .update({
          status: "voided",
          voided_at: new Date().toISOString(),
          void_reason: "QR no generado",
        })
        .eq("id", saleIdStr);
      return {
        error: `Mercado Pago no generó el QR: ${error instanceof Error ? error.message : "error desconocido"}`,
      };
    }
  }

  let notice: string | undefined;
  if (mode === "charge" && bookingId) {
    const { data: saleRow } = await supabase
      .from("pos_sales")
      .select("number, total_cents")
      .eq("id", String(saleId))
      .maybeSingle();
    notice = await noticeChargeToGuest(
      supabase,
      bookingId,
      `consumo N° ${saleRow?.number ?? ""}`,
      Number(saleRow?.total_cents ?? 0),
    );
  }

  revalidatePath(`/dashboard/${hotelId}/comercio`);
  okTicket(hotelId, String(saleId), notice);
}

/** Configura la cuenta de Mercado Pago de un punto (concesión). settings.manage. */
export async function setPosPaymentAccount(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "settings", "manage", { screen: "comercio" });

  const pointId = String(formData.get("pointId") ?? "");
  if (!pointId) fail(hotelId, "Punto de venta inválido.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_pos_payment_account", {
    p_point_id: pointId,
    p_access_token: String(formData.get("accessToken") ?? "").trim() || null,
    p_webhook_secret: String(formData.get("webhookSecret") ?? "").trim() || null,
    p_sandbox: String(formData.get("sandbox") ?? "") === "on",
    p_enabled: String(formData.get("enabled") ?? "") === "on",
  });
  if (error) fail(hotelId, error.message);

  ok(hotelId, "Cuenta de Mercado Pago del punto actualizada");
}

/** Anula una venta con motivo (si fue cargo, también anula el consumo). */
export async function voidSale(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "pos", "void", { screen: "comercio" });

  const saleId = String(formData.get("saleId") ?? "");
  const reason = String(formData.get("voidReason") ?? "").trim();
  if (!saleId || reason.length < 2) {
    fail(hotelId, "El motivo de anulación es obligatorio.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("void_pos_sale", {
    p_sale_id: saleId,
    p_reason: reason,
  });
  if (error) fail(hotelId, error.message);

  ok(hotelId, "Venta anulada");
}

/** Alta de punto de venta (pos.manage). */
export async function createPoint(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "pos", "manage", { screen: "comercio" });

  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2) fail(hotelId, "Indicá el nombre del punto de venta.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("pos_points")
    .insert({ hotel_id: hotelId, name });
  if (error) fail(hotelId, error.message);

  ok(hotelId, "Punto de venta creado");
}

/** Alta de producto (pos.manage). El precio se guarda en centavos desde acá. */
export async function createProduct(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "pos", "manage", { screen: "comercio" });

  const name = String(formData.get("name") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim() || "General";
  const pointId = String(formData.get("pointId") ?? "").trim() || null;
  const priceCents = Math.round(Number(formData.get("pricePesos") ?? "0") * 100);
  const sortOrder = Math.trunc(Number(formData.get("sortOrder") ?? "0") || 0);

  if (name.length < 1 || priceCents <= 0) {
    fail(hotelId, "Completá nombre y precio mayor a cero.");
  }

  const supabase = await createClient();
  const { error } = await supabase.from("pos_products").insert({
    hotel_id: hotelId,
    point_id: pointId,
    category,
    name,
    price_cents: priceCents,
    sort_order: sortOrder,
  });
  if (error) fail(hotelId, error.message);

  ok(hotelId, "Producto creado");
}

/** Edición rápida de precio y orden (pos.manage). */
export async function updateProduct(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "pos", "manage", { screen: "comercio" });

  const productId = String(formData.get("productId") ?? "");
  const priceCents = Math.round(Number(formData.get("pricePesos") ?? "0") * 100);
  const sortOrder = Math.trunc(Number(formData.get("sortOrder") ?? "0") || 0);
  if (!productId || priceCents <= 0) {
    fail(hotelId, "Precio inválido.");
  }

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("pos_products")
    .update({ price_cents: priceCents, sort_order: sortOrder }, { count: "exact" })
    .eq("id", productId)
    .eq("hotel_id", hotelId);
  if (error) fail(hotelId, error.message);
  if (count !== 1) fail(hotelId, "El producto ya no existe en este hotel.");

  ok(hotelId, "Producto actualizado");
}

/** Activa/desactiva un producto (pos.manage). */
export async function toggleProduct(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "pos", "manage", { screen: "comercio" });

  const productId = String(formData.get("productId") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!productId) fail(hotelId, "Producto inválido.");

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("pos_products")
    .update({ active }, { count: "exact" })
    .eq("id", productId)
    .eq("hotel_id", hotelId);
  if (error) fail(hotelId, error.message);
  if (count !== 1) fail(hotelId, "El producto ya no existe en este hotel.");

  ok(hotelId, active ? "Producto activado" : "Producto desactivado");
}

/** Alta de categoría predefinida (pos.manage). */
export async function createCategory(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "pos", "manage", { screen: "comercio" });

  const name = String(formData.get("name") ?? "").trim();
  const sortOrder = Math.trunc(Number(formData.get("sortOrder") ?? "0") || 0);
  if (name.length < 1) fail(hotelId, "Indicá el nombre de la categoría.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("pos_categories")
    .insert({ hotel_id: hotelId, name, sort_order: sortOrder });
  if (error) fail(hotelId, error.message);

  ok(hotelId, "Categoría creada");
}

/** Borra una categoría solo si ningún producto la usa (pos.manage). */
export async function deleteCategory(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "pos", "manage", { screen: "comercio" });

  const categoryId = String(formData.get("categoryId") ?? "");
  if (!categoryId) fail(hotelId, "Categoría inválida.");

  const supabase = await createClient();
  const { data: category } = await supabase
    .from("pos_categories")
    .select("name")
    .eq("id", categoryId)
    .eq("hotel_id", hotelId)
    .maybeSingle();
  if (!category) fail(hotelId, "Categoría no encontrada.");

  const { count } = await supabase
    .from("pos_products")
    .select("id", { count: "exact", head: true })
    .eq("hotel_id", hotelId)
    .eq("category", category.name);
  if ((count ?? 0) > 0) {
    fail(
      hotelId,
      `La categoría "${category.name}" tiene productos: reasignalos o borralos primero.`,
    );
  }

  const { error } = await supabase
    .from("pos_categories")
    .delete()
    .eq("id", categoryId)
    .eq("hotel_id", hotelId);
  if (error) fail(hotelId, error.message);

  ok(hotelId, "Categoría eliminada");
}
