import Link from "next/link";

import { titleCaseName } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";

import {
  markAllGuestsArrived,
  markGuestArrival,
  saveBookingGuests,
  whatsappStayPin,
} from "./actions";
import { CopyCheckinLink } from "./copy-checkin-link";

export type GuestRow = {
  id: string;
  position: number;
  full_name: string;
  document_type: string | null;
  document_number: string | null;
  arrived_at: string | null;
};

export type BookingRow = {
  id: string;
  guest_id: string | null;
  code: string;
  check_in: string;
  check_out: string;
  status: string;
  total_cents: number;
  invoice_number: string | null;
  adults: number;
  children: number;
  checkin_token: string | null;
  charge_pin_locked_at: string | null;
  guest_pin_renewals_count: number;
  guest_pin_last_renewed_at: string | null;
  guests: { full_name: string; phone: string | null } | null;
  booking_rooms: {
    id: string;
    room_id: string;
    check_in: string;
    check_out: string;
    status: string;
    rooms: { code: string } | null;
  }[];
  payments: { amount_cents: number }[];
  booking_charges: {
    id: string;
    description: string;
    amount_cents: number;
    source: string;
    pos_sale_id: string | null;
    voided_at: string | null;
    requested_by: string | null;
    request_channel: string | null;
    one_time_code_id: string | null;
  }[];
  booking_guests: GuestRow[];
};


