import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { hotelToday } from "@/lib/hotel-today";
import { createClient } from "@/lib/supabase/server";
import { pesos } from "@/lib/reports";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, inputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";

import { CierreDia } from "./cierre-client";

import {
  createCategory,
  createPoint,
  createProduct,
  deleteCategory,
  toggleProduct,
  updateProduct,
  voidSale,
} from "./actions";
import { SellPanel } from "./sell-client";

type Point = { id: string; name: string; active: boolean };
type Product = {
  id: string;
  point_id: string | null;
  category: string;
  name: string;
  price_cents: number;
  active: boolean;
  sort_order: number;
};
type Sale = {
  id: string;
  number: number;
  status: string;
  payment_method: string | null;
  total_cents: number;
  created_at: string;
  point_id: string;
  booking_code: string | null;
  room_code: string | null;
  guest_last_name: string | null;
};

function normalizeForSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

const METHOD_LABEL: Record<string, string> = {
  cash: "Efectivo",
  debit: "Débito",
  credit: "Crédito",
  transfer: "Transferencia",
  qr: "QR",
};

function timeInHotel(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export default async function ComercioPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ error?: string; ok?: string; tab?: string; q?: string }>;
}) {
  const { hotelId } = await params;
  const { error, ok, tab, q } = await searchParams;
  const salesQuery = (q ?? "").trim();

  const hotel = await requirePermission(hotelId, "pos", "view", {
    screen: "comercio",
  });
  const canSell = can(hotel.permissions, "pos", "sell");
  const canManage = can(hotel.permissions, "pos", "manage");
  const canVoid = can(hotel.permissions, "pos", "void");
  const activeTab = tab === "productos" ? "productos" : "vender";

  const supabase = await createClient();

  const { data: hotelSettingsRow } = await supabase
    .from("hotels")
    .select("settings")
    .eq("id", hotelId)
    .single();
  const chargeRequiresAdult =
    ((hotelSettingsRow?.settings ?? {}) as { pos_charge_requires_adult?: boolean | null })
      .pos_charge_requires_adult ?? false;
  const chargeRequiresPin =
    ((hotelSettingsRow?.settings ?? {}) as { pos_charge_requires_pin?: boolean | null })
      .pos_charge_requires_pin ?? false;

  const { data: pointsData } = await supabase
    .from("pos_points")
    .select("id, name, active")
    .eq("hotel_id", hotelId)
    .order("name", { ascending: true });
  const points = (pointsData ?? []) as Point[];

  const { data: productsData } = await supabase
    .from("pos_products")
    .select("id, point_id, category, name, price_cents, active, sort_order")
    .eq("hotel_id", hotelId)
    .order("category", { ascending: true })
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  const products = (productsData ?? []) as Product[];

  const { data: categoriesData } = await supabase
    .from("pos_categories")
    .select("id, name, sort_order")
    .eq("hotel_id", hotelId)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  const categoryRows = (categoriesData ?? []) as Array<{
    id: string;
    name: string;
    sort_order: number;
  }>;
  const legacyCategories = Array.from(
    new Set(products.map((p) => p.category)),
  )
    .filter((c) => !categoryRows.some((cr) => cr.name === c))
    .sort((a, b) => a.localeCompare(b));
  const allCategoryNames = [
    ...categoryRows.map((c) => c.name),
    ...legacyCategories,
  ];

  const today = hotelToday(hotel.timezone);
  const { data: salesData } = await supabase
    .from("pos_sales")
    .select(
      "id, number, status, payment_method, total_cents, created_at, point_id, booking_code, room_code, guest_last_name",
    )
    .eq("hotel_id", hotelId)
    .order("created_at", { ascending: false })
    // Con búsqueda se revisan más ventas del día para encontrar tickets de
    // hace varias horas; sin búsqueda alcanza la muestra habitual.
    .limit(salesQuery ? 1000 : 200);
  const todaysSales = ((salesData ?? []) as Sale[]).filter(
    (s) => hotelToday(hotel.timezone, new Date(s.created_at)) === today,
  );
  const visibleSales = salesQuery
    ? todaysSales.filter((s) => {
        const needle = normalizeForSearch(salesQuery);
        const haystack = normalizeForSearch(
          `${s.room_code ?? ""} ${s.guest_last_name ?? ""} ${s.booking_code ?? ""}`,
        );
        return haystack.includes(needle);
      })
    : todaysSales;

  const { data: inHouseData } = await supabase
    .from("bookings")
    .select("id, code, guests(full_name), booking_rooms(rooms(code))")
    .eq("hotel_id", hotelId)
    .eq("status", "checked_in")
    .order("check_in", { ascending: true });
  type InHouseRow = {
    id: string;
    code: string;
    guests: { full_name: string } | null;
    booking_rooms: { rooms: { code: string } | null }[];
  };
  const inHouse = ((inHouseData ?? []) as unknown as InHouseRow[]).map((b) => {
    const roomCode = b.booking_rooms.map((l) => l.rooms?.code ?? "?").join(", ") || "?";
    const guestName = b.guests?.full_name ?? "—";
    return {
      id: b.id,
      roomCode,
      guestName,
      code: b.code,
      label: `${roomCode} · ${guestName} (${b.code})`,
    };
  });

  const pointName = new Map(points.map((p) => [p.id, p.name]));

  // Cierre del día (solo ventas de hoy no anuladas, salvo el conteo de anuladas).
  const byMethod = new Map<string, number>();
  let chargedTotal = 0;
  let voidedCount = 0;
  let voidedTotal = 0;
  for (const s of todaysSales) {
    if (s.status === "voided") {
      voidedCount += 1;
      voidedTotal += s.total_cents;
      continue;
    }
    if (s.status === "paid" && s.payment_method) {
      byMethod.set(
        s.payment_method,
        (byMethod.get(s.payment_method) ?? 0) + s.total_cents,
      );
    }
    if (s.status === "charged") chargedTotal += s.total_cents;
  }

  const KNOWN_METHODS = ["cash", "debit", "credit", "transfer", "qr"];
  const cierreRows = [
    ...KNOWN_METHODS.filter((m) => byMethod.has(m)).map((m) => ({
      key: m,
      label: METHOD_LABEL[m] ?? m,
      cents: byMethod.get(m) ?? 0,
    })),
    ...Array.from(byMethod.entries())
      .filter(([m]) => !KNOWN_METHODS.includes(m))
      .map(([m, total]) => ({ key: m, label: METHOD_LABEL[m] ?? m, cents: total })),
    { key: "charged", label: "Cargado a habitaciones", cents: chargedTotal },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        breadcrumb={
          <>
            <Link href="/dashboard" className="hover:text-stone-900">
              Panel
            </Link>
            {" · "}
            <span className="text-stone-700">{hotel.hotelName}</span>
          </>
        }
        title="Comercio"
        description="Punto de venta: cobrá en el momento o cargá el consumo a la habitación."
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      <Tabs
        activeId={activeTab}
        tabs={[
          {
            id: "vender",
            label: "Vender",
            href: `/dashboard/${hotelId}/comercio?tab=vender`,
          },
          // La gestión de productos/categorías solo se muestra a quien puede administrar.
          ...(canManage
            ? [
                {
                  id: "productos",
                  label: "Productos",
                  href: `/dashboard/${hotelId}/comercio?tab=productos`,
                },
              ]
            : []),
        ]}
      />

      {activeTab === "vender" && canSell && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-stone-900">Vender</h2>
            <Link
              href={`/dashboard/${hotelId}/comercio/vender`}
              target="_blank"
              rel="noopener noreferrer"
              title="Abre una pestaña nueva solo para vender, lista para pantalla completa"
              className="rounded-lg bg-brand-800 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-700"
            >
              Abrir venta
            </Link>
          </div>
          {points.filter((p) => p.active).length === 0 ? (
            <EmptyState
              title="Sin puntos de venta activos"
              description="Lo crea un administrador desde la pestaña Productos."
            />
          ) : (
            <SellPanel
              hotelId={hotelId}
              points={points.filter((p) => p.active)}
              products={products.filter((p) => p.active)}
              categories={allCategoryNames}
              inHouse={inHouse}
              chargeRequiresAdult={chargeRequiresAdult}
              chargeRequiresPin={chargeRequiresPin}
            />
          )}
        </section>
      )}

      {activeTab === "productos" && canManage && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-stone-900">
            Productos y puntos de venta
          </h2>

          <div className="grid gap-4 lg:grid-cols-3">
            <details className="rounded-2xl border border-stone-200 bg-white p-6">
              <summary className="cursor-pointer text-base font-semibold text-stone-900">
                Nuevo producto
              </summary>
              <form action={createProduct} className="mt-4 grid gap-3">
                <input type="hidden" name="hotelId" value={hotelId} />
                <Field label="Nombre" required>
                  <input name="name" required placeholder="Café con leche" className={inputClass} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field
                    label="Categoría"
                    help={
                      categoryRows.length === 0
                        ? "Todavía no hay categorías predefinidas: escribila y se guarda como texto."
                        : undefined
                    }
                  >
                    {allCategoryNames.length > 0 ? (
                      <select name="category" required defaultValue={allCategoryNames[0]} className={inputClass}>
                        {allCategoryNames.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input name="category" placeholder="Café" className={inputClass} />
                    )}
                  </Field>
                  <Field label="Precio ($)" required>
                    <input name="pricePesos" type="number" min="0.01" step="0.01" required className={inputClass} />
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Punto de venta (vacío = todos)">
                    <select name="pointId" defaultValue="" className={inputClass}>
                      <option value="">Todos los puntos</option>
                      {points.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label="Orden"
                    help="Posición en la pantalla de venta: menor número = primero dentro de su categoría."
                  >
                    <input name="sortOrder" type="number" defaultValue="0" className={inputClass} />
                  </Field>
                </div>
                <Button type="submit" size="sm" className="justify-self-start">
                  Crear producto
                </Button>
              </form>
            </details>

            <details className="rounded-2xl border border-stone-200 bg-white p-6">
              <summary className="cursor-pointer text-base font-semibold text-stone-900">
                Nuevo punto de venta
              </summary>
              <form action={createPoint} className="mt-4 grid gap-3">
                <input type="hidden" name="hotelId" value={hotelId} />
                <Field label="Nombre" required>
                  <input name="name" required placeholder="Cafetería" className={inputClass} />
                </Field>
                <Button type="submit" size="sm" className="justify-self-start">
                  Crear punto de venta
                </Button>
              </form>
            </details>

            <details className="rounded-2xl border border-stone-200 bg-white p-6">
              <summary className="cursor-pointer text-base font-semibold text-stone-900">
                Nueva categoría
              </summary>
              <form action={createCategory} className="mt-4 grid gap-3">
                <input type="hidden" name="hotelId" value={hotelId} />
                <Field label="Nombre" required help="Se elige de esta lista al cargar productos y al vender.">
                  <input name="name" required placeholder="Cafetería" className={inputClass} />
                </Field>
                <Field
                  label="Orden"
                  help="Posición del filtro de categorías en la pantalla de venta: menor = primero."
                >
                  <input name="sortOrder" type="number" defaultValue="0" className={inputClass} />
                </Field>
                <Button type="submit" size="sm" className="justify-self-start">
                  Crear categoría
                </Button>
              </form>
            </details>
          </div>

          {categoryRows.length > 0 && (
            <ul className="flex flex-wrap gap-2 text-sm">
              {categoryRows.map((c) => {
                const count = products.filter((p) => p.category === c.name).length;
                return (
                  <li
                    key={c.id}
                    className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-1.5"
                  >
                    <span className="font-medium">{c.name}</span>
                    <span className="text-xs text-stone-500">
                      {count} {count === 1 ? "producto" : "productos"}
                    </span>
                    {count === 0 && (
                      <form action={deleteCategory}>
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input type="hidden" name="categoryId" value={c.id} />
                        <Button type="submit" variant="danger" size="sm">
                          Eliminar
                        </Button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {products.length === 0 ? (
            <EmptyState
              title="Todavía no hay productos"
              description="Creá el primero con el formulario de arriba."
            />
          ) : (
            <DataTable
              rows={products}
              rowKey={(p) => p.id}
              columns={[
                {
                  key: "name",
                  label: "Producto",
                  render: (p) => (
                    <span>
                      <span className="font-medium">{p.name}</span>{" "}
                      <span className="text-stone-500">
                        · {p.category}
                        {p.point_id ? ` · ${pointName.get(p.point_id) ?? ""}` : " · todos"}
                      </span>
                    </span>
                  ),
                },
                {
                  key: "price",
                  label: "Precio / orden",
                  render: (p) => (
                    <form action={updateProduct} className="flex items-center gap-1">
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="productId" value={p.id} />
                      <input
                        name="pricePesos"
                        type="number"
                        min="0.01"
                        step="0.01"
                        defaultValue={p.price_cents / 100}
                        aria-label={`Precio de ${p.name}`}
                        className="w-24 rounded border border-stone-300 px-1.5 py-1 text-sm outline-none focus:border-stone-900"
                      />
                      <input
                        name="sortOrder"
                        type="number"
                        defaultValue={p.sort_order}
                        aria-label={`Orden de ${p.name}`}
                        className="w-16 rounded border border-stone-300 px-1.5 py-1 text-sm outline-none focus:border-stone-900"
                      />
                      <Button type="submit" variant="secondary" size="sm">
                        Guardar
                      </Button>
                    </form>
                  ),
                },
                {
                  key: "active",
                  label: "Estado",
                  render: (p) => (
                    <span className="flex items-center gap-2">
                      <Badge tone={p.active ? "success" : "neutral"}>
                        {p.active ? "Activo" : "Inactivo"}
                      </Badge>
                      <form action={toggleProduct}>
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input type="hidden" name="productId" value={p.id} />
                        <input type="hidden" name="active" value={p.active ? "false" : "true"} />
                        <Button type="submit" variant="ghost" size="sm">
                          {p.active ? "Desactivar" : "Activar"}
                        </Button>
                      </form>
                    </span>
                  ),
                },
              ]}
            />
          )}
        </section>
      )}

      {activeTab === "productos" && !canManage && (
        <Alert tone="info">
          No tenés permiso para administrar productos. Pedilo a un
          administrador del hotel.
        </Alert>
      )}

      {activeTab === "vender" && (
        <>
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-stone-900">
          Ventas del día ({visibleSales.length})
          {salesQuery && (
            <span className="ml-2 text-sm font-normal text-stone-500">
              · coincidencias con «{salesQuery}» sobre {todaysSales.length} de hoy
            </span>
          )}
        </h2>

        {(todaysSales.length > 0 || salesQuery) && (
          <form method="get" className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="tab" value="vender" />
            <label className="sr-only" htmlFor="sales-search-input">
              Buscar ventas por apellido o habitación
            </label>
            <input
              id="sales-search-input"
              name="q"
              defaultValue={salesQuery}
              placeholder="Buscar por apellido o habitación…"
              autoComplete="off"
              className="w-full max-w-xs rounded-lg border border-stone-300 bg-white px-3 py-2 text-base outline-none focus:border-stone-900"
            />
            <Button type="submit" variant="secondary" size="sm">
              Buscar
            </Button>
            {salesQuery && (
              <Link
                href={`/dashboard/${hotelId}/comercio?tab=vender`}
                className="text-sm text-brand-800 underline"
              >
                Limpiar búsqueda
              </Link>
            )}
          </form>
        )}

        {visibleSales.length === 0 ? (
          salesQuery ? (
            <EmptyState
              title="Sin coincidencias hoy"
              description={`Ninguna venta de hoy coincide con «${salesQuery}» por apellido o habitación. El cierre del día sigue calculándose sobre todas las ventas de hoy.`}
            />
          ) : (
            <EmptyState
              title="Sin ventas hoy"
              description="Todavía no se registró ninguna venta en este punto de venta."
            />
          )
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
            {visibleSales.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"
              >
                <span>
                  <span className="font-mono font-medium">N° {s.number}</span>{" "}
                  <span className="text-stone-500">
                    {timeInHotel(s.created_at, hotel.timezone)} ·{" "}
                    {pointName.get(s.point_id) ?? "—"}
                  </span>{" "}
                  {s.status === "voided" ? (
                    <Badge tone="danger">Anulada</Badge>
                  ) : s.status === "paid" ? (
                    <Badge tone="success">
                      Pagada · {METHOD_LABEL[s.payment_method ?? ""] ?? s.payment_method}
                    </Badge>
                  ) : (
                    <Badge tone="info">
                      Cargada a habitación
                      {s.room_code ? ` · Hab. ${s.room_code}` : ""}
                      {s.guest_last_name ? ` · ${s.guest_last_name}` : ""}
                    </Badge>
                  )}
                </span>
                <span className="flex items-center gap-3">
                  <span className="font-medium">{pesos(s.total_cents)}</span>
                  <Link
                    href={`/dashboard/${hotelId}/comercio/ticket/${s.id}`}
                    className="text-brand-800 underline"
                  >
                    Ver ticket
                  </Link>
                  {canVoid && s.status !== "voided" && (
                    <form action={voidSale} className="flex items-center gap-1">
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="saleId" value={s.id} />
                      <input
                        name="voidReason"
                        required
                        placeholder="Motivo"
                        aria-label="Motivo de anulación"
                        className="w-28 rounded border border-stone-300 px-1.5 py-1 text-xs outline-none focus:border-stone-900"
                      />
                      <Button type="submit" variant="danger" size="sm">
                        Anular
                      </Button>
                    </form>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <CierreDia
        hotelName={hotel.hotelName}
        dateLabel={today.split("-").reverse().join("/")}
        rows={cierreRows}
        voidedCount={voidedCount}
        voidedTotalCents={voidedTotal}
      />
        </>
      )}
    </div>
  );
}
