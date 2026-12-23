import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { hotelToday } from "@/lib/hotel-today";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { ActionBar } from "@/components/ui/action-bar";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";
import { SearchSelect } from "@/components/ui/search-select";

import { bricolage, inter } from "../reception/fonts";
import { createShiftNote, resolveShiftNote } from "./actions";
import "./novedades-tokens.css";

const inputClass =
  "mt-1 block min-h-[var(--nov-control-h,44px)] w-full rounded-[var(--nov-radius-btn,12px)] border border-[var(--nov-line,#E4E4DF)] bg-white px-3 py-2 text-sm text-[var(--nov-ink,#1C2624)] outline-none focus:border-[var(--nov-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";

type ShiftNote = {
  id: string;
  body: string;
  room_id: string | null;
  booking_id: string | null;
  priority: string;
  created_by: string | null;
  created_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
};

function formatWhen(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: timezone,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export default async function ShiftNotesPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{
    error?: string;
    ok?: string;
    day?: string;
    q?: string;
    from?: string;
    to?: string;
    page?: string;
    nueva?: string;
  }>;
}) {
  const { hotelId } = await params;
  const notesParams = await searchParams;
  const { error, ok } = notesParams;
  const pagination = parsePagination(notesParams, 25);

  const hotel = await requirePermission(hotelId, "notes", "view");
  const canCreate = can(hotel.permissions, "notes", "create");
  const canResolve = can(hotel.permissions, "notes", "resolve");

  const supabase = await createClient();

  const safeQ = sanitizeIlike(notesParams.q ?? "");
  let notesQuery = supabase
    .from("shift_notes")
    .select(
      "id, body, room_id, booking_id, priority, created_by, created_at, resolved_at, resolved_by",
    )
    .eq("hotel_id", hotelId);
  if (safeQ) notesQuery = notesQuery.ilike("body", `%${safeQ}%`);
  const { data: notesData } = await notesQuery
    .order("created_at", { ascending: false })
    .limit(1000);
  const allNotes = (notesData ?? []) as unknown as ShiftNote[];

  const fromDay = /^\d{4}-\d{2}-\d{2}$/.test(notesParams.from ?? "")
    ? (notesParams.from as string)
    : null;
  const toDay = /^\d{4}-\d{2}-\d{2}$/.test(notesParams.to ?? "")
    ? (notesParams.to as string)
    : null;
  const filteredNotes = allNotes.filter((n) => {
    const dayOf = hotelToday(hotel.timezone, new Date(n.created_at));
    // `day` se mantiene por compatibilidad con enlaces viejos (un solo día).
    if (notesParams.day?.trim()) return dayOf === notesParams.day.trim();
    if (fromDay && dayOf < fromDay) return false;
    if (toDay && dayOf > toDay) return false;
    return true;
  });
  const sortedNotes = [...filteredNotes].sort((a, b) => {
    const aPending = a.resolved_at ? 1 : 0;
    const bPending = b.resolved_at ? 1 : 0;
    if (aPending !== bPending) return aPending - bPending;
    if (!aPending && a.priority !== b.priority) {
      return a.priority === "important" ? -1 : 1;
    }
    return b.created_at.localeCompare(a.created_at);
  });
  const totalNotes = sortedNotes.length;
  const notes = sortedNotes.slice(pagination.from, pagination.to);

  const { count: pendingCountData } = await supabase
    .from("shift_notes")
    .select("id", { count: "exact", head: true })
    .eq("hotel_id", hotelId)
    .is("resolved_at", null);
  const pendingCount = pendingCountData ?? 0;

  // Nombres de autor/resolutor, habitaciones y reservas para mostrar.
  const userIds = Array.from(
    new Set(
      allNotes.flatMap((n) =>
        [n.created_by, n.resolved_by].filter((x): x is string => !!x),
      ),
    ),
  );
  const nameByUser = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", userIds);
    for (const p of (profiles ?? []) as Array<{ id: string; full_name: string }>) {
      nameByUser.set(p.id, p.full_name);
    }
  }

  const { data: roomsData } = await supabase
    .from("rooms")
    .select("id, code")
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .order("sort_order", { ascending: true });
  const rooms = (roomsData ?? []) as Array<{ id: string; code: string }>;
  const roomCodeById = new Map(rooms.map((r) => [r.id, r.code]));

  const { data: bookingsData } = await supabase
    .from("bookings")
    .select("id, code, guests(full_name)")
    .eq("hotel_id", hotelId)
    .in("status", ["confirmed", "checked_in"])
    .order("check_in", { ascending: true })
    .limit(50);
  type BookingOpt = {
    id: string;
    code: string;
    guests: { full_name: string } | { full_name: string }[] | null;
  };
  const bookingOptions = (bookingsData ?? []) as unknown as BookingOpt[];
  const bookingCodeById = new Map(bookingOptions.map((b) => [b.id, b.code]));
  const bookingGuestName = (b: BookingOpt) => {
    const g = Array.isArray(b.guests) ? b.guests[0] : b.guests;
    return g?.full_name ?? "";
  };
  // Corrección LEEME: las novedades ligadas a reservas ya terminadas (fuera
  // de la consulta de opciones) mostraban «Reserva» en vez del código.
  const bookingInfoById = new Map<string, { code: string; guestName: string }>(
    bookingOptions.map((b) => [b.id, { code: b.code, guestName: bookingGuestName(b) }]),
  );
  const missingBookingIds = Array.from(
    new Set(
      allNotes
        .map((n) => n.booking_id)
        .filter((id): id is string => !!id && !bookingInfoById.has(id)),
    ),
  );
  if (missingBookingIds.length > 0) {
    const { data: extraBookings } = await supabase
      .from("bookings")
      .select("id, code, guests(full_name)")
      .eq("hotel_id", hotelId)
      .in("id", missingBookingIds);
    for (const b of (extraBookings ?? []) as unknown as BookingOpt[]) {
      bookingInfoById.set(b.id, { code: b.code, guestName: bookingGuestName(b) });
      bookingCodeById.set(b.id, b.code);
    }
  }
  const nuevaMobile = notesParams.nueva === "1";
  const nuevaParams = new URLSearchParams();
  for (const [key, value] of Object.entries(notesParams)) {
    if (value) nuevaParams.set(key, Array.isArray(value) ? value[0] : value);
  }
  nuevaParams.set("nueva", "1");
  nuevaParams.delete("page");
  const nuevaHref = `/dashboard/${hotelId}/novedades?${nuevaParams.toString()}`;
  const pendingSlice = notes.filter((n) => !n.resolved_at);
  const resolvedSlice = notes.filter((n) => n.resolved_at);
  const pendingTotal = filteredNotes.filter((n) => !n.resolved_at).length;
  const resolvedTotal = filteredNotes.length - pendingTotal;

  const renderNote = (note: ShiftNote) => {
    const bookingInfo = note.booking_id ? bookingInfoById.get(note.booking_id) : undefined;
    return (
      <li
        key={note.id}
        className={`relative overflow-hidden rounded-[var(--nov-radius-card,18px)] border border-[var(--nov-line,#E4E4DF)] bg-[var(--nov-surface,#FFFFFF)] p-4 shadow-sm ${note.resolved_at ? "opacity-70" : ""}`}
      >
        <span
          aria-hidden="true"
          className={`absolute top-0 bottom-0 left-0 w-1.5 ${
            note.resolved_at
              ? "bg-stone-300"
              : note.priority === "important"
                ? "bg-red-700"
                : "bg-amber-500"
          }`}
        />
        <div className="flex flex-col gap-3 pl-2 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-1.5">
              {note.priority === "important" && !note.resolved_at && (
                <span className="rounded-full bg-[#FDE4DC] px-2.5 py-0.5 text-[11px] font-bold text-[#8A2414]">
                  Importante
                </span>
              )}
              {note.room_id && (
                <span className="rounded-full bg-[var(--nov-accent-soft,#E7EFED)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--nov-accent,#134E48)]">
                  Hab. {roomCodeById.get(note.room_id) ?? "?"}
                </span>
              )}
              {bookingInfo && (
                <span className="rounded-full bg-[var(--nov-accent-soft,#E7EFED)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--nov-accent,#134E48)]">
                  {bookingInfo.code}
                  {bookingInfo.guestName ? ` · ${bookingInfo.guestName}` : ""}
                </span>
              )}
            </p>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-[var(--nov-ink,#1C2624)]">
              {note.body}
            </p>
            <p className="mt-1 text-xs text-[var(--nov-muted,#5C6663)]">
              <span className="font-mono tabular-nums">
                {formatWhen(note.created_at, hotel.timezone)}
              </span>{" "}
              · {note.created_by ? (nameByUser.get(note.created_by) ?? "Usuario") : "—"}
            </p>
            {note.resolved_at && (
              <p className="mt-0.5 text-xs font-bold text-[var(--nov-accent,#134E48)]">
                ✓ Resuelta {formatWhen(note.resolved_at, hotel.timezone)}
                {note.resolved_by ? ` por ${nameByUser.get(note.resolved_by) ?? "—"}` : ""}
              </p>
            )}
          </div>
          {!note.resolved_at && canResolve && (
            <form action={resolveShiftNote} className="shrink-0 sm:self-center">
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="noteId" value={note.id} />
              {notesParams.from && <input type="hidden" name="from" value={notesParams.from} />}
              {notesParams.to && <input type="hidden" name="to" value={notesParams.to} />}
              {notesParams.day && <input type="hidden" name="day" value={notesParams.day} />}
              <button
                type="submit"
                className="flex min-h-[var(--nov-control-h,44px)] w-full items-center justify-center rounded-full border border-[var(--nov-accent,#134E48)] bg-white px-4 font-semibold text-[var(--nov-accent,#134E48)] outline-none transition-colors hover:bg-[var(--nov-accent-soft,#E7EFED)] focus-visible:ring-2 focus-visible:ring-brand-600/40 sm:w-auto"
              >
                Marcar resuelta
              </button>
            </form>
          )}
        </div>
      </li>
    );
  };

  const scopeClass = `${inter.variable} ${bricolage.variable} novedades-scope -mx-4 -mt-8 space-y-4 px-4 pt-3 pb-28 sm:-mx-6 sm:px-6 sm:pb-10`;
  const cardClass =
    "rounded-[var(--nov-radius-card,18px)] border border-[var(--nov-line,#E4E4DF)] bg-[var(--nov-surface,#FFFFFF)] p-4 shadow-sm sm:p-5";

  return (
    <div className={scopeClass}>
      <header>
        <h1 className="nov-display text-[26px] leading-none font-extrabold text-[var(--nov-ink,#1C2624)] sm:text-3xl">
          {nuevaMobile ? "Nueva novedad" : "Novedades"}
        </h1>
        <p className="mt-1.5 text-[13px] text-[var(--nov-muted,#5C6663)]">
          {nuevaMobile
            ? "La ve todo el que tiene Novedades"
            : `Libro de novedades entre turnos · ${pendingCount} pendiente${pendingCount === 1 ? "" : "s"}`}
        </p>
      </header>

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">

      {canCreate && (
        <form
          action={createShiftNote}
          className={`${cardClass} grid gap-3 lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1 ${nuevaMobile ? "block" : "hidden lg:block"}`}
        >
          <div className="flex items-center gap-3">
            <Link
              href={`/dashboard/${hotelId}/novedades`}
              aria-label="Volver a Novedades"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--nov-radius-btn,12px)] border border-[var(--nov-line,#E4E4DF)] bg-[var(--nov-surface,#FFFFFF)] text-[var(--nov-ink,#1C2624)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 sm:hidden"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m15 6-6 6 6 6" />
              </svg>
            </Link>
            <h2 className="nov-display text-xl font-extrabold text-[var(--nov-ink,#1C2624)]">
              Nueva novedad
            </h2>
          </div>
          <input type="hidden" name="hotelId" value={hotelId} />
          <Field label="Qué pasó / qué queda pendiente" required>
            <textarea
              name="body"
              required
              rows={3}
              placeholder="Ej. La 104 quedó sin toallas; reponer y avisar a recepción."
              className={inputClass}
            />
          </Field>
          <div>
            <p className="text-sm font-medium text-stone-700">Prioridad</p>
            <div
              role="radiogroup"
              aria-label="Prioridad"
              className="mt-1 flex rounded-full border border-[var(--nov-line,#E4E4DF)] bg-[var(--nov-surface,#FFFFFF)] p-1"
            >
              <label className="relative flex min-h-[var(--nov-control-h,44px)] flex-1 cursor-pointer items-center justify-center rounded-full px-3 text-sm font-semibold text-[var(--nov-muted,#5C6663)] has-checked:bg-[var(--nov-accent-soft,#E7EFED)] has-checked:text-[var(--nov-accent,#134E48)]">
                <input
                  type="radio"
                  name="priority"
                  value="normal"
                  defaultChecked
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
                Normal
              </label>
              <label className="relative flex min-h-[var(--nov-control-h,44px)] flex-1 cursor-pointer items-center justify-center rounded-full px-3 text-sm font-semibold text-[var(--nov-muted,#5C6663)] has-checked:bg-[var(--nov-accent-soft,#E7EFED)] has-checked:text-[var(--nov-accent,#134E48)]">
                <input
                  type="radio"
                  name="priority"
                  value="important"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
                Importante
              </label>
            </div>
          </div>
          <div className="grid gap-3">
            <Field label="Habitación (opcional)">
              <SearchSelect
                name="roomId"
                allowEmpty
                emptyLabel="Sin habitación"
                placeholder="Sin habitación"
                aria-label="Habitación de la novedad"
                options={rooms.map((r) => ({
                  value: r.id,
                  label: r.code,
                  keywords: `habitación ${r.code}`,
                }))}
              />
            </Field>
            <Field label="Reserva (opcional)">
              <SearchSelect
                name="bookingId"
                allowEmpty
                emptyLabel="Sin reserva"
                placeholder="Sin reserva"
                aria-label="Reserva de la novedad"
                options={bookingOptions.map((b) => ({
                  value: b.id,
                  label: b.code,
                  description: bookingGuestName(b) || undefined,
                  keywords: `${b.code} ${bookingGuestName(b)}`,
                }))}
              />
            </Field>
          </div>
          <button
            type="submit"
            className="flex min-h-[var(--nov-primary-h,56px)] w-full items-center justify-center rounded-[var(--nov-radius-btn-lg,16px)] bg-[var(--nov-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-2"
          >
            Dejar novedad
          </button>
        </form>
      )}

      <div
        className={
          nuevaMobile
            ? "hidden space-y-4 lg:col-start-1 lg:row-start-1 lg:block"
            : "space-y-4 lg:col-start-1 lg:row-start-1"
        }
      >
      <ListToolbar
        params={notesParams}
        total={totalNotes}
        page={pagination.page}
        totalPages={totalPagesFor(totalNotes, pagination.pageSize)}
        searchPlaceholder="Buscar en el texto"
      >
        <details className="relative">
          <summary className="flex min-h-[var(--nov-control-h,44px)] cursor-pointer list-none items-center gap-2 rounded-[var(--nov-radius-btn,12px)] border border-[var(--nov-line,#E4E4DF)] bg-[var(--nov-surface,#FFFFFF)] px-3 text-sm font-semibold text-[var(--nov-ink,#1C2624)] outline-none transition-colors hover:bg-[var(--nov-accent-soft,#E7EFED)] focus-visible:ring-2 focus-visible:ring-brand-600/40 [&::-webkit-details-marker]:hidden">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M8 2v4M16 2v4" />
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M3 10h18" />
            </svg>
            Fechas
          </summary>
          <div className="absolute right-0 top-full z-40 mt-2 grid w-72 gap-3 rounded-[var(--nov-radius-card,18px)] border border-[var(--nov-line,#E4E4DF)] bg-[var(--nov-surface,#FFFFFF)] p-4 shadow-xl">
            <Field label="Desde">
              <input
                type="date"
                name="from"
                defaultValue={notesParams.from ?? ""}
                className={inputClass}
              />
            </Field>
            <Field label="Hasta">
              <input
                type="date"
                name="to"
                defaultValue={notesParams.to ?? ""}
                className={inputClass}
              />
            </Field>
            <p className="text-xs text-[var(--nov-muted,#5C6663)]">
              Las fechas se aplican al elegirlas. Limpiar borra la búsqueda y las fechas.
            </p>
          </div>
        </details>
      </ListToolbar>

      {notes.length === 0 ? (
        <EmptyState
          title={
            notesParams.q || notesParams.from || notesParams.to || notesParams.day
              ? "Sin novedades con esos filtros"
              : "Todavía no hay novedades"
          }
          description={
            notesParams.q || notesParams.from || notesParams.to || notesParams.day
              ? "Probá con otro texto o limpiá los filtros."
              : "Cuando un turno deje una novedad, va a aparecer acá."
          }
        />
      ) : (
        <>
          {pendingSlice.length > 0 && (
            <section aria-label="Pendientes" className="space-y-3">
              <h2 className="text-xs font-bold tracking-wider text-[var(--nov-muted,#5C6663)] uppercase">
                Pendientes · {pendingTotal}
              </h2>
              <ul className="space-y-3">{pendingSlice.map(renderNote)}</ul>
            </section>
          )}
          {resolvedSlice.length > 0 && (
            <section aria-label="Resueltas" className="space-y-3">
              <h2 className="text-xs font-bold tracking-wider text-[var(--nov-muted,#5C6663)] uppercase">
                Resueltas · {resolvedTotal}
              </h2>
              <ul className="space-y-3">{resolvedSlice.map(renderNote)}</ul>
            </section>
          )}
        </>
      )}
      </div>
      </div>

      {canCreate && !nuevaMobile && (
        <ActionBar className="sm:hidden">
          <Link
            href={nuevaHref}
            className="flex min-h-[var(--nov-primary-h,56px)] w-full items-center justify-center gap-2 rounded-[var(--nov-radius-btn-lg,16px)] bg-[var(--nov-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Nueva novedad
          </Link>
        </ActionBar>
      )}
    </div>
  );
}
