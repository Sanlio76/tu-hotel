import Link from "next/link";

import { isSupabaseConfigured } from "@/lib/env";

export default function Home() {
  const configured = isSupabaseConfigured();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col justify-center gap-10 px-6 py-16">
      <header className="space-y-3">
        <p className="text-sm font-medium tracking-widest text-amber-700 uppercase">
          La Giraldilla
        </p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Plataforma hotelera
        </h1>
        <p className="max-w-xl text-stone-600">
          Entorno de desarrollo. Todos los datos son ficticios. No hay pagos,
          envíos ni integraciones externas activas.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-stone-500 uppercase">
            Etapa actual
          </h2>
          <p className="mt-2 text-lg font-medium">Etapa 1 · Fundación</p>
          <p className="mt-1 text-sm text-stone-600">
            Aislamiento multi-hotel, autenticación, permisos y auditoría.
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-stone-500 uppercase">
            Estado del entorno
          </h2>
          <p className="mt-2 text-lg font-medium">
            {configured ? "Configurado" : "Sin configurar"}
          </p>
          <p className="mt-1 text-sm text-stone-600">
            {configured
              ? "Las credenciales de Supabase están presentes."
              : "Copiá .env.example a .env.local y completá las credenciales."}
          </p>
        </div>
      </section>

      <nav className="flex flex-wrap gap-3">
        <Link
          href="/login"
          className="rounded-lg bg-brand-800 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-700"
        >
          Iniciar sesión
        </Link>
        <Link
          href="/dashboard"
          className="rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium transition-colors hover:bg-stone-100"
        >
          Ir al panel
        </Link>
      </nav>

      <footer className="text-xs text-stone-500">
        Proyecto nuevo construido desde cero. El material anterior no se
        reutiliza.
      </footer>
    </main>
  );
}
