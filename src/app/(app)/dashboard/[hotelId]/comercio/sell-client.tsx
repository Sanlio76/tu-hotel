"use client";

import { useMemo, useState } from "react";

import { createSale } from "./actions";

type Point = { id: string; name: string };
type Product = {
  id: string;
  point_id: string | null;
  category: string;
  name: string;
  price_cents: number;
};
type InHouse = { id: string; label: string };

const METHODS = [
  { value: "cash", label: "Efectivo" },
  { value: "debit", label: "Débito" },
  { value: "credit", label: "Crédito" },
  { value: "transfer", label: "Transferencia" },
  { value: "qr", label: "QR" },
];

function pesos(cents: number): string {
  return (cents / 100).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
  });
}

export function SellPanel({
  hotelId,
  points,
  products,
  categories,
  inHouse,
  chargeRequiresAdult = false,
}: {
  hotelId: string;
  points: Point[];
  products: Product[];
  categories: string[];
  inHouse: InHouse[];
  chargeRequiresAdult?: boolean;
}) {
  const [pointId, setPointId] = useState(points[0]?.id ?? "");
  const [categoryFilter, setCategoryFilter] = useState("Todas");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [mode, setMode] = useState<"paid" | "charge">("paid");
  const [method, setMethod] = useState("cash");
  const [bookingId, setBookingId] = useState("");
  const [surname, setSurname] = useState("");
  const [adultConfirmed, setAdultConfirmed] = useState(false);

  const visibleProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          (p.point_id === null || p.point_id === pointId) &&
          (categoryFilter === "Todas" || p.category === categoryFilter),
      ),
    [products, pointId, categoryFilter],
  );

  const groupedCategories = useMemo(() => {
    const byCat = new Map<string, Product[]>();
    for (const p of visibleProducts) {
      const list = byCat.get(p.category) ?? [];
      list.push(p);
      byCat.set(p.category, list);
    }
    return Array.from(byCat.entries());
  }, [visibleProducts]);

  const byId = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );
  const entries = Object.entries(cart).filter(([, qty]) => qty > 0);
  const total = entries.reduce(
    (sum, [id, qty]) => sum + (byId.get(id)?.price_cents ?? 0) * qty,
    0,
  );
  const itemsJson = JSON.stringify(
    entries.map(([product_id, quantity]) => ({ product_id, quantity })),
  );

  function bump(productIdValue: string, delta: number) {
    setCart((prev) => {
      const next = Math.max(0, (prev[productIdValue] ?? 0) + delta);
      const copy = { ...prev };
      if (next === 0) delete copy[productIdValue];
      else copy[productIdValue] = next;
      return copy;
    });
  }

  const canSubmit =
    total > 0 &&
    pointId !== "" &&
    (mode === "paid" ||
      (bookingId !== "" &&
        surname.trim().length >= 2 &&
        (!chargeRequiresAdult || adultConfirmed)));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="space-y-4">
        <label className="flex max-w-xs flex-col gap-1 text-sm font-medium text-stone-700">
          Punto de venta
          <select
            id="pos-point-select"
            value={pointId}
            onChange={(e) => setPointId(e.target.value)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-base outline-none focus:border-stone-900"
          >
            {points.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex max-w-xs flex-col gap-1 text-sm font-medium text-stone-700">
          Categoría
          <select
            id="pos-category-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-base outline-none focus:border-stone-900"
          >
            <option value="Todas">Todas</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        {groupedCategories.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            No hay productos activos para este punto. Cargalos en Productos.
          </p>
        ) : (
          groupedCategories.map(([category, items]) => (
            <section key={category} className="space-y-2">
              <h3 className="text-base font-semibold text-stone-900">{category}</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {items.map((p) => {
                  const qty = cart[p.id] ?? 0;
                  return (
                    <div
                      key={p.id}
                      className={`rounded-2xl border p-3 ${
                        qty > 0
                          ? "border-brand-700 bg-brand-50"
                          : "border-stone-200 bg-white"
                      }`}
                    >
                      <p className="min-h-10 text-sm font-medium">{p.name}</p>
                      <p className="text-sm text-stone-600">{pesos(p.price_cents)}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          aria-label={`Quitar uno de ${p.name}`}
                          onClick={() => bump(p.id, -1)}
                          disabled={qty === 0}
                          className="flex h-11 w-11 items-center justify-center rounded-lg border border-stone-300 bg-white text-lg font-semibold disabled:opacity-40"
                        >
                          −
                        </button>
                        <span className="min-w-8 text-center text-base font-semibold">
                          {qty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Agregar ${p.name}`}
                          onClick={() => bump(p.id, 1)}
                          className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand-800 text-lg font-semibold text-white"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>

      <form
        action={createSale}
        className="h-fit rounded-2xl border border-stone-200 bg-white p-4 lg:sticky lg:top-20"
      >
        <input type="hidden" name="hotelId" value={hotelId} />
        <input type="hidden" name="pointId" value={pointId} />
        <input type="hidden" name="mode" value={mode} />
        <input type="hidden" name="items" value={itemsJson} />
        <input type="hidden" name="paymentMethod" value={mode === "paid" ? method : ""} />
        <input type="hidden" name="bookingId" value={mode === "charge" ? bookingId : ""} />
        <input type="hidden" name="guestLastName" value={mode === "charge" ? surname : ""} />
        <input
          type="hidden"
          name="adultConfirmed"
          value={mode === "charge" && adultConfirmed ? "1" : "0"}
        />

        <h3 className="text-base font-semibold text-stone-900">Pedido</h3>
        {entries.length === 0 ? (
          <p className="mt-2 text-sm text-stone-500">
            Todavía no agregaste productos.
          </p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm">
            {entries.map(([id, qty]) => (
              <li key={id} className="flex justify-between">
                <span>
                  {qty} × {byId.get(id)?.name}
                </span>
                <span>{pesos((byId.get(id)?.price_cents ?? 0) * qty)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 flex justify-between border-t border-stone-200 pt-2 text-lg font-semibold">
          <span>Total</span>
          <span>{pesos(total)}</span>
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMode("paid")}
            aria-pressed={mode === "paid"}
            className={`min-h-12 rounded-xl px-3 text-sm font-semibold ${
              mode === "paid"
                ? "bg-brand-800 text-white"
                : "border border-stone-300 bg-white hover:bg-stone-100"
            }`}
          >
            Cobrar ahora
          </button>
          <button
            type="button"
            onClick={() => setMode("charge")}
            aria-pressed={mode === "charge"}
            className={`min-h-12 rounded-xl px-3 text-sm font-semibold ${
              mode === "charge"
                ? "bg-brand-800 text-white"
                : "border border-stone-300 bg-white hover:bg-stone-100"
            }`}
          >
            Cargar a habitación
          </button>
        </div>

        {mode === "paid" ? (
          <label className="mt-3 flex flex-col gap-1 text-sm font-medium text-stone-700">
            Medio de pago
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-base outline-none focus:border-stone-900"
            >
              {METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div className="mt-3 space-y-3">
            <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
              Huésped en casa
              <select
                value={bookingId}
                onChange={(e) => setBookingId(e.target.value)}
                className="rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-base outline-none focus:border-stone-900"
              >
                <option value="">Elegí una habitación…</option>
                {inHouse.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
              Apellido del titular
              <input
                value={surname}
                onChange={(e) => setSurname(e.target.value)}
                placeholder="Apellido"
                autoComplete="off"
                className="rounded-lg border border-stone-300 px-3 py-2.5 text-base outline-none focus:border-stone-900"
              />
            </label>
            {chargeRequiresAdult && (
              <label className="flex items-start gap-2 text-sm text-stone-700">
                <input
                  type="checkbox"
                  checked={adultConfirmed}
                  onChange={(e) => setAdultConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-stone-900"
                />
                <span>
                  Un adulto responsable autorizó este consumo
                  <span className="mt-0.5 block text-xs text-stone-500">
                    Este hotel exige la confirmación de un adulto para cargar a la
                    habitación (presente o a distancia). Sin tildar, cobrá en el momento.
                  </span>
                </span>
              </label>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
          className="mt-4 min-h-12 w-full rounded-xl bg-brand-800 px-4 text-base font-semibold text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {mode === "paid" ? "Confirmar cobro" : "Confirmar cargo a habitación"}
        </button>
      </form>
    </div>
  );
}
