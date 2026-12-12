import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can, canSellAtPoint } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { SellPanel } from "@/app/(app)/dashboard/[hotelId]/comercio/sell-client";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";

import { FullscreenButton } from "./fullscreen-button";

/**
 * Vista de venta a pantalla completa (pestaña nueva desde Comercio → Vender):
 * solo la pantalla de venta, sin menú lateral ni paneles de gestión. Requiere
 * el módulo Comercio activo y permiso pos.view; vender exige pos.sell.
 */
export default async function PosSellPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { hotelId } = await params;
  const { error } = await searchParams;

  const hotel = await requirePermission(hotelId, "pos", "view", {
    screen: "comercio",
  });
  const canSell = can(hotel.permissions, "pos", "sell");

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
  const points = (pointsData ?? []) as Array<{ id: string; name: string; active: boolean }>;
  const sellablePoints = points.filter(
    (p) => p.active && canSellAtPoint(hotel, p.id),
  );

  const { data: productsData } = await supabase
    .from("pos_products")
    .select("id, point_id, category, name, price_cents, active, sort_order")
    .eq("hotel_id", hotelId)
    .order("category", { ascending: true })
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  const products = (productsData ?? []) as Array<{
    id: string;
    point_id: string | null;
    category: string;
    name: string;
    price_cents: number;
    active: boolean;
    sort_order: number;
  }>;

  const { data: categoriesData } = await supabase
    .from("pos_categories")
    .select("id, name, sort_order")
    .eq("hotel_id", hotelId)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  const categoryRows = (categoriesData ?? []) as Array<{ id: string; name: string }>;
  const allCategoryNames = [
    ...categoryRows.map((c) => c.name),
    ...Array.from(new Set(products.map((p) => p.category)))
      .filter((c) => !categoryRows.some((cr) => cr.name === c))
      .sort((a, b) => a.localeCompare(b)),
  ];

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

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5 px-6 py-7 sm:px-10 sm:py-10 lg:px-14">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-stone-900">Vender</h1>
          <p className="text-sm text-stone-500">
            {hotel.hotelName} · Pantalla de venta
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FullscreenButton />
          <Link
            href={`/dashboard/${hotelId}/comercio`}
            className="rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100"
          >
            Volver a Comercio
          </Link>
        </div>
      </header>

      {error && <Alert tone="error">{error}</Alert>}

      {!canSell ? (
        <Alert tone="warning">
          Tu usuario puede ver Comercio, pero no tiene permiso para vender.
        </Alert>
      ) : sellablePoints.length === 0 ? (
        points.filter((p) => p.active).length > 0 ? (
          <Alert tone="warning">
            No tenés puntos de venta asignados para vender. Pedile a un
            administrador del hotel que te asigne al menos uno en Equipo.
          </Alert>
        ) : (
          <EmptyState
            title="Sin puntos de venta activos"
            description="Lo crea un administrador desde Comercio → Productos."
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
        />
      )}
    </div>
  );
}
