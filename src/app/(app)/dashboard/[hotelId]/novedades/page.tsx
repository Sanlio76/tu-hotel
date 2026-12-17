import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { hotelToday } from "@/lib/hotel-today";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, inputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";
import { SearchSelect } from "@/components/ui/search-select";

import { createShiftNote, resolveShiftNote } from "./actions";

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

  return (
    <div className="space-y-8">
      <PageHeader
        title="Novedades"
        description={`Libro de novedades entre turnos · ${pendingCount} pendiente${pendingCount === 1 ? "" : "s"}`}
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      {canCreate && (
        <form
          action={createShiftNote}
          className="grid max-w-2xl gap-3 rounded-2xl border border-stone-200 bg-white shadow-sm p-6"
        >
          <h2 className="text-base font-semibold text-stone-900">Nueva novedad</h2>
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
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Prioridad">
              <select name="priority" defaultValue="normal" className={inputClass}>
                <option value="normal">Normal</option>
                <option value="important">Importante</option>
              </select>
            </Field>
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
          <Button type="submit" size="sm" className="justify-self-start">
            Dejar novedad
          </Button>
        </form>
      )}

      <ListToolbar
        params={notesParams}
        total={totalNotes}
        page={pagination.page}
        totalPages={totalPagesFor(totalNotes, pagination.pageSize)}
        searchPlaceholder="Buscar en el texto de la novedad…"
      >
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
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
          {notes.map((note) => (
            <li
              key={note.id}
              className={`relative px-5 py-4 ${note.resolved_at ? "opacity-60" : ""}`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-0 bottom-0 left-0 w-2 ${
                  note.resolved_at
                    ? "bg-stone-300"
                    : note.priority === "important"
                      ? "bg-red-700"
                      : "bg-amber-600"
                }`}
              />
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap text-sm">{note.body}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                    {note.priority === "important" && (
                      <Badge tone="danger" solid>
                        Importante
                      </Badge>
                    )}
                    {note.room_id && (
                      <span className="font-mono font-bold text-brand-800">
                        Hab. {roomCodeById.get(note.room_id) ?? "?"}
                      </span>
                    )}
                    {note.booking_id && (
                      <span className="font-mono font-medium text-stone-700">
                        {bookingCodeById.get(note.booking_id) ?? "Reserva"}
                      </span>
                    )}
                    <span>
                      <span className="font-mono tabular-nums">
                        {formatWhen(note.created_at, hotel.timezone)}
                      </span>{" "}
                      ·{" "}
                      {note.created_by
                        ? (nameByUser.get(note.created_by) ?? "Usuario")
                        : "—"}
                    </span>
                    {note.resolved_at && (
                      <span>
                        · Resuelta {formatWhen(note.resolved_at, hotel.timezone)}
                        {note.resolved_by
                          ? ` por ${nameByUser.get(note.resolved_by) ?? "—"}`
                          : ""}
                      </span>
                    )}
                  </p>
                </div>
                {!note.resolved_at && canResolve && (
                  <form action={resolveShiftNote}>
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <input type="hidden" name="noteId" value={note.id} />
                    {notesParams.from && (
                      <input type="hidden" name="from" value={notesParams.from} />
                    )}
                    {notesParams.to && (
                      <input type="hidden" name="to" value={notesParams.to} />
                    )}
                    {notesParams.day && (
                      <input type="hidden" name="day" value={notesParams.day} />
                    )}
                    <Button type="submit" variant="secondary" size="sm">
                      Marcar resuelta
                    </Button>
                  </form>
                )}
                {!note.resolved_at && (
                  <Badge tone="warning" solid>
                    Pendiente
                  </Badge>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
