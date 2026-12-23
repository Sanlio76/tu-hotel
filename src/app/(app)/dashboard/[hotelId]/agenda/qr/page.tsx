import { headers } from "next/headers";
import Link from "next/link";
import QRCode from "qrcode";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { ActionBar } from "@/components/ui/action-bar";
import { PrintButton } from "@/components/ui/print-button";

import { bricolage, inter } from "../../reception/fonts";
import "../agenda-tokens.css";

function prettyCity(city: string): string {
  return city
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** QR imprimible de la agenda (tarjeta o A4) para mostradores y habitaciones. */
export default async function AgendaQrPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ tipo?: string }>;
}) {
  const { hotelId } = await params;
  const { tipo } = await searchParams;
  const hotel = await requirePermission(hotelId, "agenda", "view");
  const isA4 = tipo === "a4";

  const supabase = await createClient();
  const { data: hotelRow } = await supabase
    .from("hotels")
    .select("city")
    .eq("id", hotelId)
    .maybeSingle();
  const cityLabel = hotelRow?.city ? prettyCity(hotelRow.city) : "la ciudad";

  const hdrs = await headers();
  const host = hdrs.get("host") ?? "";
  const proto = host.includes("localhost") ? "http" : "https";
  const agendaUrl = `${proto}://${host}/h/${hotel.hotelSlug}/agenda`;
  const qrDataUrl = await QRCode.toDataURL(agendaUrl, { margin: 1, width: 480 });

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} agenda-scope -mx-4 -mt-8 space-y-6 px-4 pt-3 pb-28 sm:-mx-6 sm:px-6 sm:pb-10`}
    >
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link
          href={`/dashboard/${hotelId}/agenda`}
          className="inline-flex min-h-[var(--age-control-h,44px)] items-center text-sm font-bold text-[var(--age-accent,#134E48)] underline-offset-2 hover:underline"
        >
          ← Volver a Agenda
        </Link>
        <div role="group" aria-label="Tipo de QR" className="flex rounded-full bg-stone-100 p-1">
          <Link
            href={`/dashboard/${hotelId}/agenda/qr?tipo=tarjeta`}
            aria-current={!isA4 ? "true" : undefined}
            className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
              !isA4 ? "bg-[var(--age-accent,#134E48)] text-white shadow-sm" : "text-stone-600 hover:text-stone-900"
            }`}
          >
            Tarjeta
          </Link>
          <Link
            href={`/dashboard/${hotelId}/agenda/qr?tipo=a4`}
            aria-current={isA4 ? "true" : undefined}
            className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
              isA4 ? "bg-[var(--age-accent,#134E48)] text-white shadow-sm" : "text-stone-600 hover:text-stone-900"
            }`}
          >
            A4
          </Link>
        </div>
        <span className="hidden sm:block">
          <PrintButton label={isA4 ? "Imprimir A4" : "Imprimir tarjeta"} />
        </span>
      </div>

      {isA4 ? (
        <div className="flex min-h-[70dvh] flex-col items-center justify-center gap-6 rounded-2xl border border-stone-200 bg-white shadow-sm border-stone-300 p-10 text-center print:min-h-screen print:border-0 print:rounded-none">
          <p className="text-sm font-medium uppercase tracking-widest text-stone-500">
            {hotel.hotelName}
          </p>
          <p className="text-4xl font-bold tracking-tight">
            Qué hacer en {cityLabel}
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qrDataUrl} alt={`QR a la agenda de ${cityLabel}`} className="h-72 w-72" />
          <p className="max-w-md text-lg text-stone-600">
            Escaneá el código con tu celular y mirá los eventos de hoy y del fin
            de semana.
          </p>
          <p className="text-sm text-stone-400">{agendaUrl}</p>
        </div>
      ) : (
        <div className="flex justify-center">
          <div className="flex w-72 flex-col items-center gap-3 rounded-2xl border border-stone-200 bg-white shadow-sm border-stone-300 p-6 text-center shadow-sm print:border-stone-400 print:shadow-none">
            <p className="text-xs font-medium uppercase tracking-widest text-stone-500">
              {hotel.hotelName}
            </p>
            <p className="text-xl font-bold">Qué hacer en {cityLabel}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrDataUrl} alt={`QR a la agenda de ${cityLabel}`} className="h-44 w-44" />
            <p className="text-xs text-stone-500">
              Escaneá y mirá la agenda en tu celular.
            </p>
          </div>
        </div>
      )}

      <ActionBar className="print:hidden sm:hidden [&_button]:w-full">
        <PrintButton label={isA4 ? "Imprimir A4" : "Imprimir tarjeta"} />
      </ActionBar>
    </div>
  );
}
