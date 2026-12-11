import Link from "next/link";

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
  searchParams: Promise<{ error?: string; ok?: string; day?: string }>;
}) {
  const { hotelId } = await params;
  const { error, ok, day } = await searchParams;

  const hotel = await requirePermission(hotelId, "notes", "view");
  const canCreate = can(hotel.permissions, "notes", "create");
  const canResolve = can(hotel.permissions, "notes", "resolve");

  const supabase = await createClient();

  const { data: notesData } = await supabase
    .from("shift_notes")
    .select(
      "id, body, room_id, booking_id, priority, created_by, created_at, resolved_at, resolved_by",
    )
    .eq("hotel_id", hotelId)
    .order("created_at", { ascending: false })
    .limit(300);
  const allNotes = (notesData ?? []) as unknown as ShiftNote[];

  const notes = (day?.trim()
    ? allNotes.filter(
        (n) => hotelToday(hotel.timezone, new Date(n.created_at)) === day.trim(),
      )
    : allNotes
  ).sort((a, b) => {
    const aPending = a.resolved_at ? 1 : 0;
    const bPending = b.resolved_at ? 1 : 0;
    if (aPending !== bPending) return aPending - bPending;
    if (!aPending && a.priority !== b.priority) {
      return a.priority === "important" ? -1 : 1;
    }
    return b.created_at.localeCompare(a.created_at);
  });

  const pendingCount = allNotes.filter((n) => !n.resolved_at).length;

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
    .select("id, code")
    .eq("hotel_id", hotelId)
    .in("status", ["confirmed", "checked_in"])
    .order("check_in", { ascending: true })
    .limit(50);
  const bookingOptions = (bookingsData ?? []) as Array<{ id: string; code: string }>;
  const bookingCodeById = new Map(bookingOptions.map((b) => [b.id, b.code]));

  return (
    <div className="space-y-8">
      <PageHeader
        breadcrumb={
          <>
            <Link href="/dashboard" className="hover:text-stone-900">
              Panel
            </Link>
            {" · "}
            <span className="text-stone-700">{hotel.hotelName}</span>
          </>
        }
        title="Novedades"
        description={`Libro de novedades entre turnos · ${pendingCount} pendiente${pendingCount === 1 ? "" : "s"}`}
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      {canCreate && (
        <form
          action={createShiftNote}
          className="grid max-w-2xl gap-3 rounded-2xl border border-stone-200 bg-white p-6"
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
              <select name="roomId" defaultValue="" className={inputClass}>
                <option value="">Sin habitación</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Reserva (opcional)">
              <select name="bookingId" defaultValue="" className={inputClass}>
                <option value="">Sin reserva</option>
                {bookingOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Button type="submit" size="sm" className="justify-self-start">
            Dejar novedad
          </Button>
        </form>
      )}

      <form method="get" className="flex flex-wrap items-end gap-2">
        <Field label="Filtrar por día">
          <input
            type="date"
            name="day"
            defaultValue={day ?? ""}
            className={inputClass}
          />
        </Field>
        <Button type="submit" variant="secondary" size="sm">
          Filtrar
        </Button>
        {day && (
          <Link
            href={`/dashboard/${hotelId}/novedades`}
            className="text-sm text-stone-600 underline hover:text-stone-900"
          >
            Ver todas
          </Link>
        )}
      </form>

      {notes.length === 0 ? (
        <EmptyState
          title={day ? "Sin novedades ese día" : "Todavía no hay novedades"}
          description={
            day
              ? "Probá con otro día o limpiá el filtro."
              : "Cuando un turno deje una novedad, va a aparecer acá."
          }
        />
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
          {notes.map((note) => (
            <li key={note.id} className={`px-5 py-4 ${note.resolved_at ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap text-sm">{note.body}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                    {note.priority === "important" && (
                      <Badge tone="danger">Importante</Badge>
                    )}
                    {note.room_id && (
                      <span>Hab. {roomCodeById.get(note.room_id) ?? "?"}</span>
                    )}
                    {note.booking_id && (
                      <span>{bookingCodeById.get(note.booking_id) ?? "Reserva"}</span>
                    )}
                    <span>
                      {formatWhen(note.created_at, hotel.timezone)} ·{" "}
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
                    {day && <input type="hidden" name="day" value={day} />}
                    <Button type="submit" variant="secondary" size="sm">
                      Marcar resuelta
                    </Button>
                  </form>
                )}
                {!note.resolved_at && (
                  <Badge tone="warning">Pendiente</Badge>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