export function GuestList({
  booking,
  hotelId,
  hotelSlug,
  canOperate,
  tab,
  stayQr,
  stayUrl,
  returnTo,
  variant = "list",
}: {
  booking: BookingRow;
  hotelId: string;
  hotelSlug: string;
  canOperate: boolean;
  tab?: string;
  stayQr?: string | null;
  stayUrl?: string | null;
  /** Vuelta tras cada acción (pantalla propia de check-in: `checkin:{id}`). */
  returnTo?: string;
  /** `checkin`: sin el bloque del portal (la pantalla propia lo muestra en su tarjeta). */
  variant?: "list" | "checkin";
}) {
  const guests = [...(booking.booking_guests ?? [])].sort(
    (a, b) => a.position - b.position,
  );

  const checkinPath = booking.checkin_token
    ? `/h/${hotelSlug}/checkin/${booking.checkin_token}`
    : null;
  const stayPath = booking.checkin_token
    ? `/h/${hotelSlug}/mi-estadia/${booking.checkin_token}`
    : null;

  const expectedCount = booking.adults + booking.children;
  const guestsByPosition = new Map(guests.map((g) => [g.position, g]));
  // Con una sola persona no hace falta cargar nombres: es el titular de la ficha.
  // Solo en reservas confirmadas o en casa: la RPC `save_booking_guests`
  // (0149) rechaza el resto (p. ej. una `pending` encontrada por búsqueda).
  const namesForm =
    canOperate &&
    expectedCount > 1 &&
    (booking.status === "confirmed" || booking.status === "checked_in") ? (
    <form action={saveBookingGuests} className="mt-3 space-y-2">
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="bookingId" value={booking.id} />
      <input type="hidden" name="bookingCode" value={booking.code} />
      {tab && <input type="hidden" name="tab" value={tab} />}
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
      <p className="text-xs font-semibold text-stone-700">
        Personas de la reserva ({expectedCount})
      </p>
      {Array.from({ length: expectedCount }, (_, i) => i + 1).map((pos) => (
        <div key={pos} className="flex flex-wrap gap-2">
          <input
            name={`guestName${pos}`}
            defaultValue={
              guestsByPosition.get(pos)?.full_name ??
              (pos === 1 ? (booking.guests?.full_name ?? "") : "")
            }
            placeholder={pos === 1 ? "Titular" : `Persona ${pos}`}
            aria-label={`Nombre persona ${pos}`}
            className="w-44 min-h-[var(--rec-control-h,44px)] rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
          />
          <input
            name={`guestDoc${pos}`}
            defaultValue={guestsByPosition.get(pos)?.document_number ?? ""}
            placeholder="Documento"
            aria-label={`Documento persona ${pos}`}
            className="w-36 min-h-[var(--rec-control-h,44px)] rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
          />
        </div>
      ))}
      <Button type="submit" size="touch">
        Guardar personas
      </Button>
    </form>
  ) : null;

  const stayQrDetails = stayQr && stayUrl ? (
    <details className="min-w-0">
      <summary
        className={`cursor-pointer list-none ${buttonClass("accentOutline", "touch")} [&::-webkit-details-marker]:hidden`}
      >
        QR
      </summary>
      <div className="mt-2 flex max-w-full flex-wrap items-center gap-3 rounded-lg border border-stone-200 bg-white p-3">
        <details>
          <summary
            className="cursor-pointer list-none [&::-webkit-details-marker]:hidden"
            aria-label="Ampliar QR de Mi Estadía"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={stayQr} alt={`QR Mi Estadía ${booking.code}`} width={140} height={140} />
          </summary>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={stayQr}
            alt={`QR Mi Estadía ${booking.code} ampliado`}
            width={320}
            height={320}
            className="mt-2 rounded-lg border border-stone-200"
          />
        </details>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-stone-700">Portal del huésped</p>
          <p className="mt-1 font-mono text-xs break-all text-stone-500">{stayUrl}</p>
          <p className="mt-1 text-xs text-stone-500">
            Escaneá con tu celular o tocá el QR para agrandarlo.
          </p>
        </div>
      </div>
    </details>
  ) : null;

  if (guests.length === 0) {
    return (
      <div className="mt-3">
        <Alert
          tone="warning"
          title="El huésped todavía no completó los datos"
          action={
            checkinPath && variant !== "checkin" ? (
              <>
                <Link
                  href={checkinPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClass("primary", "touch")}
                >
                  Completar datos
                </Link>
                {stayQrDetails}
                <CopyCheckinLink path={checkinPath} />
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
                      className={buttonClass("accentOutline", "touch")}
                    >
                      Ver como huésped
                    </Link>
                  </>
                )}
              </>
            ) : undefined
          }
        >
          Todavía no cargó los nombres de las personas que vienen.
        </Alert>
        {stayPath && canOperate && variant !== "checkin" && (
          <form action={whatsappStayPin} className="mt-2 flex flex-wrap items-end gap-2">
            <input type="hidden" name="hotelId" value={hotelId} />
            <input type="hidden" name="bookingId" value={booking.id} />
            <input type="hidden" name="kind" value="stay" />
            {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
            <label className="text-xs text-stone-600">
              WhatsApp del huésped
              <input
                name="phone"
                type="tel"
                inputMode="tel"
                placeholder="Celular para enviar el enlace"
                defaultValue={booking.guests?.phone ?? ""}
                className="mt-1 block w-52 min-h-[var(--rec-control-h,44px)] rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
              />
            </label>
            <Button type="submit" variant="accentOutline" size="touch">
              Enviar por WhatsApp
            </Button>
          </form>
        )}
        {namesForm}
      </div>
    );
  }

  const arrived = guests.filter((guest) => guest.arrived_at).length;

  // Con todas las personas adentro, el control de llegadas ya no hace falta en la tarjeta.
  if (arrived === guests.length) return null;

  return (
    <div className="mt-3 rounded-lg border border-stone-200 bg-stone-50 p-3">
      <p className="text-xs font-medium text-stone-700">
        Llegadas: {arrived} de {guests.length}
        {arrived < guests.length ? ` · faltan ${guests.length - arrived}` : " · completo"}
      </p>
      {stayPath && variant !== "checkin" && (
        <div className="mt-2 flex flex-wrap gap-2">
          {stayQrDetails}
          <CopyCheckinLink
            path={stayPath}
            label="Copiar enlace de Mi estadía"
          />
          <Link
            href={stayPath}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass("accentOutline", "touch")}
          >
            Ver como huésped
          </Link>
        </div>
      )}
      {stayPath && canOperate && variant !== "checkin" && (
        <form action={whatsappStayPin} className="mt-2 flex flex-wrap items-end gap-2">
          <input type="hidden" name="hotelId" value={hotelId} />
          <input type="hidden" name="bookingId" value={booking.id} />
          <input type="hidden" name="kind" value="stay" />
          <label className="text-xs text-stone-600">
            WhatsApp del huésped
            <input
              name="phone"
              type="tel"
              inputMode="tel"
              placeholder="Celular para enviar el enlace"
              defaultValue={booking.guests?.phone ?? ""}
              className="mt-1 block w-52 min-h-[var(--rec-control-h,44px)] rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
            />
          </label>
          <Button type="submit" variant="accentOutline" size="touch">
            Enviar por WhatsApp
          </Button>
        </form>
      )}
      {canOperate && arrived < guests.length && (
        <form action={markAllGuestsArrived} className="mt-2">
          <input type="hidden" name="hotelId" value={hotelId} />
          <input type="hidden" name="bookingId" value={booking.id} />
          <input type="hidden" name="bookingCode" value={booking.code} />
          {tab && <input type="hidden" name="tab" value={tab} />}
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
          <Button type="submit" size="touch">
            Llegaron todos
          </Button>
        </form>
      )}
      <ul className="mt-2 space-y-1.5">
        {guests.map((guest) => (
          <li key={guest.id} className="text-sm">
            {canOperate ? (
              <form action={markGuestArrival}>
                <input type="hidden" name="hotelId" value={hotelId} />
                <input type="hidden" name="guestId" value={guest.id} />
                <input type="hidden" name="bookingCode" value={booking.code} />
                {tab && <input type="hidden" name="tab" value={tab} />}
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
                <input
                  type="hidden"
                  name="arrived"
                  value={guest.arrived_at ? "0" : "1"}
                />
                <button
                  type="submit"
                  aria-label={guest.arrived_at ? "Desmarcar llegada" : "Marcar llegada"}
                  className="flex w-full items-center gap-2 text-left"
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 20,
                      height: 20,
                      flexShrink: 0,
                      display: "inline-grid",
                      placeItems: "center",
                      border: "2px solid #047857",
                      borderRadius: 5,
                      background: guest.arrived_at ? "#047857" : "transparent",
                      color: "#fff",
                      fontSize: 14,
                      lineHeight: 1,
                    }}
                  >
                    {guest.arrived_at ? "✓" : ""}
                  </span>
                  <span
                    className={`min-w-0 flex-1 ${guest.arrived_at ? "text-emerald-800" : "text-stone-700"}`}
                  >
                    {titleCaseName(guest.full_name)}
                    {guest.document_number ? (
                      <span className="ml-1 text-xs text-stone-500">
                        ({guest.document_type?.toUpperCase() ?? "Doc."}{" "}
                        {guest.document_number})
                      </span>
                    ) : null}
                    {guest.arrived_at ? " ✓" : ""}
                  </span>
                </button>
              </form>
            ) : (
              <span
                className={`min-w-0 ${guest.arrived_at ? "text-emerald-800" : "text-stone-700"}`}
              >
                {titleCaseName(guest.full_name)}
                {guest.document_number ? (
                  <span className="ml-1 text-xs text-stone-500">
                    ({guest.document_type?.toUpperCase() ?? "Doc."}{" "}
                    {guest.document_number})
                  </span>
                ) : null}
                {guest.arrived_at ? " ✓" : ""}
              </span>
            )}
          </li>
        ))}
      </ul>
      {namesForm}
    </div>
  );
}
