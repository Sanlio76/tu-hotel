"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";

import { resolveScannedBookingCode } from "@/app/(app)/dashboard/[hotelId]/reception/scan-actions";

/**
 * Escáner directo en el celular (recepción móvil): usa la cámara, lee el pase
 * del huésped y abre su reserva en esta misma pantalla. Incluye búsqueda
 * manual por código como respaldo.
 */
export function MobileScanner({ hotelId }: { hotelId: string }) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [manualCode, setManualCode] = useState("");

  const stopCamera = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setScanning(false);
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  async function openRaw(raw: string) {
    setBusy(true);
    setError("");
    const result = await resolveScannedBookingCode(hotelId, raw);
    setBusy(false);
    if ("code" in result) {
      stopCamera();
      router.push(
        `/dashboard/${hotelId}/reception/movil?code=${encodeURIComponent(result.code)}`,
      );
    } else {
      setError(result.error);
    }
  }

  async function startCamera() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      setScanning(true);

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      intervalRef.current = setInterval(() => {
        if (video.readyState !== video.HAVE_ENOUGH_DATA || !video.videoWidth) return;
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(image.data, image.width, image.height);
        if (decoded?.data) {
          if (intervalRef.current) clearInterval(intervalRef.current);
          intervalRef.current = null;
          void openRaw(decoded.data);
        }
      }, 300);
    } catch {
      setScanning(false);
      setError(
        "No se pudo abrir la cámara. Revisá el permiso del navegador o escribí el código abajo.",
      );
    }
  }

  function searchManual(e: React.FormEvent) {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    router.push(`/dashboard/${hotelId}/reception/movil?code=${encodeURIComponent(code)}`);
  }

  return (
    <div className="space-y-3">
      <video
        ref={videoRef}
        playsInline
        muted
        className={`aspect-[16/10] w-full rounded-2xl object-cover ${scanning ? "bg-stone-900" : "hidden"}`}
      />
      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {error}
        </p>
      )}
      {scanning ? (
        <button
          type="button"
          onClick={stopCamera}
          className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-4 text-base font-semibold text-stone-800"
        >
          {busy ? "Buscando la reserva…" : "Cancelar escaneo"}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void startCamera()}
          className="min-h-14 w-full rounded-xl bg-brand-800 px-4 text-lg font-semibold text-white"
        >
          Escanear pase del huésped
        </button>
      )}
      <form onSubmit={searchManual} className="flex gap-2">
        <input
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value)}
          placeholder="Código de reserva (ej. RG-000123)"
          autoComplete="off"
          aria-label="Código de reserva"
          className="min-h-12 flex-1 rounded-xl border border-stone-300 bg-white px-4 text-base uppercase outline-none focus:border-stone-900"
        />
        <button
          type="submit"
          className="min-h-12 rounded-xl border border-stone-300 bg-white px-4 text-base font-semibold text-stone-800"
        >
          Buscar
        </button>
      </form>
    </div>
  );
}
