import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";
import { isSupabaseConfigured } from "@/lib/env";

import { signIn } from "./actions";

// La página lee searchParams y la configuración del entorno en cada request.

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const configured = isSupabaseConfigured();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-8 px-6 py-16">
      <header className="space-y-2">
        <Link
          href="/"
          aria-label="Volver a tuhotel"
          className="inline-flex items-center gap-1.5 text-sm text-accent-700 hover:underline"
        >
          <span aria-hidden="true">←</span>
          <BrandLogo size="sm" />
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          Iniciar sesión
        </h1>
        <p className="text-sm text-stone-600">
          Usuarios individuales. Cada hotel ve únicamente sus propios datos.
        </p>
      </header>

      {!configured && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          El entorno todavía no está conectado a Supabase. Copiá{" "}
          <code className="font-mono">.env.example</code> a{" "}
          <code className="font-mono">.env.local</code> y completá las
          credenciales del proyecto de staging.
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      <form action={signIn} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="email" className="text-sm font-medium">
            Correo
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            disabled={!configured}
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="password" className="text-sm font-medium">
            Contraseña
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            disabled={!configured}
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100"
          />
        </div>

        <button
          type="submit"
          disabled={!configured}
          className="w-full rounded-lg bg-brand-800 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-stone-400"
        >
          Entrar
        </button>
      </form>

      <p className="text-xs text-stone-500">
        Demo con datos ficticios. No ingreses credenciales reales.
      </p>
    </main>
  );
}
