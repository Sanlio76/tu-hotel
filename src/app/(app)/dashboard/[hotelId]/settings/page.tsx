import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { saveCategoryRules, saveHotelBilling, saveHotelRules } from "./actions";

export const instant = false;

const DAY_NAMES = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];

type HotelSettings = {
  min_stay?: number | null;
  max_stay?: number | null;
  checkin_days?: number[] | null;
  checkout_days?: number[] | null;
  monthly_fee_cents?: number | null;
};

type CategoryRules = {
  id: string;
  name: string;
  code: string;
  min_stay: number | null;
  max_stay: number | null;
  checkin_days: number[] | null;
  checkout_days: number[] | null;
};

function DayCheckboxes({
  name,
  selected,
  disabled,
}: {
  name: string;
  selected: number[];
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {DAY_NAMES.map((label, i) => {
        const day = i + 1;
        return (
          <label
            key={day}
            className="flex cursor-pointer items-center gap-1 rounded-lg border border-stone-300 px-2 py-1 text-xs text-stone-700 has-checked:border-brand-800 has-checked:bg-brand-800 has-checked:text-white"
          >
            <input
              type="checkbox"
              name={name}
              value={day}
              defaultChecked={selected.includes(day)}
              disabled={disabled}
              className="accent-stone-900"
            />
            {label}
          </label>
        );
      })}
    </div>
  );
}

function resolveDays(own: number[] | null, inherited: number[] | null): number[] {
  return own ?? inherited ?? [];
}

export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { hotelId } = await params;
  const { ok, error } = await searchParams;

  const hotel = await requirePermission(hotelId, "settings", "view");
  const canManage = can(hotel.permissions, "settings", "manage");

  const supabase = await createClient();

  const { data: hotelRow } = await supabase
    .from("hotels")
    .select("settings")
    .eq("id", hotelId)
    .single();

  const settings = (hotelRow?.settings ?? {}) as HotelSettings;
  const hotelMin = settings.min_stay ?? null;
  const hotelMax = settings.max_stay ?? null;
  const hotelCheckin = settings.checkin_days ?? null;
  const hotelCheckout = settings.checkout_days ?? null;
  const monthlyFeeCents = settings.monthly_fee_cents ?? null;
  const monthlyFee =
    monthlyFeeCents === null ? "" : (monthlyFeeCents / 100).toFixed(2);

  const { data: categoriesData } = await supabase
    .from("room_categories")
    .select("id, name, code, min_stay, max_stay, checkin_days, checkout_days")
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .order("sort_order");

  const categories = (categoriesData ?? []) as unknown as CategoryRules[];

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <p className="text-sm text-stone-500">
          <Link href="/dashboard" className="hover:text-stone-900">
            Panel
          </Link>
          {" · "}
          <span className="text-stone-700">{hotel.hotelName}</span>
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">
          Configuración · Reglas de estadía y facturación
        </h1>
        <p className="text-sm text-stone-600">
          Definí la estadía mínima/máxima, los días de ingreso y salida, y la tarifa
          mensual. Si una categoría deja un campo vacío, hereda el valor del hotel.
        </p>
      </header>

      {ok && (
        <div className="rounded-lg border border-green-300 bg-green-50 px-4 py-2 text-sm text-green-800">
          {ok}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm text-red-800">
          {error}
        </div>
      )}

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="text-base font-medium">Reglas generales del hotel</h2>
        <form action={saveHotelRules} className="mt-4 space-y-4">
          <input type="hidden" name="hotelId" value={hotelId} />

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm text-stone-700">
              Estadía mínima (noches)
              <input
                type="number"
                name="minStay"
                min={1}
                defaultValue={hotelMin ?? ""}
                disabled={!canManage}
                placeholder="Sin restricción"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
              />
            </label>
            <label className="text-sm text-stone-700">
              Estadía máxima (noches)
              <input
                type="number"
                name="maxStay"
                min={1}
                defaultValue={hotelMax ?? ""}
                disabled={!canManage}
                placeholder="Sin restricción"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <p className="text-sm text-stone-700">Días de ingreso permitidos</p>
              <DayCheckboxes
                name="checkinDays"
                selected={resolveDays(hotelCheckin, null)}
                disabled={!canManage}
              />
            </div>
            <div className="space-y-1">
              <p className="text-sm text-stone-700">Días de salida permitidos</p>
              <DayCheckboxes
                name="checkoutDays"
                selected={resolveDays(hotelCheckout, null)}
                disabled={!canManage}
              />
            </div>
          </div>

          {canManage && (
            <button
              type="submit"
              className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
            >
              Guardar reglas del hotel
            </button>
          )}
        </form>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="text-base font-medium">Facturación</h2>
        <p className="mt-1 text-sm text-stone-600">
          Tarifa mensual del servicio, en pesos argentinos. La define cada hotel; hoy
          solo se guarda y no se cobra.
        </p>
        <form action={saveHotelBilling} className="mt-4 space-y-4">
          <input type="hidden" name="hotelId" value={hotelId} />
          <label className="block text-sm text-stone-700">
            Tarifa mensual (ARS)
            <div className="mt-1 flex items-center gap-2">
              <input
                type="number"
                name="monthlyFee"
                min={0}
                step="0.01"
                defaultValue={monthlyFee}
                disabled={!canManage}
                placeholder="Sin definir"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
              />
              <span className="text-sm text-stone-500">/ mes</span>
            </div>
          </label>
          {canManage && (
            <button
              type="submit"
              className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
            >
              Guardar tarifa
            </button>
          )}
        </form>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="text-base font-medium">Por categoría</h2>
        <p className="mt-1 text-sm text-stone-600">
          Los campos vacíos heredan la regla general del hotel.
        </p>

        {categories.length === 0 ? (
          <p className="mt-4 text-sm text-stone-500">
            Todavía no hay categorías activas.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {categories.map((category) => (
              <div
                key={category.id}
                className="rounded-lg border border-stone-200 p-4"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-medium">{category.name}</h3>
                  <span className="font-mono text-xs text-stone-400">
                    {category.code}
                  </span>
                </div>
                <form action={saveCategoryRules} className="mt-3 space-y-4">
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <input type="hidden" name="categoryId" value={category.id} />

                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-sm text-stone-700">
                      Estadía mínima
                      <input
                        type="number"
                        name="minStay"
                        min={1}
                        defaultValue={category.min_stay ?? ""}
                        disabled={!canManage}
                        placeholder={hotelMin ? `${hotelMin} (hotel)` : "Sin restricción"}
                        className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
                      />
                    </label>
                    <label className="text-sm text-stone-700">
                      Estadía máxima
                      <input
                        type="number"
                        name="maxStay"
                        min={1}
                        defaultValue={category.max_stay ?? ""}
                        disabled={!canManage}
                        placeholder={hotelMax ? `${hotelMax} (hotel)` : "Sin restricción"}
                        className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
                      />
                    </label>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1">
                      <p className="text-sm text-stone-700">Días de ingreso</p>
                      <DayCheckboxes
                        name="checkinDays"
                        selected={resolveDays(category.checkin_days, hotelCheckin)}
                        disabled={!canManage}
                      />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm text-stone-700">Días de salida</p>
                      <DayCheckboxes
                        name="checkoutDays"
                        selected={resolveDays(category.checkout_days, hotelCheckout)}
                        disabled={!canManage}
                      />
                    </div>
                  </div>

                  {canManage && (
                    <button
                      type="submit"
                      className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-medium transition-colors hover:bg-stone-100"
                    >
                      Guardar
                    </button>
                  )}
                </form>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
