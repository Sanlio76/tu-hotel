"use client";

import Link from "next/link";
import { useEffect } from "react";

import { reportClientError } from "@/lib/report-client-error";

export default function GlobalError({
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
    <html lang="es">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "system-ui, sans-serif",
          background: "#f7f4ee",
          color: "#1c1917",
          padding: "1.5rem",
        }}
      >
        <main style={{ maxWidth: "28rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 600 }}>
            Algo salió mal
          </h1>
          <p style={{ marginTop: "0.75rem", color: "#57534e" }}>
            Ocurrió un error inesperado. Podés reintentar o volver al inicio;
            si sigue, avisanos.
          </p>
          <div
            style={{
              marginTop: "1.5rem",
              display: "flex",
              gap: "0.75rem",
              justifyContent: "center",
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              onClick={reset}
              style={{
                borderRadius: "0.5rem",
                background: "#134e48",
                color: "#fff",
                padding: "0.625rem 1.25rem",
                fontSize: "0.875rem",
                fontWeight: 500,
                border: "none",
                cursor: "pointer",
              }}
            >
              Reintentar
            </button>
            <Link
              href="/"
              style={{
                borderRadius: "0.5rem",
                border: "1px solid #d6d3d1",
                background: "#fff",
                color: "#1c1917",
                padding: "0.625rem 1.25rem",
                fontSize: "0.875rem",
                fontWeight: 500,
                textDecoration: "none",
              }}
            >
              Volver al inicio
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
