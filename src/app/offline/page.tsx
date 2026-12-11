import Link from "next/link";

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <p className="text-sm font-semibold uppercase tracking-wider text-brand-600">
        Sin conexión
      </p>
      <h1 className="text-2xl font-semibold tracking-tight">Estás sin conexión</h1>
      <p className="text-sm text-stone-600">
        Revisá tu conexión a internet y volvé a intentarlo. Los datos del hotel
        no se guardan en este dispositivo.
      </p>
      <Link
        href="/dashboard"
        className="mt-2 rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
      >
        Reintentar
      </Link>
    </main>
  );
}
