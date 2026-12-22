import Link from "next/link";
import type { ReactNode } from "react";

import { PrintButton } from "@/components/ui/print-button";

/**
 * Tarjeta imprimible del código de cargo (PIN): se muestra una vez tras
 * el check-in o una reemisión. `variant="success"` es la pantalla de
 * «Check-in hecho» (etapa 2); la estándar conserva el diseño actual.
 */
export function PinCard({
  pin,
  hotelName,
  roomsLine,
  closeHref,
  variant = "standard",
  guestLine,
  extraFooter,
}: {
  pin: string;
  hotelName: string;
  roomsLine?: string;
  closeHref?: string;
  variant?: "standard" | "success";
  guestLine?: string;
  extraFooter?: ReactNode;
}) {
  const card = (
    <section
      id="charge-pin-card"
      className="mx-auto w-full max-w-sm rounded-2xl border border-brand-200 bg-brand-50 p-5 text-center shadow-sm"
    >
      <style>{`
            @media print {
              body * { visibility: hidden; }
              #charge-pin-card, #charge-pin-card * { visibility: visible; }
              #charge-pin-card {
                position: absolute; left: 0; top: 0; width: 85mm;
                border: none; box-shadow: none; background: white;
              }
              @page { size: 85mm auto; margin: 3mm; }
            }
          `}</style>
      {variant === "success" ? (
        <>
          <p className="text-xs font-bold tracking-wider text-stone-500 uppercase">
            Código para cargos a la habitación
          </p>
          <p className="rec-display mt-3 text-4xl font-extrabold tracking-[0.3em] text-[var(--rec-ink,#1C2624)]">
            {pin}
          </p>
          <p className="mt-3 text-xs leading-relaxed text-stone-600">
            Entregalo al titular: se lo van a pedir para cargar consumos.
          </p>
        </>
      ) : (
        <>
          <p className="text-sm font-bold">{hotelName}</p>
          <p className="mt-1 text-xs font-medium tracking-wide text-stone-500 uppercase">
            Código para cargos a la habitación
          </p>
          <p className="mt-3 font-mono text-4xl font-bold tracking-[0.3em]">{pin}</p>
          {roomsLine ? <p className="mt-2 text-sm text-stone-600">{roomsLine}</p> : null}
          <p className="mt-3 text-xs leading-relaxed text-stone-600">
            Guardá este código: te lo van a pedir para cargar consumos a tu
            habitación (cafetería o room service, también por teléfono). Sin
            el código no se puede cargar a la cuenta.
          </p>
        </>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-3 print:hidden">
        <PrintButton label="Imprimir tarjeta" />
        {extraFooter}
        {variant === "standard" && closeHref ? (
          <Link
            href={closeHref}
            className="text-xs text-stone-500 underline hover:text-stone-900"
          >
            Cerrar tarjeta
          </Link>
        ) : null}
      </div>
    </section>
  );

  if (variant !== "success") return card;

  return (
    <div className="mx-auto w-full max-w-sm text-center">
      <div
        aria-hidden="true"
        className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-[var(--rec-accent,#134E48)] text-white"
      >
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="m4 12.5 5 5L20 6.5" />
        </svg>
      </div>
      <h2 className="rec-display mt-4 text-2xl font-extrabold text-[var(--rec-ink,#1C2624)]">
        Check-in hecho
      </h2>
      {guestLine ? (
        <p className="mt-1 text-sm text-[var(--rec-muted,#5C6663)]">{guestLine}</p>
      ) : null}
      <div className="mt-5">{card}</div>
    </div>
  );
}
