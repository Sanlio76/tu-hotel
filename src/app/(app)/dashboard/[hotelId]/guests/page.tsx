import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

import { createGuest, updateGuest } from "./actions";

export const instant = false;

type GuestRow = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  document: string | null;
  notes: string | null;
  preferences: string | null;
};

export default async function GuestsPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ error?: string; ok?: string; edit?: string }>;
}) {
  const { hotelId } = await params;
  const { error, ok, edit } = await searchParams;

  const hotel = await requirePermission(hotelId, "guests", "view");
  const canCreate = can(hotel.permissions, "guests", "create");
  const canEdit = can(hotel.permissions, "guests", "edit");

  const supabase = await createClient();

  const { data } = await supabase
    .from("guests")
    .select("id, full_name, email, phone, document, notes, preferences")
    .eq("hotel_id", hotelId)
    .order("full_name", { ascending: true });

  const guests = (data ?? []) as unknown as GuestRow[];
  const editing = edit ? guests.find((g) => g.id === edit) : undefined;

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <p className="text-sm text-stone-500">
          <Link href="/dashboard" className="hover:text-stone-900">
            Panel
          </Link>
          {" · "}
          <span className="text-stone-700">{hotel.hotelName}</span>
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Huéspedes</h1>
        <p className="text-sm text-stone-600">
          Fichas de los huéspedes del establecimiento.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </p>
      )}
      {ok && (
        <p className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800">
          {ok}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {canCreate && (
          <section className="rounded-xl border border-stone-200 bg-white p-5">
            <h2 className="text-sm font-semibold uppercase text-stone-500">
              {editing ? "Editar huésped" : "Nuevo huésped"}
            </h2>
            <form action={editing ? updateGuest : createGuest} className="mt-4 grid gap-3">
              <input type="hidden" name="hotelId" value={hotelId} />
              {editing && <input type="hidden" name="guestId" value={editing.id} />}
              <input name="fullName" placeholder="Nombre completo" required defaultValue={editing?.full_name ?? ""} className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900" />
              <div className="grid grid-cols-2 gap-3">
                <input name="email" type="email" placeholder="Email" defaultValue={editing?.email ?? ""} className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900" />
                <input name="phone" placeholder="Teléfono" defaultValue={editing?.phone ?? ""} className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900" />
              </div>
              <input name="document" placeholder="Documento (DNI/pasaporte)" defaultValue={editing?.document ?? ""} className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900" />
              <textarea name="notes" placeholder="Notas" rows={2} defaultValue={editing?.notes ?? ""} className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900" />
              <input name="preferences" placeholder="Preferencias" defaultValue={editing?.preferences ?? ""} className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900" />
              <button type="submit" className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700">
                {editing ? "Guardar cambios" : "Crear huésped"}
              </button>
              {editing && (
                <Link href={`/dashboard/${hotelId}/guests`} className="text-center text-xs text-stone-500 hover:underline">
                  Cancelar edición
                </Link>
              )}
            </form>
          </section>
        )}

        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase text-stone-500">
            Huéspedes ({guests.length})
          </h2>
          {guests.length === 0 ? (
            <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
              Todavía no hay huéspedes.
            </p>
          ) : (
            <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
              {guests.map((guest) => (
                <li key={guest.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="font-medium">{guest.full_name}</p>
                    <p className="text-xs text-stone-500">
                      {[guest.email, guest.phone, guest.document].filter(Boolean).join(" · ") || "Sin datos"}
                    </p>
                  </div>
                  {canEdit && (
                    <Link
                      href={`/dashboard/${hotelId}/guests?edit=${guest.id}`}
                      className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                    >
                      Editar
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
