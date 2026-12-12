import Link from "next/link";
import { notFound } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { accountSummary } from "@/lib/booking-account";
import { formatDateEsAr, formatStayRange } from "@/lib/date-format";
import { createClient } from "@/lib/supabase/server";
import { pesos } from "@/lib/reports";
import { PrintButton } from "@/components/ui/print-button";

import { CopyCheckinLink } from "../../../reception/copy-checkin-link";

const METHOD_LABEL: Record<string, string> = {
  cash: "Efectivo",
  debit: "Débito",
  credit: "Crédito",
  transfer: "Transferencia",
  qr: "QR",
  other: "Otro",
};

/** Detalle de cuenta imprimible (comprobante no fiscal) para entregar al huésped. */
export default async function BookingAccountPage({
  params,
}: {
  params: Promise<{ hotelId: string; bookingId: string }>;
}) {
  const { hotelId, bookingId } = await params;

  const hotel = await requirePermission(hotelId, "bookings", "view");

  const supabase = await createClient();
  const { data: booking } = await supabase
    .from("bookings")
    .select(
      "id, code, check_in, check_out, status, total_cents, invoice_number, checkin_token, guests(full_name), booking_rooms(rooms(code)), payments(amount_cents, created_at, method), booking_charges(id, description, amount_cents, source, pos_sale_id, voided_at, created_at)",
    )
    .eq("id", bookingId)
    .eq("hotel_id", hotelId)
    .maybeSingle();

  if (!booking) notFound();

  type Row = {
    id: string;
    code: string;
    check_in: string;
    check_out: string;
    status: string;
    total_cents: number;
    invoice_number: string | null;
    checkin_token: string | null;
    payments: Array<{ amount_cents: number; created_at: string; method: string }>;
    booking_charges: Array<{
      id: string;
      description: string;
      amount_cents: number;
      source: string;
      pos_sale_id: string | null;
      voided_at: string | null;
      created_at: string;
    }>;
    guests: { full_name: string } | { full_name: string }[] | null;
    booking_rooms: Array<{ rooms: { code: string } | null }>;
  };
  const row = booking as unknown as Row;
  const guest = Array.isArray(row.guests) ? row.guests[0] : row.guests;
  const summary = accountSummary(row);
  const roomsLabel = row.booking_rooms
    .map((l) => l.rooms?.code ?? "?")
    .join(", ");
  const checkinPath = row.checkin_token
    ? `/h/${hotel.hotelSlug}/checkin/${row.checkin_token}`
    : null;
  const stayPath = row.checkin_token
    ? `/h/${hotel.hotelSlug}/mi-estadia/${row.checkin_token}`
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/dashboard/${hotelId}/bookings#booking-${row.code}`}
          className="text-sm text-stone-600 underline hover:text-stone-900"
        >
          ← Volver a la reserva
        </Link>
        <div className="flex flex-wrap gap-2 print:hidden">
          {checkinPath && <CopyCheckinLink path={checkinPath} />}
          {stayPath && (
            <>
              <CopyCheckinLink
                path={stayPath}
                label="Copiar enlace de Mi estadía"
              />
              <Link
                href={stayPath}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
              >
                Ver como huésped
              </Link>
            </>
          )}
          <PrintButton label="Imprimir detalle de cuenta" />
        </div>
      </div>

      <div className="mx-auto max-w-2xl rounded-2xl border border-stone-200 bg-white p-6 print:border-0 print:shadow-none">
        <h1 className="text-center text-lg font-semibold">
          {hotel.hotelName}
        </h1>
        <p className="mt-1 text-center text-sm text-stone-600">
          Detalle de cuenta · Reserva {row.code}
        </p>
        <p className="text-center text-sm text-stone-600">
          {guest?.full_name ?? "—"} · Habitación {roomsLabel}
        </p>
        <p className="text-center text-sm text-stone-600">
          {formatStayRange(row.check_in, row.check_out)}
        </p>

        <div className="my-4 border-t border-dashed border-stone-300" />

        <ul className="space-y-1.5 text-sm">
          <li className="flex justify-between">
            <span>Alojamiento</span>
            <span>{pesos(row.total_cents)}</span>
          </li>
          {row.booking_charges.map((c) => (
            <li key={c.id} className="flex justify-between gap-3">
              <span className={c.voided_at ? "text-stone-400 line-through" : ""}>
                {formatDateEsAr(c.created_at.slice(0, 10))} · {c.description}
                {c.voided_at ? " (anulado)" : ""}
                {c.pos_sale_id && (
                  <Link
                    href={`/dashboard/${hotelId}/comercio/ticket/${c.pos_sale_id}`}
                    className="ml-2 text-xs text-brand-800 underline print:hidden"
                  >
                    Ver ticket
                  </Link>
                )}
              </span>
              <span className={c.voided_at ? "text-stone-400 line-through" : ""}>
                {pesos(c.amount_cents)}
              </span>
            </li>
          ))}
          {row.payments.map((p, i) => (
            <li key={i} className="flex justify-between gap-3 text-stone-600">
              <span>
                {formatDateEsAr(p.created_at.slice(0, 10))} · Pago (
                {METHOD_LABEL[p.method] ?? p.method})
              </span>
              <span>−{pesos(p.amount_cents)}</span>
            </li>
          ))}
        </ul>

        <div className="my-4 border-t border-dashed border-stone-300" />
        <p className="flex justify-between text-base font-semibold">
          <span>Saldo</span>
          <span>{pesos(summary.balanceCents)}</span>
        </p>
        <p className="mt-1 text-xs text-stone-500">
          Este detalle no es una factura. Emití la factura correspondiente con
          el sistema de facturación del hotel.
        </p>
        {row.invoice_number && (
          <p className="mt-2 text-sm text-stone-600">
            N° de comprobante: {row.invoice_number}
          </p>
        )}

        <p className="mt-6 text-center text-xs text-stone-500">
          Comprobante no válido como factura
        </p>
      </div>
    </div>
  );
}
