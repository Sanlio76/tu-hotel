"use client";

import { useActionState, useMemo, useState } from "react";

import { CHARGE_CHANNELS, CHARGE_REQUESTERS } from "@/lib/charge-request";
import { formatMoney } from "@/lib/format";

import { ActionBar } from "@/components/ui/action-bar";
import { Field } from "@/components/ui/field";
import { SearchSelect } from "@/components/ui/search-select";

import { createSale, type SaleState } from "./actions";

const inputClass =
  "mt-1 block min-h-[var(--com-control-h,44px)] w-full rounded-[var(--com-radius-btn,12px)] border border-[var(--com-line,#E4E4DF)] bg-white px-3 py-2 text-base text-[var(--com-ink,#1C2624)] outline-none focus:border-[var(--com-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 sm:text-sm";
const selectClass =
  "min-h-[var(--com-control-h,44px)] w-full rounded-[var(--com-radius-btn,12px)] border border-[var(--com-line,#E4E4DF)] bg-white px-3 py-2.5 text-base text-[var(--com-ink,#1C2624)] outline-none focus:border-[var(--com-accent,#134E48)] sm:text-sm";

type Point = { id: string; name: string };
type Product = {
  id: string;
  point_id: string | null;
  category: string;
  name: string;
  price_cents: number;
};
type InHouse = {
  id: string;
  label: string;
  roomCode: string;
  guestName: string;
  code: string;
};

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

const METHODS = [
  { value: "cash", label: "Efectivo" },
  { value: "debit", label: "Débito" },
  { value: "credit", label: "Crédito" },
  { value: "transfer", label: "Transferencia" },
  { value: "qr", label: "QR" },
];

function pesos(cents: number): string {
  return formatMoney(cents);
}

