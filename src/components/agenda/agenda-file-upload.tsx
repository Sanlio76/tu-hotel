"use client";

import { useRef, useState } from "react";

/**
 * Subida de un archivo al bucket `agenda` (fondo/logo del diseño de
 * pantalla). El valor viaja en el formulario como input oculto con el
 * nombre indicado; la vista previa muestra la imagen elegida.
 */
export function AgendaFileUpload({
  fieldName,
  label,
  defaultPath,
  defaultUrl,
  onChange,
  accept = "image/png,image/jpeg,image/webp,image/gif",
  kind,
}: {
  fieldName: string;
  label: string;
  defaultPath?: string | null;
  defaultUrl?: string | null;
  onChange?: (path: string, url: string) => void;
  accept?: string;
  kind?: "video";
}) {
  const [path, setPath] = useState(defaultPath ?? "");
  const [url, setUrl] = useState(defaultUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("bucket", "agenda");
      if (kind) fd.set("kind", kind);
      fd.set("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; path?: string; error?: string };
      if (!res.ok || !data.url || !data.path) {
        throw new Error(data.error ?? "No se pudo subir el archivo.");
      }
      setUrl(data.url);
      setPath(data.path);
      onChange?.(data.path, data.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo subir el archivo.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      <input type="hidden" name={fieldName} value={path} />
      <span className="text-xs font-medium text-stone-700">{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept={accept}
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
          }}
          className="sr-only"
          aria-label={label}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-50"
        >
          {busy ? "Subiendo…" : "Elegir imagen…"}
        </button>
        {path && (
          <button
            type="button"
            onClick={() => {
              setPath("");
              setUrl("");
              onChange?.("", "");
            }}
            className="text-xs text-red-700 underline"
          >
            Quitar
          </button>
        )}
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          className="h-20 w-36 rounded-lg border border-stone-200 object-cover"
        />
      )}
    </div>
  );
}
