import Link from "next/link";
import { notFound } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { qrDataURL } from "@/lib/qr";
import { createClient } from "@/lib/supabase/server";
import { pesos } from "@/lib/reports";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { PrintButton } from "@/components/ui/print-button";

import { bricolage, inter } from "../../../reception/fonts";
import "../../comercio-tokens.css";
import { QrPoller } from "./qr-poller";

const METHOD_LABEL: Record<string, string> = {
  cash: "Efectivo",
  debit: "Débito",
  credit: "Crédito",
  transfer: "Transferencia",
  qr: "QR",
};

export default async function TicketPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string; saleId: string }>;
  searchParams: Promise<{ ok?: string; notice?: string }>;
}) {
  const { hotelId, saleId } = await params;
  const { ok, notice } = await searchParams;

  const hotel = await requirePermission(hotelId, "pos", "view", {
    screen: "comercio",
  });

  const supabase = await createClient();

  const { data: sale } = await supabase
    .from("pos_sales")
    .select(
      "id, number, status, payment_method, total_cents, created_at, void_reason, booking_id, booking_code, room_code, guest_last_name, mp_init_point, pos_points(name), pos_sale_items(name, unit_price_cents, quantity)",
    )
    .eq("id", saleId)
    .eq("hotel_id", hotelId)
    .maybeSingle();

  if (!sale) notFound();

  // La reserva del cargo se pide aparte (joins simples y confiables).
  type BookingForTicket = {
    code?: string;
    guests?: { full_name?: string | null } | null;
    booking_rooms?: Array<{ rooms?: { code?: string } | null }>;
  };
  let booking: BookingForTicket | null = null;
  if ((sale as { booking_id?: string | null }).booking_id) {
    const { data: bookingRow } = await supabase
      .from("bookings")
      .select("code, guests(full_name), booking_rooms(rooms(code))")
      .eq("id", (sale as { booking_id: string }).booking_id)
      .maybeSingle();
    booking = bookingRow as BookingForTicket | null;
  }

  const { data: hotelSettings } = await supabase
    .from("hotels")
    .select("settings")
    .eq("id", hotelId)
    .maybeSingle();
  const widthMm =
    ((hotelSettings?.settings as { ticket_width_mm?: number } | null)
      ?.ticket_width_mm ?? 80) === 58
      ? 58
      : 80;

  type Item = { name: string; unit_price_cents: number; quantity: number };
  const items = ((sale as unknown as { pos_sale_items?: Item[] }).pos_sale_items ??
    []) as Item[];
  const point = (
    Array.isArray(
      (sale as unknown as { pos_points?: { name: string } | { name: string }[] })
        .pos_points,
    )
      ? ((sale as unknown as { pos_points: { name: string }[] }).pos_points[0]
          ?.name ?? "—")
      : ((sale as unknown as { pos_points?: { name: string } | null })
          .pos_points?.name ?? "—")
  ) as string;
  const guest = booking?.guests ?? null;
  // La foto guardada en la venta manda: el ticket se lee igual con un usuario
  // solo de Comercio (sin permiso de Reservas para leer la reserva).
  const snapshot = sale as unknown as {
    booking_code?: string | null;
    room_code?: string | null;
    guest_last_name?: string | null;
  };
  const guestSurname =
    snapshot.guest_last_name ||
    (guest?.full_name
      ? (guest.full_name.trim().split(/\s+/).pop() ?? guest.full_name)
      : null);
  const roomCodes =
    snapshot.room_code ||
    (booking?.booking_rooms ?? [])
      .map((l) => l.rooms?.code ?? "?")
      .join(", ");
  const bookingCode = snapshot.booking_code || booking?.code || null;

  const qrInitPoint = (sale as { mp_init_point?: string | null }).mp_init_point ?? null;
  const qrImage = await (sale.status === "pending_payment" && qrInitPoint
    ? qrDataURL(qrInitPoint)
    : Promise.resolve(""));

  const when = new Intl.DateTimeFormat("es-AR", {
    timeZone: hotel.timezone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(sale.created_at as string));

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} comercio-scope -mx-4 -mt-8 space-y-6 px-4 pt-3 pb-24 sm:-mx-6 sm:px-6 sm:pb-10`}
    >
      <style>{`@media print { @page { size: ${widthMm}mm auto; margin: 2mm; } }`}</style>

      {ok && (
        <div className="print:hidden">
          <Alert tone="ok">
            Venta registrada. Ya podés imprimir el ticket.
            {notice ? ` ${notice.slice(0, 200)}` : ""}
          </Alert>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/dashboard/${hotelId}/comercio`}
          className="inline-flex min-h-[var(--com-control-h,44px)] items-center gap-2 text-sm font-bold text-[var(--com-accent,#134E48)] underline-offset-2 hover:underline"
        >
          ← Volver a Comercio
        </Link>
        <h1 className="com-display text-xl font-extrabold text-[var(--com-ink,#1C2624)]">
          Ticket N° {sale.number as number}
        </h1>
        <span className="hidden sm:block">
          <PrintButton label="Imprimir ticket" />
        </span>
      </div>

      <div
        className="mx-auto bg-white p-4 font-mono text-xs text-stone-900 shadow-sm"
        style={{ width: `${widthMm}mm`, maxWidth: "100%" }}
      >
        <p className="text-center text-sm font-bold">{hotel.hotelName}</p>
        <p className="mt-1 text-center">Punto de venta: {point}</p>
        <p className="text-center">
          Ticket N° {sale.number as number} · {when}
        </p>

        {sale.status === "voided" && (
          <p className="mt-2 text-center">
            <Badge tone="danger">ANULADA</Badge>
          </p>
        )}
        {sale.status === "pending_payment" && (
          <p className="mt-2 text-center">
            <Badge tone="warning">PENDIENTE DE PAGO (QR)</Badge>
          </p>
        )}

        <div className="my-3 border-t border-dashed border-stone-400" />
        <ul className="space-y-1">
          {items.map((item, i) => (
            <li key={i} className="flex justify-between gap-2">
              <span>
                {item.quantity} × {item.name}
              </span>
              <span>{pesos(item.unit_price_cents * item.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="my-3 border-t border-dashed border-stone-400" />
        <p className="flex justify-between text-sm font-bold">
          <span>TOTAL</span>
          <span>{pesos(sale.total_cents as number)}</span>
        </p>

        {sale.status === "charged" && (
          <div className="mt-3 space-y-6">
            <div>
              <p>
                Cargado a la habitación:{" "}
                <span className="font-bold">{roomCodes || "—"}</span>
              </p>
              <p>
                Titular: {guestSurname ?? "—"}
                {bookingCode ? ` (${bookingCode})` : ""}
              </p>
            </div>
            <div className="border-t border-stone-400 pt-1 text-center">
              Firma
            </div>
          </div>
        )}
        {sale.status === "paid" && (
          <p className="mt-2">
            Medio de pago:{" "}
            {METHOD_LABEL[(sale.payment_method as string) ?? ""] ??
              (sale.payment_method as string)}
          </p>
        )}
        {sale.status === "pending_payment" && qrImage && (
          <div className="mt-3">
            <p className="text-center font-bold">Escaneá para pagar</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrImage} alt="QR de Mercado Pago" className="mx-auto mt-2 h-44 w-44" />
            <QrPoller saleId={saleId} />
          </div>
        )}
        {sale.status === "pending_payment" && !qrImage && (
          <p className="mt-2 text-center">
            Esperando la generación del QR… recargá en unos segundos.
          </p>
        )}
        {sale.status === "voided" && (
          <p className="mt-2">Motivo: {(sale.void_reason as string) ?? ""}</p>
        )}

        <p className="mt-4 text-center text-[10px] text-stone-500">
          Comprobante no válido como factura
        </p>
      </div>

      <ActionBar className="print:hidden sm:hidden [&_button]:w-full">
        <PrintButton label="Imprimir ticket" />
      </ActionBar>
    </div>
  );
}
