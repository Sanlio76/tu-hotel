import Link from "next/link";

import { PLATFORM_STATUS } from "@/lib/platform-status";

import packageJson from "../../package.json";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col justify-center gap-10 px-6 py-16">
      <header className="space-y-3">
        <p className="text-sm font-medium tracking-widest text-accent-700 uppercase">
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

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-stone-500 uppercase">
          Etapa actual
        </h2>
        <p className="mt-2 text-lg font-medium">{PLATFORM_STATUS.stage}</p>
        <p className="mt-1 text-sm text-stone-600">
          {PLATFORM_STATUS.stageDetail}
        </p>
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
        La Giraldilla · Plataforma hotelera · v{packageJson.version}
      </footer>
    </main>
  );
}
