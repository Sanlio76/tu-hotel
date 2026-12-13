import Link from "next/link";

import { requireAgendaEditorPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";

/** Mi cuenta: datos del editor y de su organización (nunca datos de hoteles). */
export default async function EditorAccountPage() {
  const { session, organizerId } = await requireAgendaEditorPage();

  const supabase = await createClient();
  const { data: organizer } = await supabase
    .from("agenda_organizers")
    .select("name, kind, city, contact_name, contact_email, contact_phone, status")
    .eq("id", organizerId)
    .maybeSingle();

  return (
    <div className="space-y-8">
      <PageHeader title="Mi cuenta" description="Tus datos y los de tu organización." />
      <Card title="Editor">
        <dl className="space-y-2 text-sm">
          <div className="flex gap-2">
            <dt className="w-36 shrink-0 text-stone-500">Nombre</dt>
            <dd>{session.user.fullName || "—"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-36 shrink-0 text-stone-500">Email</dt>
            <dd>{session.user.email}</dd>
          </div>
        </dl>
        <Link
          href="/account/security"
          className="mt-4 inline-block text-sm font-medium text-accent-700 hover:underline"
        >
          Seguridad: cambiar contraseña y verificación en dos pasos →
        </Link>
      </Card>
      <Card title="Organización">
        {organizer ? (
          <dl className="space-y-2 text-sm">
            <div className="flex gap-2">
              <dt className="w-36 shrink-0 text-stone-500">Nombre</dt>
              <dd>{organizer.name}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-36 shrink-0 text-stone-500">Tipo</dt>
              <dd>{organizer.kind === "municipal" ? "Municipal" : "Privado"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-36 shrink-0 text-stone-500">Ciudad</dt>
              <dd>{organizer.city}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-36 shrink-0 text-stone-500">Contacto</dt>
              <dd>
                {organizer.contact_name ?? "—"}
                {organizer.contact_email ? ` · ${organizer.contact_email}` : ""}
                {organizer.contact_phone ? ` · ${organizer.contact_phone}` : ""}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-36 shrink-0 text-stone-500">Estado</dt>
              <dd>{organizer.status}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-stone-600">Sin datos de organización.</p>
        )}
      </Card>
    </div>
  );
}
