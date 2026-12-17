import { headers } from "next/headers";
import Link from "next/link";

import { receptionBookingPath } from "@/lib/checkin";
import { legalDataComplete } from "@/lib/legal-privacy-template";
import { qrDataURL } from "@/lib/qr";
import { createAnonClient } from "@/lib/supabase/anon";
import { getPublicHotel } from "@/lib/website";
import { PrintButton } from "@/components/ui/print-button";

import { submitWebCheckin } from "../../actions";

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

const TEXT = {
  es: {
    title: "Check-in",
    pagoOk: "Pago recibido. Ahora completá los datos de las personas que van a alojarse.",
    pagoPendiente:
      "El pago quedó pendiente de acreditación. Podés completar los datos de los huéspedes igual.",
    okQr: "Datos guardados. Este es tu pase de check-in: mostralo en recepción al llegar.",
    ok: "Datos guardados.",
    waitingPending: "El QR se habilita cuando el hotel confirme la reserva y se acredite la seña.",
    waitingPaymentDeposit: (monto: string) =>
      `El QR se habilita cuando se acredite la seña de ${monto}.`,
    waitingPayment: "El QR se habilita cuando el hotel registre el pago de la seña.",
    waitingClosed: "Esta reserva está cancelada o vencida: no tiene pase de check-in.",
    waitingMore: " Mientras tanto podés cargar los datos de las personas.",
    qrTitle: "Tu QR de check-in",
    qrBody: (code: string) =>
      `Mostralo en recepción: con el código ${code} verifican tu reserva y registran el ingreso.`,
    qrAlt: (code: string) => `QR de check-in ${code}`,
    qrNumber: "También podés presentarte con el número de reserva.",
    print: "Guardar como PDF",
    printHint: "En la ventana de impresión elegí «Guardar como PDF».",
    notEditable:
      "Esta reserva ya no admite cambios. Si necesitás modificar algo, contactá al hotel.",
    editSummary: "Corregir datos de los huéspedes",
    fillSummary: "Datos de los huéspedes",
    fillIntro: (expected: number, docLabel: string | null) =>
      `Completá nombre y apellido de ${expected === 1 ? "la 1 persona" : `las ${expected} personas`} de la reserva${docLabel ? ` y su ${docLabel}` : ""}.`,
    person: (n: number) => `Persona ${n}`,
    holder: "titular",
    fullName: "Nombre y apellido",
    document: "Documento",
    passport: "Pasaporte",
    other: "Otro",
    documentNumber: (label: string) => `Número de ${label}`,
    arrived: "Llegada registrada en recepción.",
    privacyStart: "Al enviar aceptás la ",
    privacy: "política de privacidad",
    save: "Guardar datos",
  },
  en: {
    title: "Check-in",
    pagoOk: "Payment received. Now complete the details of the guests who will stay.",
    pagoPendiente:
      "Payment is pending accreditation. You can still complete the guest details.",
    okQr: "Details saved. This is your check-in pass: show it at reception when you arrive.",
    ok: "Details saved.",
    waitingPending: "The QR is enabled when the hotel confirms your booking and the deposit is credited.",
    waitingPaymentDeposit: (monto: string) =>
      `The QR is enabled when the deposit of ${monto} is credited.`,
    waitingPayment: "The QR is enabled when the hotel registers the deposit payment.",
    waitingClosed: "This booking is cancelled or expired: it has no check-in pass.",
    waitingMore: " Meanwhile, you can enter the guest details.",
    qrTitle: "Your check-in QR",
    qrBody: (code: string) =>
      `Show it at reception: with code ${code} they verify your booking and register your arrival.`,
    qrAlt: (code: string) => `Check-in QR ${code}`,
    qrNumber: "You can also present your booking number.",
    print: "Save as PDF",
    printHint: "In the print window, choose “Save as PDF”.",
    notEditable:
      "This booking no longer accepts changes. If you need to modify something, contact the hotel.",
    editSummary: "Edit guest details",
    fillSummary: "Guest details",
    fillIntro: (expected: number, docLabel: string | null) =>
      `Enter the full name of ${expected === 1 ? "the 1 guest" : `the ${expected} guests`} on this booking${docLabel ? ` and their ${docLabel}` : ""}.`,
    person: (n: number) => `Guest ${n}`,
    holder: "lead guest",
    fullName: "Full name",
    document: "Document",
    passport: "Passport",
    other: "Other",
    documentNumber: (label: string) => `${label} number`,
    arrived: "Arrival registered at reception.",
    privacyStart: "By submitting you accept the ",
    privacy: "privacy policy",
    save: "Save details",
  },
} as const;

/**
 * Sección «Check-in» dentro de «Mi estadía» (Paquete 24, Paso 4): los mismos
 * datos, documento opcional, pedido de pago y pase QR que tenía la página
 * vieja de `/checkin/{token}`, ahora bilingüe y con los colores del hotel
 * (variables `--site-*` del layout). El QR sigue codificando la ruta de
 * recepción de siempre, así los QR ya entregados siguen sirviendo.
 */
