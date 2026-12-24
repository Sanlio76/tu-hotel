import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import {
  withdrawalAnticipation,
  withdrawalAnticipationLabel,
  withdrawalDeadlineLabel,
} from "@/lib/withdrawal";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";

import { resolveWithdrawal } from "./actions";

type WithdrawalRow = {
  id: string;
  registration_code: string;
  matched: boolean;
  entered_code: string;
  contact_kind: string;
  contact_value: string;
  status: string;
  resolution_note: string | null;
  created_at: string;
  bookings: { code: string; check_in: string; status: string } | null;
};

const STATUS_LABEL: Record<string, string> = {
  received: "Recibido",
  in_review: "En revisión",
  resolved: "Resuelto",
  rejected: "Rechazado",
};

/**
 * Pedidos del Botón de arrepentimiento del sitio (0159). Llega todo pedido
 * válido, coincida o no; lo que no coincide muestra el código escrito. El
 * plazo visible es el del art. 5 de la Disp. 954/2025 (24 h para informar el
 * código) y la anticipación al ingreso (art. 2 inc. c), sin rechazar nada por
 * ese motivo: resuelve el hotel.
 */
export default async function WithdrawalsPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { hotelId } = await params;
  const { error, ok } = await searchParams;

  const hotel = await requirePermission(hotelId, "bookings", "view");
  const canManage = can(hotel.permissions, "bookings", "manage");

  const supabase = await createClient();
  const { data, error: queryError } = await supabase
    .from("withdrawal_requests")
    .select(
      "id, registration_code, matched, entered_code, contact_kind, contact_value, status, resolution_note, created_at, bookings(code, check_in, status)",
    )
    .eq("hotel_id", hotelId)
    .order("created_at", { ascending: false })
    .limit(100);

  const rows = (data ?? []) as unknown as WithdrawalRow[];
  const inputClass =
    "rounded-lg border border-stone-300 px-2 py-1.5 text-sm focus:border-stone-500 focus:outline-none";

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <h1 className="font-brand text-xl font-semibold text-[#1C2624]">
          Botón de arrepentimiento
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Pedidos desde el sitio del hotel. Acá se resuelven: el sistema no cancela la
          reserva ni devuelve dinero solo.
        </p>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}
      {queryError && (
        <Alert tone="warning">
          Todavía no se puede leer la lista (la función del botón se activa en la próxima
          publicación de base).
        </Alert>
      )}

      {rows.length === 0 && !queryError ? (
        <EmptyState
          title="Sin pedidos"
          description="Todavía no entró ningún pedido desde el Botón de arrepentimiento del sitio."
        />
      ) : (
        <ul className="space-y-4">
          {rows.map((row) => {
            const anticipation = withdrawalAnticipationLabel(
              withdrawalAnticipation(row.bookings?.check_in ?? null, row.created_at),
            );
            return (
              <li key={row.id} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-mono text-sm font-semibold">{row.registration_code}</p>
                  <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-700">
                    {STATUS_LABEL[row.status] ?? row.status}
                  </span>
                </div>

                {row.matched && row.bookings ? (
                  <p className="mt-2 text-sm text-stone-700">
                    Reserva <span className="font-semibold">{row.bookings.code}</span> · Ingreso{" "}
                    {row.bookings.check_in} · Estado de la reserva: {row.bookings.status}
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-stone-700">
                    Código escrito: <span className="font-semibold">{row.entered_code}</span> —{" "}
                    <span className="font-medium text-red-800">
                      No encontramos la reserva: revisalo
                    </span>
                  </p>
                )}

                <p className="mt-1 text-sm text-stone-600">
                  Contacto ({row.contact_kind === "email" ? "Email" : "Teléfono"}):{" "}
                  {row.contact_value}
                </p>
                <p className="mt-1 text-xs text-stone-500">
                  {withdrawalDeadlineLabel(row.created_at)}
                  {anticipation ? ` · ${anticipation}` : ""}
                </p>
                {row.resolution_note && (
                  <p className="mt-2 text-sm text-stone-700">Nota: {row.resolution_note}</p>
                )}

                {canManage && (
                  <form action={resolveWithdrawal} className="mt-3 flex flex-wrap items-center gap-2">
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <input type="hidden" name="requestId" value={row.id} />
                    <select name="status" defaultValue={row.status} className={inputClass} aria-label="Estado">
                      <option value="received">Recibido</option>
                      <option value="in_review">En revisión</option>
                      <option value="resolved">Resuelto</option>
                      <option value="rejected">Rechazado</option>
                    </select>
                    <input
                      name="note"
                      defaultValue={row.resolution_note ?? ""}
                      maxLength={1000}
                      placeholder="Nota de resolución"
                      className={inputClass + " min-w-52 flex-1"}
                      aria-label="Nota de resolución"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-brand-800 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-brand-700"
                    >
                      Guardar
                    </button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
