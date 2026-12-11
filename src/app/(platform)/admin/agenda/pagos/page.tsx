import Link from "next/link";

import { requirePlatformAdminPage } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, inputClass } from "@/components/ui/field";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { PageHeader } from "@/components/ui/page-header";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";

import { setAgendaOrderInvoiceAdmin, setAgendaPricingAdmin } from "../../actions";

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
  event: { title: string } | { title: string }[] | null;
  organizer: { name: string } | { name: string }[] | null;
};

const ORDER_STATUSES = ["pending", "paid", "expired", "cancelled"] as const;
const STATUS_LABEL: Record<string, string> = {
  pending: "Pendiente",
  paid: "Pagada",
  expired: "Vencida",
  cancelled: "Cancelada",
};

function pesos(cents: number): string {
  return (cents / 100).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
  });
}

/** Pagos de anunciantes: precios, órdenes, totales del mes y factura externa. */
export default async function AdminAgendaPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    ok?: string;
    q?: string;
    status?: string;
    page?: string;
  }>;
}) {
  const params = await searchParams;
  const { error, ok } = params;
  await requirePlatformAdminPage();
  const pagination = parsePagination(params, 25);
  const statusFilter =
    params.status && (ORDER_STATUSES as readonly string[]).includes(params.status)
      ? params.status
      : "";
  const safeQ = sanitizeIlike(params.q ?? "");

  const admin = createAdminClient();
  await admin.rpc("expire_agenda_orders");

  const { data: pricingData } = await admin
    .from("agenda_pricing")
    .select("publication_cents, featured_day_cents, effective_from")
    .order("effective_from", { ascending: false })
    .limit(1);
  const pricing = pricingData?.[0] ?? null;

  // Totales del mes en curso (órdenes pagadas).
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const { data: monthData } = await admin
    .from("agenda_orders")
    .select("amount_cents, kind")
    .eq("status", "paid")
    .gte("paid_at", monthStart.toISOString());
  const monthOrders = (monthData ?? []) as Array<{ amount_cents: number; kind: string }>;
  const monthTotal = monthOrders.reduce((sum, o) => sum + o.amount_cents, 0);
  const monthPublication = monthOrders
    .filter((o) => o.kind === "publication")
    .reduce((sum, o) => sum + o.amount_cents, 0);
  const monthFeatured = monthTotal - monthPublication;

  const applyFilter = <T extends object>(query: T): T => {
    let next = query as unknown as {
      eq: (c: string, v: string) => typeof next;
      ilike: (c: string, v: string) => typeof next;
    };
    if (statusFilter) next = next.eq("status", statusFilter);
    return next as T;
  };

  // Búsqueda por título: primero los eventos que coinciden.
  let eventIds: string[] | null = null;
  if (safeQ) {
    const { data: evHits } = await admin
      .from("agenda_events")
      .select("id")
      .ilike("title", `%${safeQ}%`)
      .limit(100);
    eventIds = ((evHits ?? []) as Array<{ id: string }>).map((e) => e.id);
  }

  const applyAll = <T extends object>(query: T): T => {
    let next = applyFilter(query) as unknown as {
      in: (c: string, v: string[]) => typeof next;
      eq: (c: string, v: string) => typeof next;
    };
    if (eventIds) {
      next = eventIds.length
        ? next.in("event_id", eventIds)
        : next.eq("event_id", "00000000-0000-0000-0000-000000000000");
    }
    return next as T;
  };

  const { count } = await applyAll(
    admin.from("agenda_orders").select("id", { count: "exact", head: true }),
  );
  const total = count ?? 0;

  const { data: ordersData } = await applyAll(
    admin
      .from("agenda_orders")
      .select(
        "id, kind, featured_from, featured_to, amount_cents, status, invoice_number, paid_at, created_at, event:agenda_events(title), organizer:agenda_organizers(name)",
      ),
  )
    .order("created_at", { ascending: false })
    .range(pagination.from, pagination.to - 1);
  const orders = (ordersData ?? []) as unknown as OrderRow[];
  const relOf = <T,>(v: T[] | T | null): T | null =>
    Array.isArray(v) ? (v[0] ?? null) : v;

  return (
    <div className="space-y-8">
      <PageHeader
        breadcrumb={
          <Link href="/admin/agenda" className="hover:text-stone-900">
            ← Agenda
          </Link>
        }
        title="Pagos de anunciantes"
        description="Cuenta de cobro de la plataforma (Mercado Pago del titular), precios y órdenes. La plataforma no factura: el N° de factura se carga a mano."
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card title="Cobrado este mes">
          <p className="text-2xl font-semibold">{pesos(monthTotal)}</p>
          <p className="text-xs text-stone-500">
            Publicaciones {pesos(monthPublication)} · Destacados {pesos(monthFeatured)} ·{" "}
            {monthOrders.length} órdenes
          </p>
        </Card>
        <Card title="Precio publicación (vigente)">
          <p className="text-2xl font-semibold">
            {pricing ? pesos(pricing.publication_cents) : "Sin configurar"}
          </p>
          <p className="text-xs text-stone-500">Por evento publicado</p>
        </Card>
        <Card title="Precio destacado por día (vigente)">
          <p className="text-2xl font-semibold">
            {pricing ? pesos(pricing.featured_day_cents) : "Sin configurar"}
          </p>
          <p className="text-xs text-stone-500">Por día de destacado pago</p>
        </Card>
      </div>

      <Card title="Precios" description="Un precio nuevo no cambia lo ya cobrado: cada orden copia su monto al crearse.">
        <form action={setAgendaPricingAdmin} className="grid gap-3 sm:grid-cols-3">
          <Field label="Publicación por evento ($)">
            <input
              name="publicationPesos"
              type="number"
              min="0"
              step="0.01"
              required
              defaultValue={pricing ? pricing.publication_cents / 100 : ""}
              className={inputClass}
            />
          </Field>
          <Field label="Destacado por día ($)">
            <input
              name="featuredDayPesos"
              type="number"
              min="0"
              step="0.01"
              required
              defaultValue={pricing ? pricing.featured_day_cents / 100 : ""}
              className={inputClass}
            />
          </Field>
          <div className="self-end">
            <Button type="submit">Guardar precios</Button>
          </div>
        </form>
      </Card>

      <Card title="Órdenes">
        <ListToolbar
          params={params}
          total={total}
          page={pagination.page}
          totalPages={totalPagesFor(total, pagination.pageSize)}
          searchPlaceholder="Buscar por evento…"
        >
          <label className="text-sm text-stone-600">
            <span className="sr-only">Estado</span>
            <select name="status" defaultValue={statusFilter} className={inputClass}>
              <option value="">Todos los estados</option>
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
        </ListToolbar>

        {orders.length === 0 ? (
          <EmptyState title="Sin órdenes" description="Todavía no hay órdenes de anunciantes." />
        ) : (
          <ul className="divide-y divide-stone-200">
            {orders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {relOf(order.event)?.title ?? "Evento"}
                    <Badge
                      tone={
                        order.status === "paid"
                          ? "success"
                          : order.status === "pending"
                            ? "warning"
                            : "neutral"
                      }
                    >
                      {STATUS_LABEL[order.status] ?? order.status}
                    </Badge>
                    <span className="text-xs text-stone-500">
                      {order.kind === "publication" ? "Publicación" : "Destacado"}
                      {relOf(order.organizer) ? ` · ${relOf(order.organizer)!.name}` : ""}
                    </span>
                  </p>
                  <p className="text-sm text-stone-600">
                    {pesos(order.amount_cents)} ·{" "}
                    {new Date(order.created_at).toLocaleString("es-AR")}
                    {order.kind === "featured" && order.featured_from
                      ? ` · ${order.featured_from} → ${order.featured_to}`
                      : ""}
                  </p>
                </div>
                <form action={setAgendaOrderInvoiceAdmin} className="flex items-center gap-2">
                  <input type="hidden" name="orderId" value={order.id} />
                  <input
                    name="invoiceNumber"
                    defaultValue={order.invoice_number ?? ""}
                    placeholder="N° de factura externa"
                    aria-label="N° de factura externa"
                    className="w-44 rounded-lg border border-stone-300 px-2 py-1.5 text-sm outline-none focus:border-stone-900"
                  />
                  <Button type="submit" variant="secondary" size="sm">
                    Guardar
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
