import { cookies } from "next/headers";
import type { Metadata } from "next";

import { parseLang } from "@/lib/translations";
import { getPublicHotel } from "@/lib/website";

import { submitWithdrawal } from "./actions";

const ARR_RE = /^ARR-[0-9A-F]{10}$/;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  try {
    const hotel = await getPublicHotel(slug);
    return {
      title: `Botón de arrepentimiento · ${hotel.name}`,
      description: `Botón de arrepentimiento de ${hotel.name}.`,
    };
  } catch {
    return { title: "Botón de arrepentimiento" };
  }
}

/**
 * Botón de arrepentimiento (Disp. 954/2025): sin cuenta ni registración
 * previa. Solo se muestra el mismo resultado exista o no la reserva; el hotel
 * revisa y resuelve (el sistema no cancela ni devuelve dinero).
 */
export default async function WithdrawalPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ arr?: string; error?: string }>;
}) {
  const { slug } = await params;
  const { arr, error } = await searchParams;
  const hotel = await getPublicHotel(slug);

  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get("lang")?.value);
  const en = lang === "en";

  const contactLinks = [
    hotel.contact?.email
      ? { href: `mailto:${hotel.contact.email}`, label: hotel.contact.email }
      : null,
    hotel.contact?.phone
      ? { href: `tel:${hotel.contact.phone.replace(/[^\d+]/g, "")}`, label: hotel.contact.phone }
      : null,
    hotel.contact?.whatsapp
      ? {
          href: `https://wa.me/${hotel.contact.whatsapp.replace(/\D/g, "")}`,
          label: `WhatsApp ${hotel.contact.whatsapp}`,
        }
      : null,
  ].filter((c): c is { href: string; label: string } => c !== null);

  const inputClass =
    "mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-500 focus:outline-none";

  return (
    <div className="mx-auto w-full max-w-xl px-6 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">
        {en ? "Withdrawal button" : "Botón de arrepentimiento"}
      </h1>
      <p className="mt-1 text-sm text-stone-500">{hotel.name}</p>

      {arr && ARR_RE.test(arr) ? (
        <div className="mt-8 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-sm leading-relaxed text-stone-700">
            {en
              ? "We received your request. The hotel will review it and contact you at the address you provided. Please keep your registration code:"
              : "Recibimos tu pedido. El hotel va a revisarlo y te va a contactar al dato que indicaste. Guardá tu código de registro:"}
          </p>
          <p className="mt-3 text-center text-xl font-bold tracking-widest">{arr}</p>
          {contactLinks.length > 0 && (
            <p className="mt-4 text-sm text-stone-600">
              {en ? "Hotel contact: " : "Contacto del hotel: "}
              {contactLinks.map((c, i) => (
                <span key={c.href}>
                  {i > 0 ? " · " : ""}
                  <a href={c.href} className="underline" target={c.href.startsWith("http") ? "_blank" : undefined} rel={c.href.startsWith("http") ? "noopener noreferrer" : undefined}>
                    {c.label}
                  </a>
                </span>
              ))}
            </p>
          )}
          <p className="mt-4 text-xs text-stone-500">
            {en
              ? "Submitting this request does not cancel your booking by itself: the hotel will confirm the next steps with you."
              : "Enviar este pedido no cancela tu reserva por sí solo: el hotel te va a confirmar los pasos a seguir."}
          </p>
        </div>
      ) : (
        <>
          <p className="mt-6 text-sm leading-relaxed text-stone-700">
            {en
              ? "If you booked online and want to withdraw within the legal period, enter your booking code and a contact detail. You do not need an account. The hotel will review your request and contact you."
              : "Si reservaste online y querés arrepentirte dentro del plazo legal, ingresá tu código de reserva y un dato de contacto. No necesitás una cuenta. El hotel va a revisar tu pedido y te va a contactar."}
          </p>

          {error && (
            <p className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {error === "rate"
                ? en
                  ? "Too many attempts. Please try again in an hour."
                  : "Demasiados intentos. Probá de nuevo en una hora."
                : en
                  ? "Check the booking code and contact detail and try again."
                  : "Revisá el código de reserva y el dato de contacto e intentá de nuevo."}
            </p>
          )}

          <form action={submitWithdrawal} className="mt-6 grid gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <input type="hidden" name="slug" value={slug} />
            <label className="block text-sm font-medium text-stone-800">
              {en ? "Booking code" : "Código de reserva"}
              <input name="bookingCode" required maxLength={20} placeholder="RG-000000" className={inputClass} autoComplete="off" />
            </label>
            <label className="block text-sm font-medium text-stone-800">
              {en ? "Contact detail" : "Dato de contacto"}
              <div className="mt-1 flex gap-2">
                <select name="contactKind" className="rounded-lg border border-stone-300 px-2 py-2 text-sm" defaultValue="email" aria-label={en ? "Contact type" : "Tipo de contacto"}>
                  <option value="email">Email</option>
                  <option value="phone">{en ? "Phone" : "Teléfono"}</option>
                </select>
                <input name="contactValue" required maxLength={254} className={inputClass + " mt-0"} autoComplete="off" />
              </div>
            </label>
            <button type="submit" className="justify-self-start rounded-lg bg-[var(--site-primary)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90">
              {en ? "Send withdrawal request" : "Enviar pedido de arrepentimiento"}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
