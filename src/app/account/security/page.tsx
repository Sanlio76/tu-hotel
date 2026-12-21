import Link from "next/link";
import { redirect } from "next/navigation";

import {
  isAdminSession,
  mfaEnforcementEnabled,
  mfaRequirement,
} from "@/lib/auth/mfa-policy";
import { getMfaState, getSession } from "@/lib/auth/session";

import { OwnPasswordForm } from "./password-form";
import SecurityClient from "./security-client";


export default async function SecurityPage({
  searchParams,
}: {
  searchParams: Promise<{ requerido?: string }>;
}) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const requirement = mfaRequirement(session, await getMfaState());
  if (requirement === "challenge") {
    redirect("/mfa");
  }

  const { requerido } = await searchParams;
  // Volver a la pantalla de inicio de cada tipo de cuenta (hotel, plataforma o Agenda).
  const backHref = session.user.isPlatformAdmin
    ? "/admin"
    : session.user.agendaEditor?.active
      ? "/editor"
      : "/dashboard";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <Link
        href={backHref}
        className="text-sm text-accent-700 hover:underline"
      >
        ← Volver
      </Link>

      {requerido === "1" && requirement === "enroll" && (
        <p
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
        >
          Tu rol de administración exige la verificación en dos pasos. Activá
          un factor TOTP para poder entrar al panel.
        </p>
      )}

      <OwnPasswordForm />

      <SecurityClient
        mfaRequired={mfaEnforcementEnabled() && isAdminSession(session)}
      />
    </main>
  );
}
