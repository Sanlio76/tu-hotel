"use client";

import Link from "next/link";
import { useEffect } from "react";

import { reportClientError } from "@/lib/report-client-error";
import { isForbiddenAppError } from "@/lib/errors";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const forbidden = isForbiddenAppError(error);
  useEffect(() => {
    // Un permiso denegado es comportamiento esperado, no un bug: no se reporta.
    if (!forbidden) reportClientError(error);
  }, [error, forbidden]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col justify-center gap-4 px-6 py-16 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">
        {forbidden ? "Sin permiso" : "Algo salió mal"}
      </h1>
      <p className="text-sm text-stone-600">
        {forbidden
          ? "No tenés permiso para ver esta sección. Si creés que es un error, avisanos."
          : "Ocurrió un error inesperado en esta sección. Podés reintentar o volver al panel; si sigue pasando, avisanos."}
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        {!forbidden && (
          <button
            type="button"
            onClick={reset}
            className="rounded-lg bg-brand-800 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-700"
          >
            Reintentar
          </button>
        )}
        <Link
          href="/dashboard"
          className="rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium transition-colors hover:bg-stone-100"
        >
          Ir al panel
        </Link>
      </div>
    </main>
  );
}
