import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import type { HotelAccess } from "@/lib/auth/session";
import { currentLines } from "@/lib/booking-lines";
import { hotelToday } from "@/lib/hotel-today";
import {
  buildChecklist,
  isInternationalWhatsapp,
  type ChecklistFlags,
} from "@/lib/inicio-checklist";
import { legalDataComplete } from "@/lib/legal-privacy-template";
import { legalTermsComplete } from "@/lib/legal-terms-template";
import { can } from "@/lib/permissions";
import { classifyReceptionBooking } from "@/lib/reception-lists";
import { getRoomPricesOrNull } from "@/lib/room-prices";
import { groupMovements } from "@/lib/inicio-movements";
import { createClient } from "@/lib/supabase/server";

import { bricolage, inter } from "../reception/fonts";
import { ChecklistSection } from "./checklist-section";
import "./inicio-tokens.css";

type HotelRow = {
  name: string;
  slug: string;
  published: boolean | null;
  contact: { email?: string | null; phone?: string | null; whatsapp?: string | null } | null;
  settings: Record<string, unknown>;
};

type MovementRow = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  created_at: string;
};

async function settle<T>(promise: PromiseLike<T>): Promise<T | null> {
  try {
    return await promise;
  } catch {
    return null;
  }
}

function movementHref(hotelId: string, type: string): string {
  switch (type) {
    case "web_booking":
      return `/dashboard/${hotelId}/bookings?tab=pendientes`;
    case "withdrawal":
      return `/dashboard/${hotelId}/withdrawals`;
    case "housekeeping":
      return `/dashboard/${hotelId}/housekeeping`;
    default:
      return "/dashboard/notifications";
  }
}

/**
 * Pantalla Inicio del panel: saludo y estado del sitio, checklist calculado,
 * números de hoy (mismos cálculos que Recepción/Reservas), últimos
 * movimientos y accesos rápidos. Cada bloque solo se consulta y se muestra
 * con el permiso correspondiente; si una consulta falla, ese bloque se omite
 * y el resto se ve igual. Todo acotado y en paralelo.
 */
