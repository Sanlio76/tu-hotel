import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, inputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";

import { createGuest, updateGuest } from "./actions";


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
        title="Huéspedes"
        description="Fichas de los huéspedes del establecimiento."
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      {canCreate && (
        <details
          open={Boolean(editing)}
          className="max-w-2xl rounded-2xl border border-stone-200 bg-white p-6"
        >
          <summary className="cursor-pointer text-base font-semibold text-stone-900">
            {editing ? "Editar huésped" : "Nuevo huésped"}
          </summary>
          <form action={editing ? updateGuest : createGuest} className="mt-4 grid gap-3">
            <input type="hidden" name="hotelId" value={hotelId} />
            {editing && <input type="hidden" name="guestId" value={editing.id} />}
            <Field label="Nombre completo" required>
              <input name="fullName" placeholder="Nombre completo" required defaultValue={editing?.full_name ?? ""} className={inputClass} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Email">
                <input name="email" type="email" placeholder="Email" defaultValue={editing?.email ?? ""} className={inputClass} />
              </Field>
              <Field label="Teléfono">
                <input name="phone" placeholder="Teléfono" defaultValue={editing?.phone ?? ""} className={inputClass} />
              </Field>
            </div>
            <Field label="Documento (DNI/pasaporte)">
              <input name="document" placeholder="Documento (DNI/pasaporte)" defaultValue={editing?.document ?? ""} className={inputClass} />
            </Field>
            <Field label="Notas">
              <textarea name="notes" placeholder="Notas" rows={2} defaultValue={editing?.notes ?? ""} className={inputClass} />
            </Field>
            <Field label="Preferencias">
              <input name="preferences" placeholder="Preferencias" defaultValue={editing?.preferences ?? ""} className={inputClass} />
            </Field>
            <button type="submit" className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700">
              {editing ? "Guardar cambios" : "Crear huésped"}
            </button>
            {editing && (
              <Link href={`/dashboard/${hotelId}/guests`} className="text-center text-xs text-stone-500 hover:underline">
                Cancelar edición
              </Link>
            )}
          </form>
        </details>
      )}

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-stone-900">
          Huéspedes ({guests.length})
        </h2>
        {guests.length === 0 ? (
          <EmptyState
            title="Todavía no hay huéspedes"
            description="Creá el primero con el formulario de arriba."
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
              {
                key: "actions",
                label: "Acciones",
                render: (g) =>
                  canEdit ? (
                    <Link
                      href={`/dashboard/${hotelId}/guests?edit=${g.id}`}
                      className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                    >
                      Editar
                    </Link>
                  ) : (
                    "—"
                  ),
              },
            ]}
          />
        )}
      </section>
    </div>
  );
}
