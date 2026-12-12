"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";

/**
 * Subida de foto de evento al bucket `agenda` (máx. 6 en la base).
 * Sube el archivo con `/api/upload` y deja la ruta lista para el server action.
 */
export function AgendaImageUpload({
  uploadAction,
  eventId,
}: {
  uploadAction: (formData: FormData) => Promise<void>;
  eventId: string;
}) {
  const [path, setPath] = useState("");
  const [url, setUrl] = useState("");
  const [alt, setAlt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setBusy(true);
    setError("");
    try {
      // Guía del kiosco: fotos horizontales de al menos 1920×1080.
      const dims = await new Promise<{ w: number; h: number } | null>((resolve) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          URL.revokeObjectURL(url);
          resolve({ w: img.naturalWidth, h: img.naturalHeight });
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          resolve(null);
        };
        img.src = url;
      });
      if (dims && (dims.w < 1920 || dims.h < 1080 || dims.w <= dims.h)) {
        throw new Error(
          `La foto es ${dims.w}×${dims.h}: para el kiosco se recomienda horizontal de al menos 1920×1080. Subí una más grande.`,
        );
      }
      const fd = new FormData();
      fd.set("bucket", "agenda");
      fd.set("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; path?: string; error?: string };
      if (!res.ok || !data.url || !data.path) {
        throw new Error(data.error ?? "No se pudo subir la foto.");
      }
      setUrl(data.url);
      setPath(data.path);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo subir la foto.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <form action={uploadAction} className="space-y-3">
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="storagePath" value={path} />
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
          }}
          className="peer sr-only"
          aria-label="Elegir foto del evento"
        />
        <label
          htmlFor=""
          onClick={() => fileRef.current?.click()}
          className={`cursor-pointer rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 ${
            busy ? "pointer-events-none opacity-50" : ""
          }`}
        >
          Elegir foto…
        </label>
        <span className="text-xs text-stone-500">
          {busy
            ? "Subiendo…"
            : "Horizontal, mínimo 1920×1080 · PNG, JPG, WebP o GIF · hasta 6 fotos"}
        </span>
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt="Vista previa de la foto"
          className="h-24 w-40 rounded-lg border border-stone-200 object-cover"
        />
      )}
      <label className="block text-xs text-stone-600">
        Texto alternativo (describí la foto)
        <input
          name="altText"
          value={alt}
          onChange={(e) => setAlt(e.target.value)}
          className={`${inputClass} mt-1`}
          placeholder="Ej.: escenario en la plaza con el monumento"
        />
      </label>
      <Button type="submit" variant="secondary" size="sm" disabled={!path || busy}>
        Agregar foto
      </Button>
    </form>
  );
}
