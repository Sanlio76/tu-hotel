import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-wider text-brand-600">
        404
      </p>
      <h1 className="text-2xl font-semibold tracking-tight">
        Página no encontrada
      </h1>
      <p className="text-sm text-stone-600">
        El contenido que buscás no existe o no está disponible.
      </p>
      <Link
        href="/"
        className="mt-2 inline-block w-fit rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
      >
        ← Volver al inicio
      </Link>
    </main>
  );
}
