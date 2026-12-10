"use client";

import { useRef, useState } from "react";

import { isValidPhotoUrl } from "@/lib/room-category";

/**
 * Campo de foto por categoría: acepta una URL o sube un archivo con
 * `/api/upload` (bucket público `website`). El valor viaja en el formulario
 * como `photoUrl`, así funciona también sin JavaScript para pegar una URL.
 */
export function RoomPhotoInput({
  hotelId,
  defaultValue = "",
}: {
  hotelId: string;
  defaultValue?: string | null;
}) {
  const [url, setUrl] = useState(defaultValue ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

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
        Foto de la categoría (opcional)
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
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
          }}
          className="text-xs text-stone-600"
        />
        {busy && <span className="text-xs text-stone-500">Subiendo…</span>}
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
