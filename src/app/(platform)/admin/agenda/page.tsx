import Link from "next/link";

import { requirePlatformAdminPage } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, inputClass } from "@/components/ui/field";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";

import { NewEventForm } from "./new-event-form";
import { SearchSelect } from "@/components/ui/search-select";
import {
  AGENDA_EVENT_STATUSES,
  AGENDA_STATUS_LABEL,
  agendaCategoryLabel,
  agendaStatusTone,
} from "@/lib/agenda/display";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";

import {
  approveAgendaEvent,
  archiveAgendaEventAdmin,
  createAgendaEditor,
  createAgendaEventAdmin,
  publishAgendaEventAdmin,
  rejectAgendaEvent,
  removeAgendaEditor,
  setAgendaEditorActive,
  submitAgendaEventAdmin,
  upsertAgendaOrganizer,
} from "../actions";

type Organizer = {
  id: string;
  name: string;
  kind: string;
  city: string;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  status: string;
};

type EditorRow = {
  user_id: string;
  organizer_id: string;
  active: boolean;
  profile: { full_name: string | null } | { full_name: string | null }[] | null;
  organizer: { name: string } | { name: string }[] | null;
};

type EventRow = {
  id: string;
  title: string;
  category: string;
  city: string;
  status: string;
  rejection_reason: string | null;
  organizer: { name: string; kind: string } | { name: string; kind: string }[] | null;
};

