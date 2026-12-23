import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can, canSellAtPoint } from "@/lib/permissions";
import { currentLines } from "@/lib/booking-lines";
import { hotelToday } from "@/lib/hotel-today";
import { hotelDayBounds } from "@/lib/hotel-day-bounds";
import { createClient } from "@/lib/supabase/server";
import { pesos } from "@/lib/reports";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { primaryActionClass } from "@/components/ui/page-template";
import { SearchSelect } from "@/components/ui/search-select";
import { PanelGroup, SidePanel } from "@/components/ui/side-panel";
import { Tabs } from "@/components/ui/tabs";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";

import { bricolage, inter } from "../reception/fonts";
import { CierreDia } from "./cierre-client";
import "./comercio-tokens.css";

const inputClass =
  "mt-1 block min-h-[var(--com-control-h,44px)] w-full rounded-[var(--com-radius-btn,12px)] border border-[var(--com-line,#E4E4DF)] bg-white px-3 py-2 text-base text-[var(--com-ink,#1C2624)] outline-none focus:border-[var(--com-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 sm:text-sm";

import {
  createCategory,
  createPoint,
  createProduct,
  deleteCategory,
  setPosPaymentAccount,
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
  searchParams: Promise<{
    error?: string;
    ok?: string;
    tab?: string;
    q?: string;
    page?: string;
    edit?: string;
    nuevo?: string;
    cambiar?: string;
  }>;
}) {
  const { hotelId } = await params;
  const comercioParams = await searchParams;
  const { error, ok, tab, q, edit: editProductId, nuevo: nuevoProduct, cambiar } = comercioParams;
  const salesPagination = parsePagination(comercioParams, 25);
  const productsPagination = parsePagination(comercioParams, 25);
  const salesQuery = (q ?? "").trim();

  const hotel = await requirePermission(hotelId, "pos", "view", {
    screen: "comercio",
  });
  const canSell = can(hotel.permissions, "pos", "sell");
  const canSettingsManage = can(hotel.permissions, "settings", "manage");
  const canManage = can(hotel.permissions, "pos", "manage");
  const canVoid = can(hotel.permissions, "pos", "void");
  // Tres pestañas (etapa 16): vender | ventas | productos. Sin permiso de
  // venta se aterriza en Ventas del día, como antes se veía la sección ahí.
  const activeTab =
    tab === "productos" || tab === "ventas" ? tab : tab === "vender" ? "vender" : canSell ? "vender" : "ventas";
  const productHref = (extra: { nuevo?: string; edit?: string; cambiar?: string }) => {
    const params = new URLSearchParams({ tab: "productos" });
    if (q) params.set("q", q);
    if (comercioParams.page && comercioParams.page !== "1") params.set("page", comercioParams.page);
    for (const [key, value] of Object.entries(extra)) if (value) params.set(key, value);
    return `/dashboard/${hotelId}/comercio?${params.toString()}`;
  };
  const productsCloseHref = productHref({});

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
  const oneTimeCodesEnabled =
    ((hotelSettingsRow?.settings ?? {}) as { one_time_charge_codes_enabled?: boolean | null })
      .one_time_charge_codes_enabled ?? false;

  const { data: pointsData } = await supabase
    .from("pos_points")
    .select("id, name, active")
    .eq("hotel_id", hotelId)
    .order("name", { ascending: true });
  const points = (pointsData ?? []) as Point[];
  // Puntos donde este usuario puede vender (restricción por membresía).
  const sellablePoints = points.filter(
    (p) => p.active && canSellAtPoint(hotel, p.id),
  );
  const { data: pointAccountsData } = canSettingsManage
    ? await supabase
        .from("pos_payment_accounts")
        .select(
          "point_id, sandbox, enabled, access_token_secret_id, webhook_secret_secret_id",
        )
        .eq("hotel_id", hotelId)
    : { data: [] as never[] };
  const pointAccountByPoint = new Map(
    ((pointAccountsData ?? []) as Array<{
      point_id: string;
      sandbox: boolean;
      enabled: boolean;
      access_token_secret_id: string | null;
      webhook_secret_secret_id: string | null;
    }>).map((a) => [a.point_id, a]),
  );

  const safeProductQ = sanitizeIlike(q ?? "");
  const applyProductFilter = <T extends object>(query: T): T => {
    let next = query as unknown as {
      eq: (c: string, v: string) => typeof next;
      or: (f: string) => typeof next;
    };
    next = next.eq("hotel_id", hotelId);
    if (safeProductQ) {
      next = next.or(
        `name.ilike.%${safeProductQ}%,category.ilike.%${safeProductQ}%`,
      );
    }
    return next as T;
  };
  const { count: productTotalCount } = await applyProductFilter(
    supabase.from("pos_products").select("id", { count: "exact", head: true }),
  );
  const productTotal = productTotalCount ?? 0;

  const { data: productsData } = await applyProductFilter(
    supabase
      .from("pos_products")
      .select("id, point_id, category, name, price_cents, active, sort_order"),
  )
    .order("category", { ascending: true })
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true })
    .range(productsPagination.from, productsPagination.to - 1);
  const products = (productsData ?? []) as Product[];

  const { data: legacyCategoryData } = await supabase
    .from("pos_products")
    .select("category")
    .eq("hotel_id", hotelId)
    .limit(1000);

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
    new Set(
      ((legacyCategoryData ?? []) as Array<{ category: string }>).map(
        (p) => p.category,
      ),
    ),
  )
    .filter((c) => !categoryRows.some((cr) => cr.name === c))
    .sort((a, b) => a.localeCompare(b));
  const allCategoryNames = [
    ...categoryRows.map((c) => c.name),
    ...legacyCategories,
  ];

  const today = hotelToday(hotel.timezone);
  // Acotado al inicio del día local del hotel: el cierre no depende de una
  // muestra por cantidad (antes: últimos 200, o 1000 buscando).
  const dayStart = hotelDayBounds(hotel.timezone, today, today).from;
  const { data: salesData } = await supabase
    .from("pos_sales")
    .select(
      "id, number, status, payment_method, total_cents, created_at, point_id, booking_code, room_code, guest_last_name",
    )
    .eq("hotel_id", hotelId)
    .gte("created_at", dayStart.toISOString())
    .order("created_at", { ascending: false });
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
  const pagedSales = visibleSales.slice(
    salesPagination.from,
    salesPagination.to,
  );

  const { data: inHouseData } = await supabase
    .from("bookings")
    .select("id, code, guests(full_name), booking_rooms(check_in, check_out, status, rooms(code))")
    .eq("hotel_id", hotelId)
    .eq("status", "checked_in")
    .order("check_in", { ascending: true });
  type InHouseRow = {
    id: string;
    code: string;
    guests: { full_name: string } | null;
    booking_rooms: {
      check_in: string;
      check_out: string;
      status: string;
      rooms: { code: string } | null;
    }[];
  };
  const inHouse = ((inHouseData ?? []) as unknown as InHouseRow[]).map((b) => {
    // Después de un traslado por tramos, la habitación de hoy (D-188).
    const roomCode = currentLines(b.booking_rooms, today).map((l) => l.rooms?.code ?? "?").join(", ") || "?";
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

  // Todos los medios disponibles aparecen como filtro, aunque hoy estén en $ 0.
  const KNOWN_METHODS = ["cash", "debit", "credit", "transfer", "qr"];
  const cierreRows = [
    ...KNOWN_METHODS.map((m) => ({
      key: m,
      label: METHOD_LABEL[m] ?? m,
      cents: byMethod.get(m) ?? 0,
    })),
    ...Array.from(byMethod.entries())
      .filter(([m]) => !KNOWN_METHODS.includes(m))
      .map(([m, total]) => ({ key: m, label: METHOD_LABEL[m] ?? m, cents: total })),
    { key: "charged", label: "Cargado a habitaciones", cents: chargedTotal },
  ];
  const cierreTotal = cierreRows.reduce((acc, r) => acc + r.cents, 0);

  // Producto en edición (panel de Productos): se busca por id aunque no esté
  // en la página filtrada/paginada actual.
  const { data: editingProductData } = editProductId
    ? await supabase
        .from("pos_products")
        .select("id, point_id, category, name, price_cents, active, sort_order")
        .eq("hotel_id", hotelId)
        .eq("id", editProductId)
        .maybeSingle()
    : { data: null };
  const editingProduct = (editingProductData ?? undefined) as Product | undefined;
  const productsPanelOpen = Boolean(editingProduct || nuevoProduct || cambiar === "puntos");

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} comercio-scope -mx-4 -mt-8 space-y-6 px-4 pt-3 pb-10 sm:-mx-6 sm:px-6`}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="com-display text-[26px] leading-none font-extrabold text-[var(--com-ink,#1C2624)] sm:text-3xl">
            Comercio
          </h1>
          <p className="mt-1.5 text-[13px] text-[var(--com-muted,#5C6663)]">
            {activeTab === "ventas"
              ? `${todaysSales.length} ventas hoy`
              : activeTab === "productos"
                ? "Productos y puntos de venta"
                : "Punto de venta: cobrá en el momento o cargá el consumo a la habitación."}
          </p>
        </div>
        {canSell && (
          <Link
            href={`/dashboard/${hotelId}/comercio/vender`}
            target="_blank"
            rel="noopener noreferrer"
            title="Abre una pestaña nueva solo para vender, lista para pantalla completa"
            className="inline-flex min-h-[var(--com-control-h,44px)] items-center gap-2 rounded-[var(--com-radius-btn-lg,16px)] border border-[var(--com-accent,#134E48)] bg-white px-4 text-sm font-bold text-[var(--com-accent,#134E48)] shadow-sm outline-none transition-colors hover:bg-[var(--com-accent-soft,#E7EFED)] focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v3m0 12v3m9-9h-3M6 12H3m14.5-6.5-2 2m-7 7-2 2m7-7 2 2m-7-7 2 2" opacity="0" />
              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
            </svg>
            Abrir venta
          </Link>
        )}
      </header>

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
          {
            id: "ventas",
            label: "Ventas del día",
            href: `/dashboard/${hotelId}/comercio?tab=ventas`,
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
          <h2 className="com-display text-xl font-extrabold text-[var(--com-ink,#1C2624)]">Vender</h2>
          {sellablePoints.length === 0 ? (
            points.filter((p) => p.active).length > 0 ? (
              <Alert tone="warning">
                No tenés puntos de venta asignados para vender. Pedile a un
                administrador del hotel que te asigne al menos uno en Equipo.
              </Alert>
            ) : (
              <EmptyState
                title="Sin puntos de venta activos"
                description="Lo crea un administrador desde la pestaña Productos."
              />
            )
          ) : (
            <SellPanel
              hotelId={hotelId}
              addMode={
                (((hotelSettingsRow?.settings ?? {}) as { pos_add_mode?: string }).pos_add_mode === "bulk"
                  ? "bulk"
                  : "tap") as "tap" | "bulk"
              }
              points={sellablePoints}
              products={products.filter((p) => p.active)}
              categories={allCategoryNames}
              inHouse={inHouse}
              chargeRequiresAdult={chargeRequiresAdult}
              chargeRequiresPin={chargeRequiresPin}
              oneTimeCodesEnabled={oneTimeCodesEnabled}
            />
          )}
        </section>
      )}

      {activeTab === "productos" && canManage && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="com-display text-xl font-extrabold text-[var(--com-ink,#1C2624)]">
              Productos y puntos de venta
            </h2>
            <Link
              href={productHref({ nuevo: "1" })}
              scroll={false}
              className={`${primaryActionClass} com-new-desktop`}
            >
              + Nuevo producto
            </Link>
          </div>

          <Link
            href={productHref({ cambiar: "puntos" })}
            scroll={false}
            className="flex items-center justify-between gap-3 rounded-[var(--com-radius-card,18px)] border border-[var(--com-line,#E4E4DF)] bg-[var(--com-surface,#FFFFFF)] p-4 shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            <span>
              <span className="block font-bold text-[var(--com-ink,#1C2624)]">Puntos de venta y categorías</span>
              <span className="block text-sm text-[var(--com-muted,#5C6663)]">
                {points.length} {points.length === 1 ? "punto" : "puntos"} · {categoryRows.length}{" "}
                {categoryRows.length === 1 ? "categoría" : "categorías"}
              </span>
            </span>
            <span className="shrink-0 text-sm font-bold text-[var(--com-accent,#134E48)]">Abrir</span>
          </Link>

          <ListToolbar
            params={comercioParams}
            total={productTotal}
            page={productsPagination.page}
            totalPages={totalPagesFor(productTotal, productsPagination.pageSize)}
            searchPlaceholder="Buscar producto por nombre o categoría…"
          />

          {products.length === 0 ? (
            <EmptyState
              title={q ? "Sin coincidencias" : "Todavía no hay productos"}
              description={
                q
                  ? "Probá con otro texto o limpiá la búsqueda."
                  : "Creá el primero con «+ Nuevo producto»."
              }
            />
          ) : (
            <ul className="space-y-3">
              {products.map((p) => (
                <li
                  key={p.id}
                  className="rounded-[var(--com-radius-card,18px)] border border-[var(--com-line,#E4E4DF)] bg-[var(--com-surface,#FFFFFF)] shadow-sm"
                >
                  <Link
                    href={productHref({ edit: p.id })}
                    scroll={false}
                    aria-label={`Producto ${p.name}`}
                    className="flex items-center justify-between gap-3 p-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-bold text-[var(--com-ink,#1C2624)]">{p.name}</span>
                      <span className="block text-sm text-[var(--com-muted,#5C6663)]">
                        {p.category}
                        {p.point_id ? ` · ${pointName.get(p.point_id) ?? ""}` : " · todos los puntos"}
                      </span>
                      <span className="mt-1 block">
                        <Badge tone={p.active ? "success" : "neutral"}>{p.active ? "Activo" : "Inactivo"}</Badge>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="text-lg font-extrabold tabular-nums text-[var(--com-ink,#1C2624)]">
                        {pesos(p.price_cents)}
                      </span>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-[var(--com-muted,#5C6663)]">
                        <path d="m9 6 6 6-6 6" />
                      </svg>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {nuevoProduct && canManage && !editingProduct && (
            <SidePanel
              title="Nuevo producto"
              subtitle="Se crea con su precio"
              closeHref={productsCloseHref}
              submit={{ form: "product-new", label: "Crear producto" }}
            >
              <form id="product-new" action={createProduct} className="grid gap-3">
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
                      <SearchSelect
                        name="category"
                        required
                        defaultValue={allCategoryNames[0]}
                        aria-label="Categoría del producto"
                        options={allCategoryNames.map((c) => ({
                          value: c,
                          label: c,
                          keywords: c,
                        }))}
                      />
                    ) : (
                      <input name="category" placeholder="Café" className={inputClass} />
                    )}
                  </Field>
                  <Field label="Precio ($)" required>
                    <input name="pricePesos" type="number" min="0.01" step="0.01" required placeholder="$ 0" className={inputClass} />
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Punto de venta (vacío = todos)">
                    <SearchSelect
                      name="pointId"
                      allowEmpty
                      emptyLabel="Todos los puntos"
                      placeholder="Todos los puntos"
                      aria-label="Punto de venta del producto"
                      options={points.map((p) => ({
                        value: p.id,
                        label: p.name,
                        keywords: p.name,
                      }))}
                    />
                  </Field>
                  <Field
                    label="Orden"
                    help="Posición en la pantalla de venta: menor número = primero dentro de su categoría."
                  >
                    <input name="sortOrder" type="number" defaultValue="0" className={inputClass} />
                  </Field>
                </div>
              </form>
            </SidePanel>
          )}

          {editingProduct && canManage && (
            <SidePanel
              title={editingProduct.name}
              subtitle={`${editingProduct.category} · ${
                editingProduct.point_id
                  ? (pointName.get(editingProduct.point_id) ?? "")
                  : "todos los puntos"
              }`}
              closeHref={productsCloseHref}
              submit={{ form: "product-edit", label: "Guardar cambios" }}
            >
              <form id="product-edit" action={updateProduct} className="grid gap-3">
                <input type="hidden" name="hotelId" value={hotelId} />
                <input type="hidden" name="productId" value={editingProduct.id} />
                <Field label="Precio ($)" required>
                  <input
                    name="pricePesos"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    defaultValue={editingProduct.price_cents / 100}
                    aria-label={`Precio de ${editingProduct.name}`}
                    className={inputClass}
                  />
                </Field>
                <Field label="Orden">
                  <input
                    name="sortOrder"
                    type="number"
                    defaultValue={editingProduct.sort_order}
                    aria-label={`Orden de ${editingProduct.name}`}
                    className={inputClass}
                  />
                </Field>
              </form>
              <div className="mt-4 flex items-center gap-3">
                <Badge tone={editingProduct.active ? "success" : "neutral"}>
                  {editingProduct.active ? "Activo" : "Inactivo"}
                </Badge>
                <form action={toggleProduct}>
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <input type="hidden" name="productId" value={editingProduct.id} />
                  <input type="hidden" name="active" value={editingProduct.active ? "false" : "true"} />
                  <Button type="submit" variant="ghost" size="sm">
                    {editingProduct.active ? "Desactivar" : "Activar"}
                  </Button>
                </form>
              </div>
            </SidePanel>
          )}

          {cambiar === "puntos" && canManage && !editingProduct && !nuevoProduct && (
            <SidePanel title="Puntos de venta y categorías" subtitle="Puntos de venta" closeHref={productsCloseHref}>
              <div className="space-y-6">
                <PanelGroup title="Puntos de venta">
                  <ul className="space-y-2">
                    {points.map((point) => {
                      const account = pointAccountByPoint.get(point.id);
                      const hasToken = Boolean(account && account.access_token_secret_id);
                      return (
                        <li key={point.id} className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-bold text-[var(--com-ink,#1C2624)]">{point.name}</span>
                          {canSettingsManage &&
                            (account?.enabled && hasToken ? (
                              <Badge tone="success">QR activo (cuenta propia)</Badge>
                            ) : (
                              <Badge tone="neutral">Sin cuenta propia (usa la del hotel)</Badge>
                            ))}
                        </li>
                      );
                    })}
                  </ul>
                  <form action={createPoint} className="grid gap-3">
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <Field label="Nombre del punto nuevo" required>
                      <input name="name" required placeholder="Ej. Kiosco" className={inputClass} />
                    </Field>
                    <Button type="submit" size="sm" className="justify-self-start">
                      Crear punto de venta
                    </Button>
                  </form>
                </PanelGroup>

                <PanelGroup title="Categorías">
                  {categoryRows.length > 0 && (
                    <ul className="space-y-1 text-sm">
                      {categoryRows.map((c) => {
                        const count = products.filter((p) => p.category === c.name).length;
                        return (
                          <li key={c.id} className="flex items-center justify-between gap-2 border-b border-[var(--com-line,#E4E4DF)] py-2">
                            <span className="font-bold text-[var(--com-ink,#1C2624)]">{c.name}</span>
                            <span className="flex items-center gap-3">
                              <span className="text-xs text-[var(--com-muted,#5C6663)]">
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
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <form action={createCategory} className="grid gap-3">
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Categoría nueva" required help="Se elige de esta lista al cargar productos y al vender.">
                        <input name="name" required placeholder="Ej. Kiosco" className={inputClass} />
                      </Field>
                      <Field label="Orden" help="Posición del filtro de categorías en la pantalla de venta: menor = primero.">
                        <input name="sortOrder" type="number" defaultValue="0" className={inputClass} />
                      </Field>
                    </div>
                    <Button type="submit" size="sm" className="justify-self-start">
                      Crear categoría
                    </Button>
                  </form>
                </PanelGroup>

                {canSettingsManage && points.length > 0 && (
                  <PanelGroup title="Mercado Pago por punto (QR)">
                    <p className="text-sm text-[var(--com-muted,#5C6663)]">
                      Una concesión puede cobrar con su propia cuenta: cargala acá y las ventas QR de ese punto van
                      ahí. Sin cuenta propia, el QR usa la cuenta del hotel (Configuración → Cobros). Dejar los
                      secretos vacíos conserva los actuales.
                    </p>
                    <ul className="divide-y divide-[var(--com-line,#E4E4DF)]">
                      {points.map((point) => {
                        const account = pointAccountByPoint.get(point.id);
                        const hasToken = Boolean(account && account.access_token_secret_id);
                        return (
                          <li key={point.id} className="py-3">
                            <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                              {point.name}
                              {account?.enabled && hasToken ? (
                                <Badge tone="success">QR activo (cuenta propia)</Badge>
                              ) : (
                                <Badge tone="neutral">Sin cuenta propia (usa la del hotel)</Badge>
                              )}
                            </p>
                            <details className="mt-2">
                              <summary className="cursor-pointer text-xs font-medium text-brand-800 underline">
                                Configurar cuenta de este punto
                              </summary>
                              <form action={setPosPaymentAccount} className="mt-3 grid gap-3 sm:grid-cols-2">
                                <input type="hidden" name="hotelId" value={hotelId} />
                                <input type="hidden" name="pointId" value={point.id} />
                                <Field label="Access token de Mercado Pago">
                                  <input
                                    name="accessToken"
                                    type="password"
                                    autoComplete="off"
                                    placeholder={hasToken ? "•••••• (conservar)" : "TEST-… / APP_USR-…"}
                                    className={inputClass}
                                  />
                                </Field>
                                <Field label="Clave del webhook (x-signature)">
                                  <input
                                    name="webhookSecret"
                                    type="password"
                                    autoComplete="off"
                                    placeholder={account?.webhook_secret_secret_id ? "•••••• (conservar)" : "Obligatoria en producción"}
                                    className={inputClass}
                                  />
                                </Field>
                                <label className="flex items-center gap-2 text-sm">
                                  <input
                                    type="checkbox"
                                    name="sandbox"
                                    defaultChecked={account?.sandbox ?? true}
                                    className="h-4 w-4 accent-[var(--com-accent,#134E48)]"
                                  />
                                  Modo prueba (sandbox)
                                </label>
                                <label className="flex items-center gap-2 text-sm">
                                  <input
                                    type="checkbox"
                                    name="enabled"
                                    defaultChecked={account?.enabled ?? false}
                                    className="h-4 w-4 accent-[var(--com-accent,#134E48)]"
                                  />
                                  Cobrar QR con esta cuenta
                                </label>
                                <div className="sm:col-span-2">
                                  <Button type="submit" size="sm">
                                    Guardar cuenta del punto
                                  </Button>
                                </div>
                              </form>
                            </details>
                          </li>
                        );
                      })}
                    </ul>
                  </PanelGroup>
                )}
              </div>
            </SidePanel>
          )}

          {canManage && !productsPanelOpen && (
            <ActionBar className="sm:hidden">
              <Link
                href={productHref({ nuevo: "1" })}
                scroll={false}
                className="flex min-h-[var(--com-primary-h,56px)] w-full items-center justify-center gap-2 rounded-[var(--com-radius-btn-lg,16px)] bg-[var(--com-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
                Nuevo producto
              </Link>
            </ActionBar>
          )}
        </section>
      )}

      {activeTab === "productos" && !canManage && (
        <Alert tone="info">
          No tenés permiso para administrar productos. Pedilo a un
          administrador del hotel.
        </Alert>
      )}

      {activeTab === "ventas" && (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_380px]">
          <section className="space-y-3">
            <h2 className="com-display text-xl font-extrabold text-[var(--com-ink,#1C2624)]">
              Ventas del día ({visibleSales.length})
              {salesQuery && (
                <span className="ml-2 text-sm font-normal text-[var(--com-muted,#5C6663)]">
                  · coincidencias con «{salesQuery}» sobre {todaysSales.length} de hoy
                </span>
              )}
            </h2>

            <div className="flex items-center justify-between gap-3 rounded-[var(--com-radius-card,18px)] bg-[var(--com-accent,#134E48)] p-4 text-white shadow-sm sm:hidden">
              <span>
                <span className="block text-sm">Total de hoy</span>
                <span className="com-display block text-2xl font-extrabold tabular-nums">
                  {pesos(cierreTotal)}
                </span>
              </span>
              <a
                href="#cierre-imprimible"
                className="inline-flex min-h-11 shrink-0 items-center rounded-[var(--com-radius-btn,12px)] bg-white px-4 text-sm font-bold text-[var(--com-accent,#134E48)]"
              >
                Cierre del día
              </a>
            </div>

        {(todaysSales.length > 0 || salesQuery) && (
          <ListToolbar
            params={comercioParams}
            total={visibleSales.length}
            page={salesPagination.page}
            totalPages={totalPagesFor(visibleSales.length, salesPagination.pageSize)}
            searchPlaceholder="Buscar por apellido o habitación…"
          />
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
          <ul className="space-y-3">
            {pagedSales.map((s) => (
              <li
                key={s.id}
                className="rounded-[var(--com-radius-card,18px)] border border-[var(--com-line,#E4E4DF)] bg-[var(--com-surface,#FFFFFF)] p-4 text-sm shadow-sm"
              >
                <span className="flex items-start justify-between gap-3">
                  <span>
                    <span className="font-mono font-bold text-[var(--com-ink,#1C2624)]">N° {s.number}</span>{" "}
                    <span className="text-[var(--com-muted,#5C6663)]">
                      {timeInHotel(s.created_at, hotel.timezone)} · {pointName.get(s.point_id) ?? "—"}
                    </span>
                    <span className="mt-1 block">
                      {s.status === "voided" ? (
                        <Badge tone="danger">Anulada</Badge>
                      ) : s.status === "pending_payment" ? (
                        <Badge tone="warning">Pendiente de pago (QR)</Badge>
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
                  </span>
                  <span
                    className={`shrink-0 text-lg font-extrabold tabular-nums text-[var(--com-ink,#1C2624)] ${
                      s.status === "voided" ? "text-[var(--com-muted,#5C6663)] line-through" : ""
                    }`}
                  >
                    {pesos(s.total_cents)}
                  </span>
                </span>
                <span className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--com-line,#E4E4DF)] pt-3">
                  <Link
                    href={`/dashboard/${hotelId}/comercio/ticket/${s.id}`}
                    className="text-sm font-bold text-[var(--com-accent,#134E48)] underline-offset-2 hover:underline"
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
                        className="min-h-[var(--com-control-h,44px)] w-36 rounded-[var(--com-radius-btn,12px)] border border-[var(--com-line,#E4E4DF)] bg-white px-3 text-sm outline-none focus:border-[var(--com-accent,#134E48)]"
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
        </div>
      )}
    </div>
  );
}
