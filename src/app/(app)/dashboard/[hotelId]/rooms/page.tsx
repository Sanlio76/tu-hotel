import Link from "next/link";

import { requireHotelAccess, requirePermission } from "@/lib/auth/session";
import { isModuleEnabled } from "@/lib/hotel-modules";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { PageTemplate, primaryActionClass } from "@/components/ui/page-template";
import { Tabs } from "@/components/ui/tabs";

import { lodgingHref, type LodgingParams, type LodgingTab } from "./lodging-url";
import { PromosTab } from "./promos-tab";
import { RatesTab } from "./rates-tab";
import { RoomsTab } from "./rooms-tab";
import { TypesTab } from "./types-tab";

// Panel dinámico: sesión, permisos y datos por hotel.

const TAB_LABELS: Record<LodgingTab, string> = {
  habitaciones: "Habitaciones",
  tipos: "Tipos",
  tarifas: "Tarifas",
  promos: "Promos",
};

const NEW_LABELS: Record<LodgingTab, string> = {
  habitaciones: "+ Nueva habitación",
  tipos: "+ Nuevo tipo",
  tarifas: "+ Nueva tarifa",
  promos: "+ Nueva promo",
};

/**
 * «Alojamiento y tarifas» (Paquete 20, Fase A): una sola pantalla con cuatro
 * pestañas que reemplaza a Habitaciones, Tarifas y Promos. Solo interfaz:
 * reutiliza las acciones de servidor, permisos y auditoría de siempre. Las
 * pestañas Habitaciones y Tipos piden ver habitaciones; Tarifas y Promos, ver
 * tarifas. Quien no tiene ninguno de los dos no ve la pantalla.
 */
export default async function LodgingPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<LodgingParams>;
}) {
  const { hotelId } = await params;
  const query = await searchParams;

  const access = await requireHotelAccess(hotelId);
  const canRooms = can(access.permissions, "rooms", "view") && isModuleEnabled(access, "rooms");
  const canRates = can(access.permissions, "rates", "view");
  // Sin ninguno de los dos permisos: el mismo rechazo de siempre (404 o permiso insuficiente).
  if (!canRooms && !canRates) await requirePermission(hotelId, "rooms", "view");
  const hotel = access;

  const allowed: LodgingTab[] = [
    ...(canRooms ? (["habitaciones", "tipos"] as const) : []),
    ...(canRates ? (["tarifas", "promos"] as const) : []),
  ];
  const tab: LodgingTab = allowed.includes(query.tab as LodgingTab)
    ? (query.tab as LodgingTab)
    : allowed[0];

  const canCreate: Record<LodgingTab, boolean> = {
    habitaciones: can(hotel.permissions, "rooms", "create"),
    tipos: can(hotel.permissions, "rooms", "create"),
    tarifas: can(hotel.permissions, "rates", "edit"),
    promos: can(hotel.permissions, "rates", "edit"),
  };

  // Contadores de las pestañas (solo las que se ven).
  const supabase = await createClient();
  const countOf = async (table: string, filter: (q: CountQuery) => CountQuery) => {
    const { count } = await filter(
      supabase.from(table).select("id", { count: "exact", head: true }) as unknown as CountQuery,
    );
    return count ?? 0;
  };
  const [rooms, types, rates, promos] = await Promise.all([
    canRooms ? countOf("rooms", (q) => q.eq("hotel_id", hotelId)) : 0,
    canRooms ? countOf("room_categories", (q) => q.eq("hotel_id", hotelId)) : 0,
    canRates ? countOf("rates", (q) => q.eq("hotel_id", hotelId).is("archived_at", null)) : 0,
    canRates ? countOf("promos", (q) => q.eq("hotel_id", hotelId).is("archived_at", null)) : 0,
  ]);
  const counts: Record<LodgingTab, number> = { habitaciones: rooms, tipos: types, tarifas: rates, promos };

  return (
    <PageTemplate
      title="Alojamiento y tarifas"
      description="Qué habitaciones tiene el hotel y cuánto cobra cada una. Las reservas ya hechas conservan su precio."
      action={
        canCreate[tab] ? (
          <Link href={lodgingHref(hotelId, { tab, nuevo: "1" })} scroll={false} className={primaryActionClass}>
            {NEW_LABELS[tab]}
          </Link>
        ) : undefined
      }
    >
      <Tabs
        tone="accent"
        label="Alojamiento y tarifas"
        activeId={tab}
        tabs={allowed.map((id) => ({
          id,
          label: TAB_LABELS[id],
          count: counts[id],
          href: lodgingHref(hotelId, { tab: id }),
        }))}
      />

      {query.error && <Alert tone="error">{query.error}</Alert>}
      {query.ok && <Alert tone="ok">{query.ok}</Alert>}

      {tab === "habitaciones" && <RoomsTab hotel={hotel} query={query} />}
      {tab === "tipos" && <TypesTab hotel={hotel} query={query} />}
      {tab === "tarifas" && <RatesTab hotel={hotel} query={query} />}
      {tab === "promos" && <PromosTab hotel={hotel} query={query} />}
    </PageTemplate>
  );
}

type CountQuery = {
  eq: (column: string, value: string) => CountQuery;
  is: (column: string, value: null) => CountQuery;
} & PromiseLike<{ count: number | null }>;
