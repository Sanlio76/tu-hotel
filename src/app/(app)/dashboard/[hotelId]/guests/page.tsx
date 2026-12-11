import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { findPossibleDuplicates } from "@/lib/guest-duplicate";
import { hotelToday } from "@/lib/hotel-today";
import { createClient } from "@/lib/supabase/server";
import { DuplicateGuestDialog } from "@/components/duplicate-guest-dialog";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, inputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { Tabs } from "@/components/ui/tabs";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";
import { SearchSelect } from "@/components/ui/search-select";

import { createGuest, mergeGuest, updateGuest } from "./actions";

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
  return (cents / 100).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
  });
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

  const breadcrumb = (
    <>
      <Link href="/dashboard" className="hover:text-stone-900">
        Panel
      </Link>
      {" · "}
      <span className="text-stone-700">{hotel.hotelName}</span>
    </>
  );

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

    return (
      <div className="space-y-6">
        <PageHeader
          breadcrumb={breadcrumb}
          title={selected.full_name}
          description={[
            selected.email,
            selected.phone,
            selected.document,
          ]
            .filter(Boolean)
            .join(" · ") || "Expediente del huésped"}
        />

        <Link href={base} className="inline-block text-sm text-stone-500 hover:text-stone-900 hover:underline">
          ← Volver a la lista de huéspedes
        </Link>

        {error && <Alert tone="error">{error}</Alert>}
        {ok && <Alert tone="ok">{ok}</Alert>}

        <Tabs
          activeId={activeTab}
          tabs={[
            { id: "datos", label: "Datos", href: `${base}?guest=${selected.id}&tab=datos` },
            {
              id: "historial",
              label: "Historial de estadías",
              href: `${base}?guest=${selected.id}&tab=historial`,
            },
          ]}
        />

        {activeTab === "datos" ? (
          <div className="space-y-6">
            {canEdit ? (
              <form
                action={updateGuest}
                className="grid max-w-2xl gap-3 rounded-2xl border border-stone-200 bg-white p-6"
              >
                <h2 className="text-base font-semibold text-stone-900">
                  Datos del huésped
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
                <button
                  type="submit"
                  className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
                >
                  Guardar cambios
                </button>
              </form>
            ) : (
              <div className="max-w-2xl space-y-2 rounded-2xl border border-stone-200 bg-white p-6 text-sm">
                <h2 className="text-base font-semibold text-stone-900">Datos del huésped</h2>
                <p><span className="text-stone-500">Email:</span> {selected.email ?? "—"}</p>
                <p><span className="text-stone-500">Teléfono:</span> {selected.phone ?? "—"}</p>
                <p><span className="text-stone-500">Documento:</span> {selected.document ?? "—"}</p>
                <p><span className="text-stone-500">Notas:</span> {selected.notes ?? "—"}</p>
                <p><span className="text-stone-500">Preferencias:</span> {selected.preferences ?? "—"}</p>
                <p><span className="text-stone-500">No contactar:</span> {selected.do_not_contact ? "Sí" : "No"}</p>
              </div>
            )}

            {canEdit && others.length > 0 && (
              <form
                action={mergeGuest}
                className="grid max-w-2xl gap-3 rounded-2xl border border-stone-200 bg-white p-6"
              >
                <h2 className="text-base font-semibold text-stone-900">
                  Fusionar con otra ficha duplicada
                </h2>
                <p className="text-sm text-stone-600">
                  Si esta persona quedó cargada dos veces, fusioná la otra ficha acá:
                  sus estadías pasan a este huésped y la ficha duplicada se elimina.
                  Los datos vacíos (teléfono, documento, notas) se completan con los
                  de la otra ficha.
                </p>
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
                <button
                  type="submit"
                  className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium transition-colors hover:bg-stone-100"
                >
                  Fusionar en esta ficha
                </button>
              </form>
            )}
          </div>
        ) : (
          <div className="space-y-6">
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
                  <DataTable
                    rows={history}
                    rowKey={(b) => b.id}
                    columns={[
                      {
                        key: "code",
                        label: "Reserva",
                        render: (b) => (
                          <Link
                            href={`/dashboard/${hotelId}/bookings`}
                            className="font-medium text-brand-800 hover:underline"
                          >
                            {b.code}
                          </Link>
                        ),
                      },
                      {
                        key: "dates",
                        label: "Fechas",
                        render: (b) =>
                          `${formatDate(b.check_in)} → ${formatDate(b.check_out)} (${nightsBetween(b.check_in, b.check_out)}n)`,
                      },
                      {
                        key: "rooms",
                        label: "Habitaciones",
                        render: (b) => roomCodes(b),
                      },
                      {
                        key: "people",
                        label: "Personas",
                        render: (b) =>
                          `${b.adults} adulta${b.adults === 1 ? "" : "s"}${
                            b.children > 0
                              ? ` · ${b.children} menor${b.children === 1 ? "" : "es"}`
                              : ""
                          }`,
                      },
                      {
                        key: "origin",
                        label: "Origen",
                        render: (b) => ORIGIN_LABEL[b.origin] ?? b.origin,
                      },
                      {
                        key: "status",
                        label: "Estado",
                        render: (b) => (
                          <Badge tone={statusTone(b.status)}>
                            {STATUS_LABEL[b.status] ?? b.status}
                          </Badge>
                        ),
                      },
                      {
                        key: "total",
                        label: "Total",
                        render: (b) => pesos(b.total_cents),
                      },
                    ]}
                  />
                )}
              </>
            )}
          </div>
        )}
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
    <div className="space-y-8">
      <PageHeader
        breadcrumb={breadcrumb}
        title="Huéspedes"
        description="Fichas de los huéspedes del establecimiento. Un huésped por email: las reservas nuevas reutilizan la ficha existente."
      />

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
        searchPlaceholder="Buscar por nombre, email, teléfono o documento…"
      />

      {canCreate && (
        <details
          open={Boolean(editing || nuevo || dup)}
          className="max-w-2xl rounded-2xl border border-stone-200 bg-white p-6"
        >
          <summary className="cursor-pointer text-base font-semibold text-stone-900">
            {editing ? "Editar huésped" : "Nuevo huésped"}
          </summary>
          <form action={editing ? updateGuest : createGuest} className="mt-4 grid gap-3">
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
            <button type="submit" className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700">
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

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-stone-900">
          Huéspedes ({total})
        </h2>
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
          <DataTable
            rows={guests}
            rowKey={(g) => g.id}
            columns={[
              {
                key: "name",
                label: "Huésped",
                render: (g) => <span className="font-medium">{g.full_name}</span>,
              },
              {
                key: "contact",
                label: "Contacto",
                render: (g) =>
                  [g.email, g.phone, g.document].filter(Boolean).join(" · ") ||
                  "Sin datos",
              },
              ...(canViewBookings
                ? [
                    {
                      key: "visits",
                      label: "Visitas",
                      render: (g: GuestRow) => visitsByGuest.get(g.id) ?? 0,
                    },
                  ]
                : []),
              {
                key: "actions",
                label: "Acciones",
                render: (g) => (
                  <span className="flex flex-wrap gap-2">
                    <Link
                      href={`${base}?guest=${g.id}&tab=datos`}
                      className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                    >
                      Expediente
                    </Link>
                    {canEdit && (
                      <Link
                        href={`${base}?edit=${g.id}`}
                        className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                      >
                        Editar
                      </Link>
                    )}
                  </span>
                ),
              },
            ]}
          />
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
              className="inline-block w-full rounded-lg bg-brand-800 px-4 py-2 text-center text-sm font-medium text-white transition-colors hover:bg-brand-700"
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
                className="w-full rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium transition-colors hover:bg-stone-100"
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
