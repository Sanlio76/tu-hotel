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
  layout = "default",
}: {
  hotelId: string;
  defaultValue?: string | null;
  label?: string;
  /**
   * «panel»: la presentación de la lámina de Habitación (caja punteada
   * «Sin foto» o vista previa grande, botón «Elegir foto…» a todo ancho y
   * enlace debajo). El campo y su nombre accesible no cambian.
   */
  layout?: "default" | "panel";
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

  const filePicker = (
    <>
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
        aria-hidden="true"
        tabIndex={-1}
      />
      <label
        htmlFor={fileInputId}
        className={
          layout === "panel"
            ? `flex min-h-[var(--alo-control-h,44px)] items-center justify-center rounded-[var(--alo-radius-btn,12px)] border border-[var(--alo-accent,#134E48)] bg-white px-4 text-sm font-bold text-[var(--alo-accent,#134E48)] transition-colors hover:bg-[var(--alo-accent-soft,#E7EFED)] peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-brand-700 ${
                busy ? "pointer-events-none opacity-50" : ""
              }`
            : `cursor-pointer rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-brand-700 ${
                busy ? "pointer-events-none opacity-50" : ""
              }`
        }
      >
        Elegir foto…
      </label>
    </>
  );

  if (layout === "panel") {
    return (
      <div className="grid gap-3">
        {url && valid ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt="Vista previa de la foto"
            className="h-44 w-full rounded-[var(--alo-radius-btn-lg,16px)] border border-[var(--alo-line,#E4E4DF)] object-cover"
          />
        ) : (
          <div className="grid h-36 place-items-center rounded-[var(--alo-radius-btn-lg,16px)] border border-dashed border-[var(--alo-line,#E4E4DF)] text-sm text-[var(--alo-muted,#5C6663)]">
            Sin foto
          </div>
        )}
        {filePicker}
        <span className="text-xs font-bold text-[var(--alo-ink,#1C2624)]">{busy ? "Subiendo…" : "PNG, JPG, WebP o GIF"}</span>
        <label className="text-xs font-bold text-[var(--alo-ink,#1C2624)]">
          O pegar un enlace
          <input
            name="photoUrl"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…"
            aria-label={label}
            className="mt-1 min-h-[var(--alo-control-h,44px)] w-full rounded-[var(--alo-radius-btn,12px)] border border-[var(--alo-line,#E4E4DF)] bg-white px-3 py-2 text-sm text-[var(--alo-ink,#1C2624)] outline-none focus:border-[var(--alo-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
          />
        </label>
        {!valid && (
          <p className="text-xs text-red-700">
            La URL debe empezar con http:// o https:// (máximo 500 caracteres).
          </p>
        )}
        {error && <p className="text-xs text-red-700">{error}</p>}
      </div>
    );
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