export function SellPanel({
  hotelId,
  points,
  products,
  categories,
  inHouse,
  chargeRequiresAdult = false,
  chargeRequiresPin = false,
  oneTimeCodesEnabled = false,
  addMode = "tap",
}: {
  hotelId: string;
  points: Point[];
  products: Product[];
  categories: string[];
  inHouse: InHouse[];
  chargeRequiresAdult?: boolean;
  chargeRequiresPin?: boolean;
  oneTimeCodesEnabled?: boolean;
  /** tap: tocar el producto suma 1 al pedido. bulk: cantidad elegida + Agregar. */
  addMode?: "tap" | "bulk";
}) {
  const [pointId, setPointId] = useState(points[0]?.id ?? "");
  const [categoryFilter, setCategoryFilter] = useState("Todas");
  const [cart, setCart] = useState<Record<string, number>>({});
  // Cantidad elegida en la tarjeta de cada producto, todavía no agregada al pedido.
  const [draftQty, setDraftQty] = useState<Record<string, number>>({});
  const [mode, setMode] = useState<"paid" | "charge">("paid");
  const [method, setMethod] = useState("cash");
  const [bookingId, setBookingId] = useState("");
  const [surname, setSurname] = useState("");
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [chargePin, setChargePin] = useState("");
  const [requestedBy, setRequestedBy] = useState("");
  const [requestChannel, setRequestChannel] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [guestQuery, setGuestQuery] = useState("");
  const [guestOpen, setGuestOpen] = useState(false);
  const [productQuery, setProductQuery] = useState("");
  // Celular (etapa 16): el pedido y el cobro viven en pantalla aparte, con el
  // mismo formulario y estado. En escritorio el panel siempre se ve al costado.
  const [orderOpen, setOrderOpen] = useState(false);
  const [saleState, saleAction, salePending] = useActionState<SaleState, FormData>(createSale, {
    error: null,
  });

  // Buscador de huésped en casa: filtra por habitación, nombre o código de
  // reserva. La coincidencia exacta por habitación va primero.
  const guestMatches = useMemo(() => {
    const q = normalizeSearch(guestQuery).trim();
    if (!q) return inHouse;
    const scored = inHouse
      .map((b) => {
        const room = normalizeSearch(b.roomCode);
        const name = normalizeSearch(b.guestName);
        const code = normalizeSearch(b.code);
        const haystack = `${room} ${name} ${code}`;
        if (!haystack.includes(q)) return null;
        const rank = room.startsWith(q) ? 0 : room.includes(q) ? 1 : name.startsWith(q) ? 2 : 3;
        return { b, rank };
      })
      .filter((x): x is { b: InHouse; rank: number } => x !== null)
      .sort((a, b) => a.rank - b.rank || a.b.roomCode.localeCompare(b.b.roomCode, "es"));
    return scored.map((x) => x.b);
  }, [guestQuery, inHouse]);
  const visibleGuestMatches = guestMatches.slice(0, 8);

  function chooseGuest(option: InHouse) {
    setBookingId(option.id);
    setGuestQuery(option.label);
    setGuestOpen(false);
  }

  const visibleProducts = useMemo(() => {
    const q = normalizeSearch(productQuery).trim();
    return products.filter(
      (p) =>
        (p.point_id === null || p.point_id === pointId) &&
        (categoryFilter === "Todas" || p.category === categoryFilter) &&
        (q === "" ||
          normalizeSearch(p.name).includes(q) ||
          normalizeSearch(p.category).includes(q)),
    );
  }, [products, pointId, categoryFilter, productQuery]);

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
      const next = Math.min(999, Math.max(0, (prev[productIdValue] ?? 0) + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[productIdValue];
      else copy[productIdValue] = next;
      return copy;
    });
  }

  function bumpDraft(productIdValue: string, delta: number) {
    setDraftQty((prev) => {
      const next = Math.min(999, Math.max(0, (prev[productIdValue] ?? 0) + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[productIdValue];
      else copy[productIdValue] = next;
      return copy;
    });
  }

  /** Pasa la cantidad elegida en la tarjeta a la lista del pedido (suma si ya estaba). */
  function addToOrder(productIdValue: string) {
    const draft = draftQty[productIdValue] ?? 0;
    if (draft <= 0) return;
    setCart((prev) => ({
      ...prev,
      [productIdValue]: Math.min(999, (prev[productIdValue] ?? 0) + draft),
    }));
    setDraftQty((prev) => {
      const copy = { ...prev };
      delete copy[productIdValue];
      return copy;
    });
  }

  function removeFromOrder(productIdValue: string) {
    setCart((prev) => {
      const copy = { ...prev };
      delete copy[productIdValue];
      return copy;
    });
  }

  const canSubmit =
    total > 0 &&
    pointId !== "" &&
    (mode === "paid" ||
      (bookingId !== "" &&
        surname.trim().length >= 2 &&
        requestedBy !== "" &&
        requestChannel !== "" &&
        (!chargeRequiresAdult || adultConfirmed) &&
        (!chargeRequiresPin ||
          (oneTimeCodesEnabled ? /^\d{4}$|^\d{6}$/ : /^\d{6}$/).test(chargePin.trim()))));

  const cartCount = entries.reduce((acc, [, qty]) => acc + qty, 0);
  const currentPointName = points.find((p) => p.id === pointId)?.name ?? "";

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className={`${orderOpen ? "hidden lg:block" : ""} space-y-4`}>
        <div className="max-w-sm">
          <SearchSelect
            id="pos-point-select"
            label="Punto de venta"
            aria-label="Punto de venta"
            value={pointId}
            onValueChange={setPointId}
            options={points.map((p) => ({ value: p.id, label: p.name, keywords: p.name }))}
          />
        </div>

        <nav aria-label="Categorías" className="flex flex-wrap gap-2">
          {["Todas", ...categories].map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={categoryFilter === c}
              onClick={() => setCategoryFilter(c)}
              className={`inline-flex min-h-[var(--com-control-h,44px)] items-center rounded-full px-4 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                categoryFilter === c
                  ? "bg-[var(--com-accent,#134E48)] text-white"
                  : "border border-[var(--com-line,#E4E4DF)] bg-[var(--com-surface,#FFFFFF)] text-[var(--com-ink,#1C2624)] hover:bg-[var(--com-accent-soft,#E7EFED)]"
              }`}
            >
              {c}
            </button>
          ))}
        </nav>

        <div className="max-w-md">
          <Field label="Buscar producto">
            <input
              id="pos-product-search"
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
              placeholder="Buscar producto"
              autoComplete="off"
              className={inputClass}
            />
          </Field>
        </div>

        {productQuery.trim() !== "" && (
          <p className="text-xs text-stone-500">
            {visibleProducts.length}{" "}
            {visibleProducts.length === 1 ? "producto coincide" : "productos coinciden"} con
            «{productQuery.trim()}».{" "}
            <button
              type="button"
              onClick={() => setProductQuery("")}
              className="font-medium text-brand-800 underline"
            >
              Limpiar búsqueda
            </button>
          </p>
        )}

        {groupedCategories.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            {productQuery.trim() !== ""
              ? `Sin productos que coincidan con «${productQuery.trim()}» en este punto${categoryFilter !== "Todas" ? ` y la categoría ${categoryFilter}` : ""}. Probá con otro texto o limpiá la búsqueda.`
              : "No hay productos activos para este punto. Cargalos en Productos."}
          </p>
        ) : (
          groupedCategories.map(([category, items]) => (
            <section key={category} className="space-y-2">
              <h3 className="com-display text-lg font-extrabold text-[var(--com-ink,#1C2624)]">{category}</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {items.map((p) => {
                  const draft = draftQty[p.id] ?? 0;
                  const inOrder = cart[p.id] ?? 0;
                  const cardClass = `min-h-[120px] rounded-[var(--com-radius-card,18px)] border p-4 shadow-sm ${
                    draft > 0 || inOrder > 0
                      ? "border-[var(--com-accent,#134E48)] bg-[var(--com-accent-soft,#E7EFED)]"
                      : "border-[var(--com-line,#E4E4DF)] bg-[var(--com-surface,#FFFFFF)]"
                  }`;
                  const cardBody = (
                    <>
                      <span className="block text-base font-semibold text-[var(--com-ink,#1C2624)]">{p.name}</span>
                      <span className="mt-1 block text-lg font-extrabold tabular-nums text-[var(--com-accent,#134E48)]">
                        {pesos(p.price_cents)}
                      </span>
                      {inOrder > 0 && (
                        <span className="mt-0.5 block text-xs font-bold text-[var(--com-accent,#134E48)]">
                          En el pedido: {inOrder}
                        </span>
                      )}
                    </>
                  );
                  // Modo «tocar suma 1»: la tarjeta es un botón real (teclado y lectores de pantalla).
                  if (addMode === "tap") {
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-label={`Agregar ${p.name} al pedido`}
                        onClick={() => bump(p.id, 1)}
                        className={`${cardClass} w-full cursor-pointer select-none text-left active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700`}
                      >
                        {cardBody}
                      </button>
                    );
                  }
                  return (
                    <div key={p.id} className={cardClass}>
                      {cardBody}
                      {addMode === "bulk" && (
                        <>
                          <div className="mt-3 flex items-center gap-2">
                            <button
                              type="button"
                              aria-label={`Quitar uno de ${p.name}`}
                              onClick={() => bumpDraft(p.id, -1)}
                              disabled={draft === 0}
                              className="flex h-11 w-11 items-center justify-center rounded-[var(--com-radius-btn,12px)] border border-[var(--com-line,#E4E4DF)] bg-white text-lg font-semibold disabled:opacity-40"
                            >
                              −
                            </button>
                            <span className="min-w-8 text-center text-base font-bold tabular-nums">{draft}</span>
                            <button
                              type="button"
                              aria-label={`Sumar uno de ${p.name}`}
                              onClick={() => bumpDraft(p.id, 1)}
                              className="flex h-11 w-11 items-center justify-center rounded-[var(--com-radius-btn,12px)] bg-[var(--com-accent,#134E48)] text-lg font-semibold text-white"
                            >
                              +
                            </button>
                          </div>
                          <button
                            type="button"
                            aria-label={`Agregar ${p.name} al pedido`}
                            onClick={() => addToOrder(p.id)}
                            disabled={draft === 0}
                            className="mt-3 min-h-[var(--com-control-h,44px)] w-full rounded-[var(--com-radius-btn,12px)] border border-[var(--com-accent,#134E48)] bg-white px-4 text-sm font-bold text-[var(--com-accent,#134E48)] transition-colors hover:bg-[var(--com-accent-soft,#E7EFED)] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Agregar{draft > 0 ? ` (${draft})` : ""}
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>

      <form
        action={saleAction}
        className={`${orderOpen ? "" : "hidden lg:block"} h-fit rounded-[var(--com-radius-card,18px)] border border-[var(--com-line,#E4E4DF)] bg-[var(--com-surface,#FFFFFF)] p-4 shadow-sm lg:sticky lg:top-20`}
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
        <input
          type="hidden"
          name="chargePin"
          value={mode === "charge" ? chargePin : ""}
        />
        <input type="hidden" name="requestedBy" value={mode === "charge" ? requestedBy : ""} />
        <input type="hidden" name="requestChannel" value={mode === "charge" ? requestChannel : ""} />
        <input type="hidden" name="requestNote" value={mode === "charge" ? requestNote : ""} />

        <div className="mb-3 flex items-start gap-3 lg:hidden">
          <button
            type="button"
            aria-label="Volver a productos"
            onClick={() => setOrderOpen(false)}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--com-radius-btn,12px)] border border-[var(--com-line,#E4E4DF)] bg-white text-xl font-bold text-[var(--com-ink,#1C2624)]"
          >
            ‹
          </button>
          <span>
            <span className="com-display block text-xl leading-tight font-extrabold text-[var(--com-ink,#1C2624)]">
              {mode === "charge" ? "Cargar a habitación" : "Pedido"}
            </span>
            <span className="block text-[13px] text-[var(--com-muted,#5C6663)]">
              {mode === "charge"
                ? `Pedido · ${pesos(total)}`
                : `${currentPointName} · ${cartCount} ${cartCount === 1 ? "producto" : "productos"}`}
            </span>
          </span>
        </div>

        <h3 className="com-display hidden text-xl font-extrabold text-[var(--com-ink,#1C2624)] lg:block">Pedido</h3>
        {entries.length === 0 ? (
          <p className="mt-2 text-sm text-stone-500">
            Todavía no agregaste productos.{" "}
            {addMode === "tap"
              ? "Tocá un producto para sumarlo al pedido."
              : "Elegí la cantidad en cada producto y tocá «Agregar»."}
          </p>
        ) : (
          <>
            <p className="mt-1 text-xs text-stone-500">
              Podés corregir cantidades o eliminar productos de esta lista antes
              de confirmar.
            </p>
            <ul className="mt-2 space-y-2 text-sm">
              {entries.map(([id, qty]) => {
                const product = byId.get(id);
                const name = product?.name ?? "Producto";
                return (
                  <li key={id} className="flex items-center justify-between gap-2 border-b border-[var(--com-line,#E4E4DF)] pb-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold text-[var(--com-ink,#1C2624)]">{name}</span>
                      <span className="text-[var(--com-muted,#5C6663)]">
                        {pesos(product?.price_cents ?? 0)} c/u
                      </span>
                    </span>
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Quitar uno de ${name} del pedido`}
                        onClick={() => bump(id, -1)}
                        className="flex h-11 w-11 items-center justify-center rounded-[var(--com-radius-btn,12px)] border border-[var(--com-line,#E4E4DF)] bg-white font-bold hover:bg-stone-100 lg:h-9 lg:w-9"
                      >
                        −
                      </button>
                      <span className="min-w-7 text-center font-bold tabular-nums">{qty}</span>
                      <button
                        type="button"
                        aria-label={`Agregar uno de ${name} al pedido`}
                        onClick={() => bump(id, 1)}
                        className="flex h-11 w-11 items-center justify-center rounded-[var(--com-radius-btn,12px)] border border-[var(--com-line,#E4E4DF)] bg-white font-bold hover:bg-stone-100 lg:h-9 lg:w-9"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        aria-label={`Eliminar ${name} del pedido`}
                        onClick={() => removeFromOrder(id)}
                        className="flex h-11 w-11 items-center justify-center rounded-[var(--com-radius-btn,12px)] border border-red-200 bg-white font-bold text-red-700 hover:bg-red-50 lg:h-9 lg:w-9"
                      >
                        ×
                      </button>
                    </span>
                    <span className="w-16 shrink-0 text-right text-sm font-bold tabular-nums sm:w-20 sm:text-base">
                      {pesos((product?.price_cents ?? 0) * qty)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        <p className="mt-3 flex items-end justify-between border-t border-[var(--com-line,#E4E4DF)] pt-3">
          <span className="text-base font-bold text-[var(--com-ink,#1C2624)]">Total</span>
          <span className="com-display text-2xl font-extrabold tabular-nums text-[var(--com-ink,#1C2624)]">
            {pesos(total)}
          </span>
        </p>

        <div
          className="mt-4 flex rounded-full bg-stone-100 p-1"
          role="group"
          aria-label="Modo de cobro"
        >
          <button
            type="button"
            onClick={() => setMode("paid")}
            aria-pressed={mode === "paid"}
            className={`min-h-12 flex-1 rounded-full px-3 text-sm font-bold transition-colors ${
              mode === "paid"
                ? "bg-[var(--com-accent,#134E48)] text-white shadow-sm"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            Cobrar ahora
          </button>
          <button
            type="button"
            onClick={() => setMode("charge")}
            aria-pressed={mode === "charge"}
            className={`min-h-12 flex-1 rounded-full px-3 text-sm font-bold transition-colors ${
              mode === "charge"
                ? "bg-[var(--com-accent,#134E48)] text-white shadow-sm"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            Cargar a habitación
          </button>
        </div>

        {mode === "paid" ? (
          <div className="mt-4">
            <span id="pos-method-label" className="text-sm font-bold text-[var(--com-ink,#1C2624)]">
              Medio de pago
            </span>
            <div role="group" aria-labelledby="pos-method-label" className="mt-2 flex flex-wrap gap-2">
              {METHODS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  aria-pressed={method === m.value}
                  onClick={() => setMethod(m.value)}
                  className={`inline-flex min-h-[var(--com-control-h,44px)] items-center rounded-full px-4 text-sm font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                    method === m.value
                      ? "bg-[var(--com-accent,#134E48)] text-white"
                      : "border border-[var(--com-line,#E4E4DF)] bg-white text-[var(--com-ink,#1C2624)] hover:bg-[var(--com-accent-soft,#E7EFED)]"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <div className="relative flex flex-col gap-1 text-sm font-medium text-stone-700">
              <label htmlFor="pos-guest-room-input">Huésped en casa</label>
              <input
                id="pos-guest-room-input"
                value={guestQuery}
                onChange={(e) => {
                  const value = e.target.value;
                  setGuestQuery(value);
                  setGuestOpen(true);
                  // Escribir invalida la selección hasta elegir una fila de la lista.
                  const selected = inHouse.find((b) => b.id === bookingId);
                  if (!selected || value !== selected.label) setBookingId("");
                }}
                onFocus={() => setGuestOpen(true)}
                onBlur={() => setGuestOpen(false)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setGuestOpen(false);
                }}
                placeholder={
                  inHouse.length > 0
                    ? "Escribí el n.º de habitación…"
                    : "Sin huéspedes en casa"
                }
                disabled={inHouse.length === 0}
                autoComplete="off"
                className={`${inputClass} disabled:bg-stone-100`}
              />
              {guestOpen && inHouse.length > 0 && (
                <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-2xl border border-stone-200 bg-white shadow-sm py-1 shadow-lg">
                  {visibleGuestMatches.length === 0 ? (
                    <li className="px-3 py-2.5 text-sm font-normal text-stone-500">
                      Sin coincidencias para «{guestQuery}»
                    </li>
                  ) : (
                    <>
                      {visibleGuestMatches.map((b) => (
                        <li key={b.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              chooseGuest(b);
                            }}
                            className="block w-full px-3 py-2.5 text-left text-sm font-normal hover:bg-stone-100"
                          >
                            <span className="font-semibold">{b.roomCode}</span>
                            {" · "}
                            {b.guestName}{" "}
                            <span className="text-stone-500">({b.code})</span>
                          </button>
                        </li>
                      ))}
                      {guestMatches.length > visibleGuestMatches.length && (
                        <li className="px-3 py-2 text-xs font-normal text-stone-500">
                          Mostrando {visibleGuestMatches.length} de {guestMatches.length}.
                          Seguí escribiendo para filtrar.
                        </li>
                      )}
                    </>
                  )}
                </ul>
              )}
            </div>
            <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
              Apellido del titular
              <input
                value={surname}
                onChange={(e) => setSurname(e.target.value)}
                placeholder="Apellido"
                autoComplete="off"
                className={inputClass}
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
                Quién lo pidió
                <select
                  aria-label="Quién lo pidió"
                  value={requestedBy}
                  onChange={(e) => setRequestedBy(e.target.value)}
                  className={selectClass}
                >
                  <option value="">Elegí…</option>
                  {CHARGE_REQUESTERS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
                Por qué canal
                <select
                  aria-label="Por qué canal"
                  value={requestChannel}
                  onChange={(e) => setRequestChannel(e.target.value)}
                  className={selectClass}
                >
                  <option value="">Elegí…</option>
                  {CHARGE_CHANNELS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
              Nota del pedido (opcional)
              <input
                value={requestNote}
                onChange={(e) => setRequestNote(e.target.value.slice(0, 200))}
                placeholder="Ej. nombre de quien llamó"
                autoComplete="off"
                className={inputClass}
              />
            </label>
            {(chargeRequiresPin || oneTimeCodesEnabled) && (
              <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
                Código de cargo de la habitación
                <input
                  value={chargePin}
                  onChange={(e) =>
                    setChargePin(e.target.value.replace(/\D+/g, "").slice(0, 6))
                  }
                  placeholder={
                    oneTimeCodesEnabled
                      ? "PIN 6 dígitos o código de 4 dígitos"
                      : "6 dígitos (tarjeta del huésped)"
                  }
                  inputMode="numeric"
                  autoComplete="off"
                  className={`${inputClass} tracking-widest`}
                />
                <span className="text-xs font-normal text-stone-500">
                  Pedilo a quien carga el consumo: es el código secreto de esta
                  estadía, entregado al titular en el check-in. Un acompañante puede
                  darte su código de 4 dígitos de un solo uso.
                </span>
              </label>
            )}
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

        {saleState.error && (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            {saleState.error}
          </p>
        )}

        <button
          type="submit"
          disabled={!canSubmit || salePending}
          className="mt-4 min-h-[var(--com-primary-h,56px)] w-full rounded-[var(--com-radius-btn-lg,16px)] bg-[var(--com-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {mode === "paid" ? "Confirmar cobro" : "Confirmar cargo a habitación"}
        </button>
      </form>

      {!orderOpen && entries.length > 0 && (
        <ActionBar className="lg:hidden">
          <button
            type="button"
            onClick={() => setOrderOpen(true)}
            className="flex min-h-[var(--com-primary-h,56px)] w-full items-center justify-between rounded-[var(--com-radius-btn-lg,16px)] bg-[var(--com-accent,#134E48)] px-5 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            <span>
              Ver pedido · {cartCount}
            </span>
            <span className="tabular-nums">{pesos(total)}</span>
          </button>
        </ActionBar>
      )}
    </div>
  );
}
