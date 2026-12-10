"use client";

import Link from "next/link";
import { useEffect } from "react";

import { reportClientError } from "@/lib/report-client-error";

export default function HotelError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col justify-center gap-4 px-6 py-20 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Algo salió mal</h1>
      <p className="text-sm text-stone-600">
        Ocurrió un error inesperado al cargar esta página. Podés reintentar o
        volver al inicio del sitio.
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-lg bg-[var(--site-primary,#134e48)] px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
        >
          Reintentar
        </button>
        <Link
          href="/"
          className="rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100"
        >
          Volver al inicio
        </Link>
      </div>
    </main>
  );
}
