import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { formatMoney, titleCaseName } from "@/lib/format";
import { formatStayRange } from "@/lib/date-format";
import { can } from "@/lib/permissions";
import { findPossibleDuplicates } from "@/lib/guest-duplicate";
import { hotelToday } from "@/lib/hotel-today";
import { createClient } from "@/lib/supabase/server";
import { DuplicateGuestDialog } from "@/components/duplicate-guest-dialog";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { RoomNumber } from "@/components/ui/room-number";
import { StatCard } from "@/components/ui/stat-card";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";
import { SearchSelect } from "@/components/ui/search-select";

import { bricolage, inter } from "../reception/fonts";
import { createGuest, mergeGuest, updateGuest } from "./actions";
import { FusionSheet } from "./fusion-sheet";
import "./guests-tokens.css";

const inputClass =
  "mt-1 block min-h-[var(--gue-control-h,44px)] w-full rounded-[var(--gue-radius-btn,12px)] border border-[var(--gue-line,#E4E4DF)] bg-white px-3 text-sm text-[var(--gue-ink,#1C2624)] outline-none focus:border-[var(--gue-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";

function initialsOf(fullName: string | null | undefined): string {
  const parts = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "—";
  return (parts[0]![0]! + (parts[parts.length - 1]![0] ?? "")).toUpperCase();
}

type GuestRow = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  document: string | null;
  notes: string | null;
  preferences: string | null;
  do_not_contact: boolean | null;
};

type BookingHistoryRow = {
  id: string;
  code: string;
  check_in: string;
  check_out: string;
  status: string;
  origin: string;
  adults: number;
  children: number;
  total_cents: number;
  notes: string | null;
  booking_rooms: Array<{
    room_id: string;
    rooms: { code: string } | { code: string }[] | null;
  }>;
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Solicitud pendiente",
  confirmed: "Confirmada",
  checked_in: "En casa",
  checked_out: "Finalizada",
  cancelled: "Cancelada",
  expired: "Vencida",
  no_show: "No se presentó",
};

function statusTone(status: string): "neutral" | "success" | "warning" | "danger" | "info" {
  if (status === "checked_in" || status === "checked_out") return "success";
  if (status === "pending") return "warning";
  if (status === "cancelled" || status === "expired" || status === "no_show") return "danger";
  if (status === "confirmed") return "info";
  return "neutral";
}

const ORIGIN_LABEL: Record<string, string> = {
  phone: "Teléfono",
  whatsapp: "WhatsApp",
  walk_in: "Sin reserva",
  web: "Web",
  email: "Email",
  ota: "OTA",
};

function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  return y && m && d ? `${d}/${m}/${y}` : isoDate;
}

function nightsBetween(checkIn: string, checkOut: string): number {
  const ms = Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 86400000)) : 0;
}

function pesos(cents: number): string {
  return formatMoney(cents);
}

function roomCodes(booking: BookingHistoryRow): string {
  const codes: string[] = [];
  for (const line of booking.booking_rooms ?? []) {
    const room = Array.isArray(line.rooms) ? line.rooms[0] : line.rooms;
    if (room?.code) codes.push(room.code);
  }
  return codes.join(", ") || "—";
}

