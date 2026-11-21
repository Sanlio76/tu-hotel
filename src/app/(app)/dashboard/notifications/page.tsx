import Link from "next/link";

import { requireSession } from "@/lib/auth/session";
import { getNotifications } from "@/lib/notifications";

import { markAllRead, markRead } from "./actions";

export const instant = false;

export default async function NotificationsPage() {
  await requireSession();
  const notifications = await getNotifications();
  const unread = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-8">
      <header className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-sm text-stone-500">
            <Link href="/dashboard" className="hover:text-stone-900">
              Panel
            </Link>
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">Notificaciones</h1>
          <p className="text-sm text-stone-600">
            {unread > 0 ? `${unread} sin leer` : "Sin novedades"}
          </p>
        </div>

        {unread > 0 && (
          <form action={markAllRead}>
            <button
              type="submit"
              className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-medium transition-colors hover:bg-stone-100"
            >
              Marcar todas leídas
            </button>
          </form>
        )}
      </header>

      {notifications.length === 0 ? (
        <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
          Todavía no hay notificaciones. Cuando llegue una solicitud desde la
          web, va a aparecer acá.
        </p>
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
          {notifications.map((notification) => (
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
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
