import { notFound, redirect } from "next/navigation";

import { mfaRequirement } from "@/lib/auth/mfa-policy";
import { getMfaState, getSession } from "@/lib/auth/session";

/**
 * Editor del sitio a pantalla completa (Paquete 19, Fase A): sin el menú
 * lateral ni el encabezado del panel. Repite los controles de acceso del
 * layout del panel (sesión, portal de Agenda, 2FA); el permiso por hotel lo
 * verifica cada página con `requirePermission`.
 */
export default async function StudioLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  // Un editor de agenda nunca entra al panel de hoteles (Paquete 13): 404.
  if (session.user.agendaEditor?.active) notFound();

  const requirement = mfaRequirement(session, await getMfaState());
  if (requirement === "challenge") redirect("/mfa");
  if (requirement === "enroll") redirect("/account/security?requerido=1");

  return <div className="h-dvh overflow-hidden bg-stone-100">{children}</div>;
}
