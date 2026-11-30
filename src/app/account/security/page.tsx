import Link from "next/link";
import { redirect } from "next/navigation";

import { mfaRequirement } from "@/lib/auth/mfa-policy";
import { getMfaState, getSession } from "@/lib/auth/session";

import SecurityClient from "./security-client";

export const instant = false;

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

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <Link
        href="/dashboard"
        className="text-sm text-amber-700 hover:underline"
      >
        ← Volver al panel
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

      <SecurityClient />
    </main>
  );
}
