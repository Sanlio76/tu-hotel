import { headers } from "next/headers";
import Link from "next/link";
import QRCode from "qrcode";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PrintButton } from "@/components/ui/print-button";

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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link
          href={`/dashboard/${hotelId}/agenda`}
          className="text-sm text-brand-800 underline"
        >
          ← Volver a Agenda
        </Link>
        <span className="text-stone-300">|</span>
        <Link
          href={`/dashboard/${hotelId}/agenda/qr?tipo=tarjeta`}
          className={`text-sm underline ${!isA4 ? "font-semibold text-stone-900" : "text-brand-800"}`}
        >
          Tarjeta
        </Link>
        <Link
          href={`/dashboard/${hotelId}/agenda/qr?tipo=a4`}
          className={`text-sm underline ${isA4 ? "font-semibold text-stone-900" : "text-brand-800"}`}
        >
          A4
        </Link>
        <PrintButton label={isA4 ? "Imprimir A4" : "Imprimir tarjeta"} />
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
    </div>
  );
}
