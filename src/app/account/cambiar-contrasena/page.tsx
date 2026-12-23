import { redirect } from "next/navigation";

import { signOut } from "@/app/(app)/actions";
import { landingPathForSession } from "@/lib/auth/landing";
import { mustChangePassword } from "@/lib/auth/temp-password";
import { createClient } from "@/lib/supabase/server";

import { bricolage, inter } from "@/app/(app)/dashboard/[hotelId]/reception/fonts";
import "../../login/acceso-tokens.css";
import { ChangePasswordForm } from "./change-form";

export default async function ChangePasswordPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  // Sin cambio pendiente no hay nada que hacer acá.
  if (!mustChangePassword(user)) redirect(await landingPathForSession(supabase));

  return (
    <main
      className={`${inter.variable} ${bricolage.variable} acceso-scope flex min-h-dvh w-full flex-col justify-center bg-[var(--acc-bg,#F7F7F5)] px-4 py-10`}
    >
      <div className="mx-auto w-full max-w-md rounded-none bg-transparent sm:rounded-[var(--acc-radius-card,18px)] sm:border sm:border-[var(--acc-line,#E4E4DF)] sm:bg-[var(--acc-surface,#FFFFFF)] sm:p-6 sm:shadow-sm">
        <div className="space-y-2">
          <h1 className="acc-display text-3xl font-extrabold tracking-tight text-[var(--acc-ink,#1C2624)]">
            Elegí tu contraseña
          </h1>
          <p className="text-sm leading-relaxed text-[var(--acc-muted,#5C6663)]">
            Entraste con una contraseña temporal o reiniciada por un administrador. Para seguir, elegí una propia:
            solo vos la vas a conocer.
          </p>
        </div>
        <div className="mt-5">
          <ChangePasswordForm />
        </div>
        <form action={signOut} className="mt-5 text-center">
          <button
            type="submit"
            className="inline-flex min-h-11 items-center text-sm font-bold text-[var(--acc-muted,#5C6663)] underline-offset-2 hover:underline"
          >
            Salir
          </button>
        </form>
      </div>
    </main>
  );
}
