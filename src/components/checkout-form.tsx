import { pesos } from "@/lib/reports";
import { Button } from "@/components/ui/button";

/**
 * Formulario de check-out compartido (Recepción y Reservas): cobra el saldo
 * con motivo obligatorio si queda, y acepta el N° de comprobante opcional.
 * La acción de servidor la pone cada pantalla (mismo núcleo, distinto destino).
 */
export function CheckoutForm({
  action,
  hotelId,
  bookingId,
  bookingCode,
  balanceCents,
  tab,
  returnTo,
}: {
  action: (formData: FormData) => void | Promise<void>;
  hotelId: string;
  bookingId: string;
  bookingCode?: string;
  balanceCents: number;
  tab?: string;
  returnTo?: string;
}) {
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="bookingId" value={bookingId} />
      {bookingCode && <input type="hidden" name="bookingCode" value={bookingCode} />}
      {tab && <input type="hidden" name="tab" value={tab} />}
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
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
      <Button type="submit" size="sm">
        Check-out
      </Button>
    </form>
  );
}
