import Link from "next/link";
import { notFound } from "next/navigation";

import { requireAgendaEditorPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PrintButton } from "@/components/ui/print-button";

type OrderDetail = {
  id: string;
  kind: string;
  featured_from: string | null;
  featured_to: string | null;
  amount_cents: number;
  status: string;
  invoice_number: string | null;
  mp_payment_id: string | null;
  paid_at: string | null;
  created_at: string;
  event: { title: string } | { title: string }[] | null;
  organizer: { name: string } | { name: string }[] | null;
};

function pesos(cents: number): string {
  return (cents / 100).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
  });
}

/** Comprobante no fiscal imprimible de una orden pagada. */
export default async function EditorReceiptPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { organizerId } = await requireAgendaEditorPage();
  const { orderId } = await params;

  const supabase = await createClient();
  const { data } = await supabase
    .from("agenda_orders")
    .select(
      "id, kind, featured_from, featured_to, amount_cents, status, invoice_number, mp_payment_id, paid_at, created_at, event:agenda_events(title), organizer:agenda_organizers(name)",
    )
    .eq("id", orderId)
    .eq("organizer_id", organizerId)
    .maybeSingle();
  if (!data) notFound();
  const order = data as unknown as OrderDetail;
  const eventTitle =
    (Array.isArray(order.event) ? order.event[0]?.title : order.event?.title) ?? "Evento";
  const organizerName =
    (Array.isArray(order.organizer) ? order.organizer[0]?.name : order.organizer?.name) ??
    "—";

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/editor/pagos" className="text-sm text-brand-800 underline">
          ← Volver a Pagos
        </Link>
        <PrintButton label="Imprimir comprobante" />
      </div>

      <PageHeader
        title="Comprobante"
        description="Comprobante no válido como factura"
        actions={
          order.status === "paid" ? (
            <Badge tone="success">Pagada</Badge>
          ) : (
            <Badge tone="warning">{order.status}</Badge>
          )
        }
      />

      <Card title="tuhotel · Agenda">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">
              Organización
            </dt>
            <dd className="mt-0.5">{organizerName}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">
              Evento
            </dt>
            <dd className="mt-0.5">{eventTitle}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">
              Concepto
            </dt>
            <dd className="mt-0.5">
              {order.kind === "publication" ? "Publicación del evento" : "Destacado pago"}
              {order.kind === "featured" && order.featured_from
                ? ` (${order.featured_from} → ${order.featured_to})`
                : ""}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">
              Monto
            </dt>
            <dd className="mt-0.5 font-semibold">{pesos(order.amount_cents)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">
              Fecha de pago
            </dt>
            <dd className="mt-0.5">
              {order.paid_at
                ? new Date(order.paid_at).toLocaleString("es-AR")
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">
              N° de referencia
            </dt>
            <dd className="mt-0.5 font-mono text-xs">
              {order.mp_payment_id ?? order.id}
            </dd>
          </div>
          {order.invoice_number && (
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">
                N° de factura
              </dt>
              <dd className="mt-0.5">{order.invoice_number}</dd>
            </div>
          )}
        </dl>
        <p className="mt-4 border-t border-stone-100 pt-3 text-xs text-stone-500">
          Comprobante no válido como factura. La facturación se realiza fuera
          de esta plataforma, con el sistema propio del titular.
        </p>
      </Card>
    </div>
  );
}
