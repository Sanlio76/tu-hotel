import Link from "next/link";
import { redirect } from "next/navigation";

import {
  isAdminSession,
  mfaEnforcementEnabled,
  mfaRequirement,
} from "@/lib/auth/mfa-policy";
import { getMfaState, getSession } from "@/lib/auth/session";

import { bricolage, inter } from "@/app/(app)/dashboard/[hotelId]/reception/fonts";
import "../../login/acceso-tokens.css";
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
    <main
      className={`${inter.variable} ${bricolage.variable} acceso-scope flex min-h-dvh w-full flex-col bg-[var(--acc-bg,#F7F7F5)] px-4 py-8 sm:px-6`}
    >
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <Link
          href={backHref}
          className="inline-flex min-h-11 items-center text-sm font-bold text-[var(--acc-accent,#134E48)] underline-offset-2 hover:underline"
        >
          ← Volver
        </Link>

        {requerido === "1" && requirement === "enroll" && (
          <p
            role="status"
            className="rounded-[var(--acc-radius-btn-lg,16px)] border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
          >
            Tu rol de administración exige la verificación en dos pasos. Activá un factor TOTP para poder entrar al
            panel.
          </p>
        )}

        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className="order-2 lg:order-1">
            <SecurityClient mfaRequired={mfaEnforcementEnabled() && isAdminSession(session)} />
          </div>
          <div className="order-1 lg:order-2">
            <OwnPasswordForm />
          </div>
        </div>
      </div>
    </main>
  );
}