export async function CheckinSection({
  slug,
  token,
  lang,
  ok,
  error,
  pago,
  companionPass,
}: {
  slug: string;
  token: string;
  lang: "es" | "en";
  ok?: string;
  error?: string;
  pago?: string;
  /**
   * Modo acompañante (Paquete 26, M6): solo el pase QR (y el aviso de espera),
   * sin datos personales ni formulario. Los datos vienen ya filtrados de
   * `guest_portal_info_companion`; acá no se pide `web_checkin_info`.
   */
  companionPass?: {
    hotelId: string;
    code: string;
    completed: boolean;
    pass: { ready: boolean; reason: string | null };
  } | null;
}) {
  const t = TEXT[lang];
  const supabase = createAnonClient();
  const { data } = companionPass
    ? { data: null }
    : await supabase.rpc("web_checkin_info", { p_token: token });
  const info = (companionPass
    ? {
        ok: true,
        hotel: { id: companionPass.hotelId, name: "", slug },
        booking: {
          code: companionPass.code,
          check_in: "",
          check_out: "",
          adults: 1,
          children: 0,
          status: "checked_in",
          total_cents: 0,
          deposit_cents: null,
          completed: companionPass.completed,
        },
        pass: {
          ready: companionPass.pass.ready,
          reason: companionPass.pass.reason,
          paid_cents: 0,
          deposit_cents: null,
        },
        document: { required: false, label: "DNI" },
        guests: [],
      }
    : ((data ?? { ok: false }) as Info)) as Info;

  if (!info.ok || !info.hotel || !info.booking || info.hotel.slug !== slug) {
    return null;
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
  if (!companionPass) {
    try {
      const publicHotel = await getPublicHotel(slug);
      legalAvailable = legalDataComplete(publicHotel.legal);
    } catch {
      legalAvailable = false;
    }
  }

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = host ? `https://${host}` : "";
  const qrImage = showQr ? await qrDataURL(`${origin}${receptionBookingPath(hotel.id, booking.code)}`) : null;
  const money = (cents: number) =>
    (cents / 100).toLocaleString(lang === "en" ? "en-US" : "es-AR", {
      style: "currency",
      currency: "ARS",
    });
  const waiting =
    pass.reason === "pending_confirmation"
      ? t.waitingPending
      : pass.reason === "payment_missing"
        ? pass.deposit_cents
          ? t.waitingPaymentDeposit(money(pass.deposit_cents))
          : t.waitingPayment
        : pass.reason === "closed"
          ? t.waitingClosed
          : null;

  return (
    <section id="checkin" className="scroll-mt-20 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-[var(--site-primary)]">{t.title}</h2>

      {!companionPass && pago === "ok" && (
        <p className="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">
          {t.pagoOk}
        </p>
      )}
      {!companionPass && pago === "pendiente" && (
        <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          {t.pagoPendiente}
        </p>
      )}
      {!companionPass && ok && (
        <p className="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800 print:hidden">
          {showQr ? t.okQr : t.ok}
        </p>
      )}
      {!companionPass && error && (
        <p className="mt-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {waiting && (
        <p
          data-testid="pass-waiting"
          className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          {waiting}
          {booking.completed || pass.reason === "closed" ? "" : t.waitingMore}
        </p>
      )}

      {showQr && qrImage && (
        <div
          data-testid="pass-qr"
          className="mt-3 rounded-2xl border border-emerald-300 bg-white p-5 text-center shadow-sm"
        >
          <h3 className="text-lg font-semibold text-[var(--site-primary)]">{t.qrTitle}</h3>
          <p className="mt-1 text-sm text-stone-600">{t.qrBody(booking.code)}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrImage}
            alt={t.qrAlt(booking.code)}
            width={200}
            height={200}
            className="mx-auto mt-3 rounded-lg border border-stone-200 bg-white p-2"
          />
          <p className="mt-2 text-xs text-stone-500">{t.qrNumber}</p>
          <div className="mt-3 flex justify-center print:hidden">
            <PrintButton label={t.print} />
          </div>
          <p className="mt-1 text-xs text-stone-500 print:hidden">{t.printHint}</p>
        </div>
      )}

      {companionPass ? null : !editable ? (
        <p className="mt-3 rounded-lg border border-stone-300 bg-stone-50 p-4 text-sm text-stone-700 print:hidden">
          {t.notEditable}
        </p>
      ) : (
        <details
          className="mt-4 print:hidden"
          open={!booking.completed || Boolean(ok || error)}
        >
          <summary className="cursor-pointer text-sm font-semibold">
            {booking.completed ? t.editSummary : t.fillSummary}
          </summary>

          <p className="mt-2 text-sm text-stone-600">
            {t.fillIntro(expected, document.required ? document.label : null)}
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
                    {t.person(n)}
                    {n === 1 ? ` · ${t.holder}` : ""}
                  </legend>
                  <label className="mt-2 block text-xs text-stone-600">
                    {t.fullName}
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
                      {t.document}
                      <select
                        name={`documentType${n}`}
                        defaultValue={guest?.document_type ?? "dni"}
                        className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2 py-2 text-sm outline-none focus:border-stone-900"
                      >
                        <option value="dni">DNI</option>
                        <option value="passport">{t.passport}</option>
                        <option value="other">{t.other}</option>
                      </select>
                    </label>
                    <label className="text-xs text-stone-600">
                      {t.documentNumber(document.label)}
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
                    <p className="mt-2 text-xs font-medium text-emerald-700">{t.arrived}</p>
                  )}
                </fieldset>
              );
            })}

            {legalAvailable && (
              <p className="text-xs text-stone-500">
                {t.privacyStart}
                <Link href={`/h/${slug}/privacidad`} className="underline">
                  {t.privacy}
                </Link>
                .
              </p>
            )}
            <button
              type="submit"
              className="w-full rounded-lg bg-[var(--site-primary)] px-4 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
            >
              {t.save}
            </button>
          </form>
        </details>
      )}
    </section>
  );
}