export async function HomeInicio({
  hotelId,
  access,
  userName,
  ok,
  error,
}: {
  hotelId: string;
  access: HotelAccess;
  userName: string;
  ok?: string;
  error?: string;
}) {
  const perms = access.permissions;
  const canSettings = can(perms, "settings", "manage");
  const canRoomsEdit = can(perms, "rooms", "edit");
  const canReception = can(perms, "reception", "view");
  const canBookings = can(perms, "bookings", "view");

  const supabase = await createClient();
  const today = hotelToday(access.timezone);

  const basePromise = settle(
    supabase
      .from("hotels")
      .select("name, slug, timezone, published, contact, settings")
      .eq("id", hotelId)
      .maybeSingle(),
  );
  const mpPromise = canSettings
    ? settle(supabase.rpc("payment_account_status", { p_hotel_id: hotelId }))
    : Promise.resolve(null);
  const roomsPromise = canRoomsEdit
    ? settle(
        supabase
          .from("rooms")
          .select("id, category_id")
          .eq("hotel_id", hotelId)
          .eq("status", "active")
          .limit(500),
      )
    : Promise.resolve(null);
  // Variante estricta: si la consulta de precios falla, el punto de
  // habitaciones con precio queda sin dato (null) y no se muestra; el resto
  // de las pantallas sigue usando getRoomPrices (mapa vacío ante error).
  const pricesPromise = canRoomsEdit
    ? settle(getRoomPricesOrNull(supabase, hotelId))
    : Promise.resolve(null);
  const domainPromise = settle(
    supabase
      .from("hotel_domains")
      .select("domain")
      .eq("hotel_id", hotelId)
      .eq("kind", "custom")
      .eq("verified", true)
      .limit(1),
  );
  const receptionBookingsPromise = canReception
    ? settle(
        supabase
          .from("bookings")
          .select(
            "id, check_in, check_out, status, booking_rooms(room_id, check_in, check_out, status)",
          )
          .eq("hotel_id", hotelId)
          .in("status", ["confirmed", "checked_in"])
          .order("check_in", { ascending: true })
          .limit(500),
      )
    : Promise.resolve(null);
  const activeRoomsCountPromise = canReception
    ? settle(
        supabase
          .from("rooms")
          .select("id", { count: "exact", head: true })
          .eq("hotel_id", hotelId)
          .eq("status", "active"),
      )
    : Promise.resolve(null);
  const pendingPromise = canBookings
    ? settle(
        supabase
          .from("bookings")
          .select("id", { count: "exact", head: true })
          .eq("hotel_id", hotelId)
          .eq("status", "pending"),
      )
    : Promise.resolve(null);
  const movementsPromise = settle(
    supabase
      .from("notifications")
      .select("id, type, title, body, created_at")
      .eq("hotel_id", hotelId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(24),
  );

  const [
    baseRes,
    mpRes,
    roomsRes,
    prices,
    receptionRes,
    activeRoomsCountRes,
    pendingRes,
    movementsRes,
    domainRes,
  ] = await Promise.all([
    basePromise,
    mpPromise,
    roomsPromise,
    pricesPromise,
    receptionBookingsPromise,
    activeRoomsCountPromise,
    pendingPromise,
    movementsPromise,
    domainPromise,
  ]);

  const base: HotelRow | null =
    baseRes && !(baseRes as { error?: unknown }).error
      ? ((baseRes as { data: HotelRow | null }).data ?? null)
      : null;
  const settings = (base?.settings ?? {}) as Record<string, unknown>;
  const legal = {
    name: typeof settings.legal_name === "string" ? settings.legal_name : "",
    cuit: typeof settings.legal_cuit === "string" ? settings.legal_cuit : "",
    address: typeof settings.legal_address === "string" ? settings.legal_address : "",
    email: typeof settings.legal_email === "string" ? settings.legal_email : "",
  };

  const flags: ChecklistFlags = {
    contacto: null,
    legales: null,
    habitacionesPrecio: null,
    habitacionesFoto: null,
    terminos: null,
    mercadoPago: null,
    sitioPublicado: null,
  };
  if (base) {
    flags.sitioPublicado = base.published === true;
    if (canSettings) {
      flags.contacto = isInternationalWhatsapp(base.contact?.whatsapp);
      flags.legales = legalDataComplete(legal);
      flags.terminos = legalTermsComplete(settings, legal);
    }
  }
  if (canSettings && mpRes && !(mpRes as { error?: unknown }).error) {
    const rows = (mpRes as { data: unknown }).data;
    const row = (Array.isArray(rows) ? rows[0] : rows) as
      | { has_token?: boolean }
      | undefined;
    flags.mercadoPago = row?.has_token === true;
  }
  if (
    canRoomsEdit &&
    roomsRes &&
    !(roomsRes as { error?: unknown }).error &&
    prices
  ) {
    const rooms = ((roomsRes as { data: Array<{ id: string; category_id: string | null }> }).data ??
      []) as Array<{ id: string; category_id: string | null }>;
    flags.habitacionesPrecio =
      rooms.length > 0 && rooms.every((r) => (prices.get(r.id)?.night_cents ?? 0) > 0);

    const categoryIds = [...new Set(rooms.map((r) => r.category_id).filter(Boolean))] as string[];
    if (categoryIds.length > 0 || rooms.length === 0) {
      const catsRes = await settle(
        supabase.from("room_categories").select("id, photo_url").in("id", categoryIds),
      );
      if (catsRes && !(catsRes as { error?: unknown }).error) {
        const photoById = new Map(
          (((catsRes as { data: Array<{ id: string; photo_url: string | null }> }).data ??
            []) as Array<{ id: string; photo_url: string | null }>).map((c) => [
            c.id,
            Boolean(c.photo_url?.trim()),
          ]),
        );
        flags.habitacionesFoto =
          rooms.length > 0 &&
          rooms.every((r) => r.category_id !== null && photoById.get(r.category_id) === true);
      }
    } else {
      flags.habitacionesFoto = false;
    }
  }

  const checklist = buildChecklist(flags, perms, hotelId, {
    whatsappEmpty: base ? !base.contact?.whatsapp?.trim() : null,
  });

  // Números de hoy: mismos cálculos que Recepción (clasificación por
  // `classifyReceptionBooking` y líneas vigentes) y Reservas (pendientes).
  let arrivals: number | null = null;
  let departures: number | null = null;
  let occupancyPct: number | null = null;
  if (
    canReception &&
    receptionRes &&
    !(receptionRes as { error?: unknown }).error &&
    activeRoomsCountRes &&
    !(activeRoomsCountRes as { error?: unknown }).error
  ) {
    type RRow = {
      check_in: string;
      check_out: string;
      status: string;
      booking_rooms: Array<{
        room_id: string;
        check_in: string | null;
        check_out: string | null;
        status: string | null;
      }> | null;
    };
    const rows = ((receptionRes as { data: RRow[] | null }).data ?? []) as RRow[];
    arrivals = rows.filter((b) => classifyReceptionBooking(b, today) === "arrivals").length;
    departures = rows.filter((b) => classifyReceptionBooking(b, today) === "departures").length;
    const totalRooms = (activeRoomsCountRes as { count: number | null }).count ?? 0;
    const inHouse = rows.filter((b) => classifyReceptionBooking(b, today) === "inHouse");
    const occupied = new Set(
      inHouse.flatMap((b) =>
        currentLines(b.booking_rooms ?? [], today).map((l) => l.room_id),
      ),
    ).size;
    occupancyPct = totalRooms > 0 ? Math.round((occupied / totalRooms) * 100) : 0;
  }
  const pendingCount =
    canBookings && pendingRes && !(pendingRes as { error?: unknown }).error
      ? ((pendingRes as { count: number | null }).count ?? null)
      : null;

  const movements: MovementRow[] =
    movementsRes && !(movementsRes as { error?: unknown }).error
      ? (((movementsRes as { data: MovementRow[] | null }).data ?? []) as MovementRow[])
      : [];

  const firstName = userName.trim().split(/\s+/)[0] || "";
  const publishedText =
    base?.published === true
      ? "Sitio publicado"
      : base?.published === false
        ? "Sitio sin publicar"
        : null;

  const numbers: Array<{
    label: string;
    value: number | string;
    href: string;
  }> = [];
  if (arrivals !== null)
    numbers.push({
      label: "Llegan hoy",
      value: arrivals,
      href: `/dashboard/${hotelId}/reception?tab=llegadas`,
    });
  if (departures !== null)
    numbers.push({
      label: "Salen hoy",
      value: departures,
      href: `/dashboard/${hotelId}/reception?tab=salidas`,
    });
  if (pendingCount !== null)
    numbers.push({
      label: "Solicitudes pendientes",
      value: pendingCount,
      href: `/dashboard/${hotelId}/bookings?tab=pendientes`,
    });
  if (occupancyPct !== null)
    numbers.push({
      label: "Ocupación hoy",
      value: `${occupancyPct}%`,
      href: `/dashboard/${hotelId}/reception?tab=en-casa`,
    });

  const customDomain =
    domainRes && !(domainRes as { error?: unknown }).error
      ? (((domainRes as { data: Array<{ domain: string }> | null }).data ?? [])[0]?.domain ?? null)
      : null;
  const movementGroups = groupMovements(movements, today, access.timezone);

  const quickAccess: Array<{
    label: string;
    href: string;
    external?: boolean;
    primary?: boolean;
  }> = [];
  if (can(perms, "bookings", "create"))
    quickAccess.push({
      label: "Nueva reserva",
      href: `/dashboard/${hotelId}/bookings/new`,
      primary: true,
    });
  if (canBookings)
    quickAccess.push({ label: "Calendario", href: `/dashboard/${hotelId}/calendar` });
  if (base?.published === true) {
    quickAccess.push({
      label: "Ver mi sitio",
      href: `https://${customDomain ?? `${access.hotelSlug}.tuhotel.app`}`,
      external: true,
    });
  }
  if (can(perms, "website", "edit"))
    quickAccess.push({ label: "Editar mi sitio", href: `/dashboard/${hotelId}/website` });

  const cardClass =
    "rounded-[var(--ini-radius-card,18px)] border border-[var(--ini-line,#E4E4DF)] bg-[var(--ini-surface,#FFFFFF)] p-5 shadow-sm";
  const cardTitle =
    "ini-display text-lg leading-none font-extrabold text-[var(--ini-ink,#1C2624)]";

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} inicio-scope -mx-4 -mt-8 space-y-6 px-4 pt-3 pb-10 sm:-mx-6 sm:px-6`}
    >
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <header>
          <h1 className="ini-display text-[26px] leading-none font-extrabold text-[var(--ini-ink,#1C2624)] sm:text-3xl">
            Hola{firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="mt-1.5 text-[13px] text-[var(--ini-muted,#5C6663)]">
            {access.hotelName}
            {publishedText ? ` · ${publishedText}` : ""}
          </p>
        </header>

        {error && <Alert tone="error">{error}</Alert>}
        {ok && <Alert tone="ok">{ok}</Alert>}

        <ChecklistSection
          hotelId={hotelId}
          items={checklist.items}
          doneCount={checklist.doneCount}
          total={checklist.total}
          allDone={checklist.allDone}
        />

        {numbers.length > 0 && (
          <section aria-label="Números de hoy">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {numbers.map((n) => (
                <Link
                  key={n.label}
                  href={n.href}
                  className="flex min-h-11 flex-col justify-center rounded-[var(--ini-radius-card,18px)] border border-[var(--ini-line,#E4E4DF)] bg-[var(--ini-surface,#FFFFFF)] p-4 shadow-sm outline-none transition-all hover:border-brand-300 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                >
                  <span className="ini-display text-2xl leading-none font-extrabold text-[var(--ini-ink,#1C2624)]">
                    {n.value}
                  </span>
                  <span className="mt-1.5 text-[13px] text-[var(--ini-muted,#5C6663)]">
                    {n.label}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className={cardClass} aria-label="Accesos rápidos">
          <h2 className={cardTitle}>Accesos rápidos</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {quickAccess.map((a) => (
              <Link
                key={a.label}
                href={a.href}
                {...(a.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className={
                  a.primary
                    ? "inline-flex min-h-11 items-center rounded-[var(--ini-radius-btn,12px)] bg-[var(--ini-accent,#134E48)] px-4 text-sm font-bold text-white outline-none transition-colors hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                    : "inline-flex min-h-11 items-center rounded-[var(--ini-radius-btn,12px)] border border-[var(--ini-line,#E4E4DF)] bg-[var(--ini-surface,#FFFFFF)] px-4 text-sm font-bold text-[var(--ini-ink,#1C2624)] outline-none transition-colors hover:bg-stone-50 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                }
              >
                {a.label}
              </Link>
            ))}
          </div>
        </section>

        <section className={cardClass} aria-label="Últimos movimientos">
          <h2 className={cardTitle}>Últimos movimientos</h2>
          {movementGroups.length === 0 ? (
            <p className="mt-2 text-sm text-[var(--ini-muted,#5C6663)]">
              Todavía no hay movimientos para mostrar.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[var(--ini-line,#E4E4DF)]">
              {movementGroups.map((m) => (
                <li key={m.id}>
                  <Link
                    href={movementHref(hotelId, m.type)}
                    className="flex min-h-11 items-center justify-between gap-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold break-words text-[var(--ini-ink,#1C2624)]">
                        {m.title}
                      </span>
                      {m.body && (
                        <span className="block text-[13px] break-words text-[var(--ini-muted,#5C6663)]">
                          {m.body}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-xs text-[var(--ini-muted,#5C6663)]">
                      {m.timeLabel}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
