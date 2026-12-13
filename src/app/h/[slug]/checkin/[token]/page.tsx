import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";

import { receptionBookingPath } from "@/lib/checkin";
import { legalDataComplete } from "@/lib/legal-privacy-template";
import { qrDataURL } from "@/lib/qr";
import { createAnonClient } from "@/lib/supabase/anon";
import { getPublicHotel, pesos } from "@/lib/website";
import { PrintButton } from "@/components/ui/print-button";

import { submitWebCheckin } from "../../actions";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Info = {
  ok: boolean;
  hotel?: { id: string; name: string; slug: string };
  booking?: {
    code: string;
    check_in: string;
    check_out: string;
    adults: number;
    children: number;
    status: string;
    total_cents: number;
    deposit_cents?: number | null;
    completed: boolean;
  };
  pass?: {
    ready: boolean;
    reason: "pending_confirmation" | "payment_missing" | "closed" | "finished" | null;
    paid_cents: number;
    deposit_cents: number | null;
  };
  document?: { required: boolean; label: string };
  guests?: {
    position: number;
    full_name: string;
    document_type: string | null;
    document_number: string | null;
    arrived: boolean;
  }[];
};

const STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente de confirmación",
  confirmed: "Confirmada",
  checked_in: "Check-in realizado",
  checked_out: "Estadía finalizada",
  cancelled: "Cancelada",
  expired: "Vencida",
  no_show: "No se presentó",
};

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("es-AR", {
    timeZone: "UTC",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function nightsBetween(checkin: string, checkout: string): number {
  const a = new Date(`${checkin}T00:00:00Z`).getTime();
  const b = new Date(`${checkout}T00:00:00Z`).getTime();
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

export default async function CheckinPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; token: string }>;
  searchParams: Promise<{ ok?: string; error?: string; pago?: string }>;
}) {
  const { slug, token } = await params;
  const { ok, error, pago } = await searchParams;

  if (!UUID_RE.test(token)) notFound();

  const supabase = createAnonClient();
  const { data } = await supabase.rpc("web_checkin_info", { p_token: token });
  const info = (data ?? { ok: false }) as Info;

  if (!info.ok || !info.hotel || !info.booking || info.hotel.slug !== slug) {
    notFound();
  }

  const hotel = info.hotel;
  const booking = info.booking;
  const document = info.document ?? { required: false, label: "DNI" };
  const guests = info.guests ?? [];
  const pass = info.pass ?? { ready: false, reason: null, paid_cents: 0, deposit_cents: null };
  const showQr = booking.completed && pass.ready;
  const byPosition = new Map(guests.map((guest) => [guest.position, guest]));
  const expected = Math.min(20, Math.max(1, booking.adults + booking.children));
  const editable = ["pending", "confirmed", "checked_in"].includes(booking.status);

  let legalAvailable = false;
  try {
    const publicHotel = await getPublicHotel(slug);
    legalAvailable = legalDataComplete(publicHotel.legal);
  } catch {
    legalAvailable = false;
  }

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = host ? `https://${host}` : "";
  // El QR solo se genera si la base habilita el pase (D-186).
  const qrImage = showQr ? await qrDataURL(`${origin}${receptionBookingPath(hotel.id, booking.code)}`) : null;
  const waiting =
    pass.reason === "pending_confirmation"
      ? "El QR se habilita cuando el hotel confirme la reserva y se acredite la seña."
      : pass.reason === "payment_missing"
        ? pass.deposit_cents
          ? `El QR se habilita cuando se acredite la seña de ${pesos(pass.deposit_cents)}.`
          : "El QR se habilita cuando el hotel registre el pago de la seña."
        : pass.reason === "closed"
          ? "Esta reserva está cancelada o vencida: no tiene pase de check-in."
          : null;

  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-10">
      <p className="text-sm text-stone-500">
        <Link href={`/h/${slug}`} className="hover:text-stone-900">
          {hotel.name}
        </Link>
      </p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">Check-in</h1>

      <div className="mt-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs uppercase tracking-wide text-stone-500">
              Número de reserva
            </p>
            <p className="font-mono text-lg font-semibold">{booking.code}</p>
          </div>
          <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-700">
            {STATUS_LABELS[booking.status] ?? booking.status}
          </span>
        </div>
        <p className="mt-3 text-sm text-stone-700">
          {formatDate(booking.check_in)} → {formatDate(booking.check_out)} ·{" "}
          {nightsBetween(booking.check_in, booking.check_out)}{" "}
          {nightsBetween(booking.check_in, booking.check_out) === 1 ? "noche" : "noches"}
        </p>
        <p className="text-sm text-stone-700">
          {expected} {expected === 1 ? "persona" : "personas"}
        </p>
      </div>

      {pago === "ok" && (
        <p className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">
          Pago recibido. Ahora completá los datos de las personas que van a
          alojarse.
        </p>
      )}
      {pago === "pendiente" && (
        <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          El pago quedó pendiente de acreditación. Podés completar los datos de
          los huéspedes igual.
        </p>
      )}
      {ok && (
        <p className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800 print:hidden">
          {showQr
            ? "Datos guardados. Este es tu pase de check-in: mostralo en recepción al llegar."
            : "Datos guardados."}
        </p>
      )}
      {error && (
        <p className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {waiting && (
        <p
          data-testid="pass-waiting"
          className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          {waiting}
          {booking.completed || pass.reason === "closed" ? "" : " Mientras tanto podés cargar los datos de las personas."}
        </p>
      )}

      {showQr && qrImage && (
        <div
          data-testid="pass-qr"
          className="mt-4 rounded-2xl border border-emerald-300 bg-white p-5 text-center shadow-sm"
        >
          <h2 className="text-lg font-semibold">Tu QR de check-in</h2>
          <p className="mt-1 text-sm text-stone-600">
            Mostralo en recepción: con el código <strong>{booking.code}</strong>{" "}
            verifican tu reserva y registran el ingreso.
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrImage}
            alt={`QR de check-in ${booking.code}`}
            width={200}
            height={200}
            className="mx-auto mt-3 rounded-lg border border-stone-200 bg-white p-2"
          />
          <p className="mt-2 text-xs text-stone-500">
            También podés presentarte con el número de reserva.
          </p>
          <div className="mt-3 flex justify-center print:hidden">
            <PrintButton label="Guardar como PDF" />
          </div>
          <p className="mt-1 text-xs text-stone-500 print:hidden">
            En la ventana de impresión elegí «Guardar como PDF».
          </p>
        </div>
      )}

      {!editable ? (
        <p className="mt-4 rounded-lg border border-stone-300 bg-stone-50 p-4 text-sm text-stone-700 print:hidden">
          Esta reserva ya no admite cambios. Si necesitás modificar algo,
          contactá al hotel.
        </p>
      ) : (
        <details
          className="mt-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm print:hidden"
          open={!booking.completed || Boolean(ok || error)}
        >
          <summary className="cursor-pointer text-sm font-semibold">
            {booking.completed ? "Corregir datos de los huéspedes" : "Datos de los huéspedes"}
          </summary>

          <p className="mt-2 text-sm text-stone-600">
            Completá nombre y apellido de las {expected}{" "}
            {expected === 1 ? "persona" : "personas"} de la reserva
            {document.required ? ` y su ${document.label}` : ""}.
          </p>

          <form action={submitWebCheckin} className="mt-4 space-y-4">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="token" value={token} />

            {Array.from({ length: expected }, (_, i) => {
              const n = i + 1;
              const guest = byPosition.get(n);
              return (
                <fieldset
                  key={n}
                  className="rounded-xl border border-stone-200 bg-stone-50 p-3"
                >
                  <legend className="px-1 text-xs font-medium uppercase tracking-wide text-stone-500">
                    Persona {n}
                    {n === 1 ? " · titular" : ""}
                  </legend>
                  <label className="mt-2 block text-xs text-stone-600">
                    Nombre y apellido
                    <input
                      name={`guestName${n}`}
                      required
                      minLength={2}
                      maxLength={120}
                      defaultValue={guest?.full_name ?? ""}
                      className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
                    />
                  </label>
                  <div className="mt-2 grid gap-3 sm:grid-cols-[9rem_1fr]">
                    <label className="text-xs text-stone-600">
                      Documento
                      <select
                        name={`documentType${n}`}
                        defaultValue={guest?.document_type ?? "dni"}
                        className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2 py-2 text-sm outline-none focus:border-stone-900"
                      >
                        <option value="dni">DNI</option>
                        <option value="passport">Pasaporte</option>
                        <option value="other">Otro</option>
                      </select>
                    </label>
                    <label className="text-xs text-stone-600">
                      Número de {document.label}
                      <input
                        name={`documentNumber${n}`}
                        required={document.required}
                        minLength={document.required ? 3 : undefined}
                        maxLength={40}
                        defaultValue={guest?.document_number ?? ""}
                        className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
                      />
                    </label>
                  </div>
                  {guest?.arrived && (
                    <p className="mt-2 text-xs font-medium text-emerald-700">
                      Llegada registrada en recepción.
                    </p>
                  )}
                </fieldset>
              );
            })}

            {legalAvailable && (
              <p className="text-xs text-stone-500">
                Al enviar aceptás la{" "}
                <Link href={`/h/${slug}/privacidad`} className="underline">
                  política de privacidad
                </Link>
                .
              </p>
            )}
            <button
              type="submit"
              className="w-full rounded-lg bg-brand-800 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
            >
              Guardar datos
            </button>
          </form>
        </details>
      )}
    </div>
  );
}
