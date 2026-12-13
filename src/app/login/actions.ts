"use server";

import { redirect } from "next/navigation";

import { landingPathForSession } from "@/lib/auth/landing";
import { CHANGE_PASSWORD_PATH, mustChangePassword } from "@/lib/auth/temp-password";
import { createClient } from "@/lib/supabase/server";

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    redirect("/login?error=Complet%C3%A1%20correo%20y%20contrase%C3%B1a");
  }

  const supabase = await createClient();
  const { data: signedIn, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    redirect("/login?error=Credenciales%20incorrectas");
  }

  // Contraseña temporal (D-191): directo al cambio. Ir primero al panel deja la
  // dirección vieja en el navegador y el formulario de cambio se enviaría ahí.
  if (mustChangePassword(signedIn.user)) {
    redirect(CHANGE_PASSWORD_PATH);
  }

  // Redirección según tipo de cuenta (Paquete 13).
  redirect(await landingPathForSession(supabase));
}
