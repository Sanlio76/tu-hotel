import { requirePlatformAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { createHotel, setHotelStatus } from "./actions";

// Panel dinámico: sesión, permisos y datos por hotel.
export const instant = false;

type HotelRow = {
  id: string;
  slug: string;
  name: string;
  status: "active" | "suspended";
  created_at: string;
};

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  await requirePlatformAdmin();

  const { error, ok } = await searchParams;
  const supabase = await createClient();

  const { data } = await supabase
    .from("hotels")
    .select("id, slug, name, status, created_at")
    .order("created_at", { ascending: true });

  const hotels = (data ?? []) as HotelRow[];

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Administración global
        </h1>
        <p className="text-sm text-stone-600">
          Versión mínima: alta y suspensión de hoteles. Sin acceso a datos
          personales de huéspedes.
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      {ok && (
        <p className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800">
          {ok}
        </p>
      )}

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-stone-500 uppercase">
          Nuevo hotel
        </h2>
        <form action={createHotel} className="mt-4 grid gap-3 sm:grid-cols-3">
          <input
            name="name"
            placeholder="Nombre del establecimiento"
            required
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />
          <input
            name="slug"
            placeholder="slug-del-hotel"
            required
            pattern="[a-z0-9][a-z0-9-]{1,62}"
            className="rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm outline-none focus:border-stone-900"
          />
          <button
            type="submit"
            className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
          >
            Crear hotel
          </button>
        </form>
        <p className="mt-2 text-xs text-stone-500">
          Se crean automáticamente los roles iniciales del establecimiento.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-stone-500 uppercase">
          Hoteles ({hotels.length})
        </h2>

        {hotels.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            Todavía no hay hoteles creados.
          </p>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {hotels.map((hotel) => (
              <li
                key={hotel.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
              >
                <div>
                  <p className="font-medium">{hotel.name}</p>
                  <p className="font-mono text-xs text-stone-500">
                    {hotel.slug}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={
                      hotel.status === "active"
                        ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800"
                        : "rounded-full bg-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700"
                    }
                  >
                    {hotel.status === "active" ? "Activo" : "Suspendido"}
                  </span>

                  <form action={setHotelStatus}>
                    <input type="hidden" name="hotelId" value={hotel.id} />
                    <input
                      type="hidden"
                      name="status"
                      value={hotel.status === "active" ? "suspended" : "active"}
                    />
                    <button
                      type="submit"
                      className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                    >
                      {hotel.status === "active" ? "Suspender" : "Reactivar"}
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
