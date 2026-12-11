import { requireAgendaEditorPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

import { cancelAgendaOrder, startAgendaPayment } from "./actions";

type OrderRow = {
  id: string;
  kind: string;
  featured_from: string | null;
  featured_to: string | null;
  amount_cents: number;
  status: string;
  invoice_number: string | null;
  paid_at: string | null;
  created_at: string;
  expires_at: string;
  event: { title: string } | { title: string }[] | null;
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Pendiente",
  paid: "Pagada",
  expired: "Vencida",
  cancelled: "Cancelada",
};

function statusTone(status: string): "neutral" | "success" | "warning" | "info" {
  if (status === "paid") return "success";
  if (status === "pending") return "warning";
  return "neutral";
}

function pesos(cents: number): string {
  return (cents / 100).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
  });
}

/** Pagos del editor: órdenes propias, pago pendiente y comprobantes no fiscales. */
export default async function EditorPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { organizerId } = await requireAgendaEditorPage();
  const { error, ok } = await searchParams;

  const supabase = await createClient();
  // Las pendientes vencen a las 48 h (se aplica al entrar).
  await supabase.rpc("expire_agenda_orders");

  const { data } = await supabase
    .from("agenda_orders")
    .select(
      "id, kind, featured_from, featured_to, amount_cents, status, invoice_number, paid_at, created_at, expires_at, event:agenda_events(title)",
    )
    .eq("organizer_id", organizerId)
    .order("created_at", { ascending: false })
    .limit(100);
  const orders = (data ?? []) as unknown as OrderRow[];
  const titleOf = (o: OrderRow) =>
    (Array.isArray(o.event) ? o.event[0]?.title : o.event?.title) ?? "Evento";

  return (
    <div className="space-y-8">
      <PageHeader
        title="Pagos"
        description="Publicaciones y destacados de tu organización. Las órdenes pendientes vencen a las 48 horas."
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      {orders.length === 0 ? (
        <EmptyState
          title="Todavía no hay pagos"
          description="Cuando un evento quede aprobado, desde ahí vas a poder pagar la publicación."
        />
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
          {orders.map((order) => (
            <li key={order.id} className="px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {titleOf(order)}
                    <Badge tone={statusTone(order.status)}>
                      {STATUS_LABEL[order.status] ?? order.status}
                    </Badge>
                    <span className="text-xs text-stone-500">
                      {order.kind === "publication" ? "Publicación" : "Destacado"}
                      {order.kind === "featured" && order.featured_from
                        ? ` · ${order.featured_from} → ${order.featured_to}`
                        : ""}
                    </span>
                  </p>
                  <p className="text-sm text-stone-600">
                    {pesos(order.amount_cents)}
                    {order.status === "pending" && (
                      <>
                        {" · vence "}
                        {new Date(order.expires_at).toLocaleString("es-AR", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </>
                    )}
                    {order.status === "paid" && order.paid_at && (
                      <>
                        {" · pagada el "}
                        {new Date(order.paid_at).toLocaleString("es-AR")}
                      </>
                    )}
                    {order.invoice_number && (
                      <> · Factura N° {order.invoice_number}</>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {order.status === "pending" && (
                    <>
                      <form action={startAgendaPayment}>
                        <input type="hidden" name="orderId" value={order.id} />
                        <Button type="submit" size="sm">
                          Pagar
                        </Button>
                      </form>
                      <form action={cancelAgendaOrder}>
                        <input type="hidden" name="orderId" value={order.id} />
                        <Button type="submit" variant="secondary" size="sm">
                          Cancelar
                        </Button>
                      </form>
                    </>
                  )}
                  {order.status === "paid" && (
                    <Button href={`/editor/pagos/${order.id}`} variant="secondary" size="sm">
                      Comprobante
                    </Button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs text-stone-500">
        La publicación se activa cuando Mercado Pago confirma el pago. El
        comprobante de esta pantalla no es una factura: tuhotel no emite
        facturación fiscal.
      </p>
    </div>
  );
}
