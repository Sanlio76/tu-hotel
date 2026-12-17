"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  formatPdfSize,
  type GuestRulesPdf,
} from "@/lib/guest-rules-pdf";
import { MAX_PDF_BYTES } from "@/lib/pdf-upload";

import { removeGuestRulesPdf, setGuestRulesPdf } from "./actions";

/**
 * Campo del PDF de reglas de un idioma (Paquete 24, Paso 1b): sube el archivo
 * a storage (`/api/upload`, tipo pdf), registra sus metadatos con la acción
 * del servidor (auditada) y permite reemplazarlo o quitarlo.
 */
export function RulesPdfField({
  hotelId,
  lang,
  label,
  initialPdf,
  canManage,
}: {
  hotelId: string;
  lang: "es" | "en";
  label: string;
  initialPdf: GuestRulesPdf | null;
  canManage: boolean;
}) {
  const router = useRouter();
  const [pdf, setPdf] = useState<GuestRulesPdf | null>(initialPdf);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setSaved(false);
    setConfirmRemove(false);
    if (file.size > MAX_PDF_BYTES) {
      setError("El PDF supera los 10 MB.");
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("bucket", "website");
      fd.set("kind", "pdf");
      fd.set("hotelId", hotelId);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = (await res.json().catch(() => ({}))) as { url?: string; path?: string; error?: string };
      if (!res.ok || !json.url || !json.path) {
        throw new Error(json.error ?? "No se pudo subir el PDF.");
      }
      const next: GuestRulesPdf = {
        url: json.url,
        path: json.path,
        name: file.name,
        size: file.size,
        updated_at: new Date().toISOString(),
      };
      const result = await setGuestRulesPdf(hotelId, lang, next);
      if ("error" in result) throw new Error(result.error);
      setPdf(next);
      setSaved(true);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo subir el PDF.");
    } finally {
      setBusy(false);
    }
  }

  async function onRemove() {
    setError(null);
    setSaved(false);
    setBusy(true);
    try {
      const result = await removeGuestRulesPdf(hotelId, lang);
      if ("error" in result) throw new Error(result.error);
      setPdf(null);
      setConfirmRemove(false);
      setSaved(true);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo quitar el PDF.");
    } finally {
      setBusy(false);
    }
  }

  const buttonClass =
    "rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50";
  const dateText = pdf
    ? new Date(pdf.updated_at).toLocaleDateString(lang === "en" ? "en-US" : "es-AR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : null;

  return (
    <div className="rounded-2xl border border-stone-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-stone-700">{label}</p>
          {pdf ? (
            <p className="mt-1 text-sm text-stone-600">
              <span className="font-medium text-stone-800">{pdf.name}</span> ·{" "}
              {formatPdfSize(pdf.size, lang)} · {dateText}
            </p>
          ) : (
            <p className="mt-1 text-sm text-stone-500">Sin PDF cargado.</p>
          )}
          {saved && <p className="mt-1 text-xs text-emerald-700">PDF actualizado.</p>}
        </div>
        {pdf && (
          <a
            href={pdf.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-medium text-brand-800 underline hover:text-brand-700"
          >
            Ver PDF
          </a>
        )}
      </div>

      {canManage && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className={`${buttonClass} cursor-pointer ${busy ? "pointer-events-none opacity-50" : ""}`}>
            {busy ? "Subiendo…" : pdf ? "Reemplazar PDF" : "Subir PDF"}
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                void onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {pdf &&
            (confirmRemove ? (
              <span className="flex items-center gap-2 text-sm text-stone-600">
                ¿Quitar este PDF?
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onRemove()}
                  className="rounded-lg bg-red-700 px-3 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
                >
                  Sí, quitar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmRemove(false)}
                  className={buttonClass}
                >
                  No
                </button>
              </span>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmRemove(true)}
                className="rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                Quitar PDF
              </button>
            ))}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
