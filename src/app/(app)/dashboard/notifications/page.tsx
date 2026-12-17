import Link from "next/link";

import { requireSession } from "@/lib/auth/session";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { PageHeader } from "@/components/ui/page-header";
import { titleCaseName } from "@/lib/format";
import { getImportantNotes, getNotifications, getUnreadNotificationCount } from "@/lib/notifications";

import { deleteNotification, deleteReadNotifications, markAllRead, markRead } from "./actions";


export default async function NotificationsPage() {
  const session = await requireSession();
  const notifications = await getNotifications();
  const importantNotes = await getImportantNotes(
    session.hotels.map((h) => h.hotelId),
  );
  // La lista carga las últimas 50: el total sin leer del encabezado es el
  // conteo exacto (el mismo del badge del sidebar), no el de la página.
  const unreadTotal = await getUnreadNotificationCount();

  // Agrupadas por tipo, con contador por grupo.
  const TYPE_LABEL: Record<string, string> = {
    web_booking: "Solicitudes web",
    housekeeping: "Limpieza",
  };
  const groups: Array<{ type: string; label: string; items: typeof notifications; unread: number }> = [];
  for (const n of notifications) {
    let group = groups.find((g) => g.type === n.type);
    if (!group) {
      group = {
        type: n.type,
        label: TYPE_LABEL[n.type] ?? titleCaseName(n.type.replace(/_/g, " ")),
        items: [],
        unread: 0,
      };
      groups.push(group);
    }
    group.items.push(n);
    if (!n.read) group.unread += 1;
  }
  const readCount = notifications.filter((n) => n.read).length;

  return (
    <div className="space-y-8">
      <PageHeader
        breadcrumb={
          <Link href="/dashboard" className="hover:text-stone-900">
            Panel
          </Link>
        }
        title="Notificaciones"
        description={unreadTotal > 0 ? `${unreadTotal} sin leer` : "Sin novedades"}
        actions={
          unreadTotal > 0 || readCount > 0 ? (
            <div className="flex flex-wrap gap-2">
              {unreadTotal > 0 && (
                <form action={markAllRead}>
                  <button
                    type="submit"
                    className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-medium transition-colors hover:bg-stone-100"
                  >
                    Marcar todas leídas
                  </button>
                </form>
              )}
              {readCount > 0 && (
                <form action={deleteReadNotifications}>
                  <ConfirmSubmit
                    label="Borrar leídas"
                    question="¿Borrar todas las notificaciones leídas? Dejan de verse en la lista y en el contador (la fila queda en la base, no se borra)."
                    confirmLabel="Sí, borrar leídas"
                    look="button"
                    size="sm"
                  />
                </form>
              )}
            </div>
          ) : undefined
        }
      />

      {importantNotes.length > 0 && (
        <Alert
          tone="warning"
          title={`${importantNotes.length} novedades importantes sin resolver`}
        >
          <ul className="mt-2 space-y-2">
            {importantNotes.map((note) => (
              <li key={note.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-medium">{note.body}</span>{" "}
                  <span className="text-xs text-amber-800">
                    {note.hotels?.name ?? ""} ·{" "}
                    {new Date(note.created_at).toLocaleString("es-AR")}
                  </span>
                </span>
                <Link
                  href={`/dashboard/${note.hotel_id}/novedades`}
                  className="text-xs font-medium text-brand-800 underline"
                >
                  Ver en Novedades
                </Link>
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {notifications.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
          Todavía no hay notificaciones. Cuando llegue una solicitud desde la
          web, va a aparecer acá.
        </p>
      ) : (
        groups.map((group) => (
          <section key={group.type} className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-stone-800">
              {group.label}
              <Badge tone={group.unread > 0 ? "warning" : "neutral"}>
                {group.unread > 0
                  ? `${group.unread} sin leer · ${group.items.length}`
                  : `${group.items.length}`}
              </Badge>
            </h2>
            <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
              {group.items.map((notification) => (
            <li
              key={notification.id}
              className={`flex items-start justify-between gap-3 px-5 py-4 ${
                notification.read ? "opacity-60" : ""
              }`}
            >
              <div>
                <p className="font-medium">{notification.title}</p>
                <p className="text-sm text-stone-600">{notification.body}</p>
                <p className="mt-1 text-xs text-stone-400">
                  {notification.hotels?.name ?? ""} ·{" "}
                  {new Date(notification.created_at).toLocaleString("es-AR")}
                </p>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-2">
                {!notification.read && (
                  <form action={markRead}>
                    <input type="hidden" name="id" value={notification.id} />
                    <button
                      type="submit"
                      className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                    >
                      Marcar leída
                    </button>
                  </form>
                )}
                <form action={deleteNotification}>
                  <input type="hidden" name="id" value={notification.id} />
                  <ConfirmSubmit
                    label="Borrar"
                    question="¿Borrar esta notificación? Deja de verse en la lista y en el contador (la fila queda en la base, no se borra)."
                    confirmLabel="Sí, borrar"
                    look="button"
                    size="sm"
                  />
                </form>
              </div>
            </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
