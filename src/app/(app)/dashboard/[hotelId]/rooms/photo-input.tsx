"use client";

import { useId, useRef, useState } from "react";

import { isValidPhotoUrl } from "@/lib/room-category";

/**
 * Campo de foto por tipo o por habitación (E.136): acepta una URL o sube un archivo con
 * `/api/upload` (bucket público `website`). El valor viaja en el formulario
 * como `photoUrl`, así funciona también sin JavaScript para pegar una URL.
 */
export function RoomPhotoInput({
  hotelId,
  defaultValue = "",
  label = "Foto del tipo (opcional)",
}: {
  hotelId: string;
  defaultValue?: string | null;
  label?: string;
}) {
  const [url, setUrl] = useState(defaultValue ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const fileInputId = useId().replace(/:/g, "");

  const valid = !url.trim() || isValidPhotoUrl(url);

  async function upload(file: File) {
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("hotelId", hotelId);
      fd.set("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? "No se pudo subir la foto.");
      setUrl(data.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo subir la foto.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="grid gap-2">
      <label className="text-xs text-stone-600">
        {label}
        <input
          name="photoUrl"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://…"
          className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
        />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <input
          id={fileInputId}
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
          }}
          className="peer sr-only"
        />
        <label
          htmlFor={fileInputId}
          className={`cursor-pointer rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-brand-700 ${
            busy ? "pointer-events-none opacity-50" : ""
          }`}
        >
          Elegir foto…
        </label>
        <span className="text-xs text-stone-500">
          {busy ? "Subiendo…" : "PNG, JPG, WebP o GIF"}
        </span>
      </div>

      {!valid && (
        <p className="text-xs text-red-700">
          La URL debe empezar con http:// o https:// (máximo 500 caracteres).
        </p>
      )}
      {error && <p className="text-xs text-red-700">{error}</p>}
      {url && valid && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt="Vista previa de la foto"
          className="h-24 w-40 rounded-lg border border-stone-200 object-cover"
        />
      )}
    </div>
  );
}