export default async function GuestsPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{
    error?: string;
    ok?: string;
    edit?: string;
    guest?: string;
    tab?: string;
    q?: string;
    page?: string;
    nuevo?: string;
    dup?: string;
    dupName?: string;
    dupEmail?: string;
    dupPhone?: string;
    dupDocument?: string;
    dupNotes?: string;
    dupPreferences?: string;
  }>;
}) {
  const { hotelId } = await params;
  const guestParams = await searchParams;
  const {
    error,
    ok,
    edit,
    guest,
    tab,
    q,
    nuevo,
    dup,
    dupName,
    dupEmail,
    dupPhone,
    dupDocument,
    dupNotes,
    dupPreferences,
  } = guestParams;

  const hotel = await requirePermission(hotelId, "guests", "view");
  const canCreate = can(hotel.permissions, "guests", "create");
  const canEdit = can(hotel.permissions, "guests", "edit");
  const canViewBookings = can(hotel.permissions, "bookings", "view");
  const base = `/dashboard/${hotelId}/guests`;

  const supabase = await createClient();

  // Listado con búsqueda y paginación en el servidor.
  const pagination = parsePagination(guestParams, 25);
  const safeQ = sanitizeIlike(q ?? "");
  const applyGuestFilter = <T extends object>(query: T): T => {
    let next = query as unknown as {
      eq: (c: string, v: string) => typeof next;
      or: (f: string) => typeof next;
    };
    next = next.eq("hotel_id", hotelId);
    if (safeQ) {
      next = next.or(
        `full_name.ilike.%${safeQ}%,email.ilike.%${safeQ}%,phone.ilike.%${safeQ}%,document.ilike.%${safeQ}%`,
      );
    }
    return next as T;
  };

  const { count: totalGuests } = await applyGuestFilter(
    supabase.from("guests").select("id", { count: "exact", head: true }),
  );
  const total = totalGuests ?? 0;

  const { data } = await applyGuestFilter(
    supabase
      .from("guests")
      .select("id, full_name, email, phone, document, notes, preferences, do_not_contact"),
  )
    .order("full_name", { ascending: true })
    .range(pagination.from, pagination.to - 1);

  const guests = (data ?? []) as unknown as GuestRow[];

  // Expediente/edición fuera de la página actual: traer esa fila puntual.
  const wantedId = guest ?? edit;
  if (wantedId && !guests.some((g) => g.id === wantedId)) {
    const { data: one } = await supabase
      .from("guests")
      .select("id, full_name, email, phone, document, notes, preferences, do_not_contact")
      .eq("hotel_id", hotelId)
      .eq("id", wantedId)
      .maybeSingle();
    if (one) guests.push(one as unknown as GuestRow);
  }

  // Opciones completas para el buscador de fusión (nombres/contacto, sin paginar).
  const { data: mergeData } = await supabase
    .from("guests")
    .select("id, full_name, email, phone, document")
    .eq("hotel_id", hotelId)
    .order("full_name", { ascending: true });
  const mergeGuests = (mergeData ?? []) as unknown as GuestRow[];
  const editing = edit ? guests.find((g) => g.id === edit) : undefined;
  const selected = guest ? guests.find((g) => g.id === guest) : undefined;
  const activeTab = tab === "historial" ? "historial" : "datos";

  // ---------------------------------------------------------------------------
  // Expediente del huésped: Datos | Historial de estadías (pestañas separadas)
  // ---------------------------------------------------------------------------
  if (selected) {
    const today = hotelToday(hotel.timezone);
    let history: BookingHistoryRow[] = [];
    if (canViewBookings) {
      const { data: bookingsData } = await supabase
        .from("bookings")
        .select(
          "id, code, check_in, check_out, status, origin, adults, children, total_cents, notes, booking_rooms(room_id, rooms(code))",
        )
        .eq("hotel_id", hotelId)
        .eq("guest_id", selected.id)
        .order("check_in", { ascending: false });
      history = (bookingsData ?? []) as unknown as BookingHistoryRow[];
    }

    const countable = history.filter(
      (b) => b.status !== "cancelled" && b.status !== "expired",
    );
    const totalNights = countable.reduce(
      (acc, b) => acc + nightsBetween(b.check_in, b.check_out),
      0,
    );
    const pastCheckouts = countable
      .map((b) => b.check_out)
      .filter((d) => d <= today)
      .sort();
    const lastVisit = pastCheckouts[pastCheckouts.length - 1] ?? null;
    const upcoming = countable
      .filter(
        (b) =>
          b.check_in >= today &&
          ["pending", "confirmed", "checked_in"].includes(b.status),
      )
      .map((b) => b.check_in)
      .sort()[0];

    const others = mergeGuests.filter((g) => g.id !== selected.id);

    const fichaScopeClass = `${inter.variable} ${bricolage.variable} guests-scope -mx-4 -mt-8 space-y-4 px-4 pt-3 pb-10 sm:-mx-6 sm:px-6`;
    const fichaCardClass =
      "rounded-[var(--gue-radius-card,18px)] border border-[var(--gue-line,#E4E4DF)] bg-[var(--gue-surface,#FFFFFF)] p-4 shadow-sm sm:p-5";

    return (
      <div className={fichaScopeClass}>
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <Link
              href={base}
              aria-label="Volver a la lista de huéspedes"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--gue-radius-btn,12px)] border border-[var(--gue-line,#E4E4DF)] bg-[var(--gue-surface,#FFFFFF)] text-[var(--gue-ink,#1C2624)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m15 6-6 6 6 6" />
              </svg>
            </Link>
            <div className="min-w-0">
              <h1 className="gue-display truncate text-2xl font-extrabold text-[var(--gue-ink,#1C2624)] sm:text-3xl">
                {selected.full_name}
              </h1>
              <p className="mt-0.5 truncate text-[13px] text-[var(--gue-muted,#5C6663)]">
                {[selected.email, selected.phone, selected.document]
                  .filter(Boolean)
                  .join(" · ") || "Expediente del huésped"}
              </p>
            </div>
          </div>
          <Link
            href={base}
            className={`${buttonClass("accentOutline", "touch")} hidden shrink-0 sm:inline-flex`}
          >
            Volver a Huéspedes
          </Link>
        </header>

        {error && <Alert tone="error">{error}</Alert>}
        {ok && <Alert tone="ok">{ok}</Alert>}

        {/* Pestañas segmentadas solo en celular (en computadora Datos y Estadías se ven juntos) */}
        <nav aria-label="Secciones del huésped" className="flex rounded-full border border-[var(--gue-line,#E4E4DF)] bg-[var(--gue-surface,#FFFFFF)] p-1 sm:hidden">
          <Link
            href={`${base}?guest=${selected.id}&tab=datos`}
            aria-current={activeTab === "datos" ? "page" : undefined}
            className={`flex min-h-[var(--gue-control-h,44px)] flex-1 items-center justify-center rounded-full px-3 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
              activeTab === "datos"
                ? "bg-[var(--gue-accent-soft,#E7EFED)] text-[var(--gue-accent,#134E48)]"
                : "text-[var(--gue-muted,#5C6663)]"
            }`}
          >
            Datos
          </Link>
          <Link
            href={`${base}?guest=${selected.id}&tab=historial`}
            aria-current={activeTab === "historial" ? "page" : undefined}
            aria-label="Historial de estadías"
            className={`flex min-h-[var(--gue-control-h,44px)] flex-1 items-center justify-center rounded-full px-3 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
              activeTab === "historial"
                ? "bg-[var(--gue-accent-soft,#E7EFED)] text-[var(--gue-accent,#134E48)]"
                : "text-[var(--gue-muted,#5C6663)]"
            }`}
          >
            Estadías
          </Link>
        </nav>

        <div className="grid items-start gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
          <div className={activeTab === "historial" ? "hidden space-y-4 lg:block" : "space-y-4"}>
            {canEdit ? (
              <form
                action={updateGuest}
                className={`${fichaCardClass} grid gap-3`}
              >
                <h2 className="gue-display text-lg font-extrabold text-[var(--gue-ink,#1C2624)]">
                  Datos
                </h2>
                <input type="hidden" name="hotelId" value={hotelId} />
                <input type="hidden" name="guestId" value={selected.id} />
                <input type="hidden" name="returnTo" value="expediente" />
                <Field label="Nombre completo" required>
                  <input name="fullName" required defaultValue={selected.full_name} className={inputClass} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Email">
                    <input name="email" type="email" defaultValue={selected.email ?? ""} className={inputClass} />
                  </Field>
                  <Field label="Teléfono">
                    <input name="phone" defaultValue={selected.phone ?? ""} className={inputClass} />
                  </Field>
                </div>
                <Field label="Documento (DNI/pasaporte)">
                  <input name="document" defaultValue={selected.document ?? ""} className={inputClass} />
                </Field>
                <Field label="Notas">
                  <textarea name="notes" rows={2} defaultValue={selected.notes ?? ""} className={inputClass} />
                </Field>
                <Field label="Preferencias">
                  <input name="preferences" defaultValue={selected.preferences ?? ""} className={inputClass} />
                </Field>
                <label className="flex items-start gap-2 text-sm text-stone-700">
                  <input
                    type="checkbox"
                    name="doNotContact"
                    value="1"
                    defaultChecked={selected.do_not_contact ?? false}
                    className="mt-0.5 accent-stone-900"
                  />
                  <span>
                    No contactar
                    <span className="mt-0.5 block text-xs text-stone-500">
                      No se le pedirá reseña ni se lo contactará por mensajes.
                    </span>
                  </span>
                </label>
                <button type="submit" className={`${buttonClass("primary", "touch")} w-full`}>
                  Guardar cambios
                </button>
              </form>
            ) : (
              <div className={`${fichaCardClass} space-y-2 text-sm`}>
                <h2 className="gue-display text-lg font-extrabold text-[var(--gue-ink,#1C2624)]">Datos</h2>
                <p><span className="text-stone-500">Email:</span> {selected.email ?? "—"}</p>
                <p><span className="text-stone-500">Teléfono:</span> {selected.phone ?? "—"}</p>
                <p><span className="text-stone-500">Documento:</span> {selected.document ?? "—"}</p>
                <p><span className="text-stone-500">Notas:</span> {selected.notes ?? "—"}</p>
                <p><span className="text-stone-500">Preferencias:</span> {selected.preferences ?? "—"}</p>
                <p><span className="text-stone-500">No contactar:</span> {selected.do_not_contact ? "Sí" : "No"}</p>
              </div>
            )}

            {canEdit && others.length > 0 && (
              <FusionSheet primaryName={titleCaseName(selected.full_name) || selected.full_name}>
                <form action={mergeGuest} className="grid gap-3">
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <input type="hidden" name="primaryGuestId" value={selected.id} />
                  <Field label="Ficha duplicada a fusionar">
                    <SearchSelect
                      name="duplicateGuestId"
                      required
                      placeholder="Buscá por nombre, email o documento…"
                      aria-label="Ficha duplicada a fusionar"
                      options={others.map((g) => ({
                        value: g.id,
                        label: g.full_name,
                        description:
                          [g.email, g.phone, g.document].filter(Boolean).join(" · ") ||
                          undefined,
                        keywords: `${g.full_name} ${g.email ?? ""} ${g.phone ?? ""} ${g.document ?? ""}`,
                      }))}
                    />
                  </Field>
                  <p className="rounded-[var(--gue-radius-btn,12px)] bg-[#FDE4DC] px-3 py-2 text-sm font-medium text-[#8A2414]">
                    No se puede deshacer.
                  </p>
                  <button
                    type="submit"
                    className="flex min-h-[var(--gue-primary-h,56px)] w-full items-center justify-center rounded-[var(--gue-radius-btn-lg,16px)] bg-red-800 px-4 text-base font-bold text-white shadow-sm outline-none hover:bg-red-700 focus-visible:ring-2 focus-visible:ring-red-600/40"
                  >
                    Fusionar en esta ficha
                  </button>
                </form>
              </FusionSheet>
            )}
          </div>
          <div className={activeTab === "historial" ? "space-y-4" : "hidden space-y-4 lg:block"}>
            {!canViewBookings ? (
              <Alert tone="warning">
                Tu usuario puede ver huéspedes, pero no tiene permiso para ver las
                reservas. Pedile a un administrador el permiso de Reservas para
                revisar el historial de estadías.
              </Alert>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <StatCard label="Estadías registradas" value={String(countable.length)} />
                  <StatCard label="Noches" value={String(totalNights)} />
                  <StatCard
                    label="Última visita"
                    value={lastVisit ? formatDate(lastVisit) : "—"}
                    hint={lastVisit ? "Fin de la estadía más reciente" : undefined}
                  />
                  <StatCard
                    label="Próxima llegada"
                    value={upcoming ? formatDate(upcoming) : "—"}
                    hint={upcoming ? "Reserva pendiente o confirmada" : undefined}
                  />
                </div>

                {history.length === 0 ? (
                  <EmptyState
                    title="Todavía no tiene estadías"
                    description="Cuando este huésped tenga reservas en el hotel, van a aparecer acá ordenadas de la más reciente a la más antigua."
                  />
                ) : (
                  <ul className="space-y-3">
                    {history.map((b) => (
                      <li
                        key={b.id}
                        className="flex items-center gap-3 rounded-[var(--gue-radius-card,18px)] border border-[var(--gue-line,#E4E4DF)] bg-[var(--gue-surface,#FFFFFF)] p-3 shadow-sm"
                      >
                        <RoomNumber label={roomCodes(b)} />
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-[var(--gue-ink,#1C2624)]">
                            {formatStayRange(b.check_in, b.check_out)}
                          </p>
                          <p className="text-[13px] text-[var(--gue-muted,#5C6663)]">
                            <Link
                              href={`/dashboard/${hotelId}/bookings`}
                              className="font-medium text-[var(--gue-accent,#134E48)] underline-offset-2 hover:underline"
                            >
                              {b.code}
                            </Link>{" "}
                            · {nightsBetween(b.check_in, b.check_out)}{" "}
                            {nightsBetween(b.check_in, b.check_out) === 1 ? "noche" : "noches"} ·{" "}
                            {b.adults} {b.adults === 1 ? "adulto" : "adultos"}
                            {b.children > 0
                              ? ` · ${b.children} ${b.children === 1 ? "menor" : "menores"}`
                              : ""}{" "}
                            · {ORIGIN_LABEL[b.origin] ?? b.origin}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-bold tabular-nums text-[var(--gue-ink,#1C2624)]">
                            {pesos(b.total_cents)}
                          </p>
                          <Badge tone={statusTone(b.status)} solid={b.status === "confirmed"}>
                            {STATUS_LABEL[b.status] ?? b.status}
                          </Badge>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Lista de huéspedes (+ alta / edición rápida)
  // ---------------------------------------------------------------------------
  const visitsByGuest = new Map<string, number>();
  if (canViewBookings) {
    const { data: bookingsData } = await supabase
      .from("bookings")
      .select("guest_id, status")
      .eq("hotel_id", hotelId)
      .not("guest_id", "is", null);
    for (const row of (bookingsData ?? []) as Array<{
      guest_id: string | null;
      status: string;
    }>) {
      if (!row.guest_id) continue;
      if (row.status === "cancelled" || row.status === "expired") continue;
      visitsByGuest.set(row.guest_id, (visitsByGuest.get(row.guest_id) ?? 0) + 1);
    }
  }

  // Pop-up de posible duplicado al dar de alta (mismo nombre/teléfono, otro email).
  const dupIds = (dup ?? "").split(",").filter(Boolean);
  let duplicateCandidates: Awaited<ReturnType<typeof findPossibleDuplicates>> = [];
  if (dupIds.length > 0) {
    const found = await findPossibleDuplicates(supabase, hotelId, {
      fullName: dupName ?? "",
      email: dupEmail ?? "",
      phone: dupPhone ?? "",
    });
    duplicateCandidates = found.filter((c) => dupIds.includes(c.id));
  }
  const dupPreserved: Record<string, string> = {
    fullName: dupName ?? "",
    email: dupEmail ?? "",
    phone: dupPhone ?? "",
    document: dupDocument ?? "",
    notes: dupNotes ?? "",
    preferences: dupPreferences ?? "",
  };

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} guests-scope -mx-4 -mt-8 space-y-4 px-4 pt-3 pb-10 sm:-mx-6 sm:px-6`}
    >
      <header>
        <h1 className="gue-display text-[26px] leading-none font-extrabold text-[var(--gue-ink,#1C2624)] sm:text-3xl">
          Huéspedes
        </h1>
        <p className="mt-1.5 text-[13px] text-[var(--gue-muted,#5C6663)]">{total} huéspedes</p>
      </header>

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}
      {guest && !selected && (
        <Alert tone="warning">
          No se encontró ese huésped en este hotel. Puede haber sido fusionado en
          otra ficha.
        </Alert>
      )}

      <ListToolbar
        params={guestParams}
        total={total}
        page={pagination.page}
        totalPages={totalPagesFor(total, pagination.pageSize)}
        searchPlaceholder="Nombre, email, teléfono o documento"
      />

      {canCreate && (
        <details
          open={Boolean(editing || nuevo || dup)}
          className="relative"
        >
          <summary
            className={`cursor-pointer list-none gap-2 ${buttonClass("primary", "touch")} [&::-webkit-details-marker]:hidden`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true" className="shrink-0">
              <path d="M12 5v14M5 12h14" />
            </svg>
            {editing ? "Editar huésped" : "Nuevo huésped"}
          </summary>
          <form
            action={editing ? updateGuest : createGuest}
            className="fixed inset-x-0 bottom-0 z-40 grid max-h-[92dvh] gap-3 overflow-y-auto rounded-t-[24px] border border-[var(--gue-line,#E4E4DF)] bg-[var(--gue-surface,#FFFFFF)] p-5 shadow-2xl sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[min(440px,92vw)] sm:rounded-[24px]"
          >
            <input type="hidden" name="hotelId" value={hotelId} />
            {editing && <input type="hidden" name="guestId" value={editing.id} />}
            <Field label="Nombre completo" required>
              <input name="fullName" placeholder="Nombre completo" required defaultValue={editing?.full_name ?? dupName ?? ""} className={inputClass} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Email">
                <input name="email" type="email" placeholder="Email" defaultValue={editing?.email ?? dupEmail ?? ""} className={inputClass} />
              </Field>
              <Field label="Teléfono">
                <input name="phone" placeholder="Teléfono" defaultValue={editing?.phone ?? dupPhone ?? ""} className={inputClass} />
              </Field>
            </div>
            <Field label="Documento (DNI/pasaporte)">
              <input name="document" placeholder="Documento (DNI/pasaporte)" defaultValue={editing?.document ?? dupDocument ?? ""} className={inputClass} />
            </Field>
            <Field label="Notas">
              <textarea name="notes" placeholder="Notas" rows={2} defaultValue={editing?.notes ?? dupNotes ?? ""} className={inputClass} />
            </Field>
            <Field label="Preferencias">
              <input name="preferences" placeholder="Preferencias" defaultValue={editing?.preferences ?? dupPreferences ?? ""} className={inputClass} />
            </Field>
            <label className="flex items-start gap-2 text-sm text-stone-700">
              <input
                type="checkbox"
                name="doNotContact"
                value="1"
                defaultChecked={editing?.do_not_contact ?? false}
                className="mt-0.5 accent-stone-900"
              />
              <span>
                No contactar
                <span className="mt-0.5 block text-xs text-stone-500">
                  No se le pedirá reseña ni se lo contactará por mensajes.
                </span>
              </span>
            </label>
            <button
              type="submit"
              className={`${buttonClass("primary", "touch")} w-full`}
            >
              {editing ? "Guardar cambios" : "Crear huésped"}
            </button>
            {editing && (
              <Link href={base} className="text-center text-xs text-stone-500 hover:underline">
                Cancelar edición
              </Link>
            )}
          </form>
        </details>
      )}

      <section>
        <h2 className="sr-only">Huéspedes ({total})</h2>
        {guests.length === 0 ? (
          <EmptyState
            title={q ? "Sin coincidencias" : "Todavía no hay huéspedes"}
            description={
              q
                ? "Probá con otro texto o limpiá la búsqueda."
                : "Creá el primero con el formulario de arriba."
            }
          />
        ) : (
          <ul className="space-y-3 sm:space-y-0 sm:divide-y sm:divide-[var(--gue-line,#E4E4DF)] sm:overflow-hidden sm:rounded-[var(--gue-radius-card,18px)] sm:border sm:border-[var(--gue-line,#E4E4DF)] sm:bg-[var(--gue-surface,#FFFFFF)] sm:shadow-sm">
            <li
              aria-hidden="true"
              className="hidden grid-cols-[56px_minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_24px] items-center gap-3 border-b border-[var(--gue-line,#E4E4DF)] px-4 py-2.5 text-[11px] font-bold tracking-wider text-[var(--gue-muted,#5C6663)] uppercase sm:grid"
            >
              <span />
              <span>Huésped</span>
              <span>Contacto</span>
              {canViewBookings ? <span>Visitas</span> : <span />}
              <span />
            </li>
            {guests.map((g) => {
              const visits = visitsByGuest.get(g.id) ?? 0;
              const visitsText = canViewBookings
                ? visits === 0
                  ? "Sin visitas"
                  : `${visits} ${visits === 1 ? "visita" : "visitas"}`
                : null;
              return (
                <li key={g.id}>
                  <Link
                    href={`${base}?guest=${g.id}&tab=datos`}
                    className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-[var(--gue-radius-card,18px)] border border-[var(--gue-line,#E4E4DF)] bg-[var(--gue-surface,#FFFFFF)] p-3 shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 sm:grid-cols-[56px_minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_24px] sm:rounded-none sm:border-0 sm:p-4 sm:shadow-none"
                  >
                    <span
                      aria-hidden="true"
                      className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[var(--gue-accent-soft,#E7EFED)] text-sm font-extrabold text-[var(--gue-accent,#134E48)]"
                    >
                      {initialsOf(g.full_name)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-bold text-[var(--gue-ink,#1C2624)]">
                        {titleCaseName(g.full_name)}
                      </span>
                      <span className="block truncate text-[13px] text-[var(--gue-muted,#5C6663)] sm:hidden">
                        {g.phone || g.email || "Sin datos de contacto"}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-2">
                        {visitsText && (
                          <span className="text-[13px] font-bold text-[var(--gue-accent,#134E48)] sm:hidden">
                            {visitsText}
                          </span>
                        )}
                        {g.do_not_contact && (
                          <span className="inline-flex items-center rounded-full bg-[#FDE4DC] px-2.5 py-0.5 text-[11px] font-bold text-[#8A2414]">
                            No contactar
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="hidden min-w-0 sm:block">
                      <span className="block truncate text-sm text-[var(--gue-ink,#1C2624)]">
                        {g.email || "Sin email"}
                      </span>
                      <span className="block truncate text-[13px] text-[var(--gue-muted,#5C6663)]">
                        {g.phone || "Sin teléfono"}
                      </span>
                    </span>
                    {canViewBookings ? (
                      <span className="hidden font-bold text-[var(--gue-ink,#1C2624)] sm:block">
                        {visitsText}
                      </span>
                    ) : (
                      <span className="hidden sm:block" />
                    )}
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-[var(--gue-muted,#5C6663)]">
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {duplicateCandidates.length > 0 && (
        <DuplicateGuestDialog
          candidates={duplicateCandidates.map((c) => ({
            ...c,
            visits: canViewBookings ? visitsByGuest.get(c.id) ?? 0 : null,
          }))}
          cancelHref={`${base}?${new URLSearchParams({ nuevo: "1", dupName: dupPreserved.fullName, dupEmail: dupPreserved.email, dupPhone: dupPreserved.phone, dupDocument: dupPreserved.document, dupNotes: dupPreserved.notes, dupPreferences: dupPreserved.preferences }).toString()}`}
          actionsForCandidate={(candidate) => (
            <Link
              href={`${base}?guest=${candidate.id}&tab=datos`}
              className={`${buttonClass("primary", "md")} w-full`}
            >
              Ver ficha existente
            </Link>
          )}
          footer={
            <form action={createGuest}>
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="forceNewGuest" value="1" />
              {Object.entries(dupPreserved).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              <button
                type="submit"
                className={`${buttonClass("secondary", "md")} w-full`}
              >
                Crear huésped nuevo de todos modos
              </button>
            </form>
          }
        />
      )}
    </div>
  );
}