/** Panel global de Agenda: organizadores, editores, revisión y eventos. */
export default async function AdminAgendaPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    ok?: string;
    q?: string;
    status?: string;
    page?: string;
    tab?: string;
  }>;
}) {
  const params = await searchParams;
  const { error, ok } = params;
  const activeTab = ["nuevo", "organizadores", "editores"].includes(params.tab ?? "")
    ? (params.tab as string)
    : "eventos";
  await requirePlatformAdminPage();
  const pagination = parsePagination(params, 25);
  const statusFilter =
    params.status && (AGENDA_EVENT_STATUSES as readonly string[]).includes(params.status)
      ? params.status
      : "";
  const safeQ = sanitizeIlike(params.q ?? "");

  const admin = createAdminClient();

  const { data: organizersData } = await admin
    .from("agenda_organizers")
    .select("*")
    .order("name", { ascending: true });
  const organizers = (organizersData ?? []) as Organizer[];

  const { data: editorsData } = await admin
    .from("agenda_editors")
    .select(
      "user_id, organizer_id, active, profile:profiles(full_name), organizer:agenda_organizers(name)",
    )
    .order("created_at", { ascending: false });
  const editors = (editorsData ?? []) as unknown as EditorRow[];

  const { data: reviewData } = await admin
    .from("agenda_events")
    .select(
      "id, title, category, city, status, rejection_reason, organizer:agenda_organizers(name, kind)",
    )
    .eq("status", "in_review")
    .order("created_at", { ascending: true });
  const reviewQueue = (reviewData ?? []) as unknown as EventRow[];

  const applyEventFilter = <T extends object>(query: T): T => {
    let next = query as unknown as {
      eq: (c: string, v: string) => typeof next;
      ilike: (c: string, v: string) => typeof next;
    };
    if (statusFilter) next = next.eq("status", statusFilter);
    if (safeQ) next = next.ilike("title", `%${safeQ}%`);
    return next as T;
  };
  const { count } = await applyEventFilter(
    admin.from("agenda_events").select("id", { count: "exact", head: true }),
  );
  const total = count ?? 0;
  const { data: eventsData } = await applyEventFilter(
    admin
      .from("agenda_events")
      .select(
        "id, title, category, city, status, rejection_reason, organizer:agenda_organizers(name, kind)",
      ),
  )
    .order("created_at", { ascending: false })
    .range(pagination.from, pagination.to - 1);
  const events = (eventsData ?? []) as unknown as EventRow[];

  const organizerOf = (e: EventRow) =>
    Array.isArray(e.organizer) ? e.organizer[0] : e.organizer;
  const profileOf = (e: EditorRow) =>
    Array.isArray(e.profile) ? e.profile[0] : e.profile;
  const orgOfEditor = (e: EditorRow) =>
    Array.isArray(e.organizer) ? e.organizer[0] : e.organizer;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Agenda"
        description="Organizadores y editores de eventos, revisión de publicaciones y todos los eventos."
        actions={
          <>
            <Button href="/admin/agenda?tab=nuevo" size="sm">
              Nuevo evento
            </Button>
            <Button href="/admin/agenda/pagos" variant="secondary" size="sm">
              Pagos y precios
            </Button>
          </>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      <Tabs
        activeId={activeTab}
        tabs={[
          { id: "eventos", label: "Eventos", href: "/admin/agenda?tab=eventos" },
          { id: "nuevo", label: "Nuevo evento", href: "/admin/agenda?tab=nuevo" },
          {
            id: "organizadores",
            label: "Organizadores",
            href: "/admin/agenda?tab=organizadores",
          },
          { id: "editores", label: "Editores", href: "/admin/agenda?tab=editores" },
        ]}
      />

      {activeTab === "eventos" && (
        <>
      <Card
        title="Cola de revisión"
        description="Eventos privados esperando aprobación. Se cobra después de aprobar."
      >
        {reviewQueue.length === 0 ? (
          <EmptyState title="Sin eventos en revisión" description="Nada esperando aprobación." />
        ) : (
          <ul className="space-y-3">
            {reviewQueue.map((event) => (
              <li key={event.id} className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--adm-radius-btn-lg,16px)] border border-[var(--adm-line,#E4E4DF)] bg-[var(--adm-bg,#F7F7F5)] p-3">
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">
                    <Link
                      href={`/admin/agenda/${event.id}`}
                      className="text-brand-800 hover:underline"
                    >
                      {event.title}
                    </Link>{" "}
                    <span className="text-xs text-stone-500">
                      {agendaCategoryLabel(event.category)} · {event.city}
                      {organizerOf(event) ? ` · ${organizerOf(event)!.name}` : ""}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <form action={approveAgendaEvent}>
                    <input type="hidden" name="eventId" value={event.id} />
                    <Button type="submit" size="sm">
                      Aprobar
                    </Button>
                  </form>
                  <form action={rejectAgendaEvent} className="flex items-center gap-2">
                    <input type="hidden" name="eventId" value={event.id} />
                    <input
                      name="reason"
                      required
                      placeholder="Motivo del rechazo"
                      className="w-44 rounded-lg border border-stone-300 px-2 py-1.5 text-sm outline-none focus:border-stone-900"
                      aria-label={`Motivo del rechazo de ${event.title}`}
                    />
                    <Button type="submit" variant="secondary" size="sm">
                      Rechazar
                    </Button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Todos los eventos">
        <ListToolbar
          params={params}
          total={total}
          page={pagination.page}
          totalPages={totalPagesFor(total, pagination.pageSize)}
          searchPlaceholder="Buscar por título…"
        >
          <label className="text-sm text-stone-600">
            <span className="sr-only">Estado</span>
            <select name="status" defaultValue={statusFilter} className={inputClass}>
              <option value="">Todos los estados</option>
              {AGENDA_EVENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {AGENDA_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
        </ListToolbar>

        {events.length === 0 ? (
          <EmptyState title="Sin eventos" description="Todavía no hay eventos cargados." />
        ) : (
          <ul className="space-y-3">
            {events.map((event) => (
              <li key={event.id} className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--adm-radius-btn-lg,16px)] border border-[var(--adm-line,#E4E4DF)] bg-[var(--adm-bg,#F7F7F5)] p-3">
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/agenda/${event.id}`}
                      className="font-medium text-brand-800 hover:underline"
                    >
                      {event.title}
                    </Link>
                    <Badge tone={agendaStatusTone(event.status)}>
                      {AGENDA_STATUS_LABEL[event.status] ?? event.status}
                    </Badge>
                  </p>
                  <p className="text-xs text-stone-500">
                    {agendaCategoryLabel(event.category)} · {event.city}
                    {organizerOf(event) ? ` · ${organizerOf(event)!.name}` : ""}
                  </p>
                  {event.status === "rejected" && event.rejection_reason && (
                    <p className="text-xs text-stone-600">
                      Rechazo: {event.rejection_reason}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button href={`/admin/agenda/${event.id}`} variant="secondary" size="sm">
                    Editar
                  </Button>
                  {(event.status === "draft" || event.status === "rejected") && (
                    <form action={submitAgendaEventAdmin}>
                      <input type="hidden" name="eventId" value={event.id} />
                      <Button type="submit" size="sm">
                        {organizerOf(event)?.kind === "municipal"
                          ? "Publicar"
                          : "Enviar a revisión"}
                      </Button>
                    </form>
                  )}
                  {event.status === "approved_unpaid" && (
                    <form action={publishAgendaEventAdmin}>
                      <input type="hidden" name="eventId" value={event.id} />
                      <Button type="submit" variant="secondary" size="sm">
                        Publicar
                      </Button>
                    </form>
                  )}
                  {event.status !== "archived" && (
                    <form action={archiveAgendaEventAdmin}>
                      <input type="hidden" name="eventId" value={event.id} />
                      <Button type="submit" variant="secondary" size="sm">
                        Archivar
                      </Button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

        </>
      )}

      {activeTab === "nuevo" && (
        <Card
          title="Nuevo evento"
          description="Carga asistida en nombre de un organizador (nace en borrador). A la derecha, la vista previa de la tarjeta del huésped."
        >
          <NewEventForm organizers={organizers} formAction={createAgendaEventAdmin} />
          <p className="mt-2 text-xs text-stone-500">
            Las fotos se suman después desde el detalle del evento (o desde el portal del editor
            del organizador).
          </p>
        </Card>
      )}

      {activeTab === "organizadores" && (
      <Card title="Organizadores" description="Municipales publican directo; privados van a revisión.">
        {organizers.length === 0 ? (
          <EmptyState
            title="Todavía no hay organizadores"
            description="Creá el primero con el formulario de abajo."
          />
        ) : (
          <ul className="space-y-3">
            {organizers.map((org) => (
              <li key={org.id} className="py-3">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {org.name}
                  <Badge tone={org.status === "active" ? "success" : "neutral"}>
                    {org.status === "active"
                      ? "Activo"
                      : org.status === "suspended"
                        ? "Suspendido"
                        : "Pendiente"}
                  </Badge>
                  <span className="text-xs text-stone-500">
                    {org.kind === "municipal" ? "Municipal" : "Privado"} · {org.city}
                  </span>
                </p>
                <p className="text-xs text-stone-500">
                  {[org.contact_name, org.contact_email, org.contact_phone]
                    .filter(Boolean)
                    .join(" · ") || "Sin contacto cargado"}
                </p>
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm text-brand-800 underline">
                    Editar
                  </summary>
                  <form
                    action={upsertAgendaOrganizer}
                    className="mt-3 grid gap-3 sm:grid-cols-2"
                  >
                    <input type="hidden" name="organizerId" value={org.id} />
                    <Field label="Nombre">
                      <input name="name" required defaultValue={org.name} className={inputClass} />
                    </Field>
                    <Field label="Tipo">
                      <select name="kind" defaultValue={org.kind} className={inputClass}>
                        <option value="municipal">Municipal</option>
                        <option value="private">Privado</option>
                      </select>
                    </Field>
                    <Field label="Ciudad">
                      <input name="city" required defaultValue={org.city} className={inputClass} />
                    </Field>
                    <Field label="Estado">
                      <select name="status" defaultValue={org.status} className={inputClass}>
                        <option value="active">Activo</option>
                        <option value="pending">Pendiente</option>
                        <option value="suspended">Suspendido</option>
                      </select>
                    </Field>
                    <Field label="Contacto (persona)">
                      <input name="contactName" defaultValue={org.contact_name ?? ""} className={inputClass} />
                    </Field>
                    <Field label="Email de contacto">
                      <input name="contactEmail" type="email" defaultValue={org.contact_email ?? ""} className={inputClass} />
                    </Field>
                    <Field label="Teléfono de contacto">
                      <input name="contactPhone" defaultValue={org.contact_phone ?? ""} className={inputClass} />
                    </Field>
                    <div className="self-end">
                      <Button type="submit" size="sm">
                        Guardar
                      </Button>
                    </div>
                  </form>
                </details>
              </li>
            ))}
          </ul>
        )}

        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-medium text-brand-800">
            Nuevo organizador
          </summary>
          <form action={upsertAgendaOrganizer} className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Nombre">
              <input name="name" required className={inputClass} placeholder="Municipalidad de… / Productora…" />
            </Field>
            <Field label="Tipo">
              <select name="kind" defaultValue="private" className={inputClass}>
                <option value="municipal">Municipal</option>
                <option value="private">Privado</option>
              </select>
            </Field>
            <Field label="Ciudad">
              <input name="city" required className={inputClass} placeholder="chascomus" />
            </Field>
            <Field label="Estado">
              <select name="status" defaultValue="pending" className={inputClass}>
                <option value="active">Activo</option>
                <option value="pending">Pendiente</option>
                <option value="suspended">Suspendido</option>
              </select>
            </Field>
            <Field label="Contacto (persona)">
              <input name="contactName" className={inputClass} />
            </Field>
            <Field label="Email de contacto">
              <input name="contactEmail" type="email" className={inputClass} />
            </Field>
            <Field label="Teléfono de contacto">
              <input name="contactPhone" className={inputClass} />
            </Field>
            <div className="self-end">
              <Button type="submit" size="sm">
                Crear organizador
              </Button>
            </div>
          </form>
        </details>
      </Card>
      )}

      {activeTab === "editores" && (
      <Card
        title="Editores"
        description="Solo el admin global crea editores. Un editor no tiene acceso a hoteles."
      >
        {editors.length === 0 ? (
          <EmptyState title="Sin editores" description="Creá el primero con el formulario de abajo." />
        ) : (
          <ul className="space-y-3">
            {editors.map((editor) => (
              <li
                key={editor.user_id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="space-y-0.5">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {profileOf(editor)?.full_name || "(sin nombre)"}
                    <Badge tone={editor.active ? "success" : "neutral"}>
                      {editor.active ? "Activo" : "Desactivado"}
                    </Badge>
                  </p>
                  <p className="text-xs text-stone-500">
                    {orgOfEditor(editor)?.name ?? "—"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <form action={setAgendaEditorActive}>
                    <input type="hidden" name="userId" value={editor.user_id} />
                    <input type="hidden" name="organizerId" value={editor.organizer_id} />
                    <input type="hidden" name="active" value={editor.active ? "false" : "true"} />
                    <Button type="submit" variant="secondary" size="sm">
                      {editor.active ? "Desactivar" : "Activar"}
                    </Button>
                  </form>
                  <form action={removeAgendaEditor}>
                    <input type="hidden" name="userId" value={editor.user_id} />
                    <Button type="submit" variant="secondary" size="sm">
                      Quitar editor
                    </Button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}

        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-medium text-brand-800">
            Nuevo editor (contraseña temporal)
          </summary>
          <form action={createAgendaEditor} className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Nombre">
              <input name="fullName" required className={inputClass} />
            </Field>
            <Field label="Email">
              <input name="email" type="email" required className={inputClass} />
            </Field>
            <Field label="Contraseña temporal">
              <input name="password" required minLength={12} className={inputClass} autoComplete="new-password" />
            </Field>
            <Field label="Organizador">
              <SearchSelect
                name="organizerId"
                required
                placeholder="Elegí un organizador…"
                aria-label="Organizador del editor"
                options={organizers.map((o) => ({
                  value: o.id,
                  label: o.name,
                  description: `${o.kind === "municipal" ? "Municipal" : "Privado"} · ${o.city}`,
                  keywords: `${o.name} ${o.city}`,
                }))}
              />
            </Field>
            <div className="self-end">
              <Button type="submit" size="sm">
                Crear editor
              </Button>
            </div>
          </form>
          <p className="mt-2 text-xs text-stone-500">
            Cuando haya Resend, la invitación va por email; por ahora se entrega la contraseña
            temporal por el canal habitual.
          </p>
        </details>
      </Card>
      )}
    </div>
  );
}
