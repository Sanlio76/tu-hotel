import { pesos } from "@/lib/reports";
import { Button } from "@/components/ui/button";

/**
 * Formulario de check-out compartido (Recepción y Reservas): cobra el saldo
 * con motivo obligatorio si queda, y acepta el N° de comprobante opcional.
 * La acción de servidor la pone cada pantalla (mismo núcleo, distinto destino).
 * `stacked` es la tarjeta «Cierre» de la pantalla propia de check-out
 * (etapa 3); sin `stacked` conserva el diseño actual de lista/Reservas.
 */
export function CheckoutForm({
  action,
  hotelId,
  bookingId,
  bookingCode,
  balanceCents,
  tab,
  returnTo,
  formId,
  hideSubmit = false,
  stacked = false,
}: {
  action: (formData: FormData) => void | Promise<void>;
  hotelId: string;
  bookingId: string;
  bookingCode?: string;
  balanceCents: number;
  tab?: string;
  returnTo?: string;
  /** id para enviar desde un botón externo (pantalla propia de check-out). */
  formId?: string;
  hideSubmit?: boolean;
  stacked?: boolean;
}) {
  const stackedInputClass =
    "mt-1 block min-h-[var(--rec-control-h,44px)] w-full rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-white px-3 text-sm text-[var(--rec-ink,#1C2624)] outline-none focus:border-[var(--rec-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";

  return (
    <form
      id={formId}
      action={action}
      className={stacked ? "flex flex-col gap-3" : "flex flex-wrap items-end gap-2"}
    >
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="bookingId" value={bookingId} />
      {bookingCode && <input type="hidden" name="bookingCode" value={bookingCode} />}
      {tab && <input type="hidden" name="tab" value={tab} />}
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
      {stacked ? (
        <>
          {balanceCents > 0 && (
            <p className="rounded-[var(--rec-radius-btn,12px)] border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Queda un saldo de {pesos(balanceCents)}. Para seguir igual, escribí el motivo.
            </p>
          )}
          {balanceCents > 0 && (
            <label className="text-sm font-medium text-stone-700">
              Motivo para continuar con saldo
              <input
                name="balanceReason"
                required
                placeholder="Ej. paga por transferencia mañana"
                className={stackedInputClass}
              />
            </label>
          )}
          <label className="text-sm font-medium text-stone-700">
            N° de comprobante (opcional)
            <input
              name="invoiceNumber"
              placeholder="B 0003-00001234"
              maxLength={40}
              className={stackedInputClass}
            />
          </label>
          <p className="text-xs text-stone-500">
            Este detalle no es una factura. Emití la factura correspondiente con el sistema de
            facturación del hotel.
          </p>
        </>
      ) : (
        <>
          <p className="w-full text-xs text-stone-500">
            Este detalle no es una factura. Emití la factura correspondiente con el sistema de
            facturación del hotel.
          </p>
          {balanceCents > 0 && (
            <>
              <p className="w-full text-xs font-medium text-amber-800">
                Queda un saldo pendiente de {pesos(balanceCents)}. Para continuar igual, escribí el
                motivo.
              </p>
              <label className="text-xs text-stone-600">
                Motivo para continuar con saldo
                <input
                  name="balanceReason"
                  required
                  placeholder="Ej. paga por transferencia mañana"
                  className="mt-1 w-52 rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                />
              </label>
            </>
          )}
          <label className="text-xs text-stone-600">
            N° de comprobante (opcional)
            <input
              name="invoiceNumber"
              placeholder="B 0003-00001234"
              maxLength={40}
              className="mt-1 w-44 rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
            />
          </label>
        </>
      )}
      {!hideSubmit && (
        <Button type="submit" size="sm">
          Check-out
        </Button>
      )}
    </form>
  );
}
