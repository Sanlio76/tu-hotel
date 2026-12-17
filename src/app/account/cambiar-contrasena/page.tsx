import { redirect } from "next/navigation";

import { signOut } from "@/app/(app)/actions";
import { landingPathForSession } from "@/lib/auth/landing";
import { mustChangePassword } from "@/lib/auth/temp-password";
import { createClient } from "@/lib/supabase/server";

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
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold text-stone-900">Elegí tu contraseña</h1>
        <p className="text-sm text-stone-600">
          Entraste con una contraseña temporal o reiniciada por un administrador. Para seguir,
          elegí una propia: solo vos la vas a conocer.
        </p>
      </div>
      <div className="rounded-2xl border border-stone-200 bg-white shadow-sm p-6">
        <ChangePasswordForm />
      </div>
      <form action={signOut}>
        <button type="submit" className="text-sm text-stone-500 underline hover:text-stone-700">
          Salir
        </button>
      </form>
    </main>
  );
}
