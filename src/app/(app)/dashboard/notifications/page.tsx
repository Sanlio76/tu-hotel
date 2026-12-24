import Link from "next/link";

import { requireSession } from "@/lib/auth/session";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { titleCaseName } from "@/lib/format";
import { getImportantNotes, getNotifications, getUnreadNotificationCount } from "@/lib/notifications";

import { bricolage, inter } from "../[hotelId]/reception/fonts";
import "../[hotelId]/inicio/inicio-tokens.css";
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
    withdrawal: "Arrepentimientos",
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
    <div
      className={`${inter.variable} ${bricolage.variable} inicio-scope -mx-4 -mt-8 space-y-6 px-4 pt-3 pb-10 sm:-mx-6 sm:px-6`}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href="/dashboard" className="text-[13px] font-semibold text-[var(--ini-accent,#134E48)] underline-offset-2 hover:underline">
            Panel
          </Link>
          <h1 className="ini-display mt-0.5 text-[26px] leading-none font-extrabold text-[var(--ini-ink,#1C2624)] sm:text-3xl">
            Avisos
          </h1>
          <p className="mt-1.5 text-[13px] text-[var(--ini-muted,#5C6663)]">
            {unreadTotal > 0 ? `${unreadTotal} sin leer` : "Sin novedades"}
          </p>
        </div>
        {unreadTotal > 0 || readCount > 0 ? (
          <div className="flex flex-wrap gap-2">
            {unreadTotal > 0 && (
              <form action={markAllRead}>
                <button
                  type="submit"
                  className="inline-flex min-h-[var(--ini-control-h,44px)] items-center rounded-full border border-[var(--ini-accent,#134E48)] bg-white px-4 text-sm font-bold text-[var(--ini-accent,#134E48)] shadow-sm transition-colors hover:bg-[var(--ini-accent-soft,#E7EFED)]"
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
        ) : null}
      </header>

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="order-2 min-w-0 space-y-6 lg:order-1">
      {notifications.length === 0 ? (
        <p className="rounded-[var(--ini-radius-card,18px)] border border-dashed border-[var(--ini-line,#E4E4DF)] bg-[var(--ini-surface,#FFFFFF)] p-6 text-sm text-[var(--ini-muted,#5C6663)]">
          Todavía no hay notificaciones. Cuando llegue una solicitud desde la
          web, va a aparecer acá.
        </p>
      ) : (
        groups.map((group) => (
          <section key={group.type} className="space-y-2">
            <h2 className="flex items-center gap-2 px-1 text-xs font-bold tracking-wider text-[var(--ini-muted,#5C6663)] uppercase">
              {group.label}
              <Badge tone={group.unread > 0 ? "warning" : "neutral"}>
                {group.unread > 0
                  ? `${group.unread} sin leer · ${group.items.length}`
                  : `${group.items.length}`}
              </Badge>
            </h2>
            <ul className="space-y-2">
              {group.items.map((notification) => (
            <li
              key={notification.id}
              className={`rounded-[var(--ini-radius-card,18px)] border border-[var(--ini-line,#E4E4DF)] bg-[var(--ini-surface,#FFFFFF)] p-4 shadow-sm ${
                notification.read ? "opacity-60" : "border-l-4 border-l-[var(--ini-accent,#134E48)]"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-[var(--ini-ink,#1C2624)]">{notification.title}</p>
                  <p className="text-sm text-[var(--ini-muted,#5C6663)]">{notification.body}</p>
                  <p className="mt-1 text-xs text-[var(--ini-muted,#5C6663)]">
                    {notification.hotels?.name ?? ""} ·{" "}
                    {new Date(notification.created_at).toLocaleString("es-AR")}
                  </p>
                  {notification.type === "withdrawal" && notification.hotel_id && (
                    <p className="mt-1">
                      <Link
                        href={`/dashboard/${notification.hotel_id}/bookings`}
                        className="text-xs font-bold text-[var(--ini-accent,#134E48)] underline"
                      >
                        Ver en Reservas
                      </Link>
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 flex-col items-end gap-2">
                  {!notification.read && (
                    <form action={markRead}>
                      <input type="hidden" name="id" value={notification.id} />
                      <button
                        type="submit"
                        className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-[var(--ini-accent,#134E48)] underline-offset-2 hover:underline"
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
                      look="link"
                    />
                  </form>
                </div>
              </div>
            </li>
              ))}
            </ul>
          </section>
        ))
      )}
        </div>

      {importantNotes.length > 0 && (
        <aside className="order-1 lg:order-2 lg:sticky lg:top-4">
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
                  className="text-xs font-bold text-[var(--ini-accent,#134E48)] underline"
                >
                  Ver en Novedades
                </Link>
              </li>
            ))}
          </ul>
        </Alert>
        </aside>
      )}
      </div>
    </div>
  );
}
